import { describe, it, expect, vi } from 'vitest'
import { createEditor, contentToHTML, type Content, type UploadAdapter } from '../index.js'
import { cleanSrc } from './image.js'
import { key, labels, toolbarButton, v } from '../testing.js'

const title = 'Insert image'
const img = (attrs: Record<string, unknown>, caption?: string): Content =>
  v({ type: 'doc', content: [{ type: 'image', attrs, ...(caption !== undefined && { content: [{ type: 'image_caption', content: caption ? [{ type: 'text', text: caption }] : [] }] }) }, { type: 'paragraph' }] })
const tick = () => new Promise((resolve) => setTimeout(resolve))

/** A file paste, as the browser sends it (jsdom has no DataTransfer). */
function pasteFiles(el: HTMLElement, files: File[]) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files, types: ['Files'], getData: () => '' } })
  el.querySelector('.ProseMirror')!.dispatchEvent(event)
}

describe('image addresses (cleanSrc)', () => {
  it('web, same-site paths and embedded PNG / JPEG / GIF / WebP', () => {
    expect(cleanSrc('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png')
    expect(cleanSrc(' http://x.io/b.jpg ')).toBe('http://x.io/b.jpg')
    expect(cleanSrc('/uploads/c.webp')).toBe('/uploads/c.webp')
    expect(cleanSrc('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=')
  })

  it('refuses everything else', () => {
    for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', '//evil.com/x.png', 'a b.png', 'https://x.io/"onerror=', 'ftp://x.io/a.png', '', 42]) {
      expect(cleanSrc(bad)).toBeNull()
    }
  })
})

describe('image (opt-in)', () => {
  it('is off by default: no button, <img> is dropped, image JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>a</p><img src="https://x.io/a.png">' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(() => editor.setContent(img({ src: 'https://x.io/a.png' }))).toThrow()
  })

  it('loads HTML: <figure> with width, float and caption, or a bare <img>; bad addresses are dropped', () => {
    const editor = createEditor(document.createElement('div'), { features: { image: true } })
    editor.setContent('<figure style="width: 50%; float: right" class="x"><img src="https://x.io/a.png" alt="A cat" onerror="x()"><figcaption>Our <b>cat</b></figcaption></figure><p>b</p>')
    expect(editor.getContent().doc.content![0]).toEqual({
      type: 'image',
      attrs: { src: 'https://x.io/a.png', alt: 'A cat', width: 50, align: 'right', href: null, target: null, keep: { class: 'x' } },
      content: [{ type: 'image_caption', content: [{ type: 'text', text: 'Our ' }, { type: 'text', text: 'cat', marks: [{ type: 'bold' }] }] }],
    })
    expect(editor.getHTML()).toMatch(/^<figure style="width: 50%; float: right; margin: 0(px)? 0(px)? 1em 1em;?"><img src="https:\/\/x.io\/a.png" alt="A cat" style="width: 100%;?"><figcaption>Our <strong>cat<\/strong><\/figcaption><\/figure><p>b<\/p>$/)
    const html = editor.getHTML()
    editor.setContent(html) // round trip
    expect(editor.getHTML()).toBe(html)
    editor.setContent('<p>a<img src="/u/b.png">c</p><img src="javascript:alert(1)"><img src="data:image/svg+xml;base64,PHN2Zz4=">')
    expect(editor.getHTML()).toBe('<p>a</p><figure><img src="/u/b.png" alt=""></figure><p>c</p>')
  })

  it('a linked image: <a><img></a>, <a><figure>, <figure><a> all keep the link; bad links are dropped', () => {
    const editor = createEditor(document.createElement('div'), { features: { image: true, link: true } })
    const link = (html: string) => (editor.setContent(html), editor.getContent().doc.content!.find((n) => n.type === 'image')!.attrs)
    expect(link('<p><a href="https://x.io/big" target="_blank"><img src="https://x.io/a.png"></a></p>')).toMatchObject({ href: 'https://x.io/big', target: '_blank' })
    expect(link('<a href="https://x.io/big"><figure><img src="https://x.io/a.png"></figure></a>')).toMatchObject({ href: 'https://x.io/big', target: null })
    expect(link('<figure class="image"><a href="mailto:a@x.io"><img src="https://x.io/a.png"></a><figcaption>c</figcaption></figure>')).toMatchObject({ href: 'mailto:a@x.io' })
    expect(link('<a href="javascript:alert(1)"><img src="https://x.io/a.png"></a>')).toMatchObject({ href: null, target: null })
    const html = (editor.setContent('<a href="https://x.io/big" target="_blank"><img src="https://x.io/a.png"></a>'), editor.getHTML())
    editor.setContent(html)
    expect(editor.getHTML()).toBe(html)
    expect(() => editor.setContent(img({ src: 'https://x.io/a.png', href: 'javascript:x' }))).toThrow(/link/)
    expect(() => editor.setContent(img({ src: 'https://x.io/a.png', href: 'https://x.io', target: '_top' }))).toThrow(/target/)
  })

  it('JSON: address, width (1–100 %) and align are checked', () => {
    const editor = createEditor(document.createElement('div'), { features: { image: true } })
    expect(() => editor.setContent(img({ src: 'https://x.io/a.png', alt: 'a', width: 75, align: 'left' }, 'Hi'))).not.toThrow()
    expect(() => editor.setContent(img({ src: 'javascript:alert(1)' }))).toThrow(/address/)
    expect(() => editor.setContent(img({ src: 'https://x.io/a.png', width: 150 }))).toThrow(/width/)
    expect(() => editor.setContent(img({ src: 'https://x.io/a.png', align: 'middle' }))).toThrow(/align/)
    expect(contentToHTML(img({ src: 'https://x.io/a.png', width: 40 }))).toMatch(/^<figure style="width: 40%; margin-left: auto; margin-right: auto;?">/)
  })

  it('bad config throws', () => {
    expect(() => createEditor(document.createElement('div'), { features: { image: { upload: 'yes' as never } } })).toThrow(/upload/)
    expect(() => createEditor(document.createElement('div'), { features: { image: { sizes: [0] } } })).toThrow(/sizes/)
  })
})

describe('image: insert, upload, toolbar (UI)', () => {
  const setup = (features: Record<string, unknown> = { image: true }, content: Content | string = '<p>a</p>') => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features, content })
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    const bubbles = () => [...el.querySelectorAll<HTMLElement>('.editor-bubble')]
    const form = () => bubbles().find((b) => b.getAttribute('role') === 'dialog' && !b.hidden)!
    const bar = () => bubbles().find((b) => b.getAttribute('aria-label') === 'Image')!
    const field = (label: string) => [...form().querySelectorAll('label')].find((l) => l.firstElementChild?.textContent === label)!.querySelector('input')!
    const button = (root: HTMLElement, name: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!
    return { el, editor, form, bar, field, button, done: () => (editor.destroy(), el.remove()) }
  }

  it('Insert image: address + alternative text; the image is selected and its toolbar shows', () => {
    const { el, editor, form, bar, field, button, done } = setup()
    toolbarButton(el, title).click()
    expect(document.activeElement).toBe(field('Image URL'))
    expect(button(form(), 'Upload from computer')).toBeUndefined() // no upload function
    field('Image URL').value = 'https://x.io/a.png'
    field('Alternative text').value = ' A cat '
    button(form(), 'Insert').click()
    expect(editor.getHTML()).toBe('<figure><img src="https://x.io/a.png" alt="A cat"></figure><p>a</p>')
    expect(bar().hidden).toBe(false)
    expect([...bar().querySelectorAll('.editor-button, .editor-dropdown-toggle')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Alternative text', 'Caption', 'Link', 'Image left, text wraps', 'Image centered', 'Image right, text wraps', 'Image size',
    ])
    done()
  })

  it('a bad address shows an error and inserts nothing', () => {
    const { el, editor, form, field, button, done } = setup()
    toolbarButton(el, title).click()
    field('Image URL').value = 'javascript:alert(1)'
    button(form(), 'Insert').click()
    expect(form().querySelector<HTMLElement>('.editor-bubble-error')!.hidden).toBe(false)
    expect(field('Image URL').getAttribute('aria-invalid')).toBe('true')
    expect(editor.getHTML()).toBe('<p>a</p>')
    done()
  })

  it('image toolbar: alignment, size, alternative text, caption (Enter in it adds a paragraph after)', () => {
    const { el, editor, bar, button, done } = setup({ image: true }, img({ src: 'https://x.io/a.png' }))
    el.querySelector('.editor-media-frame')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })) // click selects it
    expect(bar().hidden).toBe(false)
    expect(button(bar(), 'Image centered').getAttribute('aria-pressed')).toBe('true')
    button(bar(), 'Image left, text wraps').click()
    const sizes = button(bar(), 'Image size').parentElement!.querySelectorAll<HTMLButtonElement>('.editor-option')
    expect([...sizes].map((o) => o.textContent)).toEqual(['Original', '25%', '50%', '75%'])
    sizes[2].click()
    const alt = button(bar(), 'Alternative text').parentElement!.querySelector<HTMLInputElement>('input')!
    alt.value = 'A cat'
    alt.dispatchEvent(new Event('change'))
    expect(editor.getContent().doc.content![0].attrs).toEqual({ src: 'https://x.io/a.png', alt: 'A cat', width: 50, align: 'left', href: null, target: null })
    button(bar(), 'Caption').click()
    expect(editor.getHTML()).toMatch(/<figcaption><\/figcaption><\/figure>/)
    key(el, { key: 'Enter' })
    expect(editor.getHTML()).toMatch(/<figcaption><\/figcaption><\/figure><p><\/p><p><\/p>$/)
    done()
  })

  it('image toolbar: Link address + Open in new tab; empty removes the link; a bad address changes nothing', () => {
    const { el, editor, bar, button, done } = setup({ image: true }, img({ src: 'https://x.io/a.png' }))
    el.querySelector('.editor-media-frame')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    const panel = button(bar(), 'Link').parentElement!
    const address = panel.querySelector<HTMLInputElement>('input[type="text"], input:not([type])')!
    const set = (value: string) => ((address.value = value), address.dispatchEvent(new Event('change')))
    set('javascript:alert(1)')
    expect(editor.getContent().doc.content![0].attrs!.href).toBeNull()
    set(' https://x.io/big ')
    expect(editor.getHTML()).toBe('<figure><a href="https://x.io/big"><img src="https://x.io/a.png" alt=""></a></figure><p></p>')
    const tab = [...panel.querySelectorAll<HTMLElement>('[role="switch"], input[type="checkbox"]')][0]
    tab.click()
    expect(editor.getHTML()).toMatch(/<a href="https:\/\/x.io\/big" target="_blank" rel="noopener noreferrer">/)
    set('')
    expect(editor.getHTML()).toBe('<figure><img src="https://x.io/a.png" alt=""></figure><p></p>')
    done()
  })

  it('upload: Upload from computer appears; a pasted picture shows progress, then becomes the image', async () => {
    let finish!: (result: { url: string }) => void
    let report!: (fraction: number) => void
    const upload = vi.fn<UploadAdapter>((_file, progress) => ((report = progress), new Promise((resolve) => (finish = resolve))))
    const { el, editor, form, button, done } = setup({ image: { upload } })
    const changes = vi.fn()
    editor.onChange(changes)
    toolbarButton(el, title).click()
    expect(button(form(), 'Upload from computer')).toBeDefined()
    pasteFiles(el, [new File(['x'], 'cat.png', { type: 'image/png' }), new File(['x'], 'notes.txt', { type: 'text/plain' })])
    expect(upload).toHaveBeenCalledTimes(1) // only pictures
    const placeholder = el.querySelector<HTMLElement>('.editor-upload')!
    expect(placeholder.textContent).toBe('Uploading cat.png…')
    report(0.4)
    expect(placeholder.querySelector<HTMLElement>('.editor-upload-bar > span')!.style.width).toBe('40%')
    expect(changes).not.toHaveBeenCalled() // the placeholder is not content
    finish({ url: '/uploads/cat.png' })
    await tick()
    expect(el.querySelector('.editor-upload')).toBeNull()
    expect(editor.getHTML()).toContain('<figure><img src="/uploads/cat.png" alt=""></figure>')
    done()
  })

  it('upload errors (and unsafe addresses back from the server) show in the placeholder; × removes it', async () => {
    const upload: UploadAdapter = async (file) => (file.name === 'a.png' ? Promise.reject(new Error('too big')) : { url: 'javascript:alert(1)' })
    const { el, editor, done } = setup({ image: { upload } })
    pasteFiles(el, [new File(['x'], 'a.png', { type: 'image/png' }), new File(['x'], 'b.png', { type: 'image/png' })])
    await tick()
    const failed = [...el.querySelectorAll<HTMLElement>('.editor-upload-failed')]
    expect(failed.map((f) => f.firstElementChild!.textContent)).toEqual(["Couldn't upload a.png: too big", "Couldn't upload b.png: the upload gave back an address that is not allowed"])
    failed[0].querySelector<HTMLButtonElement>('[aria-label="Dismiss"]')!.click()
    expect(el.querySelectorAll('.editor-upload').length).toBe(1)
    expect(editor.getHTML()).toBe('<p>a</p>')
    done()
  })

  it("paste: a picture with another site's path (/assets/…) is left out; our own copies keep theirs", () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { image: true }, content: '<p></p>' })
    const pm = el.querySelector<HTMLElement>('.ProseMirror')!
    pm.focus()
    const paste = (html: string) => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { types: ['text/html'], files: [], getData: (t: string) => (t === 'text/html' ? html : '') } })
      pm.dispatchEvent(event)
    }
    paste('<p>Before</p><figure><img src="/assets/flow.png" alt="Flow"><figcaption>Figure 1</figcaption></figure><img src="https://example.com/a.png" alt="">')
    const html = editor.getHTML()
    expect(html).not.toContain('/assets/flow.png')
    expect(html).toContain('Before')
    expect(html).toContain('Figure 1')
    expect(html).toContain('src="https://example.com/a.png"')
    editor.setContent('<p></p>')
    paste('<figure data-pm-slice="0 0 []"><img src="/uploads/cat.png" alt=""></figure>')
    expect(editor.getHTML()).toContain('src="/uploads/cat.png"')
    editor.destroy()
    el.remove()
  })
})
