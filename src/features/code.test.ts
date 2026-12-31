import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { ctrl, labels, para, selectAll, toolbarButton, opensWithout } from '../testing.js'

describe('inline code (opt-in)', () => {
  const code = para('x = 1', 'code')
  const title = 'Code (Ctrl/Cmd+E)'

  it('is off by default: no button, <code> becomes plain text, code JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p><code>x = 1</code></p>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>x = 1</p>')
    expect(opensWithout(editor, code)).toBe(true)
  })

  it('when on: button and Ctrl+E toggle it, active state shows', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { code: true }, content: '<p>x = 1</p>' })
    const button = toolbarButton(el, title)
    selectAll(el)
    ctrl(el, 'e')
    expect(editor.getHTML()).toBe('<p><code>x = 1</code></p>')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    button.click()
    expect(editor.getHTML()).toBe('<p>x = 1</p>')
  })

  it('code is plain: it removes other styles, and they cannot be added inside it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { code: true }, content: '<p><strong>x</strong></p>' })
    selectAll(el)
    ctrl(el, 'e')
    expect(editor.getHTML()).toBe('<p><code>x</code></p>')
    ctrl(el, 'b')
    expect(editor.getHTML()).toBe('<p><code>x</code></p>')
    expect(toolbarButton(el, 'Bold (Ctrl/Cmd+B)').disabled).toBe(true)
  })

  it('when on: loads from JSON and HTML', () => {
    const editor = createEditor(document.createElement('div'), { features: { code: true }, content: '<p>run <code>npm test</code></p>' })
    expect(editor.getHTML()).toBe('<p>run <code>npm test</code></p>')
    editor.setContent(code)
    expect(editor.getContent()).toEqual(code)
    expect(contentToHTML(code)).toBe('<p><code>x = 1</code></p>')
  })
})
