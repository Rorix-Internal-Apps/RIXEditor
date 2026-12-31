import type { Node } from 'prosemirror-model'
import { Plugin, PluginKey, type EditorState, type PluginSpec } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'

/**
 * The app's upload function: stores the file and gives back its address. Call `progress` with 0…1 to move the bar
 * (optional). Throw (or reject) to show an error in place of the file.
 */
/**
 * Your upload function: stores the file (on your server) and returns its address. Call `progress(0.5)` to move the
 * progress bar (0 to 1); throw or reject to show an error.
 * @example
 * const upload = async (file) => ({ url: await saveOnServer(file) })
 */
export type UploadAdapter = (file: File, progress: (fraction: number) => void) => Promise<{ url: string }>

/** What a feature's upload plugin says about files (read from its plugin spec, so features don't know each other). */
interface Uploads {
  /** True when this feature takes the file (pasted, dropped or picked). The first plugin that takes it gets it. */
  accepts: (file: File) => boolean
  /** Starts adding the file at `pos` (an upload box, or a message when the file isn't allowed). */
  add: (view: EditorView, file: File, pos: number) => void
}

const ownerOf = (state: EditorState, file: File) => state.plugins.find((p) => (p.spec as Partial<Uploads>).accepts?.(file))?.spec as Uploads | undefined

/** Gives each file to the feature that takes it (pictures → image, other files → file). Returns the files none took. */
export function addFiles(view: EditorView, files: File[], pos: number): File[] {
  return files.filter((file) => {
    const owner = ownerOf(view.state, file)
    owner?.add(view, file, pos)
    return !owner
  })
}

/** The app's `onFiles` listeners: they get the pasted or dropped files no feature took. */
export type FilesListener = (files: File[], how: 'paste' | 'drop') => void

/** A box in the text at `pos` (text only, never HTML): an upload with its progress bar, or a message with ×. */
function box(view: EditorView, key: PluginKey<DecorationSet>, pos: number, text: string) {
  const doc = view.dom.ownerDocument
  const id = {}
  const dom = doc.createElement('span')
  dom.className = 'editor-upload'
  dom.contentEditable = 'false'
  dom.setAttribute('role', 'status')
  const label = doc.createElement('span')
  label.textContent = text
  dom.append(label)
  view.dispatch(view.state.tr.setMeta(key, { add: { id, pos, box: dom } }))
  const fail = (message: string) => {
    dom.classList.add('editor-upload-failed')
    label.textContent = message
    dom.querySelector('.editor-upload-bar')?.remove()
    const dismiss = doc.createElement('button')
    dismiss.type = 'button'
    dismiss.className = 'editor-upload-dismiss'
    dismiss.textContent = '×'
    dismiss.setAttribute('aria-label', 'Dismiss')
    dismiss.addEventListener('click', () => view.dispatch(view.state.tr.setMeta(key, { remove: id })))
    dom.append(dismiss)
  }
  const at = () => key.getState(view.state)!.find(undefined, undefined, (spec) => spec.id === id)[0]?.from ?? null
  return { dom, id, fail, at }
}

/** A message in the text at `pos`, e.g. a file that isn't allowed; × removes it. */
export const uploadMessage = (view: EditorView, key: PluginKey<DecorationSet>, pos: number, message: string) => box(view, key, pos, '').fail(message)

/** Uploads the file with a progress box at `pos`, then puts `toNode(url)` there (null = address not allowed). */
export function startUpload(view: EditorView, key: PluginKey<DecorationSet>, pos: number, file: File, upload: UploadAdapter, toNode: (url: unknown) => Node | null) {
  const b = box(view, key, pos, `Uploading ${file.name}…`)
  const doc = view.dom.ownerDocument
  const bar = doc.createElement('span')
  bar.className = 'editor-upload-bar'
  const fill = doc.createElement('span')
  bar.append(fill)
  b.dom.append(bar)
  upload(file, (fraction) => (fill.style.width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`))
    .then((result) => {
      const node = toNode(result?.url)
      if (!node) throw new Error('the upload gave back an address that is not allowed')
      if (view.isDestroyed) return
      const at = b.at()
      if (at === null) return // the box was deleted meanwhile
      // In an empty line, a block goes before it: replacing the line would also remove the other files' boxes there.
      const $at = view.state.doc.resolve(at)
      const pos = node.isBlock && $at.depth && $at.parent.isTextblock && !$at.parent.content.size ? $at.before() : at
      view.dispatch(view.state.tr.setMeta(key, { remove: b.id }).replaceRangeWith(pos, pos, node))
    })
    .catch((error: unknown) => {
      if (!view.isDestroyed) b.fail(`Couldn't upload ${file.name}: ${error instanceof Error ? error.message : String(error)}`)
    })
}

/** The boxes (uploads, messages) a plugin shows in the text: decorations kept in its state. */
const boxes = (key: PluginKey<DecorationSet>): Pick<PluginSpec<DecorationSet>, 'key' | 'state'> => ({
  key,
  state: {
    init: () => DecorationSet.empty,
    apply(tr, set) {
      set = set.map(tr.mapping, tr.doc)
      const meta = tr.getMeta(key)
      if (meta?.add) set = set.add(tr.doc, [Decoration.widget(meta.add.pos, meta.add.box, { id: meta.add.id, stopEvent: () => true, ignoreSelection: true })])
      if (meta?.remove) set = set.remove(set.find(undefined, undefined, (spec) => spec.id === meta.remove))
      return set
    },
  },
})

/** A feature's upload boxes; its `accepts` / `add` take pasted, dropped and picked files (`fileDrop`, `addFiles`). */
export function uploadPlugin(key: PluginKey<DecorationSet>, uploads: Uploads) {
  return new Plugin<DecorationSet>({
    ...boxes(key),
    ...uploads,
    props: {
      decorations: (state) => key.getState(state),
    },
  })
}

const dropKey = new PluginKey<DecorationSet>('fileDrop')
const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files')

/**
 * Pasted and dropped files (core, always on): each goes to the first feature that `accepts` it; the rest go to the
 * app's `onFiles` listeners, else a dropped one gets "isn't allowed" in the text (× closes it) and a paste falls back
 * to the clipboard's text. A paste with HTML and text (word processors and spreadsheets add a picture of the copied text)
 * is text: its files no feature took are left out. The browser never opens a file dropped anywhere on the editor (it
 * would leave the page and lose the text): over the toolbar or a read-only text the pointer shows "not allowed" and
 * the drop does nothing.
 */
export function fileDrop(app: Set<FilesListener>): Plugin {
  return new Plugin<DecorationSet>({
    ...boxes(dropKey),
    props: {
      decorations: (state) => dropKey.getState(state),
      handlePaste(view, event) {
        const data = event.clipboardData
        const files = [...(data?.files ?? [])]
        if (!files.length) return false
        const rest = addFiles(view, files, view.state.selection.from)
        if (rest.length && app.size && !(data!.types.includes('text/html') && data!.getData('text/plain').trim())) {
          app.forEach((listener) => listener(rest, 'paste'))
          return true
        }
        return rest.length < files.length
      },
      handleDOMEvents: {
        // Here, not in handleDrop: ProseMirror skips that when it finds no position under the pointer (e.g. the padding)
        drop(view, event) {
          const files = [...(event.dataTransfer?.files ?? [])]
          if (!files.length) return false
          event.preventDefault()
          if (!view.editable) return true
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.from
          const rest = addFiles(view, files, pos)
          if (app.size) rest.length && app.forEach((listener) => listener(rest, 'drop'))
          else for (const file of rest) uploadMessage(view, dropKey, pos, `Can't add ${file.name}: this file type isn't allowed`)
          return true
        },
      },
    },
    view(view) {
      // Everywhere else in the editor box (toolbar, footer, read-only text): no drop at all
      const root = view.dom.parentElement
      const block = (event: DragEvent) => {
        if (!hasFiles(event) || (view.editable && view.dom.contains(event.target as globalThis.Node))) return
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
      }
      root?.addEventListener('dragover', block)
      root?.addEventListener('drop', block)
      return {
        destroy() {
          root?.removeEventListener('dragover', block)
          root?.removeEventListener('drop', block)
        },
      }
    },
  })
}
