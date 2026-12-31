import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { ctrl, key, labels, para, toolbarButton, opensWithout } from '../testing.js'

describe('underline (opt-in)', () => {
  const u = para('a', 'underline')
  const title = 'Underline (Ctrl/Cmd+U)'

  it('is off by default: no button, <u> loses its underline, underline JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p><u>a</u></p>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(opensWithout(editor, u)).toBe(true)
    const listed = document.createElement('div')
    createEditor(listed, { toolbar: ['underline', 'bold'] }) // listed while off: skipped
    expect(listed.querySelector('[data-command="underline"]')).toBeNull()
  })

  it('when on: button after Italic, Ctrl+U and the button toggle it, active state shows', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { underline: true }, content: '<p>a</p>' })
    const button = toolbarButton(el, title)
    expect(labels(el).slice(1, 4)).toEqual(['Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', title])
    expect(button.querySelector('svg')).not.toBeNull()

    key(el, { key: 'a', ctrlKey: true }) // select all
    ctrl(el, 'u')
    expect(editor.getHTML()).toBe('<p><u>a</u></p>')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    button.click()
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(button.getAttribute('aria-pressed')).toBe('false')
  })

  it('when on: loads from JSON and HTML (<u> and word processor style), output is a plain <u>', () => {
    const editor = createEditor(document.createElement('div'), { features: { underline: true }, content: u })
    expect(editor.getContent()).toEqual(u)
    expect(editor.getHTML()).toBe('<p><u>a</u></p>')
    editor.setContent('<p><span style="text-decoration: underline; color: red">a</span><span style="text-decoration: line-through">b</span></p>')
    expect(editor.getHTML()).toBe('<p><u>a</u>b</p>') // style and other decorations dropped
    editor.setContent('<p><u>a</u></p>')
    expect(editor.getContent()).toEqual(u)
  })

  it('contentToHTML reads saved underline (it knows every feature)', () => {
    expect(contentToHTML(u)).toBe('<p><u>a</u></p>')
  })
})
