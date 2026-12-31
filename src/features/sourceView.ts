import type { Schema } from 'prosemirror-model'
import { Plugin, PluginKey, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { contentToDoc, docToDOM } from '../content.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

const key = new PluginKey<boolean>('sourceView')

/** The source box of each editor (so the toggle command can read what was typed). */
const boxes = new WeakMap<EditorView, HTMLTextAreaElement>()

/**
 * Puts edited HTML into the document: cleaned exactly like `setContent(html)` (inert DOMParser, then the schema keeps
 * only what it knows). Nothing changes when the result is the same document.
 */
function applySource(tr: Transaction, html: string, schema: Schema): Transaction {
  const doc = contentToDoc(html, schema)
  if (!doc.eq(tr.doc)) tr.replaceWith(0, tr.doc.content.size, doc.content)
  return tr
}

/** Source on: the HTML in a text box. Source off: what was typed goes into the document (one Undo step). */
const toggleSource: Command = (state, dispatch, view) => {
  if (!dispatch) return true
  const on = key.getState(state)
  const tr = state.tr.setMeta(key, !on)
  const box = view && boxes.get(view)
  if (on && box && !box.readOnly) applySource(tr, box.value, state.schema)
  dispatch(tr)
  return true
}

// Readable HTML: one block per line, nested blocks indented. Inline content stays on its block's line.
const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'COLGROUP', 'COL', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'FIGURE', 'FIGCAPTION', 'HR', 'DIV', 'LABEL'])
const VOID = new Set(['COL', 'HR', 'IMG', 'INPUT', 'BR'])
const attr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

function formatHTML(parent: Element, depth = 0): string[] {
  const pad = '  '.repeat(depth)
  const lines: string[] = []
  for (const child of parent.childNodes) {
    if (child.nodeType === 3) {
      const text = child.textContent!.trim()
      if (text) lines.push(pad + text.replace(/&/g, '&amp;').replace(/</g, '&lt;'))
      continue
    }
    if (!(child instanceof Element)) continue
    // Expanded when it holds several blocks or a block with blocks inside (<li><p>a</p></li> stays on one line).
    const blocks = child.tagName === 'PRE' ? [] : [...child.children].filter((c) => BLOCKS.has(c.tagName))
    const nested = blocks.length > 1 || blocks.some((b) => [...b.children].some((c) => BLOCKS.has(c.tagName)))
    if (!BLOCKS.has(child.tagName) || !nested) {
      lines.push(pad + child.outerHTML)
      continue
    }
    const tag = child.tagName.toLowerCase()
    lines.push(`${pad}<${tag}${[...child.attributes].map((a) => ` ${a.name}="${attr(a.value)}"`).join('')}>`)
    lines.push(...formatHTML(child, depth + 1))
    if (!VOID.has(child.tagName)) lines.push(`${pad}</${tag}>`)
  }
  return lines
}

/** The source box, in place of the text while source view is on. */
function sourceBox(view: EditorView) {
  const doc = view.dom.ownerDocument
  const box = doc.createElement('textarea')
  box.className = 'editor-source-text'
  box.setAttribute('aria-label', 'HTML source')
  box.spellcheck = false
  box.hidden = true
  view.dom.after(box)
  boxes.set(view, box)
  const root = view.dom.parentElement!

  // While typing: the document follows (so getContent / onChange stay current), a moment after typing stops.
  let timer: ReturnType<typeof setTimeout> | undefined
  box.addEventListener('input', () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (!view.isDestroyed && key.getState(view.state)) view.dispatch(applySource(view.state.tr, box.value, view.state.schema))
    }, 400)
    grow()
  })
  const grow = () => {
    box.style.height = 'auto'
    box.style.height = `${Math.max(box.scrollHeight + 2, minHeight)}px`
  }

  let shown = false
  let minHeight = 0
  const update = () => {
    const on = !!key.getState(view.state)
    box.readOnly = view.props.editable?.(view.state) === false // the app's read-only mode: look, don't change
    if (on === shown) return
    shown = on
    clearTimeout(timer)
    if (on) {
      minHeight = view.dom.offsetHeight // keeps the box the same height as the text was
      box.value = formatHTML(docToDOM(view.state.doc)).join('\n')
    }
    root.classList.toggle('editor-source', on)
    box.hidden = !on
    if (on) {
      grow()
      box.focus()
    } else view.focus()
  }
  update()
  return {
    update,
    destroy() {
      clearTimeout(timer)
      root.classList.remove('editor-source')
      box.remove()
    },
  }
}

/**
 * Source view: the toolbar button swaps the text for its HTML in a plain text box. Edit it; switching back cleans
 * the HTML through the schema (same as `setContent(html)`: scripts, unknown tags and unsafe links are dropped) and
 * puts it in the document as one Undo step. Other editing buttons are off meanwhile. Opt-in.
 */
export const sourceView: Feature = {
  name: 'sourceView',
  defaultOn: false,
  plugins: () => [
    new Plugin<boolean>({
      key,
      state: {
        init: () => false,
        apply: (tr, on) => tr.getMeta(key) ?? on,
      },
      // The text (hidden) can't be edited while the source is shown: toolbar buttons, shortcuts and popups stop.
      props: { editable: (state) => !key.getState(state) },
      // The toolbar locks everything but Source and Fullscreen; find closes and leaves Ctrl/Cmd+F to the browser.
      hidesText: (state: EditorState) => !!key.getState(state),
      view: sourceBox,
    }),
  ],
  toolbar: () => ({
    sourceView: { type: 'button', icon: icons.source, title: 'Source (edit HTML)', run: toggleSource, active: (state) => !!key.getState(state), readOnly: true, whileTextHidden: true },
  }),
}
