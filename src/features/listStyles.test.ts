import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { dropdownOptions, labels, pick, toolbarButton, v } from '../testing.js'

const numbered = 'Numbered list style'
const bullet = 'Bullet list style'
const ol = (listStyle: string | null, more: { order?: number; reversed?: boolean } = {}): Content =>
  v({ type: 'doc', content: [{ type: 'ordered_list', attrs: { order: 1, listStyle, reversed: false, ...more }, content: [{ type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] }] }] })
const checked = (el: HTMLElement, title: string) => dropdownOptions(el, title).find((o) => o.getAttribute('aria-checked') === 'true')?.getAttribute('aria-label')

describe('list styles (opt-in)', () => {
  it('is off by default: no pickers, list-style-type in HTML is dropped', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<ol style="list-style-type: lower-alpha"><li><p>a</p></li></ol>' })
    expect(labels(el)).not.toContain(numbered)
    expect(editor.getHTML()).toBe('<ol><li><p>a</p></li></ol>')
  })

  it('when on: a picker right after each list button, with the styles', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { listStyles: true } })
    const names = labels(el)
    expect(names.slice(names.indexOf('Bullet list (Ctrl/Cmd+Shift+8)'), names.indexOf('Numbered list style') + 1)).toEqual(['Bullet list (Ctrl/Cmd+Shift+8)', bullet, 'Numbered list (Ctrl/Cmd+Shift+7)', numbered])
    expect(dropdownOptions(el, numbered).map((o) => o.getAttribute('aria-label'))).toEqual(['Numbers (1, 2, 3)', 'Lowercase letters (a, b, c)', 'Uppercase letters (A, B, C)', 'Lowercase Roman (i, ii, iii)', 'Uppercase Roman (I, II, III)'])
    expect(dropdownOptions(el, bullet).map((o) => o.getAttribute('aria-label'))).toEqual(['Filled circle', 'Empty circle', 'Square'])

    // Joined to its list button as one split button; the options are picture tiles with a tooltip.
    const group = toolbarButton(el, 'Numbered list (Ctrl/Cmd+Shift+7)').parentElement!
    expect(group.className).toBe('editor-split')
    expect(group.querySelector('.editor-dropdown-toggle')!.getAttribute('aria-label')).toBe(numbered)
    const tile = dropdownOptions(el, numbered)[0]
    expect(tile.querySelector('svg')).not.toBeNull()
    expect(tile.title).toBe('Numbers (1, 2, 3)')
  })

  it('a split picker stays alone (no group) when the layout puts it apart from its button', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { listStyles: true }, toolbar: ['numberedList', '|', 'numberedListStyle'] })
    expect(el.querySelector('.editor-split')).toBeNull()
  })

  it('picking a style on a paragraph makes a list with it; on a list it changes the style; default shows as 1. / ●', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { listStyles: true }, content: '<p>a</p>' })
    pick(el, numbered, 'Lowercase letters (a, b, c)')
    expect(editor.getContent()).toEqual(ol('lower-alpha'))
    expect(editor.getHTML()).toMatch(/^<ol style="list-style-type: lower-alpha;?"><li><p>a<\/p><\/li><\/ol>$/)
    expect(checked(el, numbered)).toBe('Lowercase letters (a, b, c)')
    pick(el, numbered, 'Uppercase Roman (I, II, III)')
    expect(editor.getContent()).toEqual(ol('upper-roman'))
    pick(el, bullet, 'Square') // from a numbered list: switches to a bullet list with that style
    expect(editor.getHTML()).toMatch(/^<ul style="list-style-type: square;?"><li><p>a<\/p><\/li><\/ul>$/)
    editor.setContent('<ul><li><p>a</p></li></ul>')
    expect(checked(el, bullet)).toBe('Filled circle')
    editor.setContent('<ol><li><p>a</p></li></ol>')
    expect(checked(el, numbered)).toBe('Numbers (1, 2, 3)')
  })

  it('reads list-style-type and the old type attribute from HTML; styles of the wrong kind or not allowed are dropped', () => {
    const editor = createEditor(document.createElement('div'), { features: { listStyles: { numbered: ['decimal', 'lower-roman'] } } })
    editor.setContent('<ol type="i"><li><p>a</p></li></ol>')
    expect(editor.getContent()).toEqual(ol('lower-roman'))
    editor.setContent('<ol style="list-style-type: lower-alpha"><li><p>a</p></li></ol>') // not in the configured list
    expect(editor.getContent()).toEqual(ol(null))
    editor.setContent('<ul style="list-style-type: lower-roman"><li><p>a</p></li></ul><ol style="list-style-type: square"><li><p>b</p></li></ol>')
    expect(editor.getHTML()).toBe('<ul><li><p>a</p></li></ul><ol><li><p>b</p></li></ol>')
    expect(() => editor.setContent(ol('lower-alpha'))).toThrow(/list style/)
    expect(contentToHTML(ol('upper-alpha'))).toMatch(/list-style-type: upper-alpha/)
  })

  it('own lists of styles; bad ones throw', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { listStyles: { bullet: ['square'], numbered: ['decimal', 'upper-alpha'] } } })
    expect(dropdownOptions(el, numbered).map((o) => o.getAttribute('aria-label'))).toEqual(['Numbers (1, 2, 3)', 'Uppercase letters (A, B, C)'])
    expect(dropdownOptions(el, bullet).map((o) => o.getAttribute('aria-label'))).toEqual(['Square'])
    expect(() => createEditor(document.createElement('div'), { features: { listStyles: { numbered: ['lower-greek' as never] } } })).toThrow(/listStyles.numbered/)
  })

  describe('Start at and Reverse order (in the numbered menu)', () => {
    const menuParts = (el: HTMLElement) => {
      const dropdown = toolbarButton(el, numbered).parentElement!
      return {
        section: dropdown.querySelector<HTMLElement>('.editor-fields')!,
        start: dropdown.querySelector<HTMLInputElement>('.editor-fields input[type="number"]')!,
        reverse: dropdown.querySelector<HTMLButtonElement>('.editor-fields [role="switch"]')!,
      }
    }
    const type = (input: HTMLInputElement, value: string) => {
      input.value = value
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }

    it('shown only in a numbered list; Start at sets <ol start>, bad numbers are ignored', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { features: { listStyles: true }, content: '<p>a</p>' })
      expect(menuParts(el).section.hidden).toBe(true)
      expect(menuParts(el).section.querySelector('.editor-fields-title')!.textContent).toBe('Numbering')
      editor.setContent('<ol><li><p>a</p></li></ol>') // (loading redraws the toolbar)
      const { section, start, reverse } = menuParts(el)
      expect(section.hidden).toBe(false)
      expect(start.value).toBe('1')
      expect(reverse.getAttribute('aria-checked')).toBe('false')
      type(start, '5')
      expect(editor.getContent()).toEqual(ol(null, { order: 5 }))
      expect(editor.getHTML()).toBe('<ol start="5"><li><p>a</p></li></ol>')
      for (const bad of ['-2', '1.5', '']) type(start, bad)
      expect(editor.getContent()).toEqual(ol(null, { order: 5 }))
    })

    it('Reverse order switches <ol reversed> on and off', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { features: { listStyles: true }, content: '<ol><li><p>a</p></li></ol>' })
      const { reverse } = menuParts(el)
      expect(reverse.getAttribute('aria-label') ?? reverse.parentElement!.textContent).toContain('Reverse order')
      reverse.click()
      expect(editor.getContent()).toEqual(ol(null, { reversed: true }))
      expect(editor.getHTML()).toBe('<ol reversed=""><li><p>a</p></li></ol>')
      expect(reverse.getAttribute('aria-checked')).toBe('true')
      reverse.click()
      expect(editor.getHTML()).toBe('<ol><li><p>a</p></li></ol>')
    })

    it('keyboard: Tab from the style tiles goes to Start at; Enter applies and closes; Escape closes', () => {
      const el = document.body.appendChild(document.createElement('div'))
      const editor = createEditor(el, { features: { listStyles: true }, content: '<ol><li><p>a</p></li></ol>' })
      const toggle = toolbarButton(el, numbered)
      const { start } = menuParts(el)
      const press = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
      toggle.focus()
      press('ArrowDown') // opens, focus on the current tile
      press('Tab')
      expect(document.activeElement).toBe(start)
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
      start.dispatchEvent(arrow)
      expect(arrow.defaultPrevented).toBe(false) // arrows keep changing the number
      start.value = '3'
      press('Enter')
      expect(editor.getContent()).toEqual(ol(null, { order: 3 }))
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      toggle.focus()
      press('ArrowDown')
      press('Tab')
      press('Escape')
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(toggle)
      editor.destroy()
      el.remove()
    })

    it('loads start and reversed from HTML and JSON; bad JSON is rejected', () => {
      const editor = createEditor(document.createElement('div'), { features: { listStyles: true } })
      editor.setContent('<ol reversed start="3" type="a"><li><p>a</p></li></ol>')
      expect(editor.getContent()).toEqual(ol('lower-alpha', { order: 3, reversed: true }))
      expect(() => editor.setContent(ol(null, { reversed: 'yes' as never }))).toThrow(/reversed/)
      expect(contentToHTML(ol(null, { reversed: true }))).toBe('<ol reversed=""><li><p>a</p></li></ol>')
    })

    it('can be turned off: { startAt: false, reversed: false } (reversed is then not kept at all)', () => {
      const el = document.createElement('div')
      const editor = createEditor(el, { features: { listStyles: { startAt: false, reversed: false } }, content: '<ol reversed><li><p>a</p></li></ol>' })
      expect(toolbarButton(el, numbered).parentElement!.querySelector('.editor-fields')).toBeNull()
      expect(editor.getHTML()).toBe('<ol><li><p>a</p></li></ol>')
      expect(() => createEditor(document.createElement('div'), { features: { listStyles: { reversed: 'yes' as never } } })).toThrow(/listStyles.reversed/)
    })
  })
})
