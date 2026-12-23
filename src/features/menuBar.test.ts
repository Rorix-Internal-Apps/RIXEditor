import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import '../testing.js'

const titles = (el: HTMLElement) => [...el.querySelectorAll('.editor-menubar-title')].map((t) => t.textContent)
const panel = (el: HTMLElement, label: string) => el.querySelector<HTMLElement>(`.editor-menubar-panel[aria-label="${label}"]`)!
const items = (el: HTMLElement, label: string) => [...panel(el, label).querySelectorAll('.editor-menu-label')].map((l) => l.textContent)
const title = (el: HTMLElement, label: string) => [...el.querySelectorAll<HTMLButtonElement>('.editor-menubar-title')].find((t) => t.textContent === label)!
const item = (el: HTMLElement, menu: string, label: string) =>
  [...panel(el, menu).querySelectorAll('.editor-menu-label')].find((l) => l.textContent === label)!.parentElement as HTMLButtonElement

describe('menu bar (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(el.querySelector('.editor-menubar')).toBeNull()
  })

  it('shows menus with the commands of the features that are on, above the toolbar', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { menuBar: true, link: true } })
    expect(titles(el)).toEqual(['Edit', 'Insert', 'Format']) // View is empty (no source view, no fullscreen): left out
    expect(items(el, 'Edit')).toEqual(['Undo', 'Redo', 'Select all'])
    expect(items(el, 'Insert')).toEqual(['Link'])
    expect(items(el, 'Format')).toEqual(['Bold', 'Italic', 'Heading', 'Bullet list', 'Numbered list'])
    expect(el.querySelector('.editor-menubar')!.nextElementSibling!.classList.contains('editor-toolbar')).toBe(true)
  })

  it('runs a command and closes; one menu open at a time; Escape closes', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { menuBar: true }, content: '<p>Hello</p>' })
    title(el, 'Edit').click()
    expect(panel(el, 'Edit').hidden).toBe(false)
    item(el, 'Edit', 'Select all').click()
    expect(panel(el, 'Edit').hidden).toBe(true)
    title(el, 'Format').click()
    item(el, 'Format', 'Bold').click()
    expect(editor.getHTML()).toBe('<p><strong>Hello</strong></p>')

    title(el, 'Edit').click()
    title(el, 'Format').dispatchEvent(new MouseEvent('mouseenter'))
    expect([panel(el, 'Edit').hidden, panel(el, 'Format').hidden]).toEqual([true, false])
    item(el, 'Format', 'Italic').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panel(el, 'Format').hidden).toBe(true)
  })

  it('read-only: editing items are disabled, Select all is not', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { menuBar: true }, content: '<p>Hello</p>' })
    editor.setEditable(false)
    expect(item(el, 'Format', 'Bold').disabled).toBe(true)
    expect(item(el, 'Edit', 'Select all').disabled).toBe(false)
  })
})
