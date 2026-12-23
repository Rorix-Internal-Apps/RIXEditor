import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { dropdownOptions, labels, pick, toolbarButton } from '../testing.js'

const title = 'Emoji'

describe('emoji (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain(title)
  })

  it('when on: a built-in grid in 6 groups with tabs; picking one inserts it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { emoji: true }, content: '<p>a</p>' })
    const menu = toolbarButton(el, title).parentElement!
    expect([...menu.querySelectorAll('.editor-group-tab')].map((t) => t.textContent)).toEqual(['Smileys', 'Gestures', 'Hearts & symbols', 'Nature', 'Food', 'Objects'])
    expect(dropdownOptions(el, title).length).toBeGreaterThan(140)
    pick(el, title, '👍')
    expect(editor.getHTML()).toBe('<p>👍a</p>')
  })

  it('inside a code block it inserts plain text', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { emoji: true, codeBlock: true }, content: '<pre><code>x</code></pre>' })
    pick(el, title, '🚀')
    expect(editor.getHTML()).toBe('<pre><code>🚀x</code></pre>')
  })

  it('own groups; bad config throws', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { emoji: { groups: [{ label: 'Team', emoji: ['✅', '🚀'] }] } } })
    expect(dropdownOptions(el, title).map((o) => o.textContent)).toEqual(['✅', '🚀'])
    expect(() => createEditor(document.createElement('div'), { features: { emoji: { groups: [{ label: 'x', emoji: [1 as never] }] } } })).toThrow(/emoji group/)
  })
})
