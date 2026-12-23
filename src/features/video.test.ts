import { describe, it, expect } from 'vitest'
import { createEditor, type Content } from '../index.js'
import { videoSrc } from './video.js'
import { labels, toolbarButton, v } from '../testing.js'

const title = 'Insert video'
const YT = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
const VIMEO = 'https://player.vimeo.com/video/76979871?dnt=1'
const withVideo = (src: string): Content => v({ type: 'doc', content: [{ type: 'video', attrs: { src } }, { type: 'paragraph' }] })
const out = (src: string, label: string) =>
  `<figure data-video=""><iframe src="${src.replace(/&/g, '&amp;')}" title="${label} video" loading="lazy" allow="clipboard-write; encrypted-media; picture-in-picture; fullscreen" allowfullscreen="" referrerpolicy="strict-origin-when-cross-origin"></iframe></figure>`
// Browsers rewrite inline styles (e.g. "border: 0px;"), so compare without them and check the style on its own.
const html = (editor: { getHTML(): string }) => {
  const result = editor.getHTML()
  expect(result).toMatch(/style="display: block; width: 100%; aspect-ratio: 16 \/ 9; border: 0(px)?;?"/)
  return result.replace(/ style="[^"]*"/g, '')
}

/** Insert video through its form (the editor must have focus). */
function insertBy(el: HTMLElement, link: string) {
  toolbarButton(el, title).click()
  const form = [...el.querySelectorAll<HTMLElement>('.editor-bubble')].find((b) => b.getAttribute('role') === 'dialog' && !b.hidden)!
  form.querySelector('input')!.value = link
  ;[...form.querySelectorAll('button')].find((b) => b.textContent === 'Insert')!.click()
}

describe('video links (videoSrc)', () => {
  it('YouTube and Vimeo links of every kind become a privacy-mode player address', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42',
      'youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://m.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?si=abc',
      YT,
    ]) {
      expect(videoSrc(link, ['youtube', 'vimeo'])?.src).toBe(YT)
    }
    expect(videoSrc('https://vimeo.com/76979871', ['youtube', 'vimeo'])?.src).toBe(VIMEO)
    expect(videoSrc('https://player.vimeo.com/video/76979871', ['vimeo'])).toEqual({ src: VIMEO, label: 'Vimeo' })
  })

  it('refuses other sites, look-alikes, bad ids and sites not in the list', () => {
    for (const bad of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=short', 'javascript:alert(1)', 'https://vimeo.com/abc', '']) {
      expect(videoSrc(bad, ['youtube', 'vimeo'])).toBeNull()
    }
    expect(videoSrc('https://vimeo.com/76979871', ['youtube'])).toBeNull()
  })
})

describe('video (opt-in)', () => {
  it('is off by default: no button, iframes are dropped, video JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: `<p>a</p><iframe src="${YT}"></iframe>` })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(() => editor.setContent(withVideo(YT))).toThrow()
  })

  it('loads embed code from YouTube / Vimeo (as privacy-mode players); any other iframe is dropped', () => {
    const editor = createEditor(document.createElement('div'), { features: { video: true } })
    editor.setContent('<iframe width="560" src="https://www.youtube.com/embed/dQw4w9WgXcQ?si=x" onload="x()"></iframe><iframe src="https://evil.com/embed/x"></iframe><iframe src="https://player.vimeo.com/video/76979871?h=1"></iframe>')
    expect(html(editor)).toBe(out(YT, 'YouTube') + out(VIMEO, 'Vimeo'))
    const saved = editor.getHTML()
    editor.setContent(saved) // round trip
    expect(editor.getHTML()).toBe(saved)
  })

  it('JSON: only player addresses we make ourselves', () => {
    const editor = createEditor(document.createElement('div'), { features: { video: true } })
    expect(() => editor.setContent(withVideo(YT))).not.toThrow()
    expect(() => editor.setContent(withVideo('https://www.youtube.com/embed/dQw4w9WgXcQ'))).toThrow(/Video/)
    expect(() => editor.setContent(withVideo('https://evil.com/x'))).toThrow(/Video/)
  })

  it('{ providers } limits the sites; bad config throws', () => {
    const editor = createEditor(document.createElement('div'), { features: { video: { providers: ['youtube'] } } })
    expect(() => editor.setContent(withVideo(VIMEO))).toThrow(/Video/)
    expect(() => createEditor(document.createElement('div'), { features: { video: { providers: ['tiktok' as never] } } })).toThrow(/video/)
    expect(() => createEditor(document.createElement('div'), { features: { video: { providers: [] } } })).toThrow(/video/)
  })

  it('width and align: saved on the figure, read back from HTML, checked in JSON', () => {
    const editor = createEditor(document.createElement('div'), { features: { video: true } })
    const doc = (attrs: Record<string, unknown>): Content => v({ type: 'doc', content: [{ type: 'video', attrs: { src: YT, ...attrs } }, { type: 'paragraph' }] })
    editor.setContent(doc({ width: 50, align: 'left' }))
    const saved = editor.getHTML()
    expect(saved).toMatch(/^<figure data-video="" style="width: 50%; float: left; margin: 0(px)? 1em 1em 0(px)?;?"><iframe /)
    editor.setContent(saved)
    expect(editor.getContent().doc.content![0].attrs).toEqual({ src: YT, width: 50, align: 'left' })
    expect(() => editor.setContent(doc({ width: 0 }))).toThrow(/Video width/)
    expect(() => editor.setContent(doc({ align: 'top' }))).toThrow(/Video align/)
  })

  it('video toolbar: left / centered / right and size; the corner handle shows on the selected video', () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { video: true }, content: '<p>a</p>' })
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    insertBy(el, 'https://youtu.be/dQw4w9WgXcQ') // inserted videos are selected
    const bar = [...el.querySelectorAll<HTMLElement>('.editor-bubble')].find((b) => b.getAttribute('aria-label') === 'Video')!
    expect(bar.hidden).toBe(false)
    const button = (name: string) => [...bar.querySelectorAll<HTMLElement>('button')].find((b) => b.getAttribute('aria-label') === name)!
    expect([...bar.querySelectorAll('.editor-button, .editor-dropdown-toggle')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Video left, text wraps', 'Video centered', 'Video right, text wraps', 'Video size',
    ])
    button('Video right, text wraps').click()
    const sizes = button('Video size').parentElement!.querySelectorAll<HTMLButtonElement>('.editor-option')
    expect([...sizes].map((o) => o.textContent)).toEqual(['Full width', '25%', '50%', '75%'])
    sizes[3].click()
    expect(editor.getContent().doc.content![0].attrs).toEqual({ src: YT, width: 75, align: 'right' })
    expect(el.querySelector('.ProseMirror-selectednode .editor-media-handle')).not.toBeNull()
    editor.destroy()
    el.remove()
  })

  it('Insert video: a bad link shows an error; a good one inserts the video', () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { video: true }, content: '<p>a</p>' })
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    toolbarButton(el, title).click()
    const form = [...el.querySelectorAll<HTMLElement>('.editor-bubble')].find((b) => !b.hidden)!
    const input = form.querySelector('input')!
    expect(document.activeElement).toBe(input)
    const insert = [...form.querySelectorAll('button')].find((b) => b.textContent === 'Insert')!
    input.value = 'https://evil.com/v/1'
    insert.click()
    expect(form.querySelector('.editor-bubble-error')!.textContent).toBe('Paste a YouTube or Vimeo link.')
    input.value = 'https://youtu.be/dQw4w9WgXcQ'
    insert.click()
    expect(html(editor)).toBe(out(YT, 'YouTube') + '<p>a</p>')
    editor.destroy()
    el.remove()
  })
})
