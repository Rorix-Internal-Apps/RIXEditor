import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { labels, pick, toolbarButton, v, opensWithout } from '../testing.js'

const aligned = (align: unknown): Content => v({ type: 'doc', content: [{ type: 'paragraph', attrs: { align }, content: [{ type: 'text', text: 'a' }] }] })

describe('alignment (opt-in)', () => {
  const titles = ['Align left', 'Align center', 'Align right', 'Justify']

  it('is off by default: no buttons, alignment in HTML is dropped, and in JSON quietly ignored', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p style="text-align: center">a</p>' })
    for (const title of titles) expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>a</p>')
    editor.setContent(aligned('center')) // ProseMirror ignores attributes the editor doesn't have
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('when on: four buttons; center/right/justify are written as text-align, left is the default (nothing)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { alignment: true }, content: '<p>a</p>' })
    expect(labels(el).filter((l) => titles.includes(l!))).toEqual(titles)
    expect(toolbarButton(el, 'Align left').getAttribute('aria-pressed')).toBe('true')
    toolbarButton(el, 'Align center').click()
    expect(editor.getContent()).toEqual(aligned('center'))
    expect(editor.getHTML()).toMatch(/^<p style="text-align: center;?">a<\/p>$/)
    expect(toolbarButton(el, 'Align center').getAttribute('aria-pressed')).toBe('true')
    expect(toolbarButton(el, 'Align left').getAttribute('aria-pressed')).toBe('false')
    toolbarButton(el, 'Align left').click()
    expect(editor.getContent()).toEqual(aligned(null))
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('works on headings, and a heading keeps its alignment when it becomes a paragraph (and back)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { alignment: true }, content: '<h2 style="text-align: right">T</h2>' })
    expect(editor.getHTML()).toMatch(/^<h2 style="text-align: right;?">T<\/h2>$/)
    toolbarButton(el, 'Heading').click()
    pick(el, 'Heading', 'Paragraph')
    expect(editor.getHTML()).toMatch(/^<p style="text-align: right;?">T<\/p>$/)
  })

  it('bad values: in HTML dropped, in JSON rejected', () => {
    const editor = createEditor(document.createElement('div'), { features: { alignment: true } })
    editor.setContent('<p style="text-align: start">a</p><p style="text-align: left">b</p>')
    expect(editor.getHTML()).toBe('<p>a</p><p>b</p>')
    expect(opensWithout(editor, aligned('middle'))).toBe(true)
    expect(contentToHTML(aligned('justify'))).toMatch(/text-align: justify/)
  })
})
