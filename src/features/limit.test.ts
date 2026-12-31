import { describe, it, expect, vi } from 'vitest'
import { EditorState, TextSelection } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { createSchema } from '../engine/schema.js'
import { resolveFeatures } from '../config.js'
import { contentToDoc, docToHTML } from '../content.js'
import { featureList } from '../registry/featureList.js'
import { createEditor } from '../index.js'
import { createEditor as createCoreEditor } from '../core-entry.js'
import { limit as limitFeature } from '../features-entry.js'
import { checkLimit, limitPlugin, type Limit } from './limit.js'
import { type } from '../testing.js'

const schema = createSchema(resolveFeatures({ mentions: [{ id: 'u1', label: 'Ada' }] }, featureList))

/** A view with only the limit, the cursor at the end of `html`. */
function setup(html: string, limit: Limit) {
  const doc = contentToDoc(html, schema)
  const mount = document.body.appendChild(document.createElement('div'))
  const view = new EditorView(mount, { state: EditorState.create({ doc, plugins: [limitPlugin(limit)], selection: TextSelection.atEnd(doc) }) })
  return { view, html: () => docToHTML(view.state.doc), counter: () => mount.querySelector<HTMLElement>('.editor-limit') }
}
const paste = (view: EditorView, text: string) => view.pasteText(text, new Event('paste') as ClipboardEvent)
const pasteHTML = (view: EditorView, html: string) => view.pasteHTML(html, new Event('paste') as ClipboardEvent)

describe('limit: typing', () => {
  it('stops at the character limit and calls onLimit with the count', () => {
    const onLimit = vi.fn()
    const { view, html } = setup('<p></p>', { characters: 5, onLimit })
    type(view, 'Hello world')
    expect(html()).toBe('<p>Hello</p>')
    expect(onLimit).toHaveBeenCalledWith({ words: 1, characters: 5 })
  })

  it('words: spaces still go in, a new word does not', () => {
    const { view, html } = setup('<p></p>', { words: 2 })
    type(view, 'one two three')
    expect(html()).toBe('<p>one two </p>')
  })

  it('content already over the limit is kept: deleting works, adding does not', () => {
    const { view, html } = setup('<p>abcdef</p>', { characters: 3 })
    type(view, 'x')
    expect(html()).toBe('<p>abcdef</p>')
    view.dispatch(view.state.tr.delete(6, 7))
    expect(html()).toBe('<p>abcde</p>')
    // replacing with something shorter is fine too
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 4)))
    type(view, 'x')
    expect(html()).toBe('<p>xde</p>')
  })

  it('a mention counts as its text ("@Ada")', () => {
    const { view, html } = setup('<p>Hi <span data-mention data-trigger="@" data-id="u1">@Ada</span></p>', { characters: 8 })
    type(view, '!x')
    expect(html()).toMatch(/@Ada<\/span>!<\/p>$/)
  })

  it('undo / redo are never stopped', () => {
    const { view, html } = setup('<p>abc</p>', { characters: 3 })
    view.dispatch(view.state.tr.insertText('zz', 4).setMeta('history$', { redo: false }))
    expect(html()).toBe('<p>abczz</p>')
  })
})

describe('limit: paste', () => {
  it('cuts pasted text to what fits and calls onLimit', () => {
    const onLimit = vi.fn()
    const { view, html } = setup('<p>Hi</p>', { characters: 7, onLimit })
    paste(view, 'world wide')
    expect(html()).toBe('<p>Hiworld</p>')
    expect(onLimit).toHaveBeenCalledOnce()
  })

  it('cuts across blocks and keeps their formatting (line breaks are not characters)', () => {
    const { view, html } = setup('<p></p>', { characters: 5 })
    pasteHTML(view, '<p><strong>one</strong></p><p>two</p>')
    expect(html()).toBe('<p><strong>one</strong></p><p>tw</p>')
  })

  it('words: cut before the first word that does not fit', () => {
    const { view, html } = setup('<p></p>', { words: 2 })
    paste(view, 'alpha beta gamma delta')
    expect(html()).toBe('<p>alpha beta </p>')
  })

  it('no room left: nothing goes in; a paste that fits is a normal paste', () => {
    const full = setup('<p>abc</p>', { characters: 3 })
    paste(full.view, 'x')
    expect(full.html()).toBe('<p>abc</p>')
    const room = setup('<p>a</p>', { characters: 10 })
    pasteHTML(room.view, '<p><em>b</em></p>')
    expect(room.html()).toBe('<p>a<em>b</em></p>')
  })
})

describe('limit: counter', () => {
  it('"120 / 500 characters" in the footer; warning from 90%, red at the limit', () => {
    const { view, counter } = setup('<p>12345678</p>', { characters: 10 })
    expect(counter()!.textContent).toBe('8 / 10 characters')
    expect(counter()!.dataset.state).toBe('')
    type(view, '9')
    expect(counter()!.dataset.state).toBe('near')
    type(view, '0')
    expect([counter()!.textContent, counter()!.dataset.state]).toEqual(['10 / 10 characters', 'full'])
  })

  it('both limits side by side; counter: false hides it', () => {
    expect(setup('<p>one two</p>', { characters: 20, words: 5 }).counter()!.textContent).toBe('7 / 20 characters · 2 / 5 words')
    expect(setup('<p></p>', { characters: 20, counter: false }).counter()).toBeNull()
  })

  it('tells screen readers when the limit stops typing', async () => {
    const { view, counter } = setup('<p>ab</p>', { characters: 2 })
    type(view, 'c')
    await new Promise((done) => setTimeout(done))
    expect(counter()!.querySelector('[aria-live="polite"]')!.textContent).toBe('Character limit reached')
  })

  it('shares the footer with the word count, which leaves out the words the counter shows', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>one two</p>', features: { wordCount: true }, limit: { words: 10 } })
    expect(el.querySelector('.editor-footer')!.textContent).toBe('2 / 10 words7 characters') // parts are joined with a CSS ·
    editor.destroy()
    expect(el.querySelector('.editor-footer')).toBeNull()
  })
})

describe('limit option', () => {
  it('rejects anything but whole numbers above 0 (at least one limit), a boolean counter and a function onLimit', () => {
    for (const bad of [{}, { characters: 0 }, { characters: 1.5 }, { words: '3' }, { words: 3, counter: 'yes' }, { words: 3, onLimit: 1 }, 5])
      expect(() => checkLimit(bad)).toThrow(/limit/)
    expect(checkLimit({ characters: 5, counter: false, onLimit: () => {} })).toBeTruthy()
    expect(() => createEditor(document.createElement('div'), { limit: { characters: -1 } })).toThrow(/limit/)
  })

  it('/core: needs use: [limit] (so apps without a limit don\'t download it)', () => {
    expect(() => createCoreEditor(document.createElement('div'), { limit: { characters: 5 } })).toThrow(/"limit" is not loaded/)
    const el = document.createElement('div')
    createCoreEditor(el, { use: [limitFeature], limit: { characters: 5 } })
    expect(el.querySelector('.editor-limit')!.textContent).toBe('0 / 5 characters')
    createCoreEditor(document.createElement('div'), { use: [limitFeature] }) // loaded, no limit: nothing happens
  })
})
