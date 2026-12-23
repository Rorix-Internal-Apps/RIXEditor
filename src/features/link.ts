import type { Mark, MarkType } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { Bubble } from '../core/bubble.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

/** A bookmark name / `#anchor` target: a letter, then letters, digits, _ or - (max 64). */
export const ANCHOR_ID = /^[A-Za-z][\w-]{0,63}$/

const SCHEMES = ['http', 'https', 'mailto', 'tel']

/**
 * Checks a link address and returns it cleaned, or null when it isn't allowed.
 * Allowed: http:, https:, mailto:, tel:, and `#bookmark` in the same document. `example.com` → `https://example.com`,
 * `name@example.com` → `mailto:name@example.com`. Everything else (javascript:, data:, relative paths…) is refused.
 */
export function cleanHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const url = raw.trim()
  if (!url || url.length > 2048 || /[\s<>"\\\u0000-\u001f\u007f]/.test(url)) return null
  if (url.startsWith('#')) return ANCHOR_ID.test(url.slice(1)) ? url : null
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1].toLowerCase()
  if (scheme) {
    if (!SCHEMES.includes(scheme)) return null
    if ((scheme === 'http' || scheme === 'https') && !/^https?:\/\/[^/?#]/i.test(url)) return null // needs a host
    return url
  }
  if (/^[^@/]+@[\w-]+(\.[\w-]+)+$/.test(url)) return `mailto:${url}`
  if (/^(www\.)?[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(url)) return `https://${url}`
  return null
}

export type NewTabMode = 'ask' | 'always' | 'never'
export interface LinkSettings {
  /** 'ask' (default): an "Open in new tab" checkbox, off by default. 'always' / 'never': no checkbox. */
  openInNewTab: NewTabMode
}

/** The link around the cursor (or starting the selection): its mark and its range in the document. */
export function linkAt(state: EditorState, type: MarkType): { mark: Mark; from: number; to: number } | null {
  const { $from } = state.selection
  const mark = type.isInSet($from.marks()) ?? type.isInSet($from.nodeAfter?.marks ?? [])
  if (!mark) return null
  // Walk the inline content of the block and find the run of nodes carrying this same link around the cursor.
  const parent = $from.parent
  const start = $from.start()
  let from = -1
  let to = -1
  let pos = start
  for (let i = 0; i < parent.childCount; i++) {
    const child = parent.child(i)
    const end = pos + child.nodeSize
    if (mark.isInSet(child.marks)) {
      if (from < 0) from = pos
      to = end
    } else if (from >= 0) {
      if (to >= $from.pos) break // the run that contains the cursor
      from = -1
    }
    pos = end
  }
  return from >= 0 && from <= $from.pos && to >= $from.pos ? { mark, from, to } : null
}

/**
 * Sets a link on the selection. With just a cursor: inside a link, changes that link; elsewhere, inserts the
 * address itself as linked text. Refuses addresses `cleanHref` doesn't allow.
 */
export const setLink =
  (type: MarkType, href: string, newTab: boolean): Command =>
  (state, dispatch) => {
    const clean = cleanHref(href)
    if (!clean) return false
    const mark = type.create({ href: clean, target: newTab ? '_blank' : null })
    const { empty, from, to } = state.selection
    if (!empty && !state.doc.rangeHasMark(from, to, type) && !canLink(state, type)) return false
    if (dispatch) {
      const tr = state.tr
      const existing = empty ? linkAt(state, type) : null
      if (existing) tr.removeMark(existing.from, existing.to, type).addMark(existing.from, existing.to, mark)
      else if (empty) tr.insert(from, type.schema.text(clean, [...state.selection.$from.marks().filter((m) => m.type !== type), mark]))
      else tr.removeMark(from, to, type).addMark(from, to, mark)
      dispatch(tr.scrollIntoView())
    }
    return true
  }

/** Removes the link around the cursor, or every link in the selection. */
export const removeLink =
  (type: MarkType): Command =>
  (state, dispatch) => {
    const { empty, from, to } = state.selection
    const range = empty ? linkAt(state, type) : state.doc.rangeHasMark(from, to, type) ? { from, to } : null
    if (!range) return false
    if (dispatch) dispatch(state.tr.removeMark(range.from, range.to, type).scrollIntoView())
    return true
  }

/** Can a link go here (text that allows it, not inside code)? */
export function canLink(state: EditorState, type: MarkType): boolean {
  const { $from, empty, from, to } = state.selection
  if (empty) return $from.parent.inlineContent && $from.parent.type.allowsMarkType(type) && !$from.marks().some((m) => m.type.excludes(type) && m.type !== type)
  let ok = false
  state.doc.nodesBetween(from, to, (node, _pos, parent) => {
    if (!ok && node.isText && parent?.type.allowsMarkType(type) && !node.marks.some((m) => m.type !== type && m.type.excludes(type))) ok = true
    return !ok
  })
  return ok
}

/** The text a link form works on: the link around the cursor, or the selection. */
export function targetRange(state: EditorState, type: MarkType): { from: number; to: number } {
  const { empty, from, to } = state.selection
  return (empty && linkAt(state, type)) || { from, to }
}

/**
 * Links the text from..to. With `text` (or an empty range) the text is replaced by it (empty → the address
 * itself), keeping the text styles of the start. One Undo step; the cursor goes to the end of the link.
 */
export const applyLink =
  (type: MarkType, range: { from: number; to: number }, text: string | null, href: string, newTab: boolean): Command =>
  (state, dispatch) => {
    if (cleanHref(href) !== href) return false
    if (dispatch) {
      const mark = type.create({ href, target: newTab ? '_blank' : null })
      const tr = state.tr.setMeta(linkFormKey, false)
      let { to } = range
      if (text !== null || range.from === to) {
        const content = text || href
        const at = range.from < to ? state.doc.resolve(range.from + 1).marks() : state.selection.$from.marks()
        tr.replaceWith(range.from, to, type.schema.text(content, [...at.filter((m) => m.type !== type), mark]))
        to = range.from + content.length
      } else {
        tr.removeMark(range.from, to, type).addMark(range.from, to, mark)
      }
      dispatch(tr.setSelection(TextSelection.create(tr.doc, to)).scrollIntoView())
    }
    return true
  }

/** Whether the link form is open. Opened by the Link button / Ctrl/Cmd+K; closed by moving the cursor, Escape, Insert. */
const linkFormKey = new PluginKey<boolean>('linkForm')
let listCount = 0 // unique ids for the bookmark suggestion lists

/** Link button and Ctrl/Cmd+K: open the link form (inside a link: edit it). */
export const openLinkForm =
  (type: MarkType): Command =>
  (state, dispatch) => {
    if (!linkAt(state, type) && !canLink(state, type)) return false
    if (dispatch) dispatch(state.tr.setMeta(linkFormKey, true))
    return true
  }

/** Every bookmark name in the document (for the Bookmarks list). */
const bookmarkIds = (state: EditorState) => {
  const ids: string[] = []
  state.doc.descendants((node) => {
    if (node.type.name === 'bookmark') ids.push(node.attrs.id)
  })
  return ids
}

/**
 * The link bubble: with the cursor in a link, a small bar (address, Edit, Remove link); when the form is open,
 * the form (Displayed text, Link URL, properties, Insert/Update, Bookmarks).
 */
class LinkBubble {
  private readonly bubble: Bubble
  private formShown = false

  constructor(
    private readonly view: EditorView,
    private readonly type: MarkType,
    private readonly settings: LinkSettings,
  ) {
    this.bubble = new Bubble(view, () => this.dismiss())
    view.dom.addEventListener('focus', this.refresh)
    view.dom.addEventListener('blur', this.onBlur)
  }

  private readonly refresh = () => this.update(this.view)
  private readonly onBlur = (e: FocusEvent) => {
    if (!this.formShown && !this.bubble.dom.contains(e.relatedTarget as Node)) this.bubble.hide()
  }

  private dismiss() {
    if (linkFormKey.getState(this.view.state)) this.view.dispatch(this.view.state.tr.setMeta(linkFormKey, false))
    else this.bubble.hide()
  }

  update(view: EditorView) {
    const { state } = view
    if (linkFormKey.getState(state)) {
      if (!this.formShown) this.showForm()
      return
    }
    this.formShown = false
    const at = state.selection.empty ? linkAt(state, this.type) : null
    if (at && view.hasFocus()) this.showActions(at)
    else this.bubble.hide()
  }

  /** Cursor in a link: its address (opens it), Edit, Remove link. */
  private showActions(at: { mark: Mark; from: number; to: number }) {
    const b = this.bubble
    const href: string = at.mark.attrs.href
    const doc = this.view.dom.ownerDocument
    const address = doc.createElement('a')
    address.className = 'editor-bubble-url'
    address.textContent = href
    address.href = href // checked by cleanHref, so safe to follow
    address.target = '_blank'
    address.rel = 'noopener noreferrer'
    address.title = href
    // A #bookmark link jumps to the bookmark in the document instead.
    if (href.startsWith('#')) address.addEventListener('click', (e) => (e.preventDefault(), this.jumpTo(href.slice(1))))
    const edit = b.button('Edit link', () => this.view.dispatch(this.view.state.tr.setMeta(linkFormKey, true)), { icon: icons.edit })
    const remove = b.button('Remove link', () => (removeLink(this.type)(this.view.state, this.view.dispatch), this.view.focus()), { icon: icons.unlink })
    b.show([address, edit, remove], at.from, at.to, 'Link', 'toolbar')
  }

  private jumpTo(id: string) {
    const { state } = this.view
    let pos = -1
    state.doc.descendants((node, p) => {
      if (pos < 0 && node.type.name === 'bookmark' && node.attrs.id === id) pos = p
      return pos < 0
    })
    if (pos >= 0) this.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)).scrollIntoView())
    this.view.focus()
  }

  /** The form. Text values are set with .value / textContent only. */
  private showForm() {
    this.formShown = true
    const { view, type, bubble: b } = this
    const { state } = view
    const range = targetRange(state, type)
    const existing = state.selection.empty ? linkAt(state, type) : null
    const $from = state.doc.resolve(range.from)
    // Displayed text can be changed only when the range is plain text in one block (no bookmarks in it).
    let plainText = $from.parent.inlineContent && $from.sameParent(state.doc.resolve(range.to))
    state.doc.nodesBetween(range.from, range.to, (node) => {
      if (node.isInline && !node.isText) plainText = false
    })
    const original = state.doc.textBetween(range.from, range.to)

    const title = b.text('editor-bubble-title', existing ? 'Edit link' : 'Link')
    const text = plainText ? b.field('Displayed text', original) : null
    const url = b.field('Link URL', existing?.mark.attrs.href ?? '', 'https://example.com')
    const error = b.text('editor-bubble-error', '')
    error.hidden = true
    error.setAttribute('role', 'alert')

    // Bookmarks: the browser's own suggestion list on the URL box (#name).
    const doc = view.dom.ownerDocument
    const ids = type.schema.nodes.bookmark ? bookmarkIds(state) : []
    if (ids.length) {
      const list = doc.createElement('datalist')
      list.id = `editor-bookmarks-${++listCount}`
      list.append(...ids.map((id) => Object.assign(doc.createElement('option'), { value: `#${id}` })))
      url.input.setAttribute('list', list.id)
      url.row.append(list)
    }

    // "Open in new tab": a plain checkbox, only when the config lets users choose.
    let newTab: HTMLInputElement | null = null
    let newTabRow: HTMLElement | null = null
    if (this.settings.openInNewTab === 'ask') {
      newTab = Object.assign(doc.createElement('input'), { type: 'checkbox', checked: existing?.mark.attrs.target === '_blank' })
      newTabRow = doc.createElement('label')
      newTabRow.className = 'editor-bubble-check'
      newTabRow.append(newTab, 'Open in new tab')
    }

    const submit = () => {
      const href = cleanHref(url.input.value)
      if (!href) {
        error.textContent = 'Enter a web address (https://…), an email, a phone number (tel:…) or a #bookmark.'
        error.hidden = false
        url.input.setAttribute('aria-invalid', 'true')
        url.input.focus()
        return
      }
      const newText = text && (text.input.value !== original || range.from === range.to) ? text.input.value : null
      applyLink(type, range, newText, href, newTab?.checked ?? false)(view.state, view.dispatch)
      view.focus()
    }
    const insert = b.button(existing ? 'Update' : 'Insert', submit, { primary: true })
    const remove = existing && b.button('Remove link', () => (removeLink(type)(view.state, (tr) => view.dispatch(tr.setMeta(linkFormKey, false))), view.focus()), { className: 'editor-bubble-danger' })
    for (const input of [text?.input, url.input]) {
      input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') (e.preventDefault(), submit())
      })
    }

    const buttons = b.group('editor-bubble-buttons', remove, insert)
    const form = [title, text?.row, url.row, newTabRow, error, buttons].filter((x): x is HTMLElement => !!x)
    b.show(form, range.from, range.to, 'Link', 'dialog')
    url.input.focus()
  }

  destroy() {
    this.view.dom.removeEventListener('focus', this.refresh)
    this.view.dom.removeEventListener('blur', this.onBlur)
    this.bubble.destroy()
  }
}

function linkPlugin(type: MarkType, settings: LinkSettings) {
  return new Plugin<boolean>({
    key: linkFormKey,
    state: {
      init: () => false,
      // A meta opens/closes the form; moving the cursor or editing the text closes it.
      apply: (tr, open) => tr.getMeta(linkFormKey) ?? (open && !tr.docChanged && !tr.selectionSet),
    },
    props: {
      // While the form has the focus, the text being linked stays highlighted.
      decorations(state) {
        if (!linkFormKey.getState(state)) return null
        const { from, to } = targetRange(state, type)
        return from < to ? DecorationSet.create(state.doc, [Decoration.inline(from, to, { class: 'editor-link-target' })]) : null
      },
    },
    view: (view) => new LinkBubble(view, type, settings),
  })
}

/**
 * Links: `<a href>`, addresses checked by `cleanHref` (web, email, phone, #bookmark). "Open in new tab" adds
 * `target="_blank" rel="noopener noreferrer"`. Opt-in. Settings: `{ openInNewTab: 'ask' | 'always' | 'never' }`.
 */
export const link: Feature<LinkSettings> = {
  name: 'link',
  defaultOn: false,
  settings: (value) => {
    const mode = value === true ? 'ask' : ((value as { openInNewTab?: unknown })?.openInNewTab ?? 'ask')
    if (!['ask', 'always', 'never'].includes(mode as string)) throw new RangeError("link.openInNewTab must be 'ask', 'always' or 'never'")
    return { openInNewTab: mode as NewTabMode }
  },
  marks: ({ openInNewTab }) => ({
    link: {
      inclusive: false, // typing at the end of a link doesn't extend it
      formatting: false, // the format painter doesn't copy links
      attrs: {
        href: {
          validate: (value: unknown) => {
            if (typeof value !== 'string' || cleanHref(value) !== value) throw new RangeError(`Link address not allowed: ${value}`)
          },
        },
        target: {
          default: null,
          validate: (value: unknown) => {
            if (value !== null && value !== '_blank') throw new RangeError(`Invalid link target: ${value}`)
          },
        },
      },
      parseDOM: [
        {
          tag: 'a[href]',
          // An address that isn't allowed drops the link (the text stays).
          getAttrs: (dom: HTMLElement) => {
            const href = cleanHref(dom.getAttribute('href'))
            if (!href) return false
            const blank = openInNewTab === 'always' || (openInNewTab === 'ask' && dom.getAttribute('target') === '_blank')
            return { href, target: blank ? '_blank' : null }
          },
        },
      ],
      toDOM: (mark) => {
        const blank = openInNewTab === 'always' || (openInNewTab === 'ask' && mark.attrs.target === '_blank')
        return ['a', { href: mark.attrs.href, ...(blank && { target: '_blank', rel: 'noopener noreferrer' }) }, 0]
      },
    },
  }),
  keys: (schema) => ({ 'Mod-k': openLinkForm(schema.marks.link) }),
  plugins: (schema, settings) => [linkPlugin(schema.marks.link, settings)],
  toolbar: (schema) => ({
    link: {
      type: 'button',
      icon: icons.link,
      title: 'Link (Ctrl/Cmd+K)',
      run: openLinkForm(schema.marks.link),
      active: (state) => !!linkAt(state, schema.marks.link) || (!state.selection.empty && state.doc.rangeHasMark(state.selection.from, state.selection.to, schema.marks.link)),
    },
  }),
}
