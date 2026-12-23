import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { key, labels, toolbarButton } from '../testing.js'

const title = 'Fullscreen (Escape to exit)'

describe('fullscreen (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain(title)
  })

  it('the button fills the window and stops the page scrolling; the button or Escape switches back', () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { fullscreen: true }, content: '<p>a</p>' })
    const page = document.documentElement
    toolbarButton(el, title).click()
    expect(el.classList.contains('editor-fullscreen')).toBe(true)
    expect(page.classList.contains('editor-fullscreen-page')).toBe(true)
    expect(toolbarButton(el, title).getAttribute('aria-pressed')).toBe('true')
    key(el, { key: 'Escape' })
    expect(el.classList.contains('editor-fullscreen')).toBe(false)
    expect(page.classList.contains('editor-fullscreen-page')).toBe(false)
    toolbarButton(el, title).click()
    editor.setEditable(false) // still works read-only
    expect(toolbarButton(el, title).disabled).toBe(false)
    key(el, { key: 'Escape' })
    expect(el.classList.contains('editor-fullscreen')).toBe(false)
    toolbarButton(el, title).click()
    editor.destroy() // leaves the page as it was
    expect(page.classList.contains('editor-fullscreen-page')).toBe(false)
    expect(el.classList.contains('editor-fullscreen')).toBe(false)
    el.remove()
  })
})
