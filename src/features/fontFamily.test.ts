import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { dropdownOptions, labels, pick, selectAll, toolbarButton, v, opensWithout } from '../testing.js'

const font = (family: string): Content =>
  v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'fontFamily', attrs: { family } }] }] }] })

describe('font family (opt-in)', () => {
  it('is off by default: no dropdown, fonts in HTML are dropped, fontFamily JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p><span style="font-family: Georgia">a</span></p>' })
    expect(labels(el)).not.toContain('Font family')
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(opensWithout(editor, font('Georgia, serif'))).toBe(true)
  })

  it('when on: dropdown with Default + short font names, each shown in its font; picking one sets it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { fontFamily: true }, content: '<p>a</p>' })
    const options = dropdownOptions(el, 'Font family')
    expect(options.map((o) => o.textContent)).toEqual(['Default', 'Arial', 'Georgia', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'Courier New'])
    expect(options[2].style.fontFamily).toMatch(/Georgia/)
    selectAll(el)
    pick(el, 'Font family', 'Georgia')
    expect(editor.getContent()).toEqual(font('Georgia, serif'))
    expect(editor.getHTML()).toMatch(/^<p><span style="font-family: Georgia, serif;?">a<\/span><\/p>$/)
    expect(toolbarButton(el, 'Font family').textContent).toBe('Georgia')
  })

  it('matches HTML by the first font name (quotes and case ignored); unknown fonts are dropped', () => {
    const editor = createEditor(document.createElement('div'), { features: { fontFamily: true } })
    editor.setContent(`<p><span style="font-family: 'times new roman', serif">a</span><span style="font-family: Comic Sans MS">b</span></p>`)
    expect(editor.getContent().doc.content).toEqual([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'a', marks: [{ type: 'fontFamily', attrs: { family: 'Times New Roman, Times, serif' } }] }, { type: 'text', text: 'b' }],
      },
    ])
    expect(opensWithout(editor, font('Comic Sans MS'))).toBe(true)
  })

  it('takes your own fonts; unsafe font strings are an error', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { fontFamily: { fonts: ['Inter, sans-serif'] } } })
    expect(dropdownOptions(el, 'Font family').map((o) => o.textContent)).toEqual(['Default', 'Inter'])
    expect(() => createEditor(document.createElement('div'), { features: { fontFamily: { fonts: ['x; background: url(evil)'] } } })).toThrow(/fontFamily/)
  })

  it('contentToHTML reads saved fonts', () => {
    expect(contentToHTML(font('Georgia, serif'))).toMatch(/font-family: Georgia, serif/)
  })
})
