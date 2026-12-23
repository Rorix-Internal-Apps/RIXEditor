import { describe, it, expect, vi } from 'vitest'
import { createEditor, contentToHTML } from '../index.js'
import { ctrl, key, selectText, toolbarButton, type, typingView, v, viewHTML } from '../testing.js'
import { autoLink } from './autoLink.js'
import { linkPreview } from './linkPreview.js'
import type { LinkPreviewData } from './linkPreview.js'

/** A paste as the browser sends it (plain text, or HTML too). */
const paste = (el: HTMLElement, text: string, html = '') => {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { types: html ? ['text/html', 'text/plain'] : ['text/plain'], files: [], getData: (type: string) => (type === 'text/html' ? html : type === 'text/plain' ? text : '') } })
  el.querySelector('.ProseMirror')!.dispatchEvent(event)
}
const settle = () => new Promise((done) => setTimeout(done, 0))
const pages: Record<string, LinkPreviewData> = {
  'https://a.io/': { title: 'Page A', description: 'About A', image: 'https://a.io/a.png', siteName: 'A' },
  'https://b.io/x': { title: 'Page B' },
}
const setup = (content = '<p></p>', fetch = vi.fn(async (url: string) => pages[url] ?? null), features = {}, more = {}) => {
  const el = document.body.appendChild(document.createElement('div'))
  const editor = createEditor(el, { content, features: { linkPreview: { fetch, ...more }, ...features } })
  el.querySelector<HTMLElement>('.ProseMirror')!.focus()
  return { el, editor, fetch }
}
const cardA = '<a data-link-card="" href="https://a.io/" target="_blank" rel="noopener noreferrer"><img src="https://a.io/a.png" alt="" loading="lazy"><span data-card-text=""><strong>Page A</strong><span data-card-description="">About A</span><small>A</small></span></a>'
const cardB = '<a data-link-card="" href="https://b.io/x" target="_blank" rel="noopener noreferrer"><span data-card-text=""><strong>Page B</strong></span></a>'
const box = (...cards: string[]) => `<div data-link-cards="">${cards.join('')}</div>`
const cardJSON = v({ type: 'doc', content: [{ type: 'link_card', attrs: { href: 'https://b.io/x', title: 'Page B', description: null, image: null, site: null } }] })

describe('linkPreview (opt-in)', () => {
  it('is off by default: a loaded card keeps its text, card JSON is rejected; settings are checked', () => {
    const editor = createEditor(document.createElement('div'), { content: cardB })
    expect(editor.getHTML()).toBe('<p><strong>Page B</strong></p>') // the title stays as text
    expect(() => editor.setContent(cardJSON)).toThrow()
    expect(() => createEditor(document.createElement('div'), { features: { linkPreview: {} as never } })).toThrow(/fetch/)
    expect(contentToHTML(cardJSON)).toBe(cardB) // true: cards show, none are made
  })

  it('pasted links, anywhere in the line and several at once, get a card each, together at the end; the text stays', async () => {
    const { el, editor, fetch } = setup()
    paste(el, 'see https://a.io/ and https://b.io/x.')
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['https://a.io/', 'https://b.io/x'])
    await settle()
    expect(editor.getHTML()).toBe(`<p>see https://a.io/ and https://b.io/x.</p>${box(cardA, cardB)}`)
  })

  it('links behind pasted linked text count too (with the link feature on); a card loads back from its HTML', async () => {
    const { el, editor } = setup('<p></p>', undefined, { link: true })
    paste(el, 'Page B', '<p><a href="https://b.io/x">Page B</a></p>')
    await settle()
    expect(editor.getHTML()).toBe(`<p><a href="https://b.io/x">Page B</a></p>${box(cardB)}`)
    editor.setContent(editor.getHTML())
    expect(editor.getHTML()).toBe(`<p><a href="https://b.io/x">Page B</a></p>${box(cardB)}`)
  })

  it('no card when the server has nothing, fails, or gives no title; no ask for more than 5 links or a plain-text paste', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.includes('fail')) throw new Error('down')
      return url.includes('none') ? null : ({ title: '' } as LinkPreviewData)
    })
    const { el, editor } = setup('<p></p>', fetch)
    paste(el, 'https://fail.io https://none.io https://empty.io')
    await settle()
    expect(editor.getHTML()).toBe('<p>https://fail.io https://none.io https://empty.io</p>')

    fetch.mockClear()
    paste(el, ' https://1.io https://2.io https://3.io https://4.io https://5.io https://6.io')
    key(el, { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true }) // the next paste: plain text
    paste(el, ' https://7.io')
    expect(fetch).not.toHaveBeenCalled()
  })

  it("the server's answer is cleaned: text only, a bad picture is dropped, too long text is cut", async () => {
    const fetch = vi.fn(async () => ({ title: '<b>x</b>' + 'y'.repeat(400), description: '<img src=x onerror=alert(1)>', image: 'javascript:alert(1)' }))
    const { el, editor } = setup('<p></p>', fetch)
    paste(el, 'https://a.io/')
    await settle()
    const card = (editor.getContent().doc.content as { content: { attrs: Record<string, unknown> }[] }[])[1].content[0]
    expect(card.attrs.image).toBeNull()
    expect((card.attrs.title as string).length).toBe(300)
    expect(el.querySelector('a[data-link-card] strong')!.textContent).toMatch(/^<b>x<\/b>y/) // as text, not HTML
    expect(el.querySelector('a[data-link-card] img')).toBeNull()
  })

  it('a line deleted before the answer gets no card; Undo after a card removes the card and keeps the link', async () => {
    let answer!: (data: LinkPreviewData) => void
    const fetch = vi.fn(() => new Promise<LinkPreviewData>((done) => (answer = done)))
    const { el, editor } = setup('<p>keep</p><p></p>', fetch)
    paste(el, 'https://b.io/x')
    editor.setContent('<p>other</p>') // the pasted line is gone
    answer({ title: 'Page B' })
    await settle()
    expect(editor.getHTML()).toBe('<p>other</p>')

    const second = setup('<p></p>')
    paste(second.el, 'https://b.io/x')
    await settle()
    await new Promise((done) => setTimeout(done, 600)) // its own Undo step, not merged with the paste
    expect(second.editor.getHTML()).toBe(`<p>https://b.io/x</p>${box(cardB)}`)
    ctrl(second.el, 'z')
    expect(second.editor.getHTML()).toBe('<p>https://b.io/x</p>')
  })

  it('saved JSON is checked: only web addresses and safe pictures', () => {
    const { editor } = setup()
    const card = (attrs: Record<string, unknown>) => v({ type: 'doc', content: [{ type: 'link_card', attrs: { href: 'https://b.io/x', title: 'B', ...attrs } }] })
    expect(() => editor.setContent(card({ href: 'javascript:alert(1)' }))).toThrow(/address/)
    expect(() => editor.setContent(card({ href: 'mailto:a@b.co' }))).toThrow(/address/)
    expect(() => editor.setContent(card({ image: 'javascript:x' }))).toThrow(/image/)
    expect(() => editor.setContent(card({ title: '' }))).toThrow(/text/)
    editor.setContent('<a data-link-card href="javascript:alert(1)"><strong>x</strong></a>')
    expect(editor.getHTML()).not.toContain('data-link-card')
  })

  it('a selected card shows Open link and Remove preview (opens only when clicked)', () => {
    const { el, editor } = setup(`${cardB}<p>a</p>`) // a document that starts with a card starts with it selected
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const bar = [...el.querySelectorAll<HTMLElement>('.editor-bubble')].find((b) => b.getAttribute('aria-label') === 'Link preview')!
    expect(bar.hidden).toBe(false)
    expect(open).not.toHaveBeenCalled() // the toolbar's "can it run?" check opened nothing
    toolbarButton(el, 'Open link').click()
    expect(open).toHaveBeenCalledWith('https://b.io/x', '_blank', 'noopener,noreferrer')
    toolbarButton(el, 'Remove preview').click()
    expect(editor.getHTML()).toBe('<p>a</p>')
    open.mockRestore()
  })

  it('in the editor the card has no href (a tap selects it instead of focusing a link); saved HTML keeps it', () => {
    const { el, editor } = setup(`<p>a</p>${cardB}`)
    expect(el.querySelector('a[data-link-card]')!.hasAttribute('href')).toBe(false)
    expect(editor.getHTML()).toBe(`<p>a</p>${cardB}`)
  })

  it('typed addresses get a card once auto-link links them (space or Enter), and so does a link added with Ctrl/Cmd+K', async () => {
    const fetch = vi.fn(async (url: string) => pages[url] ?? null)
    const view = typingView('<p>see Page A</p>', [autoLink, linkPreview], { link: true, autoLink: true, linkPreview: { fetch } })
    type(view, ' https://b.io/x')
    expect(fetch).not.toHaveBeenCalled() // still being typed
    type(view, ' ')
    await settle()
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['https://b.io/x'])
    const { schema } = view.state
    view.dispatch(view.state.tr.addMark(5, 11, schema.marks.link.create({ href: 'https://a.io/' }))) // "Page A", as the link popup does
    await settle()
    expect(viewHTML(view)).toBe(`<p>see <a href="https://a.io/">Page A</a> <a href="https://b.io/x">https://b.io/x</a> </p>${box(cardB, cardA)}`)
    type(view, 'more') // typing on, or in a link, asks nothing new
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('an address pasted right before a word is cut there', async () => {
    const { el, fetch } = setup('<p>Meeting</p>')
    paste(el, 'https://b.io/x')
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['https://b.io/x'])
  })

  it("settings: place is 'bottom' or 'inline', timeout 1 ms to 60 s", () => {
    const make = (more: object) => () => createEditor(document.createElement('div'), { features: { linkPreview: { fetch: async () => null, ...more } } })
    expect(make({ place: 'top' })).toThrow(/place/)
    expect(make({ timeout: 0 })).toThrow(/timeout/)
    expect(make({ timeout: 60001 })).toThrow(/timeout/)
    expect(make({ place: 'inline', timeout: 500 })).not.toThrow()
  })

  it('bottom: a later paste adds to the same box, once per link', async () => {
    const { el, editor, fetch } = setup()
    paste(el, 'https://a.io/')
    await settle()
    paste(el, ' https://b.io/x https://a.io/')
    await settle()
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['https://a.io/', 'https://b.io/x']) // a.io already has its card
    expect(editor.getHTML()).toBe(`<p>https://a.io/ https://b.io/x https://a.io/</p>${box(cardA, cardB)}`)
  })

  it('bottom: deleting a link deletes its card (Undo brings both back); the box stays last', () => {
    const { el, editor } = setup(`<p>see https://a.io/ and https://b.io/x</p>${box(cardA, cardB)}`)
    selectText(el, 'https://a.io/')
    key(el, { key: 'Backspace' })
    expect(editor.getHTML()).toBe(`<p>see  and https://b.io/x</p>${box(cardB)}`)
    ctrl(el, 'z')
    expect(editor.getHTML()).toBe(`<p>see https://a.io/ and https://b.io/x</p>${box(cardA, cardB)}`)
    editor.setContent(`${box(cardB)}<p>https://b.io/x</p>`) // loaded as it is…
    expect(editor.getHTML()).toBe(`${box(cardB)}<p>https://b.io/x</p>`)
    selectText(el, 'io/x')
    paste(el, 'io/x!') // …tidied at the first edit
    expect(editor.getHTML()).toBe(`<p>https://b.io/x!</p>${box(cardB)}`)
  })

  it("inline: under the link's line, a later paste's card after the earlier ones", async () => {
    const { el, editor } = setup('<p></p>', undefined, {}, { place: 'inline' })
    paste(el, 'https://a.io/')
    await settle()
    paste(el, ' https://b.io/x')
    await settle()
    expect(editor.getHTML()).toBe(`<p>https://a.io/ https://b.io/x</p>${cardA}${cardB}`)
  })

  it('a grey loading chip with the site name while waiting; no answer within timeout: no card', async () => {
    const { el, editor } = setup('<p></p>', vi.fn(() => new Promise<LinkPreviewData>(() => {})), {}, { timeout: 20 })
    paste(el, 'https://www.a.io/')
    expect(el.querySelector('.editor-link-loading')!.textContent).toBe('Loading preview… a.io')
    expect(editor.getHTML()).toBe('<p>https://www.a.io/</p>') // never saved
    await new Promise((done) => setTimeout(done, 40))
    expect(el.querySelector('.editor-link-loading')).toBeNull()
    expect(editor.getHTML()).toBe('<p>https://www.a.io/</p>')
  })

  it('the site icon is kept when it is a safe picture, and loads back from HTML', async () => {
    const fetch = vi.fn(async (url: string) => ({ title: 'T', siteName: 'S', icon: url.includes('bad') ? 'javascript:x' : 'https://a.io/i.png' }))
    const { el, editor } = setup('<p></p>', fetch)
    paste(el, 'https://a.io/ https://bad.io/')
    await settle()
    const html = editor.getHTML()
    expect(html).toContain('<small><img src="https://a.io/i.png" alt="">S</small>')
    expect(html).toContain('href="https://bad.io/" target="_blank" rel="noopener noreferrer"><span data-card-text=""><strong>T</strong><small>S</small>')
    editor.setContent(html)
    expect(editor.getHTML()).toBe(html)
  })

  it('× removes a card (not in read-only, never in saved HTML); a broken picture is hidden', () => {
    const { el, editor } = setup(`<p>https://a.io/ https://b.io/x</p>${box(cardA, cardB)}`)
    expect(editor.getHTML()).not.toContain('button')
    const img = el.querySelector<HTMLImageElement>('a[data-link-card] > img')!
    img.dispatchEvent(new Event('error'))
    expect(img.hidden).toBe(true)
    const removes = () => [...el.querySelectorAll<HTMLButtonElement>('.editor-link-card-remove')]
    editor.setEditable(false)
    const open = vi.spyOn(window, 'open').mockReturnValue(null) // read-only: a click on a card opens its page
    removes()[0].click()
    open.mockRestore()
    expect(removes()).toHaveLength(2)
    editor.setEditable(true)
    removes()[0].click()
    expect(editor.getHTML()).toBe(`<p>https://a.io/ https://b.io/x</p>${box(cardB)}`)
  })
})
