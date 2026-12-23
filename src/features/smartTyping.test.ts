import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { press, type, typingView, viewHTML as html } from '../testing.js'
import { smartTyping } from './smartTyping.js'
import { markdownShortcuts } from './markdownShortcuts.js'

const setup = (content = '<p></p>') => typingView(content, [smartTyping])

describe('smartTyping (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>a -- b</p>' })
    expect(editor.getHTML()).toBe('<p>a -- b</p>')
  })

  it('dashes, ellipsis, arrows and symbols', () => {
    expect(html(type(setup(), 'wait -- what...'))).toBe('<p>wait — what…</p>')
    expect(html(type(setup(), 'a -> b <- c'))).toBe('<p>a → b ← c</p>')
    expect(html(type(setup(), '(c) (R) (tm)'))).toBe('<p>© ® ™</p>')
  })

  it('curly quotes and apostrophes', () => {
    expect(html(type(setup(), `"Hi," she said. 'Ok' it's`))).toBe('<p>“Hi,” she said. ‘Ok’ it’s</p>')
  })

  it('never inside code', () => {
    expect(html(type(setup('<pre><code></code></pre>'), 'a -- "b" ->'))).toBe('<pre><code>a -- "b" -&gt;</code></pre>')
    expect(html(type(setup('<p><code>x</code></p>'), ' -- "b"'))).toBe('<p><code>x -- "b"</code></p>')
  })

  it('Backspace right after a replacement puts the typed text back', () => {
    const view = type(setup(), 'a --')
    expect(html(view)).toBe('<p>a —</p>')
    press(view, 'Backspace')
    expect(html(view)).toBe('<p>a --</p>')
  })

  it('with Markdown shortcuts: --- still makes a horizontal line', () => {
    expect(html(type(typingView('<p></p>', [markdownShortcuts, smartTyping]), '---'))).toBe('<hr><p></p>')
  })
})
