import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'

const footer = (el: HTMLElement) => el.querySelector('.editor-footer')?.textContent ?? null

describe('word count (opt-in)', () => {
  it('is off by default (but getStats always works)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>Hello <b>big</b> world</p><p>Again</p>' })
    expect(footer(el)).toBeNull()
    expect(editor.getStats()).toEqual({ words: 4, characters: 20 }) // "Hello big world" (15) + "Again" (5): no break between blocks
  })

  it('shows words and characters under the text and follows the content; destroy removes it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { wordCount: true }, content: '<p>One</p>' })
    expect(footer(el)).toBe('1 word · 3 characters')
    editor.setContent('<p>Hi there 👋🏽, café!</p>')
    expect(footer(el)).toBe('3 words · 17 characters') // the emoji with skin tone is one character, not a word
    editor.setContent('<p></p>')
    expect(footer(el)).toBe('0 words · 0 characters')
    editor.destroy()
    expect(footer(el)).toBeNull()
  })
})
