import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { ctrl, key, labels, toolbarButton, v } from '../testing.js'

const indented = (indent: unknown): Content =>
  v({ type: 'doc', content: [{ type: 'paragraph', attrs: { indent }, content: [{ type: 'text', text: 'a' }] }] })

describe('indent (opt-in)', () => {
  const more = 'Increase indent (Ctrl/Cmd+])'
  const less = 'Decrease indent (Ctrl/Cmd+[)'

  it('is off by default: no buttons, no shortcuts, margin-left in HTML is dropped', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p style="margin-left: 40px">a</p>' })
    expect(labels(el)).not.toContain(more)
    ctrl(el, ']')
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('when on: buttons and Ctrl+] / Ctrl+[ change the level (40px each); Decrease is disabled at 0', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { indent: true }, content: '<p>a</p>' })
    expect(toolbarButton(el, less).disabled).toBe(true)
    toolbarButton(el, more).click()
    ctrl(el, ']')
    expect(editor.getContent()).toEqual(indented(2))
    expect(editor.getHTML()).toMatch(/^<p style="margin-left: 80px;?">a<\/p>$/)
    ctrl(el, '[')
    toolbarButton(el, less).click()
    expect(editor.getContent()).toEqual(indented(0))
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('stops at 8 levels', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { indent: true }, content: indented(8) })
    expect(toolbarButton(el, more).disabled).toBe(true)
    ctrl(el, ']')
    expect(editor.getContent()).toEqual(indented(8))
  })

  it('in a list, the buttons and keys nest / un-nest the item instead', () => {
    const item = (text: string) => ({ type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { indent: true }, content: v({ type: 'doc', content: [{ type: 'bullet_list', content: [item('one')] }] }) })
    key(el, { key: 'Enter' }) // a second item, cursor in it
    const topItems = () => ((editor.getContent().doc.content as Content[])[0] as unknown as { content: unknown[] }).content.length
    expect(topItems()).toBe(2)
    toolbarButton(el, more).click()
    expect(topItems()).toBe(1)
    ctrl(el, '[')
    expect(topItems()).toBe(2)
  })

  it('Tab outside a list is not captured (keyboard users can still Tab out of the editor)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { indent: true }, content: '<p>a</p>' })
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    el.querySelector('.ProseMirror')!.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(false)
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('reads margin-left in px from HTML (40px per level, max 8); bad JSON is rejected', () => {
    const editor = createEditor(document.createElement('div'), { features: { indent: true } })
    editor.setContent('<p style="margin-left: 80px">a</p><p style="margin-left: 2em">b</p><h1 style="margin-left: 1000px">c</h1>')
    expect((editor.getContent().doc.content as { attrs: { indent: number } }[]).map((n) => n.attrs.indent)).toEqual([2, 0, 8])
    expect(() => editor.setContent(indented(9))).toThrow(/indent/)
    expect(() => editor.setContent(indented(1.5))).toThrow(/indent/)
    expect(contentToHTML(indented(1))).toMatch(/margin-left: 40px/)
  })
})
