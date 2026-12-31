import { afterEach, describe, it, expect, vi } from 'vitest'
import { createEditor, contentToHTML, type Content, type Features, type UploadAdapter } from '../index.js'
import { NodeSelection } from 'prosemirror-state'
import { key, labels, press, toolbarButton, typingView, v, opensWithout } from '../testing.js'
import { file, formatSize } from './file.js'

const pdf = { url: 'https://files.example.com/report.pdf', name: 'Q3 report.pdf', size: 2_516_582, type: 'application/pdf' }
/** Files as chips in one paragraph. */
const doc = (...files: Record<string, unknown>[]): Content => v({ type: 'doc', content: [{ type: 'paragraph', content: files.map((attrs) => ({ type: 'file', attrs })) }] })
const tick = () => new Promise((resolve) => setTimeout(resolve))

/** A file paste, as the browser sends it (jsdom has no DataTransfer). */
function pasteFiles(el: HTMLElement, files: File[]) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files, types: ['Files'], getData: () => '' } })
  el.querySelector('.ProseMirror')!.dispatchEvent(event)
}
const sized = (name: string, type: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type })

function setup(features: Features, content?: Content) {
  const el = document.createElement('div')
  document.body.append(el)
  const editor = createEditor(el, { features, content })
  const chip = () => el.querySelector<HTMLElement>('.editor-file')!
  return { el, editor, chip }
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('file (opt-in)', () => {
  it('is off by default: no button, file links load as plain text, file JSON is rejected', () => {
    const { el, editor } = setup({})
    expect(labels(el)).not.toContain('Attach file')
    editor.setContent('<a href="https://x.io/a.pdf" data-file data-name="a.pdf">a.pdf</a>')
    expect(editor.getHTML()).toBe('<p>a.pdf</p>')
    expect(opensWithout(editor, doc(pdf))).toBe(true)
  })

  it('checks its config', () => {
    const make = (file: unknown) => () => createEditor(document.createElement('div'), { features: { file } as Features })
    expect(make({ upload: 'yes' })).toThrow(/upload/)
    expect(make({ upload: async () => ({ url: '/a' }), accept: 'pdf' })).toThrow(/accept/)
    expect(make({ upload: async () => ({ url: '/a' }), accept: ['pdf'] })).toThrow(/accept/)
    expect(make({ upload: async () => ({ url: '/a' }), maxSize: 0 })).toThrow(/maxSize/)
    expect(make({ onClick: 'x' })).toThrow(/onClick/)
    expect(make({ uplaod: () => {} })).toThrow(/unknown option "uplaod"/)
    expect(make({ upload: async () => ({ url: '/a' }), accept: ['.PDF', 'image/*', 'application/zip'], maxSize: 2.5 })).not.toThrow()
  })

  it('saves { url, name, size, type } only; HTML is a safe link that loads back the same', () => {
    const { editor } = setup({ file: true }, doc(pdf))
    expect(editor.getContent()).toEqual(doc(pdf))
    const html = editor.getHTML()
    expect(html).toBe(
      '<p><a href="https://files.example.com/report.pdf" data-file="" data-name="Q3 report.pdf" target="_blank" rel="noopener noreferrer" data-size="2516582" data-type="application/pdf">Q3 report.pdf</a></p>',
    )
    editor.setContent(html)
    expect(editor.getContent()).toEqual(doc(pdf))
    expect(contentToHTML(doc(pdf))).toBe(html)
    // Same-site paths are fine; size and type are optional.
    editor.setContent('<a href="/files/notes.txt" data-file>notes.txt</a>')
    expect(editor.getContent()).toEqual(doc({ url: '/files/notes.txt', name: 'notes.txt', size: null, type: '' }))
  })

  it('drops unsafe addresses and values (HTML), rejects them (JSON)', () => {
    const { editor } = setup({ file: true })
    for (const href of ['javascript:alert(1)', 'data:application/pdf;base64,AAAA', 'data:image/png;base64,AAAA', 'blob:https://x.io/1', '//evil.com/a.pdf']) {
      editor.setContent(`<a href="${href}" data-file>a.pdf</a>`)
      expect(editor.getHTML()).toBe('<p>a.pdf</p>')
    }
    editor.setContent('<a href="/a.pdf" data-file data-size="-4" data-type="<b>">a.pdf</a>')
    expect(editor.getContent()).toEqual(doc({ url: '/a.pdf', name: 'a.pdf', size: null, type: '' }))
    for (const bad of [{ url: 'javascript:alert(1)' }, { name: '' }, { size: -1 }, { size: '5' }, { type: 'text/html"><x' }]) {
      expect(opensWithout(editor, doc({ ...pdf, ...bad }))).toBe(true)
    }
  })

  it('the chip shows a tile coloured by type and the name, as text only', () => {
    const { chip } = setup({ file: true }, doc({ ...pdf, name: '<img src=x onerror=alert(1)>.docx' }))
    expect(chip().querySelector<HTMLElement>('.editor-file-icon')!.dataset.ext).toBe('DOCX') // tile colour (CSS)
    expect(chip().querySelector('.editor-file-icon svg')).not.toBeNull()
    expect(chip().querySelector('.editor-file-name')!.textContent).toBe('<img src=x onerror=alert(1)>.docx')
    expect(chip().querySelector('img')).toBeNull()
    expect(chip().getAttribute('aria-label')).toBe('<img src=x onerror=alert(1)>.docx, Document · 2.4 MB')
    expect([formatSize(15), formatSize(120 * 1024), formatSize(3 * 1024 * 1024)]).toEqual(['15 B', '120 KB', '3 MB'])
  })

  it('a pasted file shows progress, then becomes a chip in the text', async () => {
    let finish!: (r: { url: string }) => void
    const upload = vi.fn<UploadAdapter>((_f, progress) => (progress(0.5), new Promise((resolve) => (finish = resolve))))
    const { el, editor } = setup({ file: { upload } })
    pasteFiles(el, [sized('plan.pdf', 'application/pdf', 2048)])
    expect(el.querySelector('.editor-upload')!.textContent).toContain('Uploading plan.pdf…')
    expect(el.querySelector<HTMLElement>('.editor-upload-bar > span')!.style.width).toBe('50%')
    finish({ url: 'https://cdn.example.com/plan.pdf' })
    await tick()
    expect(el.querySelector('.editor-upload')).toBeNull()
    expect(editor.getContent().doc.content![0].content![0]).toEqual({ type: 'file', attrs: { url: 'https://cdn.example.com/plan.pdf', name: 'plan.pdf', size: 2048, type: 'application/pdf' } })
  })

  it('checks accept and maxSize before uploading, with a clear message; × removes it', async () => {
    const upload = vi.fn<UploadAdapter>(async () => ({ url: 'javascript:alert(1)' }))
    const { el, editor } = setup({ file: { upload, accept: ['.pdf', 'text/csv'], maxSize: 1 } })
    pasteFiles(el, [sized('setup.exe', 'application/x-msdownload', 10), sized('big.pdf', 'application/pdf', 3 * 1024 * 1024), sized('data.csv', 'text/csv', 10)])
    await tick()
    const messages = [...el.querySelectorAll('.editor-upload-failed')].map((m) => m.firstElementChild!.textContent)
    expect(messages).toEqual([
      "Can't add setup.exe: this file type isn't allowed",
      "Can't add big.pdf: it's 3 MB; the limit is 1 MB",
      "Couldn't upload data.csv: the upload gave back an address that is not allowed",
    ])
    expect(upload).toHaveBeenCalledTimes(1) // only data.csv
    el.querySelector<HTMLButtonElement>('.editor-upload-dismiss')!.click()
    expect(el.querySelectorAll('.editor-upload').length).toBe(2)
    expect(editor.getHTML()).toBe('<p></p>')
  })

  it('pictures go to the image feature when it has an upload, otherwise they become files', async () => {
    const imageUpload = vi.fn<UploadAdapter>(async () => ({ url: '/img/cat.png' }))
    const fileUpload = vi.fn<UploadAdapter>(async (f) => ({ url: `/files/${f.name}` }))
    const both = setup({ image: { upload: imageUpload }, file: { upload: fileUpload } })
    pasteFiles(both.el, [sized('cat.png', 'image/png', 10), sized('a.pdf', 'application/pdf', 10)])
    await tick()
    expect(imageUpload.mock.calls.map(([f]) => f.name)).toEqual(['cat.png'])
    expect(fileUpload.mock.calls.map(([f]) => f.name)).toEqual(['a.pdf'])
    expect(both.editor.getHTML()).toMatch(/<figure><img src="\/img\/cat.png".*<p><a href="\/files\/a.pdf"/)
    const noImageUpload = setup({ image: true, file: { upload: fileUpload } })
    pasteFiles(noImageUpload.el, [sized('dog.png', 'image/png', 10)])
    await tick()
    expect(noImageUpload.editor.getHTML()).toContain('data-name="dog.png"')
  })

  it('Attach file (only with an upload) opens the file picker; picked files are uploaded', async () => {
    expect(labels(setup({ file: true }).el)).not.toContain('Attach file')
    const upload = vi.fn<UploadAdapter>(async (f) => ({ url: `/files/${f.name}` }))
    const { el, editor } = setup({ file: { upload, accept: ['.pdf'] } })
    const picker = el.querySelector<HTMLInputElement>('input[type="file"]')!
    expect(picker.accept).toBe('.pdf')
    const opened = vi.spyOn(picker, 'click').mockImplementation(() => {})
    toolbarButton(el, 'Attach file').click()
    expect(opened).toHaveBeenCalled()
    Object.defineProperty(picker, 'files', { value: [sized('a.pdf', 'application/pdf', 10)], configurable: true })
    picker.dispatchEvent(new Event('change'))
    await tick()
    expect(editor.getHTML()).toContain('data-name="a.pdf"')
    editor.destroy()
    expect(el.querySelector('input[type="file"]')).toBeNull()
  })

  it('details popup for the selected chip: name, type and size, Download, Open; Enter opens; Escape closes', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const view = typingView('<p>See <a href="/files/q3.pdf" data-file data-name="Q3 report.pdf" data-size="2516582">x</a> now</p>', [file], { file: true })
    document.body.append(view.dom.parentElement!)
    const popup = () => view.dom.parentElement!.querySelector<HTMLElement>('.editor-file-bubble')!
    expect(popup().hidden).toBe(true)
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 5)))
    expect(popup().hidden).toBe(false)
    expect(popup().querySelector('.editor-file-details-name')!.textContent).toBe('Q3 report.pdf')
    expect(popup().querySelector('.editor-file-details-meta')!.textContent).toBe('PDF · 2.4 MB')
    expect(popup().querySelector<HTMLElement>('.editor-file-icon-large')!.dataset.ext).toBe('PDF')
    const [download, opener] = [...popup().querySelectorAll('button')]
    opener.click()
    expect(open).toHaveBeenLastCalledWith('/files/q3.pdf', '_blank', 'noopener,noreferrer')
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    download.click()
    const saved = anchorClick.mock.contexts.at(-1) as HTMLAnchorElement
    expect([saved.getAttribute('href'), saved.download, saved.rel]).toEqual(['/files/q3.pdf', 'Q3 report.pdf', 'noopener noreferrer'])
    press(view, 'Enter')
    expect(open).toHaveBeenCalledTimes(2)
    popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(popup().hidden).toBe(true)
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 5)).insertText('!', 1)) // moved: shows again
    expect(popup().hidden).toBe(false)
  })

  it('mouse hover shows the details (after a short pause), also in read-only; touch does not', () => {
    vi.useFakeTimers()
    const view = typingView('<p><a href="/a.zip" data-file data-name="photos.zip">x</a></p>', [file], { file: true })
    document.body.append(view.dom.parentElement!)
    const popup = view.dom.parentElement!.querySelector<HTMLElement>('.editor-file-bubble')!
    const hover = (type: string, pointerType: string, on = '.editor-file-name') => {
      const e = new Event(type, { bubbles: true })
      Object.defineProperty(e, 'pointerType', { value: pointerType })
      view.dom.querySelector(on)!.dispatchEvent(e)
    }
    hover('pointerover', 'mouse', '.editor-file-remove') // the ×: no details
    vi.advanceTimersByTime(400)
    expect(popup.hidden).toBe(true)
    view.setProps({ editable: () => false })
    hover('pointerover', 'touch')
    vi.advanceTimersByTime(400)
    expect(popup.hidden).toBe(true)
    hover('pointerover', 'mouse')
    vi.advanceTimersByTime(400)
    expect(popup.hidden).toBe(false)
    expect(popup.querySelector('.editor-file-details-meta')!.textContent).toBe('ZIP archive')
    hover('pointerout', 'mouse')
    vi.advanceTimersByTime(400)
    expect(popup.hidden).toBe(true)
    vi.useRealTimers()
  })

  it('read-only: a click (or Enter on the focused chip) opens it in a new tab, or calls onClick; editing: a click only selects', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { editor, chip } = setup({ file: true }, doc(pdf))
    chip().click()
    expect(open).not.toHaveBeenCalled()
    expect(chip().hasAttribute('tabindex')).toBe(false)
    editor.setEditable(false)
    expect([chip().tabIndex, chip().getAttribute('role')]).toEqual([0, 'link'])
    chip().click()
    expect(open).toHaveBeenLastCalledWith(pdf.url, '_blank', 'noopener,noreferrer')
    chip().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(open).toHaveBeenCalledTimes(2)
    const onClick = vi.fn()
    const app = setup({ file: { onClick } }, doc(pdf))
    app.editor.setEditable(false)
    app.chip().click()
    expect(onClick).toHaveBeenCalledWith(pdf)
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('× removes the file while editing; does nothing in read-only', () => {
    const { editor, chip } = setup({ file: true }, doc(pdf, { ...pdf, name: 'b.pdf' }))
    const remove = () => chip().querySelector<HTMLElement>('.editor-file-remove')!
    expect(remove().getAttribute('aria-label')).toBe('Remove Q3 report.pdf')
    expect(remove().hasAttribute('title')).toBe(false) // no tooltip
    editor.setEditable(false)
    remove().click()
    expect(editor.getContent()).toEqual(doc(pdf, { ...pdf, name: 'b.pdf' }))
    editor.setEditable(true)
    remove().click()
    expect(editor.getContent()).toEqual(doc({ ...pdf, name: 'b.pdf' }))
  })

  it('counts as its name in plain text (word count, copy)', () => {
    const { editor } = setup({ file: true, wordCount: true }, doc(pdf))
    expect(editor.getStats().characters).toBe('Q3 report.pdf'.length)
  })

})
