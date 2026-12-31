import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EditorState, TextSelection } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { keymap } from 'prosemirror-keymap'
import { createSchema } from '../engine/schema.js'
import { resolveFeatures, type Features } from '../config.js'
import { contentToDoc, docToContent } from '../content.js'
import { createEditor, contentToHTML } from '../index.js'
import { featureList } from '../registry/featureList.js'
import { mentionsOf, type Mention, type MentionItem, type MentionsConfig } from './mentions.js'
import { press, type, viewHTML } from '../testing.js'

const PEOPLE: MentionItem[] = [
  { id: 'u1', label: 'Ada Lovelace', subtitle: 'Engineering', image: '/ada.png' },
  { id: 'u2', label: 'Alan Turing', image: 'javascript:alert(1)' },
  { id: 'u3', label: 'Grace Hopper' },
]
const people = (q: string) => Promise.resolve(PEOPLE.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())))
const config = (extra: { onClick?: (m: Mention) => void } = {}): MentionsConfig => ({ triggers: [{ trigger: '@', search: people }], ...extra })

/** A view with the real mentions settings (and the other features given), the cursor at the end of `html`. */
function setup(html = '<p></p>', mentions: MentionsConfig = config(), features: Features = {}) {
  const active = resolveFeatures({ mentions, ...features }, featureList)
  const schema = createSchema(active)
  const doc = contentToDoc(html, schema)
  const plugins = active.flatMap(({ feature, settings }) => [...(feature.plugins?.(schema, settings, {}) ?? []), keymap(feature.keys?.(schema, settings) ?? {})])
  const mount = document.createElement('div')
  document.body.append(mount)
  return new EditorView(mount, { state: EditorState.create({ doc, plugins, selection: TextSelection.atEnd(doc) }) })
}
const list = (view: EditorView) => view.dom.parentElement!.querySelector<HTMLElement>('.editor-mentions-bubble')!
const shown = (view: EditorView) => (list(view).hidden ? null : [...list(view).querySelectorAll('.editor-mentions-label, .editor-mentions-note')].map((e) => e.textContent))
const selected = (view: EditorView) => list(view).querySelector('[aria-selected="true"] .editor-mentions-label')?.textContent
const json = (view: EditorView) => JSON.stringify(docToContent(view.state.doc).doc)
const wait = () => vi.advanceTimersByTimeAsync(250)

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('mentions (opt-in)', () => {
  it('is off by default; the config is checked', () => {
    expect(resolveFeatures({}, featureList).some((f) => f.feature.name === 'mentions')).toBe(false)
    const make = (mentions: unknown) => () => resolveFeatures({ mentions } as Features, featureList)
    expect(make(config())).not.toThrow()
    expect(make(true)).not.toThrow() // only shows mentions
    for (const bad of [{}, { triggers: [] }, { triggers: [{ trigger: '@@', search: people }] }, { triggers: [{ trigger: ' ', search: people }] },
      { triggers: [{ trigger: '@', search: people }, { trigger: '@', search: people }] }, { triggers: [{ trigger: '@' }] },
      { triggers: [{ trigger: '@', search: people, color: 'red; background: url(x)' }] }, { triggers: [{ trigger: '@', search: people, maxItems: 0 }] },
      { triggers: [{ trigger: '@', search: people, minChars: 1.5 }] }, { ...config(), onClick: 'x' }, { ...config(), extra: 1 },
      { items: PEOPLE, search: people }, { items: [{ id: 'x' }] }, [{ label: 'no id' }], { items: PEOPLE, size: 3 }, { triggers: [{ trigger: '$', items: PEOPLE, onClick: () => {} }] }, 'yes']) {
      expect(make(bad)).toThrow(/mentions:/)
    }
  })

  it('short forms: just a list (\'@\', filtered for you), or one trigger with options; empty list is fine', async () => {
    const list1 = setup('<p></p>', PEOPLE)
    type(list1, '@AL')
    await wait()
    expect(shown(list1)).toEqual(['Alan Turing']) // label contains "al", case ignored
    const onClick = vi.fn()
    const one = setup('<p></p>', { items: PEOPLE, trigger: '$', color: '#2f9e44', maxItems: 2, onClick })
    type(one, '@')
    await wait()
    expect(shown(one)).toBeNull() // '@' isn't a trigger here
    type(one, ' $')
    await wait()
    expect(shown(one)).toEqual(['Ada Lovelace', 'Alan Turing'])
    press(one, 'Enter')
    const chip = one.dom.querySelector<HTMLElement>('.editor-mention')!
    expect(chip.textContent).toBe('$Ada Lovelace')
    expect(chip.style.getPropertyValue('--re-mention-color')).toBe('#2f9e44')
    chip.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).toHaveBeenCalledWith({ trigger: '$', id: 'u1', label: 'Ada Lovelace' })
    const full = setup('<p></p>', { triggers: [{ trigger: '$', items: PEOPLE }, { trigger: '%', search: () => [{ id: 't', label: 'tag' }] }] })
    type(full, '%')
    await wait()
    expect(shown(full)).toEqual(['tag'])
    const empty = setup('<p></p>', [])
    type(empty, '@')
    await wait()
    expect(shown(empty)).toEqual(['No results'])
  })

  it('the trigger at a word start opens the list: loading, then results (avatar or initials, subtitle); not inside a word or in code', async () => {
    const view = setup()
    type(view, '@')
    expect(shown(view)).toEqual(['Loading…'])
    await wait()
    expect(shown(view)).toEqual(['Ada Lovelace', 'Alan Turing', 'Grace Hopper'])
    expect(list(view).getAttribute('role')).toBe('listbox')
    expect(view.dom.getAttribute('aria-activedescendant')).toBe(list(view).querySelector('[aria-selected="true"]')!.id)
    const avatars = list(view).querySelectorAll('.editor-mentions-avatar')
    expect(avatars[0].tagName).toBe('IMG') // safe image
    expect(avatars[1].tagName).toBe('DIV') // javascript: URL refused: initials instead
    expect(avatars[1].textContent).toBe('AT')
    expect(list(view).querySelector('.editor-mentions-subtitle')!.textContent).toBe('Engineering')
    const word = setup('<p>mail</p>')
    type(word, '@x')
    await wait()
    expect(shown(word)).toBeNull()
    const code = setup('<pre><code>x </code></pre>', config(), { codeBlock: true })
    type(code, '@')
    await wait()
    expect(shown(code)).toBeNull()
  })

  it('label names the list for screen readers (default "Suggestions"), per trigger; checked', async () => {
    const view = setup('<p></p>', { triggers: [{ trigger: '@', search: people, label: 'People to mention' }, { trigger: '#', items: [{ id: 'c', label: 'general' }] }] })
    type(view, '@')
    await wait()
    expect(list(view).getAttribute('aria-label')).toBe('People to mention')
    type(view, ' #')
    await wait()
    expect(list(view).getAttribute('aria-label')).toBe('Suggestions')
    expect(() => resolveFeatures({ mentions: { items: [], label: '' } }, featureList)).toThrow(RangeError)
  })

  it('typing on keeps the people shown who still fit (no "Loading…" flash); Loading only when nobody shown fits', async () => {
    const view = setup()
    type(view, '@A')
    await wait()
    expect(shown(view)).toEqual(['Ada Lovelace', 'Alan Turing', 'Grace Hopper'])
    type(view, 'd') // the new search hasn't answered yet
    expect(shown(view)).toEqual(['Ada Lovelace'])
    press(view, 'Enter') // picks a name that fits what's typed
    expect(json(view)).toContain('"id":"u1"')
    type(view, '@Gr')
    await wait()
    type(view, 'x')
    expect(shown(view)).toEqual(['Loading…'])
    await wait()
    expect(shown(view)).toEqual(['No results'])
  })

  it('typing filters with one search per pause (debounced); old answers are ignored', async () => {
    const answers: Array<(items: MentionItem[]) => void> = []
    const search = vi.fn(() => new Promise<MentionItem[]>((done) => answers.push(done)))
    const view = setup('<p></p>', { triggers: [{ trigger: '@', search }] })
    type(view, '@a')
    await wait()
    type(view, 'd')
    await wait()
    expect(search.mock.calls.map((c) => c[0])).toEqual(['a', 'ad'])
    answers[1]([PEOPLE[0]]) // the newer answer first
    answers[0](PEOPLE) // then the old one: ignored
    await wait()
    expect(shown(view)).toEqual(['Ada Lovelace'])
  })

  it('↑/↓ choose, Enter (or Tab) inserts a chip + a space; only trigger, id and label are saved', async () => {
    const view = setup('<p>Hi</p>')
    type(view, ' @a')
    await wait()
    expect(selected(view)).toBe('Ada Lovelace')
    press(view, 'ArrowDown')
    expect(selected(view)).toBe('Alan Turing')
    press(view, 'ArrowUp')
    press(view, 'ArrowUp') // wraps
    expect(selected(view)).toBe('Grace Hopper')
    press(view, 'Enter')
    expect(shown(view)).toBeNull()
    expect(viewHTML(view)).toBe('<p>Hi <span data-mention="" data-trigger="@" data-id="u3">@Grace Hopper</span> </p>')
    expect(json(view)).toContain('{"type":"mention","attrs":{"trigger":"@","id":"u3","label":"Grace Hopper"}}')
    expect(view.state.doc.textContent).toBe('Hi @Grace Hopper ') // plain text / word count
    type(view, 'x')
    expect(viewHTML(view)).toMatch(/<\/span> x<\/p>$/) // the cursor is after the space
    const tab = setup()
    type(tab, '@')
    await wait()
    press(tab, 'Tab')
    expect(json(tab)).toContain('"id":"u1"')
  })

  it('a click (or tap) on a suggestion inserts it', async () => {
    const view = setup()
    type(view, '@')
    await wait()
    list(view).querySelectorAll<HTMLElement>('.editor-mentions-item')[1].click()
    expect(json(view)).toContain('"id":"u2"')
  })

  it('Escape closes and keeps the text; it stays closed while typing on, a new trigger opens again', async () => {
    const view = setup()
    type(view, '@ad')
    await wait()
    expect(press(view, 'Escape')).toBe(true)
    expect(shown(view)).toBeNull()
    type(view, 'a')
    await wait()
    expect(shown(view)).toBeNull()
    expect(view.state.doc.textContent).toBe('@ada')
    type(view, ' @')
    await wait()
    expect(shown(view)).not.toBeNull()
  })

  it('no results / a failed search show a note, and Enter works as usual; a space closes the list', async () => {
    const view = setup()
    type(view, '@zzz')
    await wait()
    expect(shown(view)).toEqual(['No results'])
    expect(press(view, 'Enter')).toBeFalsy()
    const failing = setup('<p></p>', { triggers: [{ trigger: '@', search: () => Promise.reject(new Error('offline')) }] })
    type(failing, '@')
    await wait()
    expect(shown(failing)).toEqual(["Couldn't load"])
    type(view, ' ')
    expect(shown(view)).toBeNull()
  })

  it('allowSpaces: the query goes on across single spaces; nobody found, two spaces or Escape close it', async () => {
    const asked: string[] = []
    const search = (q: string) => (asked.push(q), people(q))
    const view = setup('<p>hi</p>', { triggers: [{ trigger: '@', search, allowSpaces: true }] })
    type(view, ' @Ada L')
    await wait()
    expect(asked.at(-1)).toBe('Ada L')
    expect(shown(view)).toEqual(['Ada Lovelace'])
    press(view, 'Enter')
    expect(json(view)).toContain('"id":"u1"')
    type(view, '@Grace  ') // two spaces
    await wait()
    expect(shown(view)).toBeNull()
    type(view, '@Alan x')
    await wait()
    expect(shown(view)).toBeNull() // nobody: closed
    const count = asked.length
    type(view, 'yz')
    await wait()
    expect([shown(view), asked.length]).toEqual([null, count]) // stays closed, no more searches
    const plain = setup() // without allowSpaces a space still closes
    type(plain, '@Ada ')
    expect(shown(plain)).toBeNull()
    expect(() => resolveFeatures({ mentions: { items: [], allowSpaces: 'yes' } } as Features, featureList)).toThrow(RangeError)
  })

  it('minChars waits for that many characters; maxItems cuts the list; several triggers each use their own search', async () => {
    const tags = vi.fn(() => [{ id: 't1', label: 'bug' }])
    const view = setup('<p></p>', { triggers: [{ trigger: '@', search: people, minChars: 2, maxItems: 1 }, { trigger: '#', search: tags }] })
    type(view, '@a')
    await wait()
    expect(shown(view)).toBeNull()
    type(view, 'l')
    await wait()
    expect(shown(view)).toEqual(['Alan Turing'])
    type(view, ' #')
    await wait()
    expect(shown(view)).toEqual(['bug'])
    press(view, 'Enter')
    expect(json(view)).toContain('"trigger":"#","id":"t1","label":"bug"')
  })

  it('a chip is one item; colour: getColor (valid hex) wins over the trigger colour, bad values are ignored; never in the HTML', () => {
    const getColor = vi.fn(({ id }: { id: string }) => (id === 'a' ? '#2f9e44' : id === 'b' ? 'red;x' : undefined))
    const html = '<p><span data-mention data-trigger="@" data-id="a">@A</span> <span data-mention data-trigger="@" data-id="b">@B</span> <span data-mention data-trigger="#" data-id="c">#C</span></p>'
    const view = setup(html, { triggers: [{ trigger: '@', search: people, getColor }, { trigger: '#', search: people, color: '#7048e8' }] })
    const chips = [...view.dom.querySelectorAll<HTMLElement>('.editor-mention')]
    expect(chips.map((c) => c.style.getPropertyValue('--re-mention-color'))).toEqual(['#2f9e44', '', '#7048e8'])
    expect(view.state.doc.firstChild!.child(0).isAtom).toBe(true)
    expect(viewHTML(view)).not.toContain('style')
    expect(viewHTML(view)).not.toContain('editor-mention')
  })

  it('loading / pasting keeps only valid mentions of a configured trigger; anything else stays plain text', () => {
    const view = setup(
      '<p><span data-mention data-trigger="@" data-id="u1">@Ada</span>|<span data-mention data-trigger="!" data-id="x">!Nope</span>|<span data-mention data-trigger="@">@NoId</span>|<span data-mention data-trigger="@" data-id="u9"><b>@Bold</b><img src=x onerror=alert(1)></span></p>',
    )
    expect(viewHTML(view)).toBe(
      '<p><span data-mention="" data-trigger="@" data-id="u1">@Ada</span>|!Nope|@NoId|<span data-mention="" data-trigger="@" data-id="u9">@Bold</span></p>',
    )
    expect(() => contentToDoc({ version: 1, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { trigger: '!', id: 'x', label: 'y' } }] }] } }, view.state.schema)).toThrow()
  })

  it('mentions: true only shows mentions (any trigger, no list); contentToHTML of the full import reads them', async () => {
    const saved = { version: 1 as const, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { trigger: '+', id: 'p1', label: 'Pat' } }] }] } }
    expect(contentToHTML(saved)).toBe('<p><span data-mention="" data-trigger="+" data-id="p1">+Pat</span></p>')
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { mentions: true }, content: saved })
    expect(editor.getHTML()).toContain('+Pat')
  })

  it('onClick: a click on a chip, also read-only, where chips can be focused and Enter clicks them', () => {
    const onClick = vi.fn()
    const el = document.createElement('div')
    document.body.append(el)
    const editor = createEditor(el, { features: { mentions: config({ onClick }) }, content: '<p><span data-mention data-trigger="@" data-id="u1">@Ada</span></p>' })
    const chip = () => el.querySelector<HTMLElement>('.editor-mention')!
    chip().dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).toHaveBeenLastCalledWith({ trigger: '@', id: 'u1', label: 'Ada' })
    expect(chip().hasAttribute('tabindex')).toBe(false) // editing: Tab isn't taken
    editor.setEditable(false)
    expect(chip().tabIndex).toBe(0)
    expect(chip().getAttribute('role')).toBe('button')
    chip().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(2)
    editor.setEditable(true)
    expect(chip().hasAttribute('tabindex')).toBe(false)
  })

  it('"/" can\'t be a trigger while the slash menu is on', () => {
    const slash = { triggers: [{ trigger: '/', search: people }] }
    expect(() => createEditor(document.createElement('div'), { features: { mentions: slash, slashMenu: true } })).toThrow(/slash menu/)
    expect(() => createEditor(document.createElement('div'), { features: { mentions: slash } })).not.toThrow()
  })

  it('mentionsOf lists every mention once (trigger + id), in order, from saved JSON', () => {
    const m = (trigger: string, id: string, label: string) => ({ type: 'mention', attrs: { trigger, id, label } })
    const content = {
      version: 1 as const,
      doc: { type: 'doc', content: [{ type: 'paragraph', content: [m('@', 'u2', 'Alan'), m('#', 'u2', 'tag'), m('@', 'u2', 'Alan T')] }, { type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'paragraph', content: [m('@', 'u1', 'Ada'), m('@', '', 'bad')] }] }] }] },
    }
    expect(mentionsOf(content)).toEqual([
      { trigger: '@', id: 'u2', label: 'Alan' },
      { trigger: '#', id: 'u2', label: 'tag' },
      { trigger: '@', id: 'u1', label: 'Ada' },
    ])
    expect(mentionsOf({} as never)).toEqual([])
  })
})
