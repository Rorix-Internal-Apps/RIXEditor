import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { dropdownOptions, labels, pick, v } from '../testing.js'

const styles = [
  { label: 'Note box', className: 'note' },
  { label: 'Warning', className: 'warning' },
]

describe('styles (opt-in)', () => {
  const setup = (content: string) => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { styles }, content })
    return { el, editor }
  }

  it('is off by default (and a class is not kept)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p class="note">a</p>' })
    expect(labels(el)).not.toContain('Styles')
    expect(editor.getHTML()).toBe('<p class="note">a</p>') // kept as it was by keepUnknown, not as a style
    editor.destroy()
    expect(createEditor(document.createElement('div'), { content: '<p class="note">a</p>', features: { keepUnknown: false } }).getHTML()).toBe('<p>a</p>')
  })

  it('the dropdown sets one style on the paragraph or heading; Normal removes it', () => {
    const { el, editor } = setup('<p>a</p>')
    expect(dropdownOptions(el, 'Styles').map((o) => o.textContent)).toEqual(['Normal', 'Note box', 'Warning'])
    pick(el, 'Styles', 'Note box')
    expect(editor.getHTML()).toBe('<p class="note">a</p>')
    expect(editor.getContent().doc.content![0].attrs!.className).toBe('note')
    pick(el, 'Styles', 'Warning') // replaces, never two
    expect(editor.getHTML()).toBe('<p class="warning">a</p>')
    pick(el, 'Styles', 'Normal')
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('options show their own look (the label is drawn with the class)', () => {
    const { el } = setup('<p>a</p>')
    expect(el.querySelector('.editor-dropdown-styles .editor-option .editor-option-preview.note')!.textContent).toBe('Note box')
  })

  it('kept when a paragraph becomes a heading; loads from HTML (only listed classes) and JSON', () => {
    const { el, editor } = setup('<p class="note">a</p>')
    pick(el, 'Heading', 'Heading 2')
    expect(editor.getHTML()).toBe('<h2 class="note">a</h2>')
    editor.setContent('<p class="other warning">b</p><p class="other">c</p>')
    expect(editor.getContent().doc.content!.map((n) => n.attrs!.className)).toEqual(['warning', null]) // only listed classes are styles
    expect(editor.getHTML()).toBe('<p class="warning other">b</p><p class="other">c</p>') // the others are kept as they were (keepUnknown)
    editor.setContent(v({ type: 'doc', content: [{ type: 'paragraph', attrs: { className: 'note' }, content: [{ type: 'text', text: 'd' }] }] }))
    expect(editor.getHTML()).toBe('<p class="note">d</p>')
    expect(() => editor.setContent(v({ type: 'doc', content: [{ type: 'paragraph', attrs: { className: 'evil' } }] }))).toThrow(/Invalid style/)
  })

  it('true (as in contentToHTML): no menu, any safe class name is kept', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { styles: true } as object, content: '<p class="callout editor-x">a</p>' })
    expect(labels(el)).not.toContain('Styles')
    expect(editor.getHTML()).toBe('<p class="callout">a</p>')
  })

  it('rejects a bad setting', () => {
    const create = (value: unknown) => () => createEditor(document.createElement('div'), { features: { styles: value } as object })
    for (const bad of [[], [{ label: 'A', className: 'a b' }], [{ label: '', className: 'a' }], [{ label: 'A', className: 'editor-x' }], [{ label: 'A', className: 'a' }, { label: 'B', className: 'a' }]]) {
      expect(create(bad)).toThrow(/styles must be/)
    }
  })
})
