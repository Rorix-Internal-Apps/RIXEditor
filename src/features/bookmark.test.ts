import { describe, it, expect } from 'vitest'
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state'
import { createEditor, contentToHTML, schema, type Content } from '../index.js'
import { bookmarkNames, removeBookmark, setBookmark } from './bookmark.js'
import { v } from '../testing.js'

const marked = (id: unknown): Content => v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'bookmark', attrs: { id } }] }] })
const html = (state: EditorState) => contentToHTML(v(state.doc.toJSON()))

describe('bookmark (opt-in)', () => {
  it('is off by default: empty anchors are dropped, bookmark JSON is rejected', () => {
    const editor = createEditor(document.createElement('div'), { content: '<p>a<a id="intro"></a></p>' })
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(() => editor.setContent(marked('intro'))).toThrow()
  })

  it('loads <a id> and <a name> from HTML as bookmarks; bad names and anchors around text are not', () => {
    const editor = createEditor(document.createElement('div'), { features: { bookmark: true } })
    editor.setContent('<p>a<a id="intro" onclick="x()"></a><a name="old"></a><a id="1bad"></a><a name="toc">Title</a></p>')
    expect(editor.getHTML()).toBe('<p>a<a id="intro"></a><a id="old"></a>Title</p>')
    expect(() => editor.setContent(marked('has space'))).toThrow(/bookmark name/)
    expect(contentToHTML(marked('intro'))).toBe('<p>a<a id="intro"></a></p>')
  })

  it('shows as a small flag in the editor, with its name as tooltip', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { bookmark: true }, content: marked('intro') })
    const flag = el.querySelector('.ProseMirror .editor-bookmark')!
    expect(flag.getAttribute('title')).toBe('Bookmark: intro')
    expect(flag.querySelector('svg')).not.toBeNull()
  })

  it('setBookmark adds one at the cursor or renames the selected one; names must be valid and unique; removeBookmark', () => {
    const type = schema.nodes.bookmark
    const doc = schema.nodeFromJSON(marked('intro').doc)
    let state = EditorState.create({ schema, doc, selection: TextSelection.create(doc, 1) })
    const apply = (command: ReturnType<typeof setBookmark>) => command(state, (tr) => (state = state.apply(tr)))
    expect(apply(setBookmark(type, 'intro'))).toBe(false) // used already
    expect(apply(setBookmark(type, 'no good'))).toBe(false)
    expect(apply(setBookmark(type, 'top'))).toBe(true)
    expect(bookmarkNames(state)).toEqual(['top', 'intro'])
    state = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 1)))
    expect(apply(setBookmark(type, 'start'))).toBe(true)
    expect(html(state)).toBe('<p><a id="start"></a>a<a id="intro"></a></p>')
    expect(apply(removeBookmark(type))).toBe(true)
    expect(html(state)).toBe('<p>a<a id="intro"></a></p>')
  })
})

describe('bookmark bubble (UI)', () => {
  it('the Bookmark button opens a Name form; Enter inserts; bad and duplicate names show an error', () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { bookmark: true }, content: '<p>a<a id="intro"></a></p>' })
    const bubble = () => el.querySelector<HTMLElement>('.editor-bubble')!
    el.querySelector<HTMLButtonElement>('.editor-toolbar [aria-label="Bookmark"]')!.click()
    const input = bubble().querySelector('input')!
    expect(document.activeElement).toBe(input)
    const enter = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    const error = () => bubble().querySelector<HTMLElement>('.editor-bubble-error')!
    input.value = 'has space'
    enter()
    expect(error().textContent).toMatch(/Start with a letter/)
    input.value = 'intro'
    enter()
    expect(error().textContent).toMatch(/already has this name/)
    input.value = 'top'
    enter()
    expect(editor.getHTML()).toBe('<p><a id="top"></a>a<a id="intro"></a></p>')
    editor.destroy()
    el.remove()
  })
})
