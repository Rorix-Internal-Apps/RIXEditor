import { describe, it, expect } from 'vitest'
import { EditorState, TextSelection, type Plugin } from 'prosemirror-state'
import { contentToHTML, createEditor, schema } from '../index.js'
import { autoLink } from './autoLink.js'
import { removeLink } from './link.js'
import { v } from '../testing.js'

const plugin = autoLink.plugins!(schema, true)[0] as Plugin
const html = (state: EditorState) => contentToHTML(v(state.doc.toJSON()))
/** A state with one paragraph of `text`, the cursor at its end, and the auto-link plugin. */
function typedState(text: string, block = 'paragraph') {
  const doc = schema.node('doc', null, [schema.node(block, null, text ? [schema.text(text)] : [])])
  return EditorState.create({ schema, doc, plugins: [plugin], selection: TextSelection.atEnd(doc) })
}
const type = (state: EditorState, text: string) => state.apply(state.tr.insertText(text))

describe('auto-link (opt-in)', () => {
  it('a space after a web or email address links it (trailing punctuation left out)', () => {
    expect(html(type(typedState('see https://x.io/docs'), ' '))).toBe('<p>see <a href="https://x.io/docs">https://x.io/docs</a> </p>')
    expect(html(type(typedState('www.x.io.'), ' '))).toBe('<p><a href="https://www.x.io">www.x.io</a>. </p>')
    expect(html(type(typedState('mail a@b.co'), ' '))).toBe('<p>mail <a href="mailto:a@b.co">a@b.co</a> </p>')
  })

  it('does nothing while the address is still being typed, for plain words, or in code', () => {
    expect(html(type(typedState('https://x.i'), 'o'))).toBe('<p>https://x.io</p>')
    expect(html(type(typedState('hello'), ' '))).toBe('<p>hello </p>')
    const code = typedState('https://x.io', 'code_block')
    expect(html(type(code, ' '))).toBe('<pre><code>https://x.io </code></pre>')
  })

  it('Enter after an address links it', () => {
    const state = typedState('go to https://x.io')
    const split = state.apply(state.tr.split(state.selection.from))
    expect(html(split)).toBe('<p>go to <a href="https://x.io">https://x.io</a></p><p></p>')
  })

  it('a line break (Shift+Enter) after an address links it; a pasted address stops at a line break', () => {
    const state = typedState('see https://x.io')
    const broken = state.apply(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()))
    expect(html(broken)).toBe('<p>see <a href="https://x.io">https://x.io</a><br></p>')
    const empty = typedState('')
    const brk = schema.nodes.hard_break.create()
    const pasted = empty.apply(empty.tr.replaceSelectionWith(schema.node('paragraph', null, [schema.text('https://y.io'), brk, schema.text('next')])).setMeta('uiEvent', 'paste'))
    expect(html(pasted)).toBe('<p><a href="https://y.io">https://y.io</a><br>next</p>')
  })

  it('pasted text has its addresses linked', () => {
    const state = typedState('')
    const pasted = state.apply(state.tr.insertText('docs: https://x.io and www.y.io').setMeta('uiEvent', 'paste'))
    expect(html(pasted)).toBe('<p>docs: <a href="https://x.io">https://x.io</a> and <a href="https://www.y.io">www.y.io</a></p>')
  })

  it('an address pasted right before a word links only the pasted part', () => {
    const state = typedState('Meeting')
    const start = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1)))
    const pasted = start.apply(start.tr.insertText('https://x.io/a.').setMeta('uiEvent', 'paste'))
    expect(html(pasted)).toBe('<p><a href="https://x.io/a">https://x.io/a</a>.Meeting</p>')
  })

  it('removing a link is not undone by auto-link', () => {
    const linked = type(typedState('https://x.io'), ' ')
    const cursorInLink = linked.apply(linked.tr.setSelection(TextSelection.create(linked.doc, 3)))
    let after = cursorInLink
    removeLink(schema.marks.link)(cursorInLink, (tr) => (after = cursorInLink.apply(tr)))
    expect(html(after)).toBe('<p>https://x.io </p>')
  })

  it('pasting an address over selected text links the text', () => {
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('the docs')])])
    let state = EditorState.create({ schema, doc, plugins: [plugin], selection: TextSelection.create(doc, 5, 9) })
    const view = { state, dispatch: (tr: import('prosemirror-state').Transaction) => (state = state.apply(tr)) }
    const event = { clipboardData: { getData: () => 'https://x.io/docs' } } as unknown as ClipboardEvent
    expect(plugin.props.handlePaste!.call(plugin, view as never, event, null as never)).toBe(true)
    expect(html(state)).toBe('<p>the <a href="https://x.io/docs">docs</a></p>')
  })

  it('needs link: without it, auto-link adds nothing', () => {
    expect(() => createEditor(document.createElement('div'), { features: { autoLink: true } })).not.toThrow()
  })
})
