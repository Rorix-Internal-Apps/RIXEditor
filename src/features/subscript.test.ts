import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { ctrl, labels, para, selectAll, toolbarButton, opensWithout } from '../testing.js'

describe('subscript (opt-in)', () => {
  const sub = para('2', 'subscript')
  const title = 'Subscript (Ctrl/Cmd+,)'

  it('is off by default: no button, no shortcut, <sub> loses its drop, subscript JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>H<sub>2</sub>O</p>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>H2O</p>')
    selectAll(el)
    ctrl(el, ',')
    expect(editor.getHTML()).toBe('<p>H2O</p>')
    expect(opensWithout(editor, sub)).toBe(true)
  })

  it('when on: button and Ctrl+, toggle it, active state shows', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { subscript: true }, content: '<p>2</p>' })
    const button = toolbarButton(el, title)
    expect(button.querySelector('svg')).not.toBeNull()
    selectAll(el)
    ctrl(el, ',')
    expect(editor.getHTML()).toBe('<p><sub>2</sub></p>')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    button.click()
    expect(editor.getHTML()).toBe('<p>2</p>')
  })

  it('superscript and subscript replace each other (text is never both)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { superscript: true, subscript: true }, content: '<p>2</p>' })
    expect(labels(el).slice(3, 5)).toEqual(['Superscript (Ctrl/Cmd+.)', title])
    selectAll(el)
    ctrl(el, '.')
    expect(editor.getHTML()).toBe('<p><sup>2</sup></p>')
    ctrl(el, ',')
    expect(editor.getHTML()).toBe('<p><sub>2</sub></p>')
    editor.setContent('<p><sup><sub>2</sub></sup></p>')
    expect(editor.getHTML()).toMatch(/^<p><(sup|sub)>2<\/(sup|sub)><\/p>$/) // only one survives
  })

  it('when on: loads from JSON and HTML (<sub>, word processor style)', () => {
    const editor = createEditor(document.createElement('div'), { features: { subscript: true }, content: sub })
    expect(editor.getContent()).toEqual(sub)
    editor.setContent('<p>H<span style="vertical-align: sub">2</span>O</p>')
    expect(editor.getHTML()).toBe('<p>H<sub>2</sub>O</p>')
    expect(contentToHTML(sub)).toBe('<p><sub>2</sub></p>')
  })
})
