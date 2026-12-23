import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import { key, labels, selectText, toolbarButton } from '../testing.js'

const title = 'Format painter: copy the look, then select text (Escape cancels)'
const tick = () => new Promise((resolve) => setTimeout(resolve))
const mouseup = (el: HTMLElement) => el.querySelector('.ProseMirror')!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))

describe('format painter (opt-in)', () => {
  const setup = (content: string) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { formatPainter: true, underline: true, link: true }, content })
    return { el, editor, done: () => (editor.destroy(), el.remove()) }
  }

  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain(title)
  })

  it('copies the styles where the selection starts and gives them to the next selection (others removed), then turns off', async () => {
    const { el, editor, done } = setup('<p><strong><em>Look</em></strong> plain <u>under</u></p>')
    selectText(el, 'Look')
    toolbarButton(el, title).click()
    expect(toolbarButton(el, title).getAttribute('aria-pressed')).toBe('true')
    expect(el.classList.contains('editor-painting')).toBe(true)
    selectText(el, 'under')
    mouseup(el)
    await tick()
    expect(editor.getHTML()).toBe('<p><strong><em>Look</em></strong> plain <strong><em>under</em></strong></p>')
    expect(toolbarButton(el, title).getAttribute('aria-pressed')).toBe('false')
    expect(el.classList.contains('editor-painting')).toBe(false)
    key(el, { key: 'z', ctrlKey: true }) // one Undo step
    expect(editor.getHTML()).toBe('<p><strong><em>Look</em></strong> plain <u>under</u></p>')
    done()
  })

  it('keyboard: releasing Shift after selecting applies it; links are not copied; Escape cancels', () => {
    const { el, editor, done } = setup('<p><a href="https://x.io"><strong>Link</strong></a> other words</p>')
    selectText(el, 'Link')
    toolbarButton(el, title).click()
    selectText(el, 'other')
    el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
    expect(editor.getHTML()).toBe('<p><a href="https://x.io"><strong>Link</strong></a> <strong>other</strong> words</p>')
    toolbarButton(el, title).click()
    key(el, { key: 'Escape' })
    expect(toolbarButton(el, title).getAttribute('aria-pressed')).toBe('false')
    done()
  })
})
