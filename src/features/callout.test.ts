import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { dropdownOptions, key, labels, pick, selectAll, toolbarButton, type, typingView, v, opensWithout } from '../testing.js'
import { slashMenu } from './slashMenu.js'

const box = (kind: string, text = 'a') => v({ type: 'doc', content: [{ type: 'callout', attrs: { kind }, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }] })
const setup = (content: string) => {
  const el = document.createElement('div')
  return { el, editor: createEditor(el, { features: { callout: true }, content }) }
}

describe('callout (opt-in)', () => {
  it('is off by default: no dropdown, a loaded callout keeps only its text, callout JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<aside data-callout="tip"><p>a</p></aside>' })
    expect(labels(el)).not.toContain('Callout')
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(opensWithout(editor, box('info'))).toBe(true)
    const listed = document.createElement('div')
    createEditor(listed, { toolbar: ['callout', 'bold'] }) // listed while off: skipped
    expect(listed.querySelector('[data-command="callout"]')).toBeNull()
  })

  it('the dropdown wraps the line in a callout of the chosen kind, switches the kind, and removes it', () => {
    const { el, editor } = setup('<p>a</p>')
    expect(dropdownOptions(el, 'Callout').map((o) => o.textContent)).toEqual(['Info', 'Tip', 'Warning', 'Error', 'Remove callout'])
    expect(dropdownOptions(el, 'Callout')[4].disabled).toBe(true) // nothing to remove yet
    pick(el, 'Callout', 'Warning')
    expect(editor.getContent()).toEqual(box('warning'))
    expect(editor.getHTML()).toBe('<aside data-callout="warning" role="note"><p>a</p></aside>')
    expect(dropdownOptions(el, 'Callout').find((o) => o.textContent === 'Warning')!.getAttribute('aria-checked')).toBe('true')
    pick(el, 'Callout', 'Error') // switches, never nests
    expect(editor.getContent()).toEqual(box('error'))
    pick(el, 'Callout', 'Remove callout')
    expect(editor.getHTML()).toBe('<p>a</p>')
  })

  it('each kind in the menu is drawn as a small callout of that kind (its colour and icon)', () => {
    const { el } = setup('<p>a</p>')
    const previews = dropdownOptions(el, 'Callout').map((o) => o.querySelector('.editor-callout-preview')?.className)
    expect(previews).toEqual(['info', 'tip', 'warning', 'error'].map((k) => `editor-option-preview editor-callout-preview editor-callout-${k}`).concat(undefined as never))
  })

  it('wraps every selected block, a whole list from a list line; Enter on an empty last line leaves it', () => {
    const { el, editor } = setup('<h2>a</h2><p>b</p>')
    selectAll(el)
    pick(el, 'Callout', 'Tip')
    expect(editor.getHTML()).toBe('<aside data-callout="tip" role="note"><h2>a</h2><p>b</p></aside>')

    const list = setup('<ul><li><p>a</p></li></ul>')
    pick(list.el, 'Callout', 'Info')
    expect(list.editor.getHTML()).toBe('<aside data-callout="info" role="note"><ul><li><p>a</p></li></ul></aside>')

    const leave = setup('<aside data-callout="info"><p></p></aside><p>b</p>') // the cursor starts in the empty line
    key(leave.el, { key: 'Enter' })
    expect(leave.editor.getHTML()).toBe('<p></p><p>b</p>')
  })

  it('loads only known kinds: an unknown kind keeps the text, bad JSON is rejected', () => {
    const { editor } = setup('<aside data-callout="party"><p>a</p></aside>')
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(opensWithout(editor, box('party'))).toBe(true)
    editor.setContent(box('tip'))
    expect(contentToHTML(editor.getContent())).toBe('<aside data-callout="tip" role="note"><p>a</p></aside>')
  })

  it('is in the slash menu, one item per kind', () => {
    const view = typingView('<p></p>', [slashMenu], { slashMenu: true, callout: true })
    type(view, '/call')
    const shown = [...view.dom.parentElement!.querySelectorAll('.editor-slash-label')].map((o) => o.textContent)
    expect(shown).toEqual(['Info callout', 'Tip callout', 'Warning callout', 'Error callout'])
  })

  it('read-only: the dropdown is disabled', () => {
    const { el, editor } = setup('<p>a</p>')
    editor.setEditable(false)
    expect(toolbarButton(el, 'Callout').disabled).toBe(true)
  })
})
