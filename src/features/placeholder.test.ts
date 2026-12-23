import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'

const hint = (el: HTMLElement) => el.querySelector('.editor-placeholder')?.getAttribute('data-placeholder') ?? null

describe('placeholder (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(hint(el)).toBeNull()
  })

  it('shows its text only while the editor is empty, and is never saved', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { placeholder: 'Write a comment…' } })
    expect(hint(el)).toBe('Write a comment…')
    expect(el.querySelector('.ProseMirror')!.getAttribute('aria-placeholder')).toBe('Write a comment…')
    expect(editor.getHTML()).toBe('<p></p>')
    editor.setContent('<p>a</p>')
    expect(hint(el)).toBeNull()
    editor.setContent('<p></p><p></p>') // two lines is not empty
    expect(hint(el)).toBeNull()
  })

  it('true = default text; bad values throw', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { placeholder: true } })
    expect(hint(el)).toBe('Start writing…')
    expect(() => createEditor(document.createElement('div'), { features: { placeholder: '  ' } })).toThrow(/placeholder/)
  })
})
