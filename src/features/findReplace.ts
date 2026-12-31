import type { Node } from 'prosemirror-model'
import { Plugin, PluginKey, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { textHidden } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature, Shortcut } from '../registry/feature.js'

interface Match {
  from: number
  to: number
}

interface FindState {
  open: boolean
  query: string
  caseSensitive: boolean
  wholeWord: boolean
  matches: Match[]
  /** Index of the current match. */
  current: number
  /** Goes up each time the panel is asked to open, so the view knows to focus the Find box. */
  focus: number
}

/** What a transaction can ask for (as a meta). `after`: make the first match from this position the current one. */
type FindMeta = Partial<Pick<FindState, 'open' | 'query' | 'caseSensitive' | 'wholeWord' | 'current'>> & { after?: number }

const key = new PluginKey<FindState>('findReplace')
const MAX_MATCHES = 1000 // enough to show; keeps very long documents fast

/** Every match of the search in the document's text blocks (a match can cross bold/italic but not blocks). */
export function findMatches(doc: Node, query: string, caseSensitive: boolean, wholeWord: boolean): Match[] {
  if (!query) return []
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const source = wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped
  const pattern = new RegExp(source, caseSensitive ? 'gu' : 'giu')
  const matches: Match[] = []
  doc.descendants((node, pos) => {
    if (matches.length >= MAX_MATCHES) return false
    if (!node.isTextblock) return true
    // One character per position: text as is, anything else inline (e.g. a bookmark) as a placeholder.
    let text = ''
    node.forEach((child) => (text += child.isText ? child.text : '￼'.repeat(child.nodeSize)))
    for (const found of text.matchAll(pattern)) {
      if (!found[0]) continue
      const from = pos + 1 + found.index!
      matches.push({ from, to: from + found[0].length })
    }
    return false
  })
  return matches.slice(0, MAX_MATCHES)
}

const firstFrom = (matches: Match[], pos: number) => Math.max(0, matches.findIndex((m) => m.from >= pos))

const search = (state: EditorState) => key.getState(state)!

/** Ctrl/Cmd+F: opens the panel (with the selected text, if it's short and on one line) and focuses Find. */
const openFind: Command = (state, dispatch) => {
  if (textHidden(state)) return false // e.g. source view: the browser's own find works there
  if (dispatch) {
    const { from, to, empty } = state.selection
    const selected = empty ? '' : state.doc.textBetween(from, to, '\n')
    const meta: FindMeta = { open: true }
    if (selected && selected.length <= 100 && !selected.includes('\n')) meta.query = selected
    dispatch(state.tr.setMeta(key, meta))
  }
  return true
}

const closeFind: Command = (state, dispatch) => {
  if (!search(state).open) return false
  if (dispatch) dispatch(state.tr.setMeta(key, { open: false }))
  return true
}

/** The toolbar button: opens the panel, or closes it when it's open. */
const toggleFind: Command = (state, dispatch) => (search(state).open ? closeFind(state, dispatch) : openFind(state, dispatch))

/** Next (1) or previous (-1) match: selects it and scrolls to it. */
const move =
  (direction: 1 | -1): Command =>
  (state, dispatch) => {
    const { open, matches, current } = search(state)
    if (!open || !matches.length) return false
    if (dispatch) {
      const index = (current + direction + matches.length) % matches.length
      const { from, to } = matches[index]
      dispatch(state.tr.setMeta(key, { current: index }).setSelection(TextSelection.create(state.doc, from, to)).scrollIntoView())
    }
    return true
  }

/** Replaces the current match; the next one becomes current. */
const replaceOne =
  (text: string): Command =>
  (state, dispatch) => {
    const { open, matches, current } = search(state)
    if (!open || !matches.length) return false
    if (dispatch) {
      const { from, to } = matches[current]
      const tr = state.tr.insertText(text, from, to)
      const after = from + text.length
      dispatch(tr.setMeta(key, { after }).setSelection(TextSelection.create(tr.doc, after)).scrollIntoView())
    }
    return true
  }

/** Replaces every match, in one step (one Undo). */
const replaceAll =
  (text: string): Command =>
  (state, dispatch) => {
    const { open, matches } = search(state)
    if (!open || !matches.length) return false
    if (dispatch) {
      const tr = state.tr
      for (const { from, to } of [...matches].reverse()) tr.insertText(text, from, to)
      dispatch(tr.scrollIntoView())
    }
    return true
  }

function plainButton(doc: Document, label: string, html: string, onClick: () => void) {
  const button = doc.createElement('button')
  button.type = 'button'
  button.innerHTML = html // our own icons or the label, never user text
  button.title = label
  button.setAttribute('aria-label', label)
  button.addEventListener('click', onClick)
  return button
}

/** The Find and replace panel between the toolbar and the text. */
function panelView(view: EditorView) {
  const doc = view.dom.ownerDocument
  const run = (command: Command) => command(view.state, view.dispatch, view)
  const set = (meta: FindMeta) => view.dispatch(view.state.tr.setMeta(key, meta))

  const panel = doc.createElement('div')
  panel.className = 'editor-find'
  panel.setAttribute('role', 'search')
  panel.setAttribute('aria-label', 'Find and replace')
  panel.hidden = true

  const input = (label: string, placeholder: string) => {
    const field = doc.createElement('input')
    field.type = 'text'
    field.placeholder = placeholder
    field.setAttribute('aria-label', label)
    field.spellcheck = false
    return field
  }
  const check = (label: string, onChange: (on: boolean) => void) => {
    const wrap = doc.createElement('label')
    wrap.className = 'editor-find-option'
    const box = doc.createElement('input')
    box.type = 'checkbox'
    box.addEventListener('change', () => onChange(box.checked))
    wrap.append(box, ` ${label}`)
    return { wrap, box }
  }
  const close = () => {
    run(closeFind)
    view.focus()
  }

  const find = input('Find', 'Find')
  const count = doc.createElement('span')
  count.className = 'editor-find-count'
  count.setAttribute('aria-live', 'polite')
  const previous = plainButton(doc, 'Previous match (Shift+Enter)', icons.chevronUp, () => run(move(-1)))
  const next = plainButton(doc, 'Next match (Enter)', icons.chevronDown, () => run(move(1)))
  const matchCase = check('Match case', (caseSensitive) => set({ caseSensitive, after: view.state.selection.from }))
  const wholeWord = check('Whole words', (wholeWord) => set({ wholeWord, after: view.state.selection.from }))
  const closeButton = plainButton(doc, 'Close (Escape)', icons.close, close)
  closeButton.classList.add('editor-find-close')

  const replacement = input('Replace with', 'Replace with')
  const replace = plainButton(doc, 'Replace', 'Replace', () => run(replaceOne(replacement.value)))
  const replaceEvery = plainButton(doc, 'Replace all', 'Replace all', () => run(replaceAll(replacement.value)))

  const row = (...parts: HTMLElement[]) => {
    const line = doc.createElement('div')
    line.className = 'editor-find-row'
    line.append(...parts)
    return line
  }
  const rows = doc.createElement('div')
  rows.className = 'editor-find-rows'
  const options = doc.createElement('span')
  options.className = 'editor-find-options' // the two options wrap together
  options.append(matchCase.wrap, wholeWord.wrap)
  const findBox = doc.createElement('span')
  findBox.className = 'editor-find-field' // the count sits inside the Find box, on the right
  findBox.append(find, count)
  rows.append(row(findBox, previous, next, options), row(replacement, replace, replaceEvery))
  panel.append(rows, closeButton) // the close button stays top-right however the rows wrap

  find.addEventListener('input', () => set({ query: find.value, after: view.state.selection.from }))
  find.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (e.preventDefault(), run(move(e.shiftKey ? -1 : 1)))
  })
  replacement.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (e.preventDefault(), run(replaceOne(replacement.value)))
  })
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') (e.preventDefault(), close())
  })

  let focused = 0
  const update = () => {
    const s = search(view.state)
    panel.hidden = !s.open
    if (!s.open) return
    if (!panel.isConnected) view.dom.before(panel) // after the toolbar, which is in place by now
    if (find.value !== s.query && doc.activeElement !== find) find.value = s.query
    matchCase.box.checked = s.caseSensitive
    wholeWord.box.checked = s.wholeWord
    const n = s.matches.length
    count.textContent = !s.query ? '' : n ? `${s.current + 1} of ${n}${n >= MAX_MATCHES ? '+' : ''}` : 'No results'
    previous.disabled = next.disabled = !n
    replace.disabled = replaceEvery.disabled = !n || !view.editable
    replacement.disabled = !view.editable // read-only: find only
    if (s.focus !== focused) {
      focused = s.focus
      find.focus()
      find.select()
    }
  }
  update()
  return { update, destroy: () => panel.remove() }
}

/**
 * Find and replace: Ctrl/Cmd+F or the toolbar button opens a panel under the toolbar. Matches are highlighted as you
 * type; Enter / Shift+Enter go to the next / previous one. Match case, Whole words. Replace, Replace all (one Undo).
 * In read-only mode it finds but doesn't replace. Opt-in.
 */
export const findReplace: Feature = {
  name: 'findReplace',
  defaultOn: false,
  keys: () => ({ 'Mod-f': openFind, Escape: closeFind }),
  plugins: () => [
    new Plugin<FindState>({
      key,
      shortcuts: [['Editing', 'Next / previous match (in Find)', 'Enter / Shift+Enter']] satisfies Shortcut[],
      state: {
        init: () => ({ open: false, query: '', caseSensitive: false, wholeWord: false, matches: [], current: 0, focus: 0 }),
        apply(tr, s) {
          const meta = tr.getMeta(key) as FindMeta | undefined
          if (!meta && !tr.docChanged) return s
          const { after, ...changes } = meta ?? {}
          const next: FindState = { ...s, ...changes, focus: meta?.open ? s.focus + 1 : s.focus }
          if (!next.open) return { ...next, matches: [], current: 0 }
          const matches = findMatches(tr.doc, next.query, next.caseSensitive, next.wholeWord)
          let current = after !== undefined ? firstFrom(matches, after) : meta?.open && !s.open ? firstFrom(matches, tr.selection.from) : next.current
          if (current >= matches.length) current = 0
          return { ...next, matches, current }
        },
      },
      // The text was hidden (source view): close the panel.
      appendTransaction: (_trs, _old, state) => (search(state).open && textHidden(state) ? state.tr.setMeta(key, { open: false }) : null),
      props: {
        handleDOMEvents: {
          // Read-only: shortcuts don't run, so Ctrl/Cmd+F and Escape are handled here.
          keydown(view, event) {
            if (view.editable) return false
            const command = event.key === 'Escape' ? closeFind : (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' ? openFind : null
            if (!command || !command(view.state, view.dispatch)) return false
            event.preventDefault()
            return true
          },
        },
        decorations(state) {
          const { open, matches, current } = search(state)
          if (!open || !matches.length) return null
          return DecorationSet.create(
            state.doc,
            matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? 'editor-find-match editor-find-current' : 'editor-find-match' })),
          )
        },
      },
      view: panelView,
    }),
  ],
  toolbar: () => ({
    findReplace: { type: 'button', icon: icons.search, title: 'Find and replace (Ctrl/Cmd+F)', run: toggleFind, active: (state) => search(state).open, readOnly: true },
  }),
}
