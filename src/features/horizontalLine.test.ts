import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { labels, toolbarButton, v, opensWithout } from '../testing.js'

const title = 'Horizontal line'
const withLine = v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'horizontal_rule' }, { type: 'paragraph' }] })

describe('horizontal line (opt-in)', () => {
  it('is off by default: no button, <hr> in HTML is dropped, line JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>a</p><hr><p>b</p>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>a</p><p>b</p>')
    expect(opensWithout(editor, withLine)).toBe(true)
  })

  it('when on: the button inserts a line at the cursor', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { horizontalLine: true }, content: '<p>ab</p>' })
    expect(toolbarButton(el, title).querySelector('svg')).not.toBeNull()
    toolbarButton(el, title).click()
    expect(editor.getHTML()).toBe('<hr><p>ab</p>')
  })

  it('at the end of the document, an empty paragraph is added after the line and the cursor goes there', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { horizontalLine: true }, content: '<p></p>' })
    toolbarButton(el, title).click()
    expect(editor.getHTML()).toBe('<hr><p></p>')
    toolbarButton(el, title).click() // the cursor is in the new paragraph, so the next line goes after the first
    expect(editor.getHTML()).toBe('<hr><hr><p></p>')
  })

  it('is disabled inside a code block', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { horizontalLine: true, codeBlock: true }, content: '<pre><code>a</code></pre>' })
    expect(toolbarButton(el, title).disabled).toBe(true)
  })

  it('loads from JSON and HTML (class and style kept, handlers dropped)', () => {
    const editor = createEditor(document.createElement('div'), { features: { horizontalLine: true }, content: withLine })
    expect(editor.getContent()).toEqual(withLine)
    expect(editor.getHTML()).toBe('<p>a</p><hr><p></p>')
    editor.setContent('<hr class="x" style="border: 5px solid red" onclick="alert(1)">')
    expect(editor.getHTML()).toBe('<hr class="x" style="border: 5px solid red;">') // its look kept (keepUnknown); the handler dropped
    expect(contentToHTML(withLine)).toBe('<p>a</p><hr><p></p>')
  })
})
