import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { ctrl, labels, selectAll, toolbarButton } from '../testing.js'

describe('remove formatting (opt-in)', () => {
  const title = 'Remove formatting (Ctrl/Cmd+\\)'
  const features = { removeFormat: true, underline: true, textColor: true, fontSize: true, alignment: true, indent: true } as const

  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain(title)
  })

  it('clears text styles and block styles, keeps headings and lists (button and Ctrl+\\)', () => {
    const html =
      '<h2 style="text-align: center">T<strong>i</strong>tle</h2>' +
      '<p style="margin-left: 80px"><u>a</u> <span style="color: #d32f2f; font-size: 18px">b</span></p>' +
      '<ul><li><p><em>c</em></p></li></ul>'
    const el = document.createElement('div')
    const editor = createEditor(el, { features, content: html })
    expect(editor.getContent().doc.content).toHaveLength(3)
    expect(editor.getHTML()).toMatch(/text-align: center.*margin-left: 80px.*<u>a<\/u>.*font-size: 18px.*color/)
    selectAll(el)
    toolbarButton(el, title).click()
    expect(editor.getHTML()).toBe('<h2>Title</h2><p>a b</p><ul><li><p>c</p></li></ul>')

    editor.setContent('<p><strong>x</strong></p>')
    selectAll(el)
    ctrl(el, '\\')
    expect(editor.getHTML()).toBe('<p>x</p>')
  })

  it('is disabled when there is nothing to remove', () => {
    const el = document.createElement('div')
    createEditor(el, { features, content: '<p>plain</p>' })
    selectAll(el)
    expect(toolbarButton(el, title).disabled).toBe(true)
  })

  it('with just a cursor in bold text: the next typed text is plain', () => {
    const el = document.createElement('div')
    createEditor(el, { features, content: '<p><strong>bold</strong></p>' })
    const button = toolbarButton(el, title)
    expect(button.disabled).toBe(false)
    button.click()
    expect(toolbarButton(el, 'Bold (Ctrl/Cmd+B)').getAttribute('aria-pressed')).toBe('false')
  })
})
