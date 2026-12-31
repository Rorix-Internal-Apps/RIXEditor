import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { key, labels, selectAll, toolbarButton, v, opensWithout } from '../testing.js'

const title = 'Quote (Ctrl/Cmd+Shift+9)'
const quoted = v({ type: 'doc', content: [{ type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] }] })
// Ctrl+Shift+9: the key is '(' on a US keyboard; ProseMirror matches it by keyCode (57 = the 9 key).
const ctrlShift9 = (el: HTMLElement) => key(el, { key: '(', keyCode: 57, ctrlKey: true, shiftKey: true })

describe('blockquote (opt-in)', () => {
  it('is off by default: no button, a loaded <blockquote> keeps only its text, quote JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<blockquote><p>a</p></blockquote>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>a</p>')
    ctrlShift9(el)
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(opensWithout(editor, quoted)).toBe(true)
    const listed = document.createElement('div')
    createEditor(listed, { toolbar: ['blockquote', 'bold'] }) // listed while off: skipped
    expect(listed.querySelector('[data-command="blockquote"]')).toBeNull()
  })

  it('when on: the button and Ctrl+Shift+9 wrap the line in a quote and take it out again', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { blockquote: true }, content: '<p>a</p>' })
    const button = toolbarButton(el, title)
    expect(button.querySelector('svg')).not.toBeNull()
    button.click()
    expect(editor.getContent()).toEqual(quoted)
    expect(editor.getHTML()).toBe('<blockquote><p>a</p></blockquote>')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    ctrlShift9(el)
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(button.getAttribute('aria-pressed')).toBe('false')
    ctrlShift9(el)
    expect(editor.getHTML()).toBe('<blockquote><p>a</p></blockquote>')
  })

  it('quotes all selected blocks together, headings included', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { blockquote: true }, content: '<h2>a</h2><p>b</p>' })
    selectAll(el)
    toolbarButton(el, title).click()
    expect(editor.getHTML()).toBe('<blockquote><h2>a</h2><p>b</p></blockquote>')
  })

  it('in a list, the button is not disabled: it quotes the whole list', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { blockquote: true }, content: '<ul><li><p>a</p></li></ul>' })
    const button = toolbarButton(el, title)
    expect(button.disabled).toBe(false)
    button.click()
    expect(editor.getHTML()).toBe('<blockquote><ul><li><p>a</p></li></ul></blockquote>')
    button.click()
    expect(editor.getHTML()).toBe('<ul><li><p>a</p></li></ul>')
  })

  it('Enter on an empty line in a quote leaves the quote', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { blockquote: true }, content: '<blockquote><p></p></blockquote><p>b</p>' })
    key(el, { key: 'Enter' })
    expect(editor.getHTML()).toBe('<p></p><p>b</p>')
  })

  it('loads from JSON and HTML (with lists and headings inside); an empty quote in JSON is rejected', () => {
    const editor = createEditor(document.createElement('div'), { features: { blockquote: true }, content: quoted })
    expect(editor.getContent()).toEqual(quoted)
    editor.setContent('<blockquote class="x" style="color: red" onclick="alert(1)"><h1>T</h1><ol><li><p>i</p></li></ol></blockquote>')
    expect(editor.getHTML()).toBe('<blockquote class="x"><h1>T</h1><ol><li><p>i</p></li></ol></blockquote>') // class kept (keepUnknown); colour and handler dropped
    expect(opensWithout(editor, v({ type: 'doc', content: [{ type: 'blockquote' }] }))).toBe(true)
    expect(contentToHTML(quoted)).toBe('<blockquote><p>a</p></blockquote>')
  })
})
