import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { ctrl, dropdownOptions, labels, toolbarButton, v } from '../testing.js'

const templates = [
  { title: 'Meeting notes', description: 'Date, attendees, actions', icon: '📝', content: '<h2>Meeting notes</h2><ul><li><p>Point</p></li></ul>' },
  { title: 'Sign-off', content: v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Kind regards' }] }] }) },
]

const setup = (content: string, list: unknown = templates) => {
  const el = document.createElement('div')
  document.body.append(el)
  const editor = createEditor(el, { features: { templates: list } as object, content })
  return { el, editor }
}
const option = (el: HTMLElement, title: string) =>
  dropdownOptions(el, 'Insert template').find((o) => (o.querySelector('.editor-option-name') ?? o).textContent === title)!

describe('templates (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain('Insert template')
  })

  it('the menu shows icon, title and description, as text and as actions', () => {
    const { el } = setup('<p></p>')
    const meeting = option(el, 'Meeting notes')
    expect(meeting.querySelector('.editor-option-symbol')!.textContent).toBe('📝')
    expect(meeting.querySelector('.editor-option-description')!.textContent).toBe('Date, attendees, actions')
    expect(meeting.getAttribute('role')).toBe('menuitem')
    expect(meeting.hasAttribute('aria-checked')).toBe(false)
    expect(option(el, 'Sign-off').querySelector('.editor-option-description')).toBeNull()
    expect(el.querySelector('.editor-menu-search')).toBeNull() // only from 9 templates
  })

  it('inserts at the cursor: blocks keep their type in an empty line; one Undo step', () => {
    const { el, editor } = setup('<p></p>')
    option(el, 'Meeting notes').click()
    expect(editor.getHTML()).toBe('<h2>Meeting notes</h2><ul><li><p>Point</p></li></ul>')
    ctrl(el, 'z')
    expect(editor.getHTML()).toBe('<p></p>')
  })

  it('a one-line template joins the line at the cursor (JSON content)', () => {
    const { el, editor } = setup('<p>Hello</p>')
    option(el, 'Sign-off').click() // cursor at the start of the document
    expect(editor.getHTML()).toBe('<p>Kind regardsHello</p>')
  })

  it('content is cleaned like setContent: only what the schema knows', () => {
    const { el, editor } = setup('<p></p>', [{ title: 'Bad', content: '<p onclick="x()">a<script>alert(1)</script><img src=x onerror=y></p>' }])
    option(el, 'Bad').click()
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('search box from 9 templates: filters by title and description; Enter inserts the first match', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ title: `T${i}`, description: i === 5 ? 'invoice layout' : undefined, content: `<p>t${i}</p>` }))
    const { el, editor } = setup('<p></p>', many)
    toolbarButton(el, 'Insert template').click()
    const search = el.querySelector<HTMLInputElement>('.editor-menu-search')!
    expect(document.activeElement).toBe(search)
    search.value = 'INVOICE'
    search.dispatchEvent(new Event('input'))
    expect(dropdownOptions(el, 'Insert template').filter((o) => !o.hidden).map((o) => o.querySelector('.editor-option-name')!.textContent)).toEqual(['T5'])
    search.value = 'zzz'
    search.dispatchEvent(new Event('input'))
    expect((el.querySelector('.editor-menu-empty') as HTMLElement).hidden).toBe(false)
    search.value = 't7'
    search.dispatchEvent(new Event('input'))
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(editor.getHTML()).toBe('<p>t7</p>')
  })

  it('a template that does not fit the enabled features, or a bad setting, throws at createEditor', () => {
    const create = (value: unknown) => () => createEditor(document.createElement('div'), { features: { templates: value } as object })
    expect(create([{ title: 'T', content: v({ type: 'doc', content: [{ type: 'table' }] }) }])).toThrow(/Template "T"/)
    for (const bad of [[], [{ title: '', content: 'a' }], [{ title: 'A' }], [{ title: 'A', content: 'a', icon: 'not an icon, a sentence' }]]) {
      expect(create(bad)).toThrow(/templates must be/)
    }
  })

  it('true (as in contentToHTML): no menu', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { templates: true } as object })
    expect(labels(el)).not.toContain('Insert template')
  })
})
