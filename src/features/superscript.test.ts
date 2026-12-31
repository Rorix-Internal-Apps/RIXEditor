import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { ctrl, key, labels, para, toolbarButton, opensWithout } from '../testing.js'

describe('superscript (opt-in)', () => {
  const sup = para('2', 'superscript')
  const title = 'Superscript (Ctrl/Cmd+.)'

  it('is off by default: no button, no shortcut, <sup> loses its raise, superscript JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>x<sup>2</sup></p>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>x2</p>')
    key(el, { key: 'a', ctrlKey: true })
    ctrl(el, '.')
    expect(editor.getHTML()).toBe('<p>x2</p>')
    expect(opensWithout(editor, sup)).toBe(true)
    const listed = document.createElement('div')
    createEditor(listed, { toolbar: ['superscript', 'bold'] }) // listed while off: skipped
    expect(listed.querySelector('[data-command="superscript"]')).toBeNull()
  })

  it('when on: button after Italic (and after Underline/Strikethrough when on), Ctrl+. and the button toggle it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { superscript: true }, content: '<p>2</p>' })
    const button = toolbarButton(el, title)
    expect(labels(el).slice(1, 4)).toEqual(['Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', title])
    expect(button.querySelector('svg')).not.toBeNull()

    key(el, { key: 'a', ctrlKey: true }) // select all
    ctrl(el, '.')
    expect(editor.getHTML()).toBe('<p><sup>2</sup></p>')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    button.click()
    expect(editor.getHTML()).toBe('<p>2</p>')
    expect(button.getAttribute('aria-pressed')).toBe('false')

    const all = document.createElement('div')
    createEditor(all, { features: { underline: true, strikethrough: true, superscript: true } })
    expect(labels(all).slice(3, 6)).toEqual(['Underline (Ctrl/Cmd+U)', 'Strikethrough (Ctrl/Cmd+Shift+X)', title])
  })

  it('when on: loads from JSON and HTML (<sup>, word processor style), output is a plain <sup>', () => {
    const editor = createEditor(document.createElement('div'), { features: { superscript: true }, content: sup })
    expect(editor.getContent()).toEqual(sup)
    expect(editor.getHTML()).toBe('<p><sup>2</sup></p>')
    editor.setContent('<p>x<span style="vertical-align: super; font-size: 8pt">2</span><span style="vertical-align: middle">3</span></p>')
    expect(editor.getHTML()).toBe('<p>x<sup>2</sup>3</p>') // style dropped; other vertical-align values ignored
    editor.setContent('<p><sup>2</sup></p>')
    expect(editor.getContent()).toEqual(sup)
  })

  it('contentToHTML reads saved superscript', () => {
    expect(contentToHTML(sup)).toBe('<p><sup>2</sup></p>')
  })
})
