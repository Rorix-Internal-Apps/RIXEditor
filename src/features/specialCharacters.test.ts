import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { dropdownOptions, labels, pick, toolbarButton } from '../testing.js'

const title = 'Special characters'

describe('special characters (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain(title)
  })

  it('when on: an Ω dropdown with grouped characters (headings + tabs); picking one inserts it with the current styles', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { specialCharacters: true }, content: '<p><b>a</b></p>' })
    expect(toolbarButton(el, title).querySelector('svg')).not.toBeNull()
    const menu = toolbarButton(el, title).parentElement!
    expect([...menu.querySelectorAll('.editor-group-tab')].map((t) => t.textContent)).toEqual(['Currency', 'Text', 'Math', 'Arrows', 'Greek', 'Latin'])
    expect(menu.querySelectorAll('.editor-group-heading')).toHaveLength(6)
    const euro = dropdownOptions(el, title)[0]
    expect([euro.textContent, euro.title, euro.getAttribute('role')]).toEqual(['€', 'Euro', 'menuitem'])
    pick(el, title, 'Euro')
    expect(editor.getHTML()).toBe('<p><strong>€a</strong></p>')
  })

  it('own groups (characters as text, never HTML); bad config throws', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { specialCharacters: { groups: [{ label: 'Mine', characters: ['<b>', { char: '✓', name: 'Check' }] }] } } })
    const options = dropdownOptions(el, title)
    expect(options.map((o) => o.textContent)).toEqual(['<b>', '✓'])
    expect(options[0].querySelector('b')).toBeNull()
    expect(() => createEditor(document.createElement('div'), { features: { specialCharacters: { groups: [{ label: '', characters: [] }] } } })).toThrow(/group/)
    expect(() => createEditor(document.createElement('div'), { features: { specialCharacters: { groups: [{ label: 'x', characters: [''] }] } } })).toThrow(/character/)
  })
})
