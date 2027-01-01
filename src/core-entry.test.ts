import { afterEach, describe, expect, it } from 'vitest'
import { createEditor, contentToDOM, contentToHTML, defaultToolbar, htmlToContent, repairContent } from './core-entry.js'
import * as optional from './features-entry.js'
import {
  createEditor as createFullEditor,
  contentToHTML as fullContentToHTML,
  defaultToolbar as fullDefaultToolbar,
  htmlToContent as fullHtmlToContent,
  repairContent as fullRepairContent,
} from './index.js'
import { featureList } from './registry/featureList.js'
import { coreFeatures } from './registry/coreFeatures.js'
import { FEATURE_ORDER } from './registry/featureOrder.js'
import { labels } from './testing.js'

const { table, link, underline, subscript, spellCheck, dragHandle } = optional
type AnyFeature = typeof table
const TABLE = { version: 1, doc: { type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: [{ type: 'table_cell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'cell' }] }] }] }] }] } } as const

afterEach(() => document.body.replaceChildren())
const make = (options: Parameters<typeof createEditor>[1] = {}) => {
  const el = document.createElement('div')
  document.body.append(el)
  return { el, editor: createEditor(el, options) }
}

describe('@rorix/rixeditor/core (core features + use)', () => {
  it('without use: only the core features, the same toolbar as the full import with nothing turned on', () => {
    const { el } = make()
    const full = document.createElement('div')
    createFullEditor(full)
    expect(labels(el)).toEqual(labels(full))
    expect(labels(el)).toContain('Bold (Ctrl/Cmd+B)')
  })

  it('defaultToolbar is the same list in both imports; with /core a copy or remove skips what is not loaded', () => {
    expect(defaultToolbar).toBe(fullDefaultToolbar)
    const el = document.createElement('div')
    createEditor(el, { use: [optional.table], toolbar: defaultToolbar.filter((n) => n !== 'heading') }) // most of it is not loaded: skipped
    expect(labels(el)).not.toContain('Heading')
    expect(el.querySelector('[data-command="insertTable"]')).not.toBeNull()
    const less = document.createElement('div')
    createEditor(less, { toolbar: { remove: ['undo', 'redo'] } })
    expect(less.querySelector('[data-command="undo"]')).toBeNull()
    expect(less.querySelector('[data-command="bold"]')).not.toBeNull()
  })

  it('a feature named in features but not in use throws a clear "not loaded" error; an unknown name stays "Unknown feature"', () => {
    expect(() => make({ features: { table: true } })).toThrow(`"table" is not loaded: import { table } from '@rorix/rixeditor/features' and add it to use`)
    expect(() => make({ features: { nope: true } as never })).toThrow('Unknown feature "nope"')
  })

  it('use turns a feature on; features gives its settings or turns it off; core features can still be turned off', () => {
    const { el } = make({ use: [table, link] })
    expect(labels(el)).toContain('Insert table')
    expect(labels(el)).toContain('Link (Ctrl/Cmd+K)')
    expect(labels(make({ use: [table], features: { table: false } }).el)).not.toContain('Insert table')
    expect(make({ use: [spellCheck], features: { spellCheck: { lang: 'en-GB' } } }).el.querySelector('.ProseMirror')!.getAttribute('lang')).toBe('en-GB')
    expect(labels(make({ features: { bold: false } }).el)).not.toContain('Bold (Ctrl/Cmd+B)')
  })

  it('the order of use does not matter (marks nest in the fixed feature order); listing a feature twice is fine', () => {
    const html = (use: AnyFeature[]) => {
      const { editor } = make({ use })
      editor.setContent('<p><sub><u>x</u></sub></p>')
      return editor.getHTML()
    }
    expect(html([subscript, underline])).toBe('<p><u><sub>x</sub></u></p>')
    expect(html([underline, subscript, underline])).toBe('<p><u><sub>x</sub></u></p>')
  })

  it('use must be a list of our features', () => {
    for (const bad of ['table', [{}], [{ name: 'nope' }], [null]]) {
      expect(() => make({ use: bad as never })).toThrow('use must be a list of features from @rorix/rixeditor/features')
    }
  })

  it('a feature from use works like in the full import (e.g. the drag handle grip, a table loads)', () => {
    const { el, editor } = make({ use: [dragHandle, table] })
    expect(el.querySelector('.editor-drag-handle')).not.toBeNull()
    editor.setContent(TABLE)
    expect(editor.getHTML()).toContain('<td')
  })

  it('a preset turns on all its features, as one item or spread; features turns one off; repeats are fine', () => {
    const { essentials, standard } = optional
    const one = labels(make({ use: [standard] }).el)
    expect(one).toContain('Insert table')
    expect(one).toContain('Find and replace (Ctrl/Cmd+F)')
    expect(labels(make({ use: [...standard] }).el)).toEqual(one)
    expect(labels(make({ use: [standard, table, ...essentials] }).el)).toEqual(one) // each feature once
    const mine = labels(make({ use: [essentials, subscript], features: { blockquote: false, placeholder: 'Say hi' } }).el)
    expect(mine).toContain('Underline (Ctrl/Cmd+U)')
    expect(mine).toContain('Subscript (Ctrl/Cmd+,)')
    expect(mine).not.toContain('Insert table')
    expect(mine).not.toContain('Quote (Ctrl/Cmd+Shift+9)')
    expect(document.querySelector('.ProseMirror[aria-placeholder="Say hi"]')).not.toBeNull()
    expect(() => make({ use: [[table, 'x']] as never })).toThrow('use must be a list of features')
  })

  it('allFeatures: every opt-in feature on; features turns a few off or gives the data ones their settings', () => {
    const { el } = make({ use: [optional.allFeatures], features: { emoji: false, mentions: [{ id: 'u1', label: 'Ada' }] } })
    const shown = labels(el)
    for (const name of ['Insert table', 'Find and replace (Ctrl/Cmd+F)', 'Subscript (Ctrl/Cmd+,)', 'Fullscreen (Escape to exit)']) expect(shown).toContain(name)
    expect(shown.some((l) => l.startsWith('Emoji'))).toBe(false)
    expect(el.querySelector('.editor-drag-handle')).not.toBeNull()
    expect(() => make({ use: [optional.allFeatures], limit: { characters: 10 } })).not.toThrow() // limit is in allFeatures too
  })

  it('contentToHTML takes a preset in use like the editor', () => {
    expect(contentToHTML(TABLE, { use: [optional.standard] })).toContain('cell')
  })

  it('contentToHTML reads what the same use can read; without it, a table is not in the schema: its text is shown', () => {
    expect(contentToHTML({ version: 1, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }] } })).toBe('<p>hi</p>')
    expect(contentToHTML(TABLE, { use: [table] })).toContain('cell')
    expect(contentToHTML(TABLE)).not.toContain('<table')
    expect(contentToHTML(TABLE)).toContain('cell')
  })

  it('contentToDOM takes the same use and gives the same elements', () => {
    const box = document.createElement('div')
    box.append(contentToDOM(TABLE, { use: [table] }))
    expect(box.innerHTML).toBe(contentToHTML(TABLE, { use: [table] }))
    expect(contentToDOM(TABLE).textContent).toContain('cell')
  })

  it('htmlToContent keeps what the same use supports', () => {
    const html = '<table><tr><td>cell</td></tr></table>'
    expect(JSON.stringify(htmlToContent(html))).not.toContain('"table"')
    expect(JSON.stringify(htmlToContent(html, { use: [table] }))).toContain('"table"')
    expect(JSON.stringify(htmlToContent(html, { use: [table], features: { table: false } }))).not.toContain('"table"')
  })

  it('repairContent: with the same use, a table loads as it is; without table its text is kept', () => {
    expect(repairContent(TABLE as never, { use: [table] }).dropped).toEqual([]) // loads as it is (defaults filled in)
    const { content, dropped } = repairContent(TABLE as never)
    expect(createEditor(document.createElement('div'), { content }).getText()).toBe('cell')
    expect(dropped).toContain('table')
  })
})

describe('the same options in both imports: use, and unknown options', () => {
  it('the same options give the same editor with either import: use turns features on in the full import too', () => {
    const options = { use: [optional.standard, table], features: { link: false }, content: TABLE }
    const full = document.body.appendChild(document.createElement('div'))
    const core = document.body.appendChild(document.createElement('div'))
    expect(createFullEditor(full, options).getHTML()).toBe(createEditor(core, options).getHTML())
    expect(full.querySelector('table')).not.toBeNull()
    expect(labels(full)).toEqual(labels(core))
    expect(labels(full)).not.toContain('Link')
  })

  it('full import: features still turns a use feature off, and use must be a list of our features', () => {
    const el = () => document.createElement('div')
    expect(createFullEditor(el(), { use: [table], features: { table: false }, content: TABLE }).getHTML()).not.toContain('<table')
    expect(() => createFullEditor(el(), { use: ['table'] as never })).toThrow('use must be a list of features from @rorix/rixeditor/features')
    expect(() => createFullEditor(el(), { use: table as never })).toThrow('use must be a list of features')
  })

  it('full import: htmlToContent, repairContent and contentToHTML take use too', () => {
    const html = '<table><tr><td>cell</td></tr></table>'
    expect(JSON.stringify(fullHtmlToContent(html, { use: [table] }))).toContain('"table"')
    expect(JSON.stringify(fullHtmlToContent(html))).not.toContain('"table"') // table is opt-in
    expect(fullRepairContent(TABLE as never, { use: [table] }).dropped).toEqual([])
    expect(fullContentToHTML(TABLE, { use: [table] })).toContain('<table') // every feature is read anyway
    expect(() => fullContentToHTML(TABLE, { use: [1] as never })).toThrow('use must be a list of features')
  })

  it('contentToHTML with use and features still reads any saved value (a size not in the default list)', () => {
    const sized = { version: 1, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'big', marks: [{ type: 'fontSize', attrs: { size: 50 } }] }] }] } } as const
    expect(contentToHTML(sized, { use: [optional.fontSize] })).toMatch(/font-size: 50px/)
    expect(contentToHTML(sized, { use: [optional.fontSize], features: { heading: false } })).toMatch(/font-size: 50px/)
  })

  it('an unknown option throws a clear error in both imports, with a hint for a feature name or a size', () => {
    for (const make of [createEditor, createFullEditor]) {
      const el = document.createElement('div')
      expect(() => make(el, { featurs: {} } as never)).toThrow('Unknown option "featurs" (options: content, use, features, toolbar, frame, theme, paste, limit)')
      expect(() => make(el, { placeholder: 'Type…' } as never)).toThrow('a feature goes in features: { placeholder: ... }')
      expect(() => make(el, { height: 300 } as never)).toThrow("the size comes from the element's CSS")
      expect(() => make(el, { later: undefined } as never)).not.toThrow() // a name left undefined does nothing
    }
  })
})

describe('feature lists', () => {
  it('/features exports every opt-in feature under its config name; with the core features that is every feature', () => {
    // (presets are lists, not features)
    const features = Object.entries(optional).filter(([, f]) => typeof f === 'object' && !Array.isArray(f)) as [string, (typeof featureList)[number]][]
    for (const [name, feature] of features) expect(feature.name).toBe(name)
    const names = [...coreFeatures, ...features.map(([, f]) => f)].map((f) => f.name).sort()
    expect(names).toEqual(featureList.map((f) => f.name).sort())
    expect(features.some(([, f]) => f.defaultOn)).toBe(false) // core features aren't in /features
    expect(typeof optional.mentionsOf).toBe('function') // the one helper
  })

  it('presets: every item is a /features feature; standard holds all of essentials; none needs app data', () => {
    const exported = new Set(Object.values(optional))
    for (const f of optional.standard) expect(exported.has(f)).toBe(true)
    for (const f of optional.essentials) expect(optional.standard).toContain(f)
    for (const name of ['image', 'file', 'mentions', 'templates', 'styles']) expect(optional.standard.map((f) => f.name)).not.toContain(name)
    expect(Object.isFrozen(optional.standard)).toBe(true) // shared by every editor: can't be changed by one app
  })

  it('allFeatures: every /features feature exactly once, frozen, no core features', () => {
    const features = Object.values(optional).filter((f) => typeof f === 'object' && !Array.isArray(f))
    expect([...optional.allFeatures].sort((a, b) => a.name.localeCompare(b.name))).toEqual([...features].sort((a, b) => (a as AnyFeature).name.localeCompare((b as AnyFeature).name)))
    expect(Object.isFrozen(optional.allFeatures)).toBe(true)
  })

  it('FEATURE_ORDER names every feature exactly once, and featureList follows it', () => {
    expect([...FEATURE_ORDER].sort()).toEqual(featureList.map((f) => f.name).sort())
    expect(new Set(FEATURE_ORDER).size).toBe(FEATURE_ORDER.length)
    expect(featureList.map((f) => f.name)).toEqual(FEATURE_ORDER)
  })
})

