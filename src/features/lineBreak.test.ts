import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { ctrl, key, v } from '../testing.js'

const shiftEnter = (el: HTMLElement) => key(el, { key: 'Enter', shiftKey: true })
const setup = (content: string, features: object = {}) => {
  const el = document.createElement('div')
  const editor = createEditor(el, { features, content })
  return { el, editor }
}

describe('lineBreak (on by default)', () => {
  it('lineBreak: false turns it off: <br> becomes a space and Shift+Enter adds nothing', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { lineBreak: false }, content: '<p>a<br>b</p>' })
    expect(editor.getHTML()).toBe('<p>a b</p>')
    shiftEnter(el)
    expect(editor.getHTML()).toBe('<p>a b</p>')
  })

  it('Shift+Enter adds a line break in a paragraph and a heading (one Undo step)', () => {
    const { el, editor } = setup('<p>ab</p>')
    shiftEnter(el) // cursor at the start
    expect(editor.getHTML()).toBe('<p><br>ab</p>')
    ctrl(el, 'z')
    expect(editor.getHTML()).toBe('<p>ab</p>')
    editor.setContent('<h2>ab</h2>')
    shiftEnter(el)
    expect(editor.getHTML()).toBe('<h2><br>ab</h2>')
  })

  it('not in a code block', () => {
    const { el, editor } = setup('<pre><code>ab</code></pre>', { codeBlock: true })
    shiftEnter(el)
    expect(editor.getHTML()).not.toContain('<br>')
  })

  it('kept from HTML (also inside bold) and JSON; word count sees two words', () => {
    const { editor } = setup('<p>one<br><strong>two</strong></p>')
    expect(editor.getHTML()).toBe('<p>one<br><strong>two</strong></p>')
    expect(editor.getContent().doc.content![0].content![1].type).toBe('hard_break')
    expect(editor.getStats().words).toBe(2)
    editor.setContent(v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'hard_break' }, { type: 'text', text: 'b' }] }] }))
    expect(editor.getHTML()).toBe('<p>a<br>b</p>')
  })
})
