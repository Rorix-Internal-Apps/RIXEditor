import { describe, it, expect } from 'vitest'
import type { Features } from '../config.js'
import { createEditor } from '../index.js'
import { press, type, typingView, viewHTML as html } from '../testing.js'
import { slashMenu } from './slashMenu.js'
import { EditorState, Plugin } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'

const all = { slashMenu: true, checklist: true, blockquote: true, codeBlock: true, horizontalLine: true, table: true } as Features
const setup = (content = '<p></p>', features: Features = all) => {
  const view = typingView(content, [slashMenu], features)
  document.body.append(view.dom.parentElement!) // the menu box sits next to the text
  return view
}
const menu = (view: EditorView) => view.dom.parentElement!.querySelector<HTMLElement>('.editor-slash-bubble')!
const shown = (view: EditorView) => (menu(view).hidden ? [] : [...menu(view).querySelectorAll('.editor-slash-label')].map((o) => o.textContent))
const selected = (view: EditorView) => menu(view).querySelector('[aria-selected="true"] .editor-slash-label')?.textContent

describe('slashMenu (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    createEditor(el)
    expect(el.querySelector('.editor-slash-bubble')).toBeNull()
  })

  it('/ at the line start lists the blocks of the features that are on (only those that can run there)', () => {
    const view = type(setup(), '/')
    expect(shown(view)).toEqual(['Heading 1', 'Heading 2', 'Heading 3', 'Bullet list', 'Numbered list', 'Checklist', 'Quote', 'Code block', 'Horizontal line', 'Table'])
    expect(menu(view).getAttribute('role')).toBe('listbox')
    expect(view.dom.getAttribute('aria-activedescendant')).toBe(menu(view).querySelector('[aria-selected="true"]')!.id)
    const basic = type(setup('<p></p>', { slashMenu: true }), '/')
    expect(shown(basic)).toEqual(['Heading 1', 'Heading 2', 'Heading 3', 'Bullet list', 'Numbered list'])
  })

  it('typing filters (by name too); Enter inserts and removes the /text', () => {
    const view = type(setup('<p>Intro</p><p></p>'), '/tab')
    expect(shown(view)).toEqual(['Table'])
    press(view, 'Enter')
    expect(html(view)).toMatch(/^<p>Intro<\/p><table>.*<\/table>/)
    expect(html(view)).not.toMatch(/\/tab(?!le)/)
    expect(html(view).match(/<tr>/g)).toHaveLength(3)
    expect(shown(type(setup('<h2></h2>'), '/tex'))).toEqual(['Text'])
    const h2 = type(setup(), '/h2')
    press(h2, 'Enter')
    expect(html(h2)).toBe('<h2></h2>')
  })

  it('arrows move the highlight (wrapping); a click picks an item', () => {
    const view = type(setup(), '/list')
    expect(shown(view)).toEqual(['Bullet list', 'Numbered list', 'Checklist'])
    expect(selected(view)).toBe('Bullet list')
    press(view, 'ArrowDown')
    expect(selected(view)).toBe('Numbered list')
    press(view, 'ArrowUp')
    press(view, 'ArrowUp')
    expect(selected(view)).toBe('Checklist')
    ;(menu(view).querySelectorAll('[role="option"]')[1] as HTMLElement).click()
    expect(html(view)).toBe('<ol><li><p></p></li></ol>')
  })

  it('Escape closes and keeps the text; no match closes', () => {
    const view = type(setup(), '/hea')
    press(view, 'Escape')
    expect(shown(view)).toEqual([])
    expect(html(view)).toBe('<p>/hea</p>')
    type(view, 'd') // stays closed until a new /
    expect(shown(view)).toEqual([])
    const none = type(setup(), '/xyz')
    expect(shown(none)).toEqual([])
  })

  it('only at the line start or after a space; never in code', () => {
    expect(shown(type(setup(), 'and/'))).toEqual([])
    expect(shown(type(setup(), 'a /'))).not.toEqual([])
    expect(shown(type(setup('<pre><code></code></pre>'), '/'))).toEqual([])
    expect(shown(type(setup('<p><code>x</code></p>', { ...all, code: true }), ' /'))).toEqual([])
  })

  it('opens from the text, not key events (Android keyboards change the text directly)', () => {
    const view = setup('<p>a</p>')
    view.dispatch(view.state.tr.insertText(' /'))
    expect(shown(view)).not.toEqual([])
    view.dispatch(view.state.tr.insertText('tab'))
    expect(shown(view)).toEqual(['Table'])
    const word = setup('<p>and</p>')
    word.dispatch(word.state.tr.insertText('/'))
    expect(shown(word)).toEqual([])
  })

  it('never runs a command on the half-built state (a later plugin with state, e.g. mentions, used to crash)', () => {
    // An item whose "can I run?" applies a step, like two-step commands do (andThen), and a plugin after the slash
    // menu that reads its own state, like mentions. Checked while the new state was being built, it had none yet.
    const { schema } = setup().state
    const controls = { horizontalLine: { type: 'button', icon: '', title: 'Line', run: (state: EditorState) => (state.apply(state.tr), true) } }
    const later = new Plugin<{ n: number }>({ state: { init: () => ({ n: 0 }), apply: (_tr, value) => ({ n: value.n + 1 }) } })
    const state = EditorState.create({ schema, plugins: [...slashMenu.plugins!(schema, true, controls as never), later] })
    const view = new EditorView(document.createElement('div'), { state })
    document.body.append(view.dom.parentElement!)
    expect(() => type(view, '/')).not.toThrow()
    expect(shown(view)).toEqual(['Horizontal line'])
  })

  it('templates are items too, with their icon', () => {
    const view = type(setup('<p></p>', { slashMenu: true, templates: [{ title: 'Meeting notes', icon: '📝', content: '<h2>Notes</h2>' }] } as Features), '/meet')
    expect(shown(view)).toEqual(['Meeting notes'])
    expect(menu(view).querySelector('.editor-slash-icon')!.textContent).toBe('📝')
    press(view, 'Enter')
    expect(html(view)).toBe('<h2>Notes</h2>')
  })
})
