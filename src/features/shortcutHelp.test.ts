import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { key, labels, toolbarButton } from '../testing.js'

const title = 'Keyboard shortcuts (Ctrl/Cmd+/)'
/** The open list as [action, keys] rows (jsdom isn't a Mac: Ctrl). */
const rows = (el: HTMLElement) => [...el.querySelectorAll('.editor-shortcuts tr:not([hidden])')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent))
const panel = (el: HTMLElement) => el.querySelector<HTMLElement>('.editor-shortcuts-panel')
/** The group names shown, in order. */
const groups = (el: HTMLElement) => [...el.querySelectorAll('.editor-shortcuts:not([hidden]) caption')].map((c) => c.textContent)
const closeButton = (el: HTMLElement) => [...panel(el)!.querySelectorAll('button')].find((b) => b.textContent === 'Close')!

describe('keyboard shortcuts help (opt-in)', () => {
  it('is off by default: no button, Ctrl+/ does nothing', () => {
    const el = document.body.appendChild(document.createElement('div'))
    createEditor(el)
    expect(labels(el)).not.toContain(title)
    key(el, { key: '/', ctrlKey: true })
    expect(el.querySelector('.editor-shortcuts')).toBeNull()
    el.remove()
  })

  it('Ctrl+/ lists the shortcuts of the features that are on (from their tooltips, plus keys without a button)', () => {
    const el = document.body.appendChild(document.createElement('div'))
    createEditor(el, { features: { shortcutHelp: true, underline: true, table: true, checklist: true, heading: { levels: [1, 2] } }, content: '<p>a</p>' })
    key(el, { key: '/', ctrlKey: true })
    const list = rows(el)
    for (const row of [
      ['Bold', 'Ctrl+B'], ['Italic', 'Ctrl+I'], ['Underline', 'Ctrl+U'], ['Undo', 'Ctrl+Z'], ['Redo', 'Ctrl+Y / Ctrl+Shift+Z'],
      ['Bullet list', 'Ctrl+Shift+8'], ['Numbered list', 'Ctrl+Shift+7'], ['Select all', 'Ctrl+A'],
      ['Paragraph', 'Ctrl+Alt+0'], ['Heading 1, 2', 'Ctrl+Alt+1 / 2'], ['Line break', 'Shift+Enter'],
      ['Indent / outdent a list item', 'Tab / Shift+Tab'], ['Tick a checklist item', 'Ctrl+Enter'], ['Next / previous table cell', 'Tab / Shift+Tab'],
      ['Paste as plain text', 'Ctrl+Shift+V'], ['Go to the toolbar', 'Alt+F10'], ['Keyboard shortcuts', 'Ctrl+/'],
    ]) expect(list).toContainEqual(row)
    expect(list.map(([label]) => label)).not.toContain('Strikethrough') // off: not listed
    expect(panel(el)!.getAttribute('role')).toBe('dialog')
    expect(groups(el)).toEqual(['Text', 'Blocks & lists', 'Editing', 'Moving around'])
    expect(document.activeElement).toBe(panel(el)!.querySelector('input[type=search]')) // focus on the search box
    const magnifier = panel(el)!.querySelector('.editor-shortcuts-find > .editor-shortcuts-icon')!
    expect(magnifier.querySelector('svg')).not.toBeNull() // inside the box (its label), before the text
    expect(magnifier.getAttribute('aria-hidden')).toBe('true') // looks only: the box keeps its name
    el.remove()
  })

  it('the button opens it, Close and Escape close it; it works read-only (information only)', () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { shortcutHelp: true }, content: '<p>a</p>' })
    toolbarButton(el, title).click()
    expect(panel(el)?.hidden).toBe(false)
    closeButton(el).click()
    expect(el.querySelector('.editor-shortcuts')).toBeNull()
    editor.setEditable(false)
    expect(toolbarButton(el, title).disabled).toBe(false)
    key(el, { key: '/', ctrlKey: true })
    expect(rows(el).length).toBeGreaterThan(3)
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) // in the panel
    expect(el.querySelector('.editor-shortcuts')).toBeNull()
    el.remove()
  })

  it('no toolbar: still opens with Ctrl+/, without the "Go to the toolbar" row', () => {
    const el = document.body.appendChild(document.createElement('div'))
    createEditor(el, { features: { shortcutHelp: true }, toolbar: false, content: '<p>a</p>' })
    key(el, { key: '/', ctrlKey: true })
    expect(rows(el).map(([label]) => label)).not.toContain('Go to the toolbar')
    expect(rows(el)).toContainEqual(['Bold', 'Ctrl+B'])
    el.remove()
  })

  it('the search box filters the rows (by action or key), hides empty groups and says when nothing matches', () => {
    const el = document.body.appendChild(document.createElement('div'))
    createEditor(el, { features: { shortcutHelp: true }, content: '<p>a</p>' })
    key(el, { key: '/', ctrlKey: true })
    const search = document.activeElement as HTMLInputElement
    const type = (text: string) => ((search.value = text), search.dispatchEvent(new Event('input')))
    type('BOLD')
    expect(rows(el)).toEqual([['Bold', 'Ctrl+B']])
    expect(groups(el)).toEqual(['Text'])
    type('cmd+shift+z') // the written form works too (Ctrl/Cmd)
    expect(rows(el).map(([label]) => label)).toEqual(['Redo'])
    expect(el.querySelector<HTMLElement>('.editor-shortcuts-none')!.hidden).toBe(true)
    type('nothing like this')
    expect(rows(el)).toEqual([])
    expect(el.querySelector<HTMLElement>('.editor-shortcuts-none')!.hidden).toBe(false)
    type('')
    expect(rows(el).length).toBeGreaterThan(5)
    el.remove()
  })

  it('lists the keys features have without a button (markdown typing, slash menu, mentions, drag handle, find)', () => {
    const el = document.body.appendChild(document.createElement('div'))
    createEditor(el, {
      features: { shortcutHelp: true, markdownShortcuts: true, slashMenu: true, mentions: [{ id: '1', label: 'Ada' }], dragHandle: { moveUp: 'Alt-Shift-ArrowUp', moveDown: false }, findReplace: true },
      content: '<p>a</p>',
    })
    key(el, { key: '/', ctrlKey: true })
    const list = rows(el)
    for (const row of [
      ['Heading (## for level 2…)', '# + Space'], ['Bullet list', '- + Space'], ['Bold', '**text**'], ['Insert menu (at a line start)', '/'],
      ['Mention someone', '@'], ['Move the block up', 'Alt+Shift+↑'], ['Next / previous match (in Find)', 'Enter / Shift+Enter'], ['Find and replace', 'Ctrl+F'],
    ]) expect(list).toContainEqual(row)
    expect(list.map(([label]) => label)).not.toContain('Move the block down') // turned off
    expect(list.map(([label]) => label)).not.toContain('Strikethrough') // not on: no ~~text~~
    expect(groups(el)).toEqual(['Text', 'Blocks & lists', 'Editing', 'While typing', 'Moving around'])
    el.remove()
  })
})
