import { describe, it, expect } from 'vitest'
import { EditorState, TextSelection } from 'prosemirror-state'
import { createEditor, contentToHTML, schema, type Content } from '../index.js'
import { splitItem } from './checklist.js'
import { ctrl, key, labels, toolbarButton, v, opensWithout } from '../testing.js'

const title = 'Checklist'
const item = (text: string, checked = false) => ({ type: 'checklist_item', attrs: { checked }, content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : undefined }] })
const list = (...items: object[]): Content => v({ type: 'doc', content: [{ type: 'checklist', content: items }] })
const checks = (content: Content) => (content.doc.content![0] as { content: { attrs: { checked: boolean } }[] }).content.map((i) => i.attrs.checked)
const ctrlEnter = (el: HTMLElement) => key(el, { key: 'Enter', ctrlKey: true })

/** Enter with the cursor at the end of the document (tests can't move the cursor through the page, so on a state). */
function enterAtEnd(content: Content) {
  let state = EditorState.create({ schema, doc: schema.nodeFromJSON(content.doc) })
  state = state.apply(state.tr.setSelection(TextSelection.atEnd(state.doc)))
  splitItem(schema.nodes.checklist_item)(state, (tr) => (state = state.apply(tr)))
  // Each top-level block: a checklist as [text, ticked] per item, anything else by its type.
  return state.doc.content.content.map((block) =>
    block.type.name === 'checklist' ? block.content.content.map((i) => [i.textContent, i.attrs.checked]) : block.type.name,
  )
}

describe('checklist (opt-in)', () => {
  it('is off by default: no button, a loaded checklist becomes a bullet list, checklist JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<ul data-checklist><li data-checked="true"><input type="checkbox" checked disabled><div><p>a</p></div></li></ul>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<ul><li><p>a</p></li></ul>')
    expect(opensWithout(editor, list(item('a')))).toBe(true)
  })

  it('when on: the button makes a checklist (HTML with real, disabled checkboxes) and removes it again', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { checklist: true }, content: '<p>a</p>' })
    const button = toolbarButton(el, title)
    expect(button.querySelector('svg')).not.toBeNull()
    button.click()
    expect(editor.getContent()).toEqual(list(item('a')))
    expect(editor.getHTML()).toBe('<ul data-checklist=""><li data-checked="false"><input type="checkbox" disabled=""><div><p>a</p></div></li></ul>')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    button.click()
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('clicking the checkbox in the editor ticks the item; Ctrl/Cmd+Enter toggles it', () => {
    const el = document.body.appendChild(document.createElement('div')) // browsers send 'change' only for boxes on the page
    const editor = createEditor(el, { features: { checklist: true }, content: list(item('a')) })
    const box = el.querySelector<HTMLInputElement>('.ProseMirror li input')!
    box.click()
    expect(checks(editor.getContent())).toEqual([true])
    expect(editor.getHTML()).toBe('<ul data-checklist=""><li data-checked="true"><input type="checkbox" disabled="" checked=""><div><p>a</p></div></li></ul>')
    ctrlEnter(el)
    expect(checks(editor.getContent())).toEqual([false])
    expect(box.checked).toBe(false)
    editor.destroy()
    el.remove()
  })

  it('Enter at the end of a ticked item adds an unticked one; at the start, the text keeps its tick', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { checklist: true }, content: list(item('a', true)) })
    key(el, { key: 'Enter' }) // cursor at the start of "a"
    expect(editor.getContent()).toEqual(list(item('', false), item('a', true)))
    expect(enterAtEnd(list(item('a', true)))).toEqual([[['a', true], ['', false]]])
    const el2 = document.createElement('div')
    const editor2 = createEditor(el2, { features: { checklist: true }, content: list(item('')) })
    key(el2, { key: 'Enter' }) // Enter on an empty item leaves the list
    expect(editor2.getHTML()).toBe('<p></p>')
  })

  it('Tab nests an item under the one above, Shift+Tab takes it back out', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { checklist: true }, content: list(item('a')) })
    key(el, { key: 'Enter' }) // empty item above; cursor stays on "a" (second item)
    key(el, { key: 'Tab' })
    expect(editor.getContent()).toEqual(list({ ...item('', false), content: [item('', false).content[0], { type: 'checklist', content: [item('a')] }] }))
    key(el, { key: 'Tab', shiftKey: true })
    expect(editor.getContent()).toEqual(list(item(''), item('a')))
  })

  it('switching between bullet list and checklist works both ways', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { checklist: true }, content: '<ul><li><p>a</p></li></ul>' })
    toolbarButton(el, title).click()
    expect(editor.getContent()).toEqual(list(item('a')))
    toolbarButton(el, 'Bullet list (Ctrl/Cmd+Shift+8)').click()
    expect(editor.getHTML()).toBe('<ul><li><p>a</p></li></ul>')
  })

  it('Increase indent (Ctrl/Cmd+]) nests checklist items too', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { checklist: true, indent: true }, content: list(item('a')) })
    key(el, { key: 'Enter' })
    ctrl(el, ']')
    expect((editor.getContent().doc.content![0] as { content: unknown[] }).content).toHaveLength(1)
  })

  it('loads from JSON and HTML (ours, other editors task lists, ticks from the checkbox); a bad checked value is rejected', () => {
    const editor = createEditor(document.createElement('div'), { features: { checklist: true }, content: list(item('a', true), item('b')) })
    expect(editor.getContent()).toEqual(list(item('a', true), item('b')))
    const html = editor.getHTML()
    editor.setContent(html)
    expect(editor.getContent()).toEqual(list(item('a', true), item('b')))
    editor.setContent('<ul data-type="taskList"><li data-checked="true"><label><input type="checkbox" checked></label><div><p>x</p></div></li></ul>')
    expect(editor.getContent()).toEqual(list(item('x', true)))
    editor.setContent('<ul data-checklist><li onclick="alert(1)"><input type="checkbox" checked><p>y</p></li></ul>')
    expect(editor.getContent()).toEqual(list(item('y', true)))
    expect(opensWithout(editor, list({ ...item('a'), attrs: { checked: 'yes' } }))).toBe(true)
    expect(contentToHTML(list(item('a', true)))).toBe(html.slice(0, html.indexOf('</li>') + 5) + '</ul>')
  })
})
