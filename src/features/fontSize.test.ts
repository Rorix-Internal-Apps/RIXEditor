import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { dropdownOptions, labels, pick, selectAll, toolbarButton, v, opensWithout } from '../testing.js'

const sized = (size: number): Content =>
  v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'fontSize', attrs: { size } }] }] }] })

describe('font size (opt-in)', () => {
  it('is off by default: no dropdown, sizes in HTML are dropped, fontSize JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p><span style="font-size: 18px">a</span></p>' })
    expect(labels(el)).not.toContain('Font size')
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(opensWithout(editor, sized(18))).toBe(true)
  })

  it('when on: dropdown with Default + the sizes; the button says "Size" until one is picked, then shows it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { fontSize: true }, content: '<p>a</p>' })
    expect(dropdownOptions(el, 'Font size').map((o) => o.textContent)).toEqual(['Default', '12', '14', '16', '18', '24', '32'])
    expect(toolbarButton(el, 'Font size').textContent).toBe('Size')
    expect(toolbarButton(el, 'Font size').getAttribute('aria-label')).toBe('Font size: Default') // screen readers hear the value
    selectAll(el)
    pick(el, 'Font size', '18')
    expect(editor.getContent()).toEqual(sized(18))
    expect(editor.getHTML()).toMatch(/^<p><span style="font-size: 18px;?">a<\/span><\/p>$/)
    expect(toolbarButton(el, 'Font size').textContent).toBe('18')
    pick(el, 'Font size', 'Default')
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(toolbarButton(el, 'Font size').textContent).toBe('Size')
  })

  it('reads px and pt (word processors) from HTML; sizes not in the list are dropped; other sizes in JSON are rejected', () => {
    const editor = createEditor(document.createElement('div'), { features: { fontSize: true } })
    editor.setContent('<p><span style="font-size: 13.5pt">a</span><span style="font-size: 11pt">b</span><span style="font-size: 2em">c</span></p>')
    expect(editor.getContent().doc.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'fontSize', attrs: { size: 18 } }] }, { type: 'text', text: 'bc' }] },
    ])
    expect(opensWithout(editor, sized(99))).toBe(true)
  })

  it('a size taken out of the list since: the post opens at normal size, the rest kept; saving writes it so', () => {
    const saved = v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'bold' }, { type: 'fontSize', attrs: { size: 24 } }] }, { type: 'text', text: 'b' }] }] })
    for (const fontSize of [{ sizes: [14, 18] }, false]) {
      const editor = createEditor(document.createElement('div'), { features: { fontSize }, content: saved })
      expect(editor.getHTML()).toBe('<p><strong>a</strong>b</p>')
      expect(editor.isDirty()).toBe(false) // opening is not an edit
      expect(editor.getContent()).toEqual(v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'bold' }] }, { type: 'text', text: 'b' }] }] }))
    }
    expect(contentToHTML(saved)).toMatch(/font-size: 24px/) // until it is saved again, the view page still shows it
  })

  it('takes your own list of sizes; a bad list is an error', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { fontSize: { sizes: [20, 10] } } })
    expect(dropdownOptions(el, 'Font size').map((o) => o.textContent)).toEqual(['Default', '10', '20'])
    expect(() => createEditor(document.createElement('div'), { features: { fontSize: { sizes: [1.5] } } })).toThrow(/fontSize/)
    expect(() => createEditor(document.createElement('div'), { features: { fontSize: { sizes: [] } } })).toThrow(/fontSize/)
  })

  it('contentToHTML reads saved sizes', () => {
    expect(contentToHTML(sized(18))).toMatch(/font-size: 18px/)
  })
})
