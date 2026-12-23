import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { toHex } from './colors.js'
import { dropdownOptions, labels, pick, selectAll, toolbarButton, v } from '../testing.js'

const colored = (mark: string, color: string): Content =>
  v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: mark, attrs: { color } }] }] }] })

describe('colours', () => {
  it('toHex reads hex and rgb(), nothing else', () => {
    expect(toHex('#ABC')).toBe('#aabbcc')
    expect(toHex('#D32F2F')).toBe('#d32f2f')
    expect(toHex('rgb(211, 47, 47)')).toBe('#d32f2f')
    expect(toHex('rgba(211, 47, 47, 1)')).toBe('#d32f2f')
    for (const bad of ['red', 'transparent', 'rgba(0,0,0,0.5)', 'rgb(300,0,0)', 'url(x)', '#12345']) expect(toHex(bad)).toBeNull()
  })

  describe('text colour (opt-in)', () => {
    it('is off by default: no button, colours in HTML are dropped, JSON is rejected', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { content: '<p><span style="color: #d32f2f">a</span></p>' })
      expect(labels(el)).not.toContain('Text color')
      expect(editor.getHTML()).toBe('<p>a</p>')
      expect(() => editor.setContent(colored('textColor', '#d32f2f'))).toThrow()
    })

    it('when on: a palette of swatches + Default; picking sets it, the bar under the icon shows it', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { features: { textColor: true }, content: '<p>a</p>' })
      const options = dropdownOptions(el, 'Text color')
      expect(options).toHaveLength(16) // Default + 15 colours
      expect(options[0].textContent).toBe('Default')
      expect(options[6].getAttribute('aria-label')).toBe('Red')
      expect(options.some((o) => o.textContent === 'Custom…')).toBe(false) // custom is opt-in
      selectAll(el)
      pick(el, 'Text color', 'Red')
      expect(editor.getContent()).toEqual(colored('textColor', '#d32f2f'))
      expect(editor.getHTML()).toMatch(/^<p><span style="color: (#d32f2f|rgb\(211, 47, 47\));?">a<\/span><\/p>$/)
      expect((el.querySelector('.editor-indicator') as HTMLElement).style.backgroundColor).toBe('rgb(211, 47, 47)')
      pick(el, 'Text color', 'Default')
      expect(editor.getHTML()).toBe('<p>a</p>')
    })

    it('only palette colours are allowed (HTML: others dropped, JSON: rejected); rgb() is read', () => {
      const editor = createEditor(document.createElement('div'), { features: { textColor: true } })
      editor.setContent('<p><span style="color: rgb(211, 47, 47)">a</span><span style="color: #123456">b</span><span style="color: red">c</span></p>')
      expect(editor.getContent().doc.content).toEqual([
        { type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'textColor', attrs: { color: '#d32f2f' } }] }, { type: 'text', text: 'bc' }] },
      ])
      expect(() => editor.setContent(colored('textColor', '#123456'))).toThrow(/Colour/)
      expect(() => editor.setContent(colored('textColor', 'red; background: url(x)'))).toThrow(/Colour/)
    })

    it('custom: true adds "Custom…" (the browser colour picker) and allows any #rrggbb', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { features: { textColor: { custom: true } }, content: '<p>a</p>' })
      expect(dropdownOptions(el, 'Text color').at(-1)!.textContent).toBe('Custom…')
      selectAll(el)
      const input = el.querySelector('input[type=color]') as HTMLInputElement
      input.value = '#123456'
      input.dispatchEvent(new Event('change'))
      expect(editor.getContent()).toEqual(colored('textColor', '#123456'))
      editor.setContent(colored('textColor', '#abcdef'))
      expect(editor.getContent()).toEqual(colored('textColor', '#abcdef'))
    })

    it('takes your own palette; a bad palette is an error', () => {
      const el = document.createElement('div')
      createEditor(el, { features: { textColor: { colors: [{ label: 'Brand', color: '#FF6600' }] } } })
      expect(dropdownOptions(el, 'Text color').map((o) => o.getAttribute('aria-label') ?? o.textContent)).toEqual(['Default', 'Brand'])
      expect(() => createEditor(document.createElement('div'), { features: { textColor: { colors: [{ label: 'x', color: 'red' }] } } })).toThrow(/textColor/)
    })
  })

  describe('highlight (opt-in)', () => {
    it('is off by default: <mark> loses its highlight', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { content: '<p><mark>a</mark></p>' })
      expect(labels(el)).not.toContain('Highlight')
      expect(editor.getHTML()).toBe('<p>a</p>')
    })

    it('when on: picking a colour writes <mark style="background-color">; "No highlight" removes it', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { features: { highlight: true }, content: '<p>a</p>' })
      expect(dropdownOptions(el, 'Highlight')[0].textContent).toBe('No highlight')
      selectAll(el)
      pick(el, 'Highlight', 'Green')
      expect(editor.getContent()).toEqual(colored('highlight', '#c5e1a5'))
      expect(editor.getHTML()).toMatch(/^<p><mark style="background-color: (#c5e1a5|rgb\(197, 225, 165\));?">a<\/mark><\/p>$/)
      pick(el, 'Highlight', 'No highlight')
      expect(editor.getHTML()).toBe('<p>a</p>')
    })

    it('reads <mark> (plain → first palette colour) and background-color; text colour and highlight work together', () => {
      const editor = createEditor(document.createElement('div'), { features: { highlight: true, textColor: true } })
      editor.setContent('<p><mark>a</mark><span style="background-color: #b3e5fc; color: #1565c0">b</span><span style="background-color: transparent">c</span></p>')
      expect(editor.getContent().doc.content).toEqual([
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a', marks: [{ type: 'highlight', attrs: { color: '#fff59d' } }] },
            { type: 'text', text: 'b', marks: [{ type: 'textColor', attrs: { color: '#1565c0' } }, { type: 'highlight', attrs: { color: '#b3e5fc' } }] },
            { type: 'text', text: 'c' },
          ],
        },
      ])
      expect(contentToHTML(colored('highlight', '#fff59d'))).toMatch(/<mark style="background-color/)
    })
  })

  it('toolbar: both are icon dropdowns with a colour bar', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { textColor: true, highlight: true } })
    for (const title of ['Text color', 'Highlight']) {
      expect(toolbarButton(el, title).querySelector('.editor-indicator')).not.toBeNull()
    }
  })
})
