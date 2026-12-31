import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { key, labels, para, toolbarButton, opensWithout } from '../testing.js'

describe('strikethrough (opt-in)', () => {
  const s = para('a', 'strike')
  const title = 'Strikethrough (Ctrl/Cmd+Shift+X)'
  // What a browser sends for Ctrl+Shift+X: the shifted key 'X' plus the key code of X.
  const ctrlShiftX = (el: HTMLElement) => key(el, { key: 'X', keyCode: 88, ctrlKey: true, shiftKey: true })

  it('is off by default: no button, no shortcut, <s> loses its line, strike JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p><s>a</s></p>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>a</p>')
    key(el, { key: 'a', ctrlKey: true })
    ctrlShiftX(el)
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(opensWithout(editor, s)).toBe(true)
    const listed = document.createElement('div')
    createEditor(listed, { toolbar: ['strikethrough', 'bold'] }) // listed while off: skipped
    expect(listed.querySelector('[data-command="strikethrough"]')).toBeNull()
  })

  it('when on: button after Underline (or Italic), Ctrl+Shift+X and the button toggle it, active state shows', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { strikethrough: true }, content: '<p>a</p>' })
    const button = toolbarButton(el, title)
    expect(labels(el).slice(1, 4)).toEqual(['Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', title])
    expect(button.querySelector('svg')).not.toBeNull()

    key(el, { key: 'a', ctrlKey: true }) // select all
    ctrlShiftX(el)
    expect(editor.getHTML()).toBe('<p><s>a</s></p>')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    button.click()
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(button.getAttribute('aria-pressed')).toBe('false')

    const both = document.createElement('div')
    createEditor(both, { features: { underline: true, strikethrough: true } })
    expect(labels(both).slice(3, 5)).toEqual(['Underline (Ctrl/Cmd+U)', title])
  })

  it('when on: loads from JSON and HTML (<s>, <strike>, <del>, word processor style), output is a plain <s>', () => {
    const editor = createEditor(document.createElement('div'), { features: { strikethrough: true }, content: s })
    expect(editor.getContent()).toEqual(s)
    expect(editor.getHTML()).toBe('<p><s>a</s></p>')
    editor.setContent('<p><strike>a</strike><del>b</del><span style="text-decoration: line-through; color: red">c</span></p>')
    expect(editor.getHTML()).toBe('<p><s>abc</s></p>') // style dropped, one clean <s>
    editor.setContent('<p><s>a</s></p>')
    expect(editor.getContent()).toEqual(s)
  })

  it('works together with underline, also from one style that has both', () => {
    const editor = createEditor(document.createElement('div'), { features: { underline: true, strikethrough: true } })
    editor.setContent('<p><span style="text-decoration: underline line-through">a</span></p>')
    expect(editor.getHTML()).toBe('<p><u><s>a</s></u></p>')
  })

  it('contentToHTML reads saved strikethrough', () => {
    expect(contentToHTML(s)).toBe('<p><s>a</s></p>')
  })

  it('font, size and colour wrap <u>/<s>, so the lines match the text (browsers draw them with the font of the outer element)', () => {
    const editor = createEditor(document.createElement('div'), {
      features: { strikethrough: true, underline: true, fontSize: true, fontFamily: true, textColor: true },
      content: '<p><s><u><span style="font-size: 32px; font-family: Georgia, serif; color: #1565c0">a</span></u></s></p>',
    })
    const html = editor.getHTML()
    expect(html).toMatch(/^<p><span style="font-family[^"]*"><span style="font-size: 32px;?"><span style="color:[^"]*">/)
    expect(html).toMatch(/<u><s>a<\/s><\/u><\/span><\/span><\/span><\/p>$/)
  })
})
