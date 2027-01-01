import { chainCommands, toggleMark } from 'prosemirror-commands'
import { NodeRange, type Attrs, type Mark, type MarkType, type Node, type NodeType } from 'prosemirror-model'
import { NodeSelection, Plugin, Selection, TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { liftListItem, wrapInList } from 'prosemirror-schema-list'
import { findWrapping, liftTarget } from 'prosemirror-transform'
import type { ToolbarButton } from '../registry/feature.js'

// Small helpers shared by features.

/** Mac keyboards: Cmd is the shortcut key there (Ctrl elsewhere). */
export const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)

/** Is this text style on at the cursor (or anywhere in the selection)? */
/**
 * True while a feature shows something else in place of the text (source view). Such a feature gives its plugin spec
 * `hidesText(state)`. The toolbar then locks every control except `whileTextHidden` buttons, and find stays closed.
 */
export const textHidden = (state: EditorState): boolean => state.plugins.some((plugin) => plugin.spec.hidesText?.(state))

export function isMarkActive(state: EditorState, type: MarkType): boolean {
  const { from, to, empty, $from } = state.selection
  return empty ? !!type.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, type)
}

/** Is the block at the cursor of this type (and this heading level)? */
export function isBlock(state: EditorState, type: NodeType, level?: number): boolean {
  const block = state.selection.$from.parent
  return block.type === type && (level === undefined || block.attrs.level === level)
}

/** Runs `first`, then `second` on the result, as ONE change (so one Undo reverts both). */
export const andThen =
  (first: Command, second: Command): Command =>
  (state, dispatch) => {
    let tr: Transaction | undefined
    let tr2: Transaction | undefined
    if (!first(state, (t) => (tr = t)) || !tr) return false
    if (!second(state.apply(tr), (t) => (tr2 = t)) || !tr2) return false
    if (dispatch) {
      tr2.steps.forEach((step) => tr!.step(step))
      dispatch(tr.scrollIntoView())
    }
    return true
  }

/** Can this text style be applied at the cursor / to the selection? (Not inside text that excludes it, e.g. code.) */
export function markApplies(state: EditorState, type: MarkType): boolean {
  const { empty, $from, from, to } = state.selection
  if (empty) return $from.parent.inlineContent && $from.parent.type.allowsMarkType(type) && !$from.marks().some((m) => m.type !== type && m.type.excludes(type))
  // Some selected text must be able to take it (its block allows it, and no other style on it excludes it).
  let applies = false
  state.doc.nodesBetween(from, to, (node, _pos, parent) => {
    if (applies) return false
    if (node.isText && parent?.type.allowsMarkType(type) && !node.marks.some((m) => m.type !== type && m.type.excludes(type))) applies = true
  })
  return applies
}

/** The marks at the cursor, or on the first text of the selection. */
function marksAt(state: EditorState) {
  const { empty, $from, from, to } = state.selection
  if (empty) return state.storedMarks || $from.marks()
  let marks: readonly Mark[] | undefined
  state.doc.nodesBetween(from, to, (node) => {
    if (!marks && node.isText) marks = node.marks
    return !marks
  })
  return marks ?? []
}

/** The value of one attribute of a text style at the cursor, e.g. the font size; null when not set. */
export function markAttr(state: EditorState, type: MarkType, attr: string): unknown {
  return type.isInSet(marksAt(state))?.attrs[attr] ?? null
}

/** Sets a text style with these attributes (e.g. { size: 18 }) on the selection, replacing the old value. `null` removes it. */
export const setMark =
  (type: MarkType, attrs: Attrs | null): Command =>
  (state, dispatch) => {
    if (!markApplies(state, type)) return false
    if (dispatch) {
      const { empty, $from, ranges } = state.selection
      const tr = state.tr
      if (empty) {
        const marks = type.removeFromSet(state.storedMarks || $from.marks())
        tr.setStoredMarks(attrs ? type.create(attrs).addToSet(marks) : marks)
      } else {
        for (const { $from: start, $to: end } of ranges) {
          tr.removeMark(start.pos, end.pos, type)
          if (attrs) tr.addMark(start.pos, end.pos, type.create(attrs))
        }
        tr.scrollIntoView()
      }
      dispatch(tr)
    }
    return true
  }

/** The value of a block style (e.g. `align`) on the block at the cursor. */
export const blockAttr = (state: EditorState, attr: string): unknown => state.selection.$from.parent.attrs[attr] ?? null

/**
 * Changes every paragraph/heading in the selection that has this block style, with `change(oldValue)`.
 * Can run when at least one block would change.
 */
export const updateBlockAttr =
  (attr: string, change: (value: unknown) => unknown): Command =>
  (state, dispatch) => {
    const { from, to } = state.selection
    const tr = state.tr
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isTextblock || !(attr in node.attrs)) return
      const value = change(node.attrs[attr])
      if (value !== node.attrs[attr]) tr.setNodeAttribute(pos, attr, value)
    })
    if (!tr.docChanged) return false
    if (dispatch) dispatch(tr.scrollIntoView())
    return true
  }

/** Sets a block style (e.g. align = 'center') on the paragraphs/headings in the selection. */
export const setBlockAttr = (attr: string, value: unknown): Command => updateBlockAttr(attr, () => value)

/**
 * Like ProseMirror's setBlockType (paragraph ↔ heading), but keeps the block styles (alignment, line height,
 * indent), so turning a centered paragraph into a heading keeps it centered.
 */
export const setTextBlock =
  (type: NodeType, attrs: Attrs = {}): Command =>
  (state, dispatch) => {
    const { from, to } = state.selection
    let applicable = false
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (applicable) return false
      if (!node.isTextblock || node.hasMarkup(type, { ...node.attrs, ...attrs })) return
      const $pos = state.doc.resolve(pos)
      applicable = $pos.parent.canReplaceWith($pos.index(), $pos.index() + 1, type)
    })
    if (!applicable) return false
    if (dispatch) dispatch(state.tr.setBlockType(from, to, type, (old) => keepStyles(old, type, attrs)).scrollIntoView())
    return true
  }

/** The attrs for turning block `old` into `type`: its block styles (alignment, line height, indent…) plus `attrs`. */
export function keepStyles(old: Node, type: NodeType, attrs: Attrs = {}): Attrs {
  const kept: Record<string, unknown> = {}
  for (const name of (type.spec.styleAttrs as string[] | undefined) ?? []) if (name in old.attrs) kept[name] = old.attrs[name]
  return { ...kept, ...attrs }
}

/** The standard button for a text style (bold, italic…): toggles it, shows "on" inside styled text. */
export const markButton = (type: MarkType, icon: string, title: string): ToolbarButton => ({
  type: 'button',
  icon,
  title,
  // Disabled where the style can't apply (e.g. Bold inside code).
  run: (state, dispatch) => markApplies(state, type) && toggleMark(type)(state, dispatch),
  active: (state) => isMarkActive(state, type),
})

/**
 * The nearest list around the cursor: any node in the 'list' group (bullet, numbered, checklist).
 * `item` = its item type (list_item, checklist_item).
 */
export function findList(state: EditorState) {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.isInGroup('list')) return { node, pos: $from.before(depth), depth, item: node.type.contentMatch.defaultType! }
  }
}

/** Runs a list-item command (sink, lift…) with the item type of the list at the cursor. False outside lists. */
export const inList =
  (command: (item: NodeType) => Command): Command =>
  (state, dispatch) => {
    const list = findList(state)
    return !!list && command(list.item)(state, dispatch)
  }

/** Takes the line at the cursor one level out of its list. */
export const liftFromList: Command = inList((item) => liftListItem(item))

/**
 * A list button: makes a list of this type, leaves it (same type), or switches the list type.
 * A heading becomes a paragraph first (headings can't start a list item). Each case is one Undo step.
 */
export const toggleList =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const wrap = chainCommands(wrapInList(type), andThen(setTextBlock(type.schema.nodes.paragraph), wrapInList(type)))
    const list = findList(state)
    if (!list) return wrap(state, dispatch)
    if (list.node.type === type) return liftFromList(state, dispatch)
    if (list.item !== type.contentMatch.defaultType) return andThen(liftFromList, wrap)(state, dispatch) // e.g. bullet → checklist
    if (dispatch) dispatch(state.tr.setNodeMarkup(list.pos, type)) // bullet ↔ numbered: same items, switch the list
    return true
  }

/** The nearest node of `type` around the cursor (e.g. a quote or a callout), with its position. */
export function findAround(state: EditorState, type: NodeType) {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type === type) return { node: $from.node(depth), pos: $from.before(depth) }
}

/**
 * Wraps the selected blocks in one `type` box (quote, callout). Where that isn't allowed (e.g. a line of a list), the
 * next block out is wrapped (the whole list), so a button never stays disabled for no reason.
 */
export const wrapBlocks =
  (type: NodeType, attrs?: Attrs): Command =>
  (state, dispatch) => {
    const { $from, $to } = state.selection
    for (let depth = $from.blockRange($to)?.depth ?? -1; depth >= 0; depth--) {
      const range = new NodeRange($from, $to, depth)
      const wrapping = findWrapping(range, type, attrs)
      if (!wrapping) continue
      if (dispatch) dispatch(state.tr.wrap(range, wrapping).scrollIntoView())
      return true
    }
    return false
  }

/** Takes the selected blocks out of the `type` box around them. False when there is none. */
export const unwrapBlocks =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const { $from, $to } = state.selection
    const range = findAround(state, type) && $from.blockRange($to, (node) => node.type === type)
    const target = range && liftTarget(range)
    if (target == null) return false
    if (dispatch) dispatch(state.tr.lift(range!, target).scrollIntoView())
    return true
  }

/** Inserts text at the cursor (replacing the selection), keeping the current text styles. Only where text can go. */
export const insertText =
  (text: string): Command =>
  (state, dispatch) => {
    if (!state.selection.$from.parent.inlineContent) return false
    if (dispatch) dispatch(state.tr.insertText(text).scrollIntoView())
    return true
  }

/** Can a block of this type go at the cursor? Not inside code. */
export function canInsertBlock(state: EditorState, type: NodeType): boolean {
  const { $from } = state.selection
  if ($from.parent.type.spec.code) return false
  for (let depth = $from.depth; depth >= 0; depth--) {
    if ($from.node(depth).canReplaceWith($from.index(depth), $from.index(depth), type)) return true
  }
  return false
}

/**
 * Inserts a block node (a table, an image…) at the cursor, splitting the paragraph if needed, and adds an empty
 * paragraph after it when nothing follows, so there's somewhere to keep typing. Returns the transaction and the
 * node's position, or null where it can't go.
 */
export function insertBlockNode(state: EditorState, node: Node): { tr: Transaction; pos: number } | null {
  if (!canInsertBlock(state, node.type)) return null
  const tr = state.tr.replaceSelectionWith(node)
  let pos = -1
  tr.doc.descendants((child, p) => {
    if (child === node) pos = p
    return pos < 0
  })
  const after = pos + node.nodeSize
  if (!tr.doc.resolve(after).nodeAfter) tr.insert(after, state.schema.nodes.paragraph.create())
  return { tr, pos }
}

/**
 * The caret after a click. A quick second click below the text is a double click, which can put the caret between two
 * blocks (some browsers then type into a new line): it goes back to the end of the line before. And formatting picked
 * with nothing selected (Bold, then Italic, before typing) stays while the caret stays (a click back at the same place,
 * leaving the editor and coming back); moving the caret drops it, as before.
 */
export const steadyCaret = () =>
  new Plugin({
    appendTransaction: (trs, old, state) => {
      const { selection } = state
      const fixed =
        selection instanceof TextSelection && !(selection.$anchor.parent.inlineContent && selection.$head.parent.inlineContent)
          ? TextSelection.between(selection.$anchor, selection.$head, -1)
          : selection
      const keep = old.storedMarks && !state.storedMarks && fixed.eq(old.selection) && trs.every((tr) => !tr.docChanged && !tr.storedMarksSet)
      if (fixed === selection && !keep) return null
      const tr = fixed === selection ? state.tr : state.tr.setSelection(fixed)
      return keep ? tr.setStoredMarks(old.storedMarks) : tr
    },
  })

/**
 * Somewhere to type after the last block. When the document ends with a block you can't type after (an image, a
 * video, a table, a line: atoms and isolating nodes), a click below it, or ↓ / → at its end, adds an empty paragraph
 * there and puts the cursor in it. Knows no feature: it only looks at the node's spec.
 */
export function trailingLine(): Plugin {
  const needsLine = (state: EditorState) => {
    const last = state.doc.lastChild
    return !!last && !last.isTextblock && (last.isAtom || !!last.type.spec.isolating)
  }
  const addLine = (view: EditorView) => {
    const end = view.state.doc.content.size
    const tr = view.state.tr.insert(end, view.state.schema.nodes.paragraph.create())
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView())
    view.focus()
  }
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        if ((event.key !== 'ArrowDown' && event.key !== 'ArrowRight') || event.shiftKey || !needsLine(view.state)) return false
        const { selection } = view.state
        const node = selection instanceof NodeSelection
        if (!node && !(selection.empty && view.endOfTextblock(event.key === 'ArrowDown' ? 'down' : 'right'))) return false
        const after = node ? selection.to : selection.$to.after() // after the selected node / the cursor's paragraph
        if (Selection.findFrom(view.state.doc.resolve(after), 1, true)) return false // there's text further on
        addLine(view)
        return true
      },
      handleDOMEvents: {
        mousedown(view, event) {
          const last = view.dom.lastElementChild
          if (!view.editable || event.target !== view.dom || !last || !needsLine(view.state) || event.clientY <= last.getBoundingClientRect().bottom) return false
          event.preventDefault()
          addLine(view)
          return true
        },
      },
    },
  })
}

// Intl.Segmenter (all modern browsers) counts words and characters right in every language (Chinese, emoji, accents…).
type Segments = Iterable<{ isWordLike?: boolean }>
type SegmenterClass = new (locale?: string, options?: { granularity: 'word' | 'grapheme' }) => { segment(text: string): Segments }
const Segmenter = (Intl as unknown as { Segmenter?: SegmenterClass }).Segmenter
const wordSegmenter = Segmenter && new Segmenter(undefined, { granularity: 'word' })
const charSegmenter = Segmenter && new Segmenter(undefined, { granularity: 'grapheme' })

type Stats = { words: number; characters: number }

function countText(text: string): Stats {
  const flat = text.replace(/\n/g, '')
  if (!wordSegmenter || !charSegmenter) return { words: text.split(/\s+/).filter(Boolean).length, characters: [...flat].length }
  let words = 0
  for (const part of wordSegmenter.segment(text)) if (part.isWordLike) words++
  let characters = 0
  for (const _ of charSegmenter.segment(flat)) characters++
  return { words, characters }
}

// Counts per node, kept while the node lives: an edit makes new nodes only along the changed path, so a key press in a
// long document recounts one paragraph, not every word (limit and word count count on every change).
const counted = new WeakMap<Node, Stats>()

/** Words and characters (spaces included, line breaks between blocks not) in the document. */
export function textStats(node: Node): Stats {
  let stats = counted.get(node)
  if (stats) return stats
  if (node.isTextblock) stats = countText(node.textBetween(0, node.content.size, '\n'))
  else if (node.isLeaf) stats = countText(node.type.spec.leafText?.(node) ?? '')
  else {
    stats = { words: 0, characters: 0 }
    node.forEach((child) => {
      const s = textStats(child)
      stats!.words += s.words
      stats!.characters += s.characters
    })
  }
  counted.set(node, stats)
  return stats
}

const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i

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

/** '#ABC', '#aabbcc' or 'rgb(170, 187, 204)' → '#aabbcc'. Anything else (names, transparent, url(...)) → null. */
export function toHex(value: string): string | null {
  const v = value.trim().toLowerCase()
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v)
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0*)?\s*)?\)$/.exec(v)
  if (rgb && rgb.slice(1).every((n) => Number(n) <= 255)) return '#' + rgb.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')
  return null
}

/**
 * The one check for image addresses: `https:` / `http:` with a host, a same-site path (`/uploads/a.png`, what upload
 * adapters often give back), or an embedded PNG / JPEG / GIF / WebP (`data:image/...;base64`). Anything else: null.
 */
export function cleanSrc(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const src = raw.trim()
  if (DATA_IMAGE.test(src)) return src
  if (!src || src.length > 2048 || /[\s<>"\\\u0000-\u001f]/.test(src)) return null
  if (/^\/(?!\/)/.test(src)) return src
  try {
    const url = new URL(src)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.host ? src : null
  } catch {
    return null
  }
}

/** A part of the footer under the text (word count, limit counter): one footer for all, removed with its last part. */
export function footerPart(view: EditorView, className: string): { el: HTMLElement; remove(): void } {
  const root = view.dom.parentElement!
  const doc = view.dom.ownerDocument
  let footer = root.querySelector<HTMLElement>(':scope > .editor-footer')
  if (!footer) {
    footer = doc.createElement('div')
    footer.className = 'editor-footer'
    root.append(footer)
  }
  const el = footer.appendChild(doc.createElement('span'))
  el.className = className
  return {
    el,
    remove() {
      el.remove()
      if (!footer.childElementCount) footer.remove()
    },
  }
}

let plainPaste = false
/** True while a plain-text paste is applied: features add nothing of their own (auto-link checks it). */
export const pastingPlain = () => plainPaste

/**
 * Paste as plain text: Ctrl/Cmd+Shift+V (Safari: Cmd+Option+Shift+V), or every paste when `always`. Only the text
 * comes in: each line a paragraph, in the style where it lands; no links, pictures, files or formatting. In a code
 * block the text goes in as it is.
 */
export function plainTextPaste(always: boolean): Plugin {
  let shortcut = false // Ctrl/Cmd+Shift+V is down: the paste event that follows doesn't say which keys started it
  return new Plugin({
    props: {
      handleDOMEvents: {
        keydown(_view, event) {
          shortcut = event.shiftKey && (event.ctrlKey || event.metaKey) && (event.code === 'KeyV' || event.key.toLowerCase() === 'v')
          return false
        },
        mousedown() {
          shortcut = false // Safari fires no paste for Cmd+Shift+V: a later menu paste is a normal one
          return false
        },
        paste(view, event) {
          const plain = always || shortcut
          shortcut = false
          if (!plain || !view.editable || !event.clipboardData) return false
          event.preventDefault()
          const text = event.clipboardData.getData('text/plain')
          plainPaste = true
          try {
            // An event without clipboard data: handlePaste hooks (picture / file upload, link over a selection) find nothing
            if (text) view.pasteText(text, new Event('paste') as ClipboardEvent)
          } finally {
            plainPaste = false
          }
          return true
        },
      },
    },
  })
}
