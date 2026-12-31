import { describe, it, expect, vi, afterEach } from 'vitest'
import { createEditor } from '../index.js'
import { ctrl, press as keyIn, selectText, toolbarButton, type, typingView } from '../testing.js'
import { slashMenu } from './slashMenu.js'
import { ai } from './ai.js'
import { markdownToDOM } from '../engine/markdown.js'
import type { AIConfig, AIRequest } from './ai.js'

const setup = (content: string, ai: AIConfig, features = {}, more = {}) => {
  const el = document.body.appendChild(document.createElement('div'))
  const editor = createEditor(el, { content, features: { ai, link: true, ...features }, ...more })
  el.querySelector<HTMLElement>('.ProseMirror')!.focus()
  return { el, editor }
}
const panel = (el: HTMLElement) => el.querySelector<HTMLElement>('.editor-ai-panel')!
const open = (el: HTMLElement) => toolbarButton(el, 'Ask AI (Ctrl/Cmd+J)').click()
const button = (el: HTMLElement, text: string) => [...panel(el).querySelectorAll('button')].find((b) => b.textContent === text || b.lastChild?.textContent === text)!
const texts = (el: HTMLElement) => [...panel(el).querySelectorAll('button')].map((b) => b.textContent).filter(Boolean) // icon-only buttons (✕) left out
const status = (el: HTMLElement) => panel(el).querySelector('.editor-ai-status')!.textContent
const ready = (el: HTMLElement) => vi.waitFor(() => expect(status(el)).toBe('Suggestion ready'))
const press = (target: Element, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const sse = (events: string[], status = 200) =>
  new Response(events.map((e) => `data: ${e}\n\n`).join(''), { status, headers: { 'Content-Type': 'text/event-stream' } })

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('ai (opt-in)', () => {
  it('is off by default; `true` has nothing to connect to (no button); settings are checked', () => {
    const plain = document.createElement('div')
    createEditor(plain, {})
    expect(toolbarButton(plain, 'Ask AI (Ctrl/Cmd+J)')).toBeUndefined()
    const on = document.createElement('div')
    createEditor(on, { features: { ai: true } })
    expect(toolbarButton(on, 'Ask AI (Ctrl/Cmd+J)')).toBeUndefined()
    const bad = (ai: unknown) => () => createEditor(document.createElement('div'), { features: { ai: ai as AIConfig } })
    expect(bad({})).toThrow(/endpoint or run/) // neither
    expect(bad({ endpoint: '/ai', run: () => '' })).toThrow(/endpoint or run/) // both
    expect(bad({ endpoint: '/ai', context: 'page' })).toThrow()
    expect(bad({ endpoint: '/ai', actions: [{ id: 'x' }] })).toThrow()
    expect(bad({ endpoint: '/ai', messages: { title: 1 } })).toThrow()
  })

  it('selection → action → answer (Markdown, cleaned) → Replace: one Undo step; the request is the documented message', async () => {
    const run = vi.fn(async () => '**the** cat')
    const onResult = vi.fn()
    const { el, editor } = setup('<p>Hello teh cat</p>', { run, onResult })
    selectText(el, 'teh cat')
    open(el)
    expect(texts(el)).toEqual(['Send', 'Fix grammar', 'Make shorter', 'Make professional', 'Translate…', 'Summarise', 'Continue writing'])
    expect(el.querySelector('.editor-ai-target')!.textContent).toBe('teh cat') // marked while open
    button(el, 'Fix grammar').click()
    await ready(el)
    expect(run.mock.calls[0][0]).toEqual({ version: 1, action: 'grammar', prompt: 'Fix spelling and grammar. Keep the meaning, tone and language.', text: 'teh cat', html: 'teh cat', format: 'markdown' })
    expect(panel(el).querySelector('.editor-ai-preview strong')!.textContent).toBe('the') // shown as it will look
    expect(texts(el)).toEqual(['Discard', 'Try again', 'Replace', 'Insert below'])
    button(el, 'Replace').click()
    expect(editor.getHTML()).toBe('<p>Hello <strong>the</strong> cat</p>')
    expect(panel(el).hidden).toBe(true)
    expect(onResult).toHaveBeenCalledWith({ action: 'grammar', outcome: 'replaced' })
    ctrl(el, 'z')
    expect(editor.getHTML()).toBe('<p>Hello teh cat</p>')
  })

  it('streams (async iterable); Continue writing goes below the paragraph; no selection = the cursor paragraph', async () => {
    async function* run() {
      yield 'Second '
      yield 'line.'
    }
    const { el, editor } = setup('<p>First line.</p>', { run })
    open(el)
    button(el, 'Continue writing').click()
    await ready(el)
    expect(document.activeElement!.textContent).toBe('Insert below') // the likely choice has the focus
    button(el, 'Insert below').click()
    expect(editor.getHTML()).toBe('<p>First line.</p><p>Second line.</p>')
  })

  it('endpoint: POSTs the request with your headers and reads a streamed answer (server-sent events, common AI shapes)', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      sse([JSON.stringify({ choices: [{ delta: { content: 'Short' } }] }), JSON.stringify({ type: 'content_block_delta', delta: { text: 'er' } }), JSON.stringify({ text: '.' }), '[DONE]']),
    )
    vi.stubGlobal('fetch', fetch)
    const { el, editor } = setup('<p>A rather long sentence.</p>', { endpoint: '/api/ai', headers: async () => ({ Authorization: 'Bearer t' }), context: 'document' })
    open(el)
    button(el, 'Make shorter').click()
    await ready(el)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/ai')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer t' })
    expect(JSON.parse(init.body as string)).toMatchObject({ action: 'shorter', text: 'A rather long sentence.', context: 'A rather long sentence.' })
    button(el, 'Replace').click()
    expect(editor.getHTML()).toBe('<p>Shorter.</p>')
  })

  it('JSON and plain text answers from an endpoint', async () => {
    const answers = [new Response(JSON.stringify({ text: 'From JSON' }), { headers: { 'Content-Type': 'application/json' } }), new Response('Plain', { headers: { 'Content-Type': 'text/plain' } })]
    vi.stubGlobal('fetch', async () => answers.shift())
    const { el } = setup('<p>x</p>', { endpoint: '/ai' })
    open(el)
    button(el, 'Summarise').click()
    await ready(el)
    expect(panel(el).querySelector('.editor-ai-preview')!.textContent).toBe('From JSON')
    button(el, 'Try again').click()
    await ready(el)
    expect(panel(el).querySelector('.editor-ai-preview')!.textContent).toBe('Plain')
  })

  it('clear errors (sign in, too many requests, failed, timeout) with Try again; every message can be changed', async () => {
    const replies = [sse([], 401), sse([], 429), sse([], 500)]
    vi.stubGlobal('fetch', async () => replies.shift())
    const onResult = vi.fn()
    const { el } = setup('<p>x</p>', { endpoint: '/ai', onResult, messages: { busy: 'Busy, wait a bit' } })
    open(el)
    button(el, 'Summarise').click()
    await vi.waitFor(() => expect(status(el)).toBe('Please sign in again to use AI.'))
    expect(texts(el)).toEqual(['Discard', 'Try again'])
    button(el, 'Try again').click()
    await vi.waitFor(() => expect(status(el)).toBe('Busy, wait a bit'))
    button(el, 'Try again').click()
    await vi.waitFor(() => expect(status(el)).toBe("Couldn't get a suggestion."))
    expect(onResult).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'summarize', outcome: 'failed' }))

    const slow = setup('<p>y</p>', { run: () => new Promise<string>(() => {}), timeout: 20 })
    open(slow.el)
    button(slow.el, 'Summarise').click()
    await vi.waitFor(() => expect(status(slow.el)).toBe('AI took too long to answer.'))
  })

  it('Cancel stops the request (signal) and goes back to the menu; Escape on an answer = discarded', async () => {
    let signal: AbortSignal | undefined
    let answer = 'never'
    const run = vi.fn((_: AIRequest, o: { signal: AbortSignal }) => ((signal = o.signal), answer === 'never' ? new Promise<string>(() => {}) : answer))
    const onResult = vi.fn()
    const { el, editor } = setup('<p>x</p>', { run, onResult })
    open(el)
    button(el, 'Summarise').click()
    await vi.waitFor(() => expect(texts(el)).toEqual(['Cancel']))
    button(el, 'Cancel').click()
    expect(signal!.aborted).toBe(true)
    expect(onResult).toHaveBeenLastCalledWith({ action: 'summarize', outcome: 'cancelled' })
    expect(texts(el)).toContain('Summarise')
    answer = 'Done'
    button(el, 'Summarise').click()
    await ready(el)
    press(panel(el).querySelector('button')!, 'Escape')
    expect(panel(el).hidden).toBe(true)
    expect(onResult).toHaveBeenLastCalledWith({ action: 'summarize', outcome: 'discarded' })
    expect(editor.getHTML()).toBe('<p>x</p>')
  })

  it('chips say what AI will use; the Document chip × leaves the document out of this request', async () => {
    const run = vi.fn(async () => 'ok')
    const { el } = setup('<p>One two three</p><p>Other</p>', { run, context: 'document' })
    const chips = () => [...panel(el).querySelectorAll('.editor-ai-chip-text')].map((c) => c.textContent)
    selectText(el, 'two three')
    open(el)
    expect(chips()).toEqual(['Selection · 2 words', 'Document'])
    panel(el).querySelector<HTMLButtonElement>('[aria-label="Leave out: Document"]')!.click()
    expect(chips()).toEqual(['Selection · 2 words'])
    button(el, 'Summarise').click()
    await ready(el)
    expect(run.mock.calls[0][0]).not.toHaveProperty('context')
    press(panel(el).querySelector('button')!, 'Escape')
    open(el) // a new opening sends the document again
    expect(chips()).toEqual(['Selection · 2 words', 'Document'])

    const empty = setup('<p>One</p>', { run })
    open(empty.el)
    expect([...panel(empty.el).querySelectorAll('.editor-ai-chip-text')].map((c) => c.textContent)).toEqual(['Paragraph · 1 word'])
  })

  it('action icons: ours by name, an emoji as text, ✨ by default', () => {
    const { el } = setup('<p>x</p>', { run: () => '', actions: [{ id: 'a', label: 'Edit', prompt: 'p', icon: 'edit' }, { id: 'b', label: 'Hindi', prompt: 'p', icon: '🇮🇳' }, { id: 'c', label: 'Plain', prompt: 'p' }] })
    open(el)
    const icon = (label: string) => button(el, label).querySelector('.editor-ai-icon')!
    expect(icon('Edit').querySelector('svg')).not.toBeNull()
    expect([icon('Hindi').textContent, icon('Hindi').querySelector('svg')]).toEqual(['🇮🇳', null])
    expect(icon('Plain').innerHTML).toContain('<svg')
  })

  it('✕ closes it; a click in the text closes the menu but keeps a ready answer', async () => {
    const { el } = setup('<p>Some text</p>', { run: async () => 'Answer' })
    const text = el.querySelector('.ProseMirror')!
    const down = () => text.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    open(el)
    panel(el).querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click()
    expect(panel(el).hidden).toBe(true)
    open(el)
    down()
    expect(panel(el).hidden).toBe(true) // the menu: closed
    open(el)
    button(el, 'Summarise').click()
    await ready(el)
    down()
    expect(panel(el).hidden).toBe(false) // a ready answer: kept
    expect(panel(el).querySelector('[aria-label="Close"]')).not.toBeNull() // ✕ in every state
  })

  it('beforeSend can change (hide private data) or block the request', async () => {
    const run = vi.fn(async () => 'ok')
    const { el } = setup('<p>Call 555-1234</p>', { run, beforeSend: (r) => (r.text.includes('block') ? false : { ...r, text: r.text.replace(/\d{3}-\d{4}/, '[phone]') }) })
    open(el)
    button(el, 'Summarise').click()
    await ready(el)
    expect(run.mock.calls[0][0].text).toBe('Call [phone]')

    const b = setup('<p>block me</p>', { run, beforeSend: () => false })
    open(b.el)
    button(b.el, 'Summarise').click()
    await vi.waitFor(() => expect(status(b.el)).toBe("This text can't be sent to AI."))
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('an empty line writes new text (Ask box, Ctrl/Cmd+J): Markdown becomes headings and lists; Translate… fills the Ask box', async () => {
    const run = vi.fn(async (r: AIRequest) => (r.action === 'custom' ? '# Leave request\n\nDear team,\n\n- Monday\n- Tuesday' : 'Hola'))
    const { el, editor } = setup('<p></p>', { run })
    ctrl(el, 'j')
    const input = panel(el).querySelector<HTMLInputElement>('.editor-ai-input')!
    expect(input.placeholder).toBe('Ask AI to write…')
    expect(texts(el)).toEqual(['Send']) // nothing to edit: no actions
    input.value = 'Write a leave request'
    press(input, 'Enter')
    await ready(el)
    expect(run.mock.calls[0][0]).toMatchObject({ action: 'custom', prompt: 'Write a leave request', text: '', html: '' })
    button(el, 'Insert').click()
    expect(editor.getHTML()).toBe('<h1>Leave request</h1><p>Dear team,</p><ul><li><p>Monday</p></li><li><p>Tuesday</p></li></ul>')

    selectText(el, 'Dear team,')
    open(el)
    button(el, 'Translate…').click()
    const ask = panel(el).querySelector<HTMLInputElement>('.editor-ai-input')!
    expect([ask.value, document.activeElement]).toEqual(['Translate to ', ask])
  })

  it('answers are cleaned like setContent: no script, no event handlers, no javascript: links', async () => {
    const run = async () => '<p onclick="x()">Safe <script>alert(1)</script><a href="javascript:alert(1)">bad</a> <a href="https://ok.io/">good</a><img src=x onerror="alert(1)"></p>'
    const { el, editor } = setup('<p>x</p>', { run, format: 'html' })
    open(el)
    button(el, 'Summarise').click()
    await ready(el)
    expect(panel(el).querySelector('.editor-ai-preview script, .editor-ai-preview [onclick], .editor-ai-preview img')).toBeNull()
    button(el, 'Replace').click()
    expect(editor.getHTML()).toBe('<p>Safe bad <a href="https://ok.io/">good</a></p>')
  })

  it('read-only: no button, no shortcut; over the length limit: refused with a message, nothing changes', async () => {
    const run = async () => 'A much longer answer than allowed'
    const { el, editor } = setup('<p>Short</p>', { run }, {}, { limit: { characters: 10 } })
    editor.setEditable(false)
    expect(toolbarButton(el, 'Ask AI (Ctrl/Cmd+J)').disabled).toBe(true)
    ctrl(el, 'j')
    expect(panel(el).hidden).toBe(true)
    editor.setEditable(true)
    open(el)
    button(el, 'Summarise').click()
    await ready(el)
    button(el, 'Insert below').click()
    expect(status(el)).toBe("The suggestion doesn't fit the length limit.")
    expect(editor.getHTML()).toBe('<p>Short</p>')
  })

  it('shortcut and texts can be changed; /ai in the slash menu opens the panel on that line', () => {
    const { el } = setup('<p>x</p>', { run: () => '', shortcut: 'Mod-Shift-i', custom: false, messages: { button: 'Assistant' } })
    expect(toolbarButton(el, 'Assistant (Ctrl/Cmd+Shift+I)').textContent).toBe('AI') // ✨ AI: the icon and its word
    const iconOnly = setup('<p>x</p>', { run: () => '', messages: { label: '' } })
    expect(toolbarButton(iconOnly.el, 'Ask AI (Ctrl/Cmd+J)').querySelector('.editor-button-label')).toBeNull()
    const view = typingView('<p></p>', [slashMenu, ai], { slashMenu: true, ai: { run: () => '' } })
    document.body.append(view.dom.parentElement!)
    type(view, '/ai')
    expect([...view.dom.parentElement!.querySelectorAll('.editor-slash-label')].map((o) => o.textContent)).toEqual(['Ask AI'])
    keyIn(view, 'Enter')
    const box = view.dom.parentElement!.querySelector<HTMLElement>('.editor-ai-panel')!
    expect([box.hidden, view.state.doc.textContent, box.querySelector('input')!.placeholder]).toEqual([false, '', 'Ask AI to write…'])
  })
})

describe('markdownToDOM', () => {
  const html = (md: string) => markdownToDOM(md, document).innerHTML
  it('reads the common Markdown subset into elements (text as text, never HTML)', () => {
    expect(html('## Title ##\nSome **bold**, *it*, _it_, ~~gone~~, `a*b`, [link](https://x.io "t") and \\*star\\*.\nNext line'))
      .toBe('<h2>Title</h2><p>Some <strong>bold</strong>, <em>it</em>, <em>it</em>, <s>gone</s>, <code>a*b</code>, <a href="https://x.io">link</a> and *star*.<br>Next line</p>')
    expect(html('- a\n  - b\n- c\n\n3. x\n4. y')).toBe('<ul><li><p>a</p><ul><li><p>b</p></li></ul></li><li><p>c</p></li></ul><ol start="3"><li><p>x</p></li><li><p>y</p></li></ol>')
    expect(html('> quoted\n> more\n\n---\n```js\nlet a = "<b>"\n```')).toBe('<blockquote><p>quoted<br>more</p></blockquote><hr><pre><code class="language-js">let a = "&lt;b&gt;"</code></pre>')
    expect(html('<img src=x onerror=alert(1)>')).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>')
  })
})
