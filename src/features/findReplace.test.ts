import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { schema } from '../index.js'
import { findMatches } from './findReplace.js'
import { key, labels, toolbarButton } from '../testing.js'

const title = 'Find and replace (Ctrl/Cmd+F)'
const doc = (html: string) => {
  const editor = createEditor(document.createElement('div'), { content: html, features: { underline: true } })
  return schema.nodeFromJSON(editor.getContent().doc)
}

describe('find (findMatches)', () => {
  it('finds across bold/italic, ignores case unless asked, whole words on request', () => {
    const d = doc('<p>Cat <b>ca</b>t, concatenate. CAT</p><p>cat</p>')
    expect(findMatches(d, 'cat', false, false)).toHaveLength(5) // Cat, ca|t, conCATenate, CAT, cat
    expect(findMatches(d, 'cat', true, false)).toHaveLength(3) // ca|t, concatenate, cat
    expect(findMatches(d, 'cat', false, true)).toHaveLength(4) // not concatenate
    expect(findMatches(d, '', false, false)).toEqual([])
    expect(findMatches(doc('<p>a.b a+b</p>'), 'a.b', false, false)).toHaveLength(1) // the search is text, not a pattern
  })
})

describe('find and replace (opt-in)', () => {
  const setup = (content: string) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { findReplace: true }, content })
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    const panel = () => el.querySelector<HTMLElement>('.editor-find')!
    const field = (label: string) => panel().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
    const button = (label: string) => panel().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
    const type = (label: string, value: string) => {
      field(label).value = value
      field(label).dispatchEvent(new Event('input'))
    }
    const count = () => panel().querySelector('.editor-find-count')!.textContent
    const marked = () => [...el.querySelectorAll('.editor-find-match')].map((m) => m.textContent)
    return { el, editor, panel, field, button, type, count, marked, done: () => (editor.destroy(), el.remove()) }
  }

  it('is off by default (Ctrl/Cmd+F stays the browser\'s)', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain(title)
  })

  it('Ctrl/Cmd+F opens the panel under the toolbar; typing highlights matches; Enter / Shift+Enter move; Escape closes', () => {
    const { el, panel, field, type, count, marked, done } = setup('<p>one two one</p><p>One</p>')
    key(el, { key: 'f', ctrlKey: true })
    expect(panel().hidden).toBe(false)
    expect(panel().previousElementSibling!.classList.contains('editor-toolbar')).toBe(true)
    expect(document.activeElement).toBe(field('Find'))
    type('Find', 'one')
    expect(marked()).toEqual(['one', 'one', 'One'])
    expect(count()).toBe('1 of 3')
    field('Find').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(count()).toBe('2 of 3')
    field('Find').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
    field('Find').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
    expect(count()).toBe('3 of 3') // wraps around
    const matchCase = [...panel().querySelectorAll('label')].find((l) => l.textContent!.trim() === 'Match case')!
    matchCase.querySelector('input')!.click()
    expect(marked()).toEqual(['one', 'one'])
    type('Find', 'zzz')
    expect(count()).toBe('No results')
    field('Find').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panel().hidden).toBe(true)
    expect(marked()).toEqual([])
    done()
  })

  it('Replace (current, then the next is current) and Replace all (one Undo step)', () => {
    const { el, editor, button, type, count, done } = setup('<p>a cat, a <b>cat</b>, a cat</p>')
    toolbarButton(el, title).click()
    type('Find', 'cat')
    type('Replace with', 'dog')
    button('Replace').click()
    expect(editor.getHTML()).toBe('<p>a dog, a <strong>cat</strong>, a cat</p>')
    expect(count()).toBe('1 of 2')
    button('Replace all').click()
    expect(editor.getHTML()).toBe('<p>a dog, a <strong>dog</strong>, a dog</p>')
    expect(count()).toBe('No results')
    key(el, { key: 'z', ctrlKey: true })
    expect(editor.getHTML()).toBe('<p>a dog, a <strong>cat</strong>, a cat</p>')
    done()
  })

  it('read-only: finds, but Replace is off', () => {
    const { el, editor, field, button, type, count, done } = setup('<p>cat cat</p>')
    editor.setEditable(false)
    toolbarButton(el, title).click()
    type('Find', 'cat')
    expect(count()).toBe('1 of 2')
    expect(field('Replace with').disabled).toBe(true)
    expect(button('Replace all').disabled).toBe(true)
    done()
  })
})
