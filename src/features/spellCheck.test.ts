import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'

const text = (el: HTMLElement) => el.querySelector<HTMLElement>('.ProseMirror')!

describe('spell check (opt-in)', () => {
  it("is off by default: the browser's default (no attribute set)", () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(text(el).hasAttribute('spellcheck')).toBe(false)
  })

  it('on: the browser checks the text, in the given language', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { spellCheck: true } })
    expect([text(el).getAttribute('spellcheck'), text(el).hasAttribute('lang')]).toEqual(['true', false])
    const gb = document.createElement('div')
    createEditor(gb, { features: { spellCheck: { lang: 'en-GB' } } })
    expect([text(gb).getAttribute('spellcheck'), text(gb).getAttribute('lang')]).toEqual(['true', 'en-GB'])
  })

  it('skips code blocks and inline code, without changing the saved HTML', () => {
    const el = document.createElement('div')
    const html = '<p>Teh <code>fooBar</code></p><pre><code>cnost x = 1</code></pre>'
    const editor = createEditor(el, { features: { spellCheck: true, codeBlock: true, code: true }, content: html })
    expect(el.querySelector('pre')!.getAttribute('spellcheck')).toBe('false')
    expect([...el.querySelectorAll('p [spellcheck="false"]')].map((n) => n.textContent)).toEqual(['fooBar']) // "Teh" is checked
    expect(editor.getHTML()).not.toContain('spellcheck')
  })

  it('rejects a bad setting', () => {
    const create = (spellCheck: unknown) => () => createEditor(document.createElement('div'), { features: { spellCheck } as object })
    expect(create({ lang: 'en GB"' })).toThrow(/spellCheck must be/)
    expect(create({})).toThrow(/spellCheck must be/)
  })
})
