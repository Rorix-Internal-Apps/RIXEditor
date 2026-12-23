import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { dropdownOptions, labels, pick, toolbarButton, v } from '../testing.js'

const spaced = (lineHeight: unknown): Content =>
  v({ type: 'doc', content: [{ type: 'paragraph', attrs: { lineHeight }, content: [{ type: 'text', text: 'a' }] }] })

describe('line height (opt-in)', () => {
  it('is off by default: no dropdown, line-height in HTML is dropped', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p style="line-height: 1.5">a</p>' })
    expect(labels(el)).not.toContain('Line height')
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('when on: an icon dropdown with Default + the heights; picking one sets it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { lineHeight: true }, content: '<p>a</p>' })
    expect(toolbarButton(el, 'Line height').querySelector('svg')).not.toBeNull()
    expect(dropdownOptions(el, 'Line height').map((o) => o.textContent)).toEqual(['Default', '1', '1.15', '1.5', '2'])
    pick(el, 'Line height', '1.5')
    expect(editor.getContent()).toEqual(spaced(1.5))
    expect(editor.getHTML()).toMatch(/^<p style="line-height: 1.5;?">a<\/p>$/)
    pick(el, 'Line height', 'Default')
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('bad values: in HTML dropped (only listed, unitless), in JSON rejected; own list allowed', () => {
    const editor = createEditor(document.createElement('div'), { features: { lineHeight: { heights: [1.2, 1.8] } } })
    editor.setContent('<p style="line-height: 1.8">a</p><p style="line-height: 24px">b</p><p style="line-height: 1.5">c</p>')
    expect(editor.getContent().doc.content).toEqual([
      { type: 'paragraph', attrs: { lineHeight: 1.8 }, content: [{ type: 'text', text: 'a' }] },
      { type: 'paragraph', attrs: { lineHeight: null }, content: [{ type: 'text', text: 'b' }] },
      { type: 'paragraph', attrs: { lineHeight: null }, content: [{ type: 'text', text: 'c' }] },
    ])
    expect(() => editor.setContent(spaced(1.5))).toThrow(/Line height/)
    expect(() => createEditor(document.createElement('div'), { features: { lineHeight: { heights: [-1] } } })).toThrow(/lineHeight/)
    expect(contentToHTML(spaced(2))).toMatch(/line-height: 2/)
  })
})
