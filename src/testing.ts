// Small helpers for tests (not part of the package: excluded in tsconfig).
import type { Content, DocJSON, Editor } from './index.js'
import { EditorState, TextSelection } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { keymap } from 'prosemirror-keymap'
import { createSchema } from './engine/schema.js'
import { resolveFeatures, type Features } from './config.js'
import { featureList } from './registry/featureList.js'
import { contentToDoc, docToHTML } from './content.js'
import { toolbarControls } from './engine/toolbar.js'
import type { Feature } from './registry/feature.js'

// jsdom has no layout: give ranges empty boxes so ProseMirror can "scroll to the cursor" in editors on the page.
if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
}
// …and no hit testing: a click in the text finds no position (ProseMirror then does nothing special).
if (typeof document !== 'undefined' && !document.elementFromPoint) document.elementFromPoint = () => null

/** Wrap a document in our saved format. */
export const v = (doc: DocJSON): Content => ({ version: 1, doc })

/**
 * Saved JSON this editor can't hold as it is (a feature off, a value not allowed): it opens anyway (no error), without
 * what doesn't fit. True when it loaded and came back changed.
 */
export function opensWithout(editor: Pick<Editor, 'setContent' | 'getContent'>, content: Content): boolean {
  editor.setContent(content)
  return JSON.stringify(editor.getContent()) !== JSON.stringify(content)
}

/** A document with one paragraph of text, optionally with marks: para('a', 'bold'). */
export const para = (text: string, ...marks: string[]): Content =>
  v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text, ...(marks.length && { marks: marks.map((type) => ({ type })) }) }] }] })

/** Press a key in the editor's writing area. */
export const key = (el: HTMLElement, init: KeyboardEventInit) =>
  el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))

/** Ctrl + a key, e.g. ctrl(el, 'b'). With shift: ctrl(el, 'x', true). */
export const ctrl = (el: HTMLElement, k: string, shiftKey = false) => key(el, { key: k, ctrlKey: true, shiftKey })

/** The aria-labels of the toolbar's buttons and dropdowns, in order. */
/** A control's name without the value a text dropdown shows ("Heading: Paragraph" → "Heading"). */
const nameOf = (b: Element) => (b.classList.contains('editor-dropdown-toggle') ? b.getAttribute('aria-label')?.replace(/: .*$/, '') : b.getAttribute('aria-label'))

export const labels = (el: HTMLElement) =>
  [...el.querySelectorAll('.editor-toolbar .editor-button, .editor-toolbar .editor-dropdown-toggle')].map(nameOf)

/** Select all text in the editor (Ctrl+A). */
export const selectAll = (el: HTMLElement) => key(el, { key: 'a', ctrlKey: true })

/** The option buttons of a toolbar dropdown, found by the dropdown's aria-label ('Font size'). */
export const dropdownOptions = (el: HTMLElement, title: string) => {
  const toggle = toolbarButton(el, title)
  return [...toggle.parentElement!.querySelectorAll<HTMLButtonElement>('.editor-option')]
}

/** Click a dropdown option by its label (or, for colour swatches, its aria-label). */
export const pick = (el: HTMLElement, title: string, label: string) => {
  const option = dropdownOptions(el, title).find((o) => o.textContent === label || o.getAttribute('aria-label') === label)
  if (!option) throw new Error(`No option "${label}" in "${title}"`)
  option.click()
}

/** A toolbar button by its exact aria-label (a text dropdown by its name alone: 'Heading', not 'Heading: Paragraph'). */
export const toolbarButton = (el: HTMLElement, label: string) =>
  [...el.querySelectorAll('button')].find((b) => nameOf(b) === label) as HTMLButtonElement

/** Selects the first `text` in the editor like a user would (DOM selection), then lets ProseMirror read it. */
export function selectText(el: HTMLElement, text: string) {
  const pm = el.querySelector<HTMLElement>('.ProseMirror')!
  pm.focus()
  const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent!.indexOf(text)
    if (at < 0) continue
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + text.length)
    const selection = document.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    return
  }
  throw new Error(`text not found: ${text}`)
}

/**
 * A bare view with only these features' plugins and keys (for typing tests: input rules), the cursor at the end of
 * `html`. The schema has every feature, or only `features` when given.
 */
export function typingView(html: string, plugged: Feature<any>[], features?: Features) {
  // An editor's settings (`true` for each), not the read-everything ones contentToHTML uses
  const active = resolveFeatures(features ?? Object.fromEntries(featureList.map((f) => [f.name, true])), featureList)
  const schema = createSchema(active)
  const doc = contentToDoc(html, schema)
  const controls = toolbarControls(schema, active)
  const settings = (f: Feature<any>) => active.find((a) => a.feature === f)?.settings ?? true
  const plugins = plugged.flatMap((f) => [...(f.plugins?.(schema, settings(f), controls) ?? []), keymap(f.keys?.(schema, settings(f)) ?? {})])
  return new EditorView(document.createElement('div'), { state: EditorState.create({ doc, plugins, selection: TextSelection.atEnd(doc) }) })
}

/** Types like a user: each character goes through the input rules first. */
export function type(view: EditorView, text: string) {
  for (const ch of text) {
    const { from, to } = view.state.selection
    const insert = () => view.state.tr.insertText(ch, from, to)
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, insert))) view.dispatch(insert())
  }
  return view
}

/** Presses a key in a bare view (its keymaps). */
export const press = (view: EditorView, key: string) => view.someProp('handleKeyDown', (f) => f(view, new KeyboardEvent('keydown', { key })))

/** A bare view's document as HTML. */
export const viewHTML = (view: EditorView) => docToHTML(view.state.doc)
