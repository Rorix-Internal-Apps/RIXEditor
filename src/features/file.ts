import type { Node } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, type Command } from 'prosemirror-state'
import type { DecorationSet, EditorView, NodeView } from 'prosemirror-view'
import { Bubble } from '../core/bubble.js'
import { cleanSrc } from '../core/helpers.js'
import { addFiles, startUpload, uploadMessage, uploadPlugin, type UploadAdapter } from '../core/upload.js'
import * as icons from '../icons.js'
import type { Feature, ToolbarControl } from './feature.js'

/** An attached file, as saved: `{ url, name, size, type }` (size in bytes, null when unknown; type = MIME type or ''). */
export interface FileInfo {
  url: string
  name: string
  size: number | null
  type: string
}

/** `features.file`. */
export interface FileOptions {
  /** Your upload function (as for images): enables the button, paste and drop. Without it, files are only shown. */
  upload?: UploadAdapter
  /** Allowed files, like an `<input accept>`: '.pdf', 'application/pdf', 'image/*'. Default: any file. */
  accept?: string[]
  /** Largest file, in MB. Default: no limit. */
  maxSize?: number
  /** Called on a click on a file instead of opening it in a new tab (e.g. to show your own preview). */
  onClick?: (file: FileInfo) => void
}

interface FileSettings {
  upload: UploadAdapter | null
  accept: string[] | null
  maxSize: number | null
  onClick: ((file: FileInfo) => void) | null
}

const MB = 1024 * 1024
const ACCEPT = /^(\.[a-z0-9]+|[a-z]+\/([a-z0-9.+-]+|\*))$/i
const MIME = /^[a-z]+\/[a-z0-9.+-]+$/i

/** File addresses: http(s) or a same-site path (cleanSrc without its embedded pictures). Anything else: null. */
const cleanUrl = (raw: unknown) => {
  const url = cleanSrc(raw)
  return url && !url.startsWith('data:') ? url : null
}
const cleanName = (raw: unknown) => (typeof raw === 'string' ? raw.trim().slice(0, 500) : '')
const cleanType = (raw: unknown) => (typeof raw === 'string' && MIME.test(raw) && raw.length <= 255 ? raw.toLowerCase() : '')

/** 2.4 MB, 120 KB, 15 B. */
export const formatSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < MB ? `${Math.round(bytes / 1024)} KB` : `${(bytes / MB).toFixed(1).replace(/\.0$/, '')} MB`

/** Like the browser's `<input accept>`: an extension, an exact type or a type family. */
const allowed = (file: File, accept: string[] | null) =>
  !accept || accept.some((a) => (a.startsWith('.') ? file.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? file.type.toLowerCase().startsWith(a.slice(0, -1)) : file.type.toLowerCase() === a))

const infoOf = (node: Node): FileInfo => ({ url: node.attrs.url, name: node.attrs.name, size: node.attrs.size, type: node.attrs.type })

/** Opens the file in a new tab, or gives it to the app's onClick. */
function open(view: EditorView, file: FileInfo, onClick: FileSettings['onClick']) {
  if (onClick) onClick(file)
  else view.dom.ownerDocument.defaultView?.open(file.url, '_blank', 'noopener,noreferrer')
}

/** Downloads the file. Browsers only do that for files on the same site; others open in a new tab instead. */
function download(view: EditorView, file: FileInfo) {
  const a = view.dom.ownerDocument.createElement('a')
  Object.assign(a, { href: file.url, download: file.name, target: '_blank', rel: 'noopener noreferrer' })
  a.click()
}

const extOf = (name: string) => /\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toUpperCase() ?? ''
const KINDS: Record<string, string> = { PDF: 'PDF', DOC: 'Word document', DOCX: 'Word document', XLS: 'Excel spreadsheet', XLSX: 'Excel spreadsheet', CSV: 'CSV file', PPT: 'PowerPoint', PPTX: 'PowerPoint', ZIP: 'ZIP archive', TXT: 'Text file' }
/** "PDF · 2.4 MB", "Word document", "File". */
const describe = (file: FileInfo) => {
  const ext = extOf(file.name)
  const kind = KINDS[ext] ?? (ext ? `${ext} file` : 'File')
  return file.size === null ? kind : `${kind} · ${formatSize(file.size)}`
}

/** The coloured tile with our white file icon (CSS colours it by `data-ext`). */
function tile(doc: Document, name: string, className = 'editor-file-icon') {
  const el = doc.createElement('span')
  el.className = className
  el.dataset.ext = extOf(name)
  el.innerHTML = icons.file // our own constant SVG
  return el
}

/** Each chip's position, for the hover popup. */
const chipPos = new WeakMap<HTMLElement, () => number | undefined>()

/** The chip in the text: tile + name. Text only, never HTML. Read-only: a click (or Enter) opens it. */
class FileView implements NodeView {
  dom: HTMLElement
  private readonly remove: HTMLElement

  constructor(node: Node, view: EditorView, getPos: () => number | undefined, onClick: FileSettings['onClick']) {
    const doc = view.dom.ownerDocument
    this.dom = doc.createElement('span')
    this.dom.className = 'editor-file'
    const name = doc.createElement('span')
    name.className = 'editor-file-name'
    name.textContent = node.attrs.name
    // × removes the file (always shown while editing; hidden in read-only by CSS). Backspace / Delete do the same.
    this.remove = doc.createElement('span')
    this.remove.className = 'editor-file-remove'
    this.remove.innerHTML = icons.close // our own constant SVG
    this.remove.setAttribute('role', 'button')
    this.remove.setAttribute('aria-label', `Remove ${node.attrs.name}`)
    this.remove.addEventListener('mousedown', (e) => e.preventDefault()) // keep the text focused
    this.remove.addEventListener('click', (e) => {
      e.stopPropagation()
      const pos = getPos()
      if (!view.editable || pos === undefined) return
      view.dispatch(view.state.tr.delete(pos, pos + 1))
      view.focus()
    })
    this.dom.append(tile(doc, node.attrs.name), name, this.remove)
    this.dom.setAttribute('aria-label', `${node.attrs.name}, ${describe(infoOf(node))}`)
    this.dom.addEventListener('click', () => {
      if (!view.editable) open(view, infoOf(node), onClick) // editing: a click selects the chip (and shows its details)
    })
    chipPos.set(this.dom, getPos)
  }

  stopEvent(event: Event) {
    return this.remove.contains(event.target as globalThis.Node) // the × isn't a click on the chip
  }

  ignoreMutation() {
    return true
  }
}

/**
 * The details popup: tile, full name, "PDF · 2.4 MB", Open and Download. Shown for the selected chip (click, arrows,
 * tap) and on mouse hover (also read-only). Escape or a click outside closes it.
 */
function detailsView(view: EditorView, onClick: FileSettings['onClick']) {
  const bubble = new Bubble(view, () => ((dismissed = target()), update()))
  bubble.readOnly = true
  bubble.whole = true // a small card: never squeezed with a scrollbar
  bubble.dom.classList.add('editor-file-bubble')
  const doc = view.dom.ownerDocument
  let hovered: number | null = null
  let dismissed: number | null = null
  let shown: { pos: number; doc: unknown } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  const fileAt = (pos: number | null) => (pos === null ? null : view.state.doc.nodeAt(pos)?.type.name === 'file' ? view.state.doc.nodeAt(pos) : null)
  const target = () => {
    const { selection } = view.state
    const selected = selection instanceof NodeSelection && selection.node.type.name === 'file' && view.editable ? selection.from : null
    return selected ?? (fileAt(hovered) ? hovered : null)
  }
  const update = () => {
    const pos = target()
    if (pos !== dismissed) dismissed = null
    const node = fileAt(pos)
    if (pos === null || !node || pos === dismissed) return ((shown = null), bubble.hide())
    if (shown && shown.pos === pos && shown.doc === view.state.doc) return
    shown = { pos, doc: view.state.doc }
    const file = infoOf(node)
    const name = bubble.text('editor-file-details-name', file.name)
    const meta = bubble.text('editor-file-details-meta', describe(file))
    const parts = [
      bubble.group('editor-file-details', tile(doc, file.name, 'editor-file-icon editor-file-icon-large'), bubble.group('editor-file-details-text', name, meta)),
      bubble.group('editor-bubble-buttons', bubble.button('Download', () => download(view, file), { className: 'editor-bubble-secondary' }), bubble.button('Open', () => open(view, file, onClick), { primary: true })),
    ]
    bubble.show(parts, pos, pos + 1, 'File', 'dialog')
  }
  // Mouse hover only: touch and pen select the chip with a tap instead.
  const later = (pos: number | null, ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => ((hovered = pos), update()), ms)
  }
  const over = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const target = e.target as Element
    const chip = target.closest?.('.editor-file') as HTMLElement | null
    if (target.closest?.('.editor-file-remove')) later(null, 250) // the ×: no details
    else if (chip && chipPos.has(chip)) later(chipPos.get(chip)!() ?? null, 300)
    else if (bubble.dom.contains(e.target as globalThis.Node)) clearTimeout(timer) // moving onto the popup keeps it
  }
  const out = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && hovered !== null) later(null, 250)
  }
  for (const el of [view.dom, bubble.dom]) {
    el.addEventListener('pointerover', over)
    el.addEventListener('pointerout', out)
  }
  const lockChips = () => {
    // Read-only: chips are links you can Tab to (Enter opens). Editing: the text has the focus.
    for (const chip of view.dom.querySelectorAll<HTMLElement>('.editor-file')) {
      if (view.editable) (chip.removeAttribute('tabindex'), chip.removeAttribute('role'))
      else (chip.tabIndex = 0, chip.setAttribute('role', 'link'))
    }
  }
  lockChips()
  return {
    update: () => (lockChips(), update()),
    destroy: () => (clearTimeout(timer), bubble.destroy()),
  }
}

const uploadKey = new PluginKey<DecorationSet>('fileUpload')
const pickers = new WeakMap<EditorView, HTMLInputElement>()

/** The Attach file button: opens the computer's file picker (files go in at the cursor, in the text; not in code). */
const pickFiles: Command = (state, dispatch, view) => {
  const { $from } = state.selection
  if (!$from.parent.inlineContent || $from.parent.type.spec.code) return false
  if (dispatch && view) pickers.get(view)?.click()
  return true
}

/**
 * File attachments: Attach file (paperclip), paste and drop go through the app's `upload` (pictures still go to the
 * image feature when it has an upload). `accept` and `maxSize` are checked first, with a clear message in the text.
 * A file is a chip in the text (coloured tile + name); its details (size, Open, Download) show in a popup on hover or
 * when selected. Read-only: a click opens it in a new tab (or calls `onClick`).
 * Saved as { url, name, size, type }; HTML `<a href data-file …>`. `file: true` only shows files. Opt-in.
 */
export const file: Feature<FileSettings> = {
  name: 'file',
  defaultOn: false,
  settings: (value) => {
    const options = (value === true ? {} : value) as Record<string, unknown>
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new RangeError('file must be true, false or { upload, accept, maxSize, onClick }')
    for (const k of Object.keys(options)) if (!['upload', 'accept', 'maxSize', 'onClick'].includes(k)) throw new RangeError(`file: unknown option "${k}"`)
    const { upload = null, accept = null, maxSize = null, onClick = null } = options
    if (upload !== null && typeof upload !== 'function') throw new RangeError('file.upload must be a function (file, progress) => Promise<{ url }>')
    if (accept !== null && !(Array.isArray(accept) && accept.length && accept.every((a) => typeof a === 'string' && ACCEPT.test(a.trim()))))
      throw new RangeError("file.accept must be a list like ['.pdf', 'application/pdf', 'image/*']")
    if (maxSize !== null && !(typeof maxSize === 'number' && maxSize > 0 && Number.isFinite(maxSize))) throw new RangeError('file.maxSize must be a number of MB above 0')
    if (onClick !== null && typeof onClick !== 'function') throw new RangeError('file.onClick must be a function (file) => void')
    return {
      upload: upload as UploadAdapter | null,
      accept: accept && (accept as string[]).map((a) => a.trim().toLowerCase()),
      maxSize: maxSize as number | null,
      onClick: onClick as FileSettings['onClick'],
    }
  },
  nodes: () => ({
    file: {
      group: 'inline',
      inline: true,
      atom: true,
      leafText: (node) => node.attrs.name, // word count, plain-text copy
      attrs: {
        url: { validate: (v) => { if (cleanUrl(v) !== v) throw new RangeError('File address not allowed') } },
        name: { validate: (v) => { if (!cleanName(v) || cleanName(v) !== v) throw new RangeError('File name must be text (at most 500 characters)') } },
        size: { default: null, validate: (v) => { if (v !== null && !(Number.isSafeInteger(v) && (v as number) >= 0)) throw new RangeError('File size must be a whole number of bytes') } },
        type: { default: '', validate: (v) => { if (v !== '' && cleanType(v) !== v) throw new RangeError('File type must be a MIME type') } },
      },
      parseDOM: [
        {
          tag: 'a[data-file]',
          priority: 60, // before the link mark's a[href]
          getAttrs: (dom) => {
            const a = dom as HTMLElement
            const url = cleanUrl(a.getAttribute('href'))
            const name = cleanName(a.getAttribute('data-name') || a.textContent)
            const size = a.getAttribute('data-size') ?? ''
            return url && name ? { url, name, size: /^\d{1,15}$/.test(size) ? Number(size) : null, type: cleanType(a.getAttribute('data-type')) } : false
          },
        },
      ],
      // <a href data-file data-name data-size data-type target="_blank" rel="noopener noreferrer">name</a>
      toDOM: (node) => {
        const { url, name, size, type } = node.attrs
        const attrs: Record<string, string> = { href: url, 'data-file': '', 'data-name': name, target: '_blank', rel: 'noopener noreferrer' }
        if (size !== null) attrs['data-size'] = String(size)
        if (type) attrs['data-type'] = type
        return ['a', attrs, name]
      },
    },
  }),
  plugins: (_schema, { upload, accept, maxSize, onClick }) => [
    uploadPlugin(uploadKey, {
      accepts: () => !!upload, // every file the image feature doesn't take
      add: (view, f, pos) => {
        const problem = !allowed(f, accept)
          ? `Can't add ${f.name}: this file type isn't allowed`
          : maxSize !== null && f.size > maxSize * MB
            ? `Can't add ${f.name}: it's ${formatSize(f.size)}; the limit is ${maxSize} MB`
            : null
        if (problem) return uploadMessage(view, uploadKey, pos, problem)
        startUpload(view, uploadKey, pos, f, upload!, (raw) => {
          const url = cleanUrl(raw)
          return url ? view.state.schema.nodes.file.create({ url, name: cleanName(f.name) || 'file', size: f.size, type: cleanType(f.type) }) : null
        })
      },
    }),
    new Plugin({
      props: {
        nodeViews: { file: (node, view, getPos) => new FileView(node, view, getPos, onClick) },
        // Enter on a selected file opens it (keyboard users).
        handleKeyDown(view, event) {
          const { selection } = view.state
          if (event.key !== 'Enter' || !(selection instanceof NodeSelection) || selection.node.type.name !== 'file') return false
          open(view, infoOf(selection.node), onClick)
          return true
        },
        handleDOMEvents: {
          // Read-only: Enter or Space on a focused chip opens it.
          keydown(view, event) {
            const chip = (event.target as Element).closest?.('.editor-file')
            if (view.editable || !chip || (event.key !== 'Enter' && event.key !== ' ')) return false
            event.preventDefault()
            ;(chip as HTMLElement).click()
            return true
          },
        },
      },
      view: (view) => detailsView(view, onClick),
    }),
    new Plugin({
      view(view) {
        if (!upload) return {}
        const picker = Object.assign(view.dom.ownerDocument.createElement('input'), { type: 'file', multiple: true, hidden: true, accept: accept?.join(',') ?? '' })
        picker.addEventListener('change', () => {
          addFiles(view, [...(picker.files ?? [])], view.state.selection.from)
          picker.value = '' // the same file can be picked again
          view.focus()
        })
        view.dom.after(picker)
        pickers.set(view, picker)
        return { destroy: () => picker.remove() }
      },
    }),
  ],
  toolbar: (_schema, { upload }): Record<string, ToolbarControl> => (upload ? { insertFile: { type: 'button', icon: icons.attachFile, title: 'Attach file', run: pickFiles } } : {}),
}
