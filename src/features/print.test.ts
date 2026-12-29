import { describe, it, expect, vi } from 'vitest'
import { createEditor } from '../index.js'
import { key, labels, toolbarButton } from '../testing.js'

const title = 'Print (Ctrl/Cmd+P)'
const settle = () => new Promise((done) => setTimeout(done, 0))
/** The print frame, with its print() replaced (jsdom has none). */
const frame = () => {
  const iframe = document.querySelector<HTMLIFrameElement>('iframe.editor-print-frame')
  const printed = vi.fn()
  if (iframe) iframe.contentWindow!.print = printed
  return { iframe, printed }
}
const setup = (options = {}) => {
  document.querySelectorAll('iframe.editor-print-frame').forEach((f) => f.remove())
  const el = document.body.appendChild(document.createElement('div'))
  const editor = createEditor(el, { features: { print: true, link: true }, content: '<h2>Title</h2><p>Some <a href="https://x.io">text</a></p>', ...options })
  el.querySelector<HTMLElement>('.ProseMirror')!.focus()
  return { el, editor }
}

describe('print (opt-in)', () => {
  it('is off by default: no button, Ctrl+P is left to the browser', () => {
    const el = document.body.appendChild(document.createElement('div'))
    createEditor(el, { content: '<p>a</p>' })
    expect(labels(el)).not.toContain(title)
    expect(key(el, { key: 'p', ctrlKey: true, cancelable: true })).toBe(true) // not prevented
    expect(document.querySelector('iframe.editor-print-frame')).toBeNull()
  })

  it('the button prints the document only, in a hidden frame with the page styles, in the light theme', async () => {
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = '.app-style { color: red }'
    const { el, editor } = setup()
    toolbarButton(el, title).click()
    const { iframe, printed } = frame()
    expect(iframe).not.toBeNull()
    const doc = iframe!.contentDocument!
    const content = doc.querySelector<HTMLElement>('body > .editor-content')!
    expect(content.innerHTML).toBe(editor.getHTML())
    expect(content.dataset.theme).toBe('light')
    expect(doc.head.querySelector('style')?.textContent).toContain('.app-style')
    expect([...doc.adoptedStyleSheets[0].cssRules].map((rule) => rule.cssText).join()).toContain('@bottom-center { content: counter(page) " / " counter(pages)') // our page number, CSP-safe (no <style>)
    expect(iframe!.getAttribute('aria-hidden')).toBe('true')
    await settle()
    expect(printed).toHaveBeenCalledOnce()
    style.remove()
  })

  it('Ctrl/Cmd+P in the editor prints (also read-only); a second print replaces the first frame', async () => {
    const { el, editor } = setup()
    expect(key(el, { key: 'p', ctrlKey: true, cancelable: true })).toBe(false) // the browser's own print of the page is stopped
    const first = frame()
    await settle()
    expect(first.printed).toHaveBeenCalledOnce()
    editor.setEditable(false)
    expect(toolbarButton(el, title).disabled).toBe(false)
    expect(key(el, { key: 'p', ctrlKey: true, cancelable: true })).toBe(false) // (jsdom isn't a Mac: Ctrl)
    expect(document.querySelectorAll('iframe.editor-print-frame')).toHaveLength(1)
    expect(key(el, { key: 'P', ctrlKey: true, shiftKey: true, cancelable: true })).toBe(true) // Ctrl+Shift+P: not ours
  })

  it('is in the menu bar under File, and in the shortcuts help', () => {
    const { el } = setup({ features: { print: true, menuBar: true, shortcutHelp: true } })
    expect([...el.querySelectorAll('.editor-menubar-menu > button')].map((b) => b.textContent)).toContain('File')
    key(el, { key: '/', code: 'Slash', ctrlKey: true })
    expect(el.querySelector('.editor-shortcuts-panel')!.textContent).toContain('Print')
  })
})
