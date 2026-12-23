import { describe, it, expect } from 'vitest'
import { createEditor, type Content } from '../index.js'
import { key, labels, toolbarButton } from '../testing.js'

const title = 'Source (edit HTML)'
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('source view (opt-in)', () => {
  const setup = (content: string) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { sourceView: true }, content })
    const changes: Content[] = []
    editor.onChange((c) => changes.push(c))
    const box = () => el.querySelector<HTMLTextAreaElement>('.editor-source-text')!
    return { el, editor, changes, box, done: () => (editor.destroy(), el.remove()) }
  }

  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(labels(el)).not.toContain(title)
  })

  it('shows readable HTML (one block per line, nested blocks indented); other editing buttons are off', () => {
    const { el, box, done } = setup('<p>Hi <b>there</b></p><ul><li><p>one</p></li></ul>')
    toolbarButton(el, title).click()
    expect(box().hidden).toBe(false)
    expect(el.classList.contains('editor-source')).toBe(true)
    expect(box().value).toBe('<p>Hi <strong>there</strong></p>\n<ul>\n  <li><p>one</p></li>\n</ul>')
    expect(toolbarButton(el, title).disabled).toBe(false)
    expect(el.querySelector<HTMLButtonElement>('button[aria-label^="Bold"]')!.disabled).toBe(true)
    toolbarButton(el, title).click() // back without changes: the document is untouched
    expect(box().hidden).toBe(true)
    done()
  })

  it('with find and fullscreen: only Source and Fullscreen stay active; find closes; Ctrl/Cmd+F is left to the browser', () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { sourceView: true, findReplace: true, fullscreen: true }, content: '<p>hello</p>' })
    const find = () => toolbarButton(el, 'Find and replace (Ctrl/Cmd+F)')
    const panel = () => el.querySelector<HTMLElement>('.editor-find')
    find().click()
    expect(panel()!.hidden).toBe(false)
    toolbarButton(el, title).click()
    expect(panel()!.hidden).toBe(true) // closed
    expect([find().disabled, toolbarButton(el, title).disabled, toolbarButton(el, 'Fullscreen (Escape to exit)').disabled]).toEqual([true, false, false])
    const ctrlF = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true })
    el.querySelector('.editor-source-text')!.dispatchEvent(ctrlF)
    el.querySelector('.ProseMirror')!.dispatchEvent(ctrlF)
    expect([ctrlF.defaultPrevented, panel()!.hidden]).toEqual([false, true]) // not ours: the browser's find bar opens
    toolbarButton(el, title).click()
    expect(find().disabled).toBe(false) // back to normal
    editor.destroy()
    el.remove()
  })

  it('switching back cleans the HTML through the schema and puts it in as one Undo step', () => {
    const { el, editor, changes, box, done } = setup('<p>old</p>')
    toolbarButton(el, title).click()
    box().value = '<h2>New</h2><p onclick="x()">A <b>bold</b> <script>alert(1)</script><a href="javascript:x">link</a></p>'
    toolbarButton(el, title).click()
    expect(editor.getHTML()).toBe('<h2>New</h2><p>A <strong>bold</strong> link</p>')
    expect(changes).toHaveLength(1)
    key(el, { key: 'z', ctrlKey: true })
    expect(editor.getHTML()).toBe('<p>old</p>')
    done()
  })

  it('while typing, the document follows (so saves stay current)', async () => {
    const { el, editor, box, done } = setup('<p>old</p>')
    toolbarButton(el, title).click()
    box().value = '<p>typed</p>'
    box().dispatchEvent(new Event('input'))
    await wait(450)
    expect(editor.getHTML()).toBe('<p>typed</p>')
    done()
  })

  it("the app's read-only mode: the source can be read, not changed", () => {
    const { el, editor, box, done } = setup('<p>old</p>')
    editor.setEditable(false)
    toolbarButton(el, title).click()
    expect(box().readOnly).toBe(true)
    box().value = '<p>changed</p>'
    toolbarButton(el, title).click()
    expect(editor.getHTML()).toBe('<p>old</p>')
    done()
  })
})
