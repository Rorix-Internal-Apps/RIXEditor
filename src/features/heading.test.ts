import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { dropdownOptions, key, pick } from '../testing.js'

const ctrlAlt = (el: HTMLElement, k: string) => key(el, { key: k, ctrlKey: true, altKey: true })

describe('heading levels', () => {
  it('default: H1–H3; H4–H6 in HTML become paragraphs', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<h4>a</h4><h6>b</h6>' })
    expect(dropdownOptions(el, 'Heading').map((o) => o.textContent)).toEqual(['Paragraph', 'Heading 1', 'Heading 2', 'Heading 3'])
    expect(editor.getHTML()).toBe('<p>a</p><p>b</p>')
  })

  it('levels 1–6 can be chosen; only the chosen ones appear and load', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { heading: { levels: [2, 4, 6] } }, content: '<p>a</p>' })
    expect(dropdownOptions(el, 'Heading').map((o) => o.textContent)).toEqual(['Paragraph', 'Heading 2', 'Heading 4', 'Heading 6'])
    pick(el, 'Heading', 'Heading 6')
    expect(editor.getHTML()).toBe('<h6>a</h6>')
    editor.setContent('<h1>x</h1><h4>y</h4><h5>z</h5>')
    expect(editor.getHTML()).toBe('<p>x</p><h4>y</h4><p>z</p>')
  })

  it('Ctrl/Cmd+Alt+1…6 set a heading level, Ctrl/Cmd+Alt+0 a paragraph; levels that are off do nothing', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { heading: { levels: [1, 4] } }, content: '<p>a</p>' })
    ctrlAlt(el, '4')
    expect(editor.getHTML()).toBe('<h4>a</h4>')
    ctrlAlt(el, '1')
    expect(editor.getHTML()).toBe('<h1>a</h1>')
    ctrlAlt(el, '2')
    expect(editor.getHTML()).toBe('<h1>a</h1>')
    ctrlAlt(el, '0')
    expect(editor.getHTML()).toBe('<p>a</p>')
  })
})
