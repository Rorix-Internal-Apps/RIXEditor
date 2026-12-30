import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, schema, type Features } from '../index.js'
import { ctrl, key, pick, selectText, toolbarButton, v } from '../testing.js'

const load = (html: string, features: Features = {}) => createEditor(document.createElement('div'), { features, content: html })
const html = (input: string, features: Features = {}) => load(input, features).getHTML()

/** An editor in the page (for selection and typing), with `html` loaded. */
function setup(input: string, features: Features = {}) {
  const el = document.body.appendChild(document.createElement('div'))
  const editor = createEditor(el, { features, content: input })
  el.querySelector<HTMLElement>('.ProseMirror')!.focus()
  return { el, editor, done: () => (editor.destroy(), el.remove()) }
}

function paste(el: HTMLElement, input: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { types: ['text/html', 'text/plain'], files: [], getData: (type: string) => (type === 'text/html' ? input : '') } })
  el.querySelector('.ProseMirror')!.dispatchEvent(event)
}

describe('keepUnknown (on by default): HTML no feature reads is kept, and stays editable', () => {
  it('extra classes, styles and attributes on what features read are kept with it', () => {
    expect(html('<p class="lead" data-id="7" lang="fr" style="border: 1px solid red; padding: 4px">a</p>')).toBe(
      '<p class="lead" data-id="7" lang="fr" style="border: 1px solid red; padding: 4px;">a</p>',
    )
    expect(html('<p><strong class="x">b</strong> <a href="https://x.io" rel="nofollow" class="btn">c</a></p>', { link: true })).toBe(
      '<p><strong class="x">b</strong> <a href="https://x.io" rel="nofollow" class="btn">c</a></p>',
    )
    // Another editor's table: its border and the box's width, the table itself still a table
    expect(html('<figure style="width: 60%"><table style="border: 2px solid black"><tr><td>a</td></tr></table></figure>', { table: true })).toMatch(
      /^<figure style="width: 60%;"><table style="border: 2px solid black;"><tbody><tr><td><p>a<\/p><\/td><\/tr><\/tbody><\/table><\/figure>/,
    )
  })

  it('a feature always wins: its own values first, what it writes is not doubled', () => {
    // the link writes its own rel with target=_blank; the alignment its own text-align
    expect(html('<p style="text-align: center; border: 1px solid red"><a href="https://x.io" target="_blank" rel="nofollow">a</a></p>', { link: true, alignment: true })).toBe(
      '<p style="text-align: center; border: 1px solid red;"><a href="https://x.io" target="_blank" rel="noopener noreferrer">a</a></p>',
    )
  })

  it('elements inside a line (span.marker, abbr, kbd, lang): kept around their text', () => {
    expect(html('<p>a <span class="marker">b</span> <abbr title="HyperText">HTML</abbr> <kbd>Ctrl</kbd> <span lang="hi" dir="ltr">नमस्ते</span></p>')).toBe(
      '<p>a <span class="marker">b</span> <abbr title="HyperText">HTML</abbr> <kbd>Ctrl</kbd> <span lang="hi" dir="ltr">नमस्ते</span></p>',
    )
    // unknown or unsafe tags become a <span> (their attributes kept, never the tag)
    expect(html('<p><x-widget class="w">w</x-widget> <blink class="b">b</blink></p>')).toBe('<p><span class="w">w</span> <span class="b">b</span></p>')
    expect(html('<p><span>plain</span></p>')).toBe('<p>plain</p>') // a plain wrapper adds nothing
  })

  it('boxes: a box of text, a box of blocks, details / summary; plain wrappers are just opened up', () => {
    expect(html('<div class="info-box" style="padding: 8px">Note <b>this</b></div>')).toBe('<div class="info-box" style="padding: 8px;">Note <strong>this</strong></div>')
    expect(html('<section class="card"><h2>T</h2><p>a</p></section>')).toBe('<section class="card"><h2>T</h2><p>a</p></section>')
    expect(html('<details><summary>More</summary><p>Hidden</p></details>')).toBe('<details><summary>More</summary><p>Hidden</p></details>')
    expect(html('<div><section><p>a</p></section></div>')).toBe('<p>a</p>')
    // a box of text takes alignment, like a paragraph
    const { el, editor, done } = setup('<div class="info">x</div>', { alignment: true })
    selectText(el, 'x')
    toolbarButton(el, 'Align center').click()
    expect(editor.getHTML()).toMatch(/^<div class="info" style="text-align: center;">x<\/div>/)
    done()
  })

  it('<audio> / <video>: kept with safe addresses only, always with controls, never autoplay', () => {
    expect(html('<video src="https://x.io/v.mp4" autoplay poster="javascript:x" onplay="x()"><track src="/v.vtt" kind="captions"><source src="javascript:alert(1)"></video>')).toBe(
      '<video src="https://x.io/v.mp4" controls=""><track src="/v.vtt" kind="captions"></video>',
    )
    expect(html('<audio><source src="/a.mp3" type="audio/mpeg"></audio>')).toBe('<audio controls=""><source src="/a.mp3" type="audio/mpeg"></audio>')
    expect(html('<video src="javascript:alert(1)"></video><p>a</p>')).toBe('<p>a</p>')
  })

  it('"Edit HTML" on a video: Save keeps what is safe, a bad one shows an error, Cancel / Escape go back; not in read-only', () => {
    const { el, editor, done } = setup('<video src="https://x.io/v.mp4"></video>')
    const button = (label: string) => [...el.querySelectorAll<HTMLButtonElement>('.editor-kept-object button')].find((b) => b.textContent === label)!
    button('Edit HTML').click()
    const area = el.querySelector<HTMLTextAreaElement>('.editor-kept-object textarea')!
    expect(area.value).toBe('<video src="https://x.io/v.mp4" controls=""></video>')
    area.value = '<script>alert(1)</script>'
    button('Save').click()
    expect(el.querySelector<HTMLElement>('.editor-kept-object .editor-bubble-error')!.hidden).toBe(false)
    expect(area.getAttribute('aria-invalid')).toBe('true')
    area.value = '<video src="https://x.io/b.mp4" loop onplay="x()"></video>'
    button('Save').click()
    expect(editor.getHTML()).toBe('<video src="https://x.io/b.mp4" loop="" controls=""></video>')
    button('Edit HTML').click()
    el.querySelector('.editor-kept-object textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.querySelector('.editor-kept-object textarea')).toBeNull()
    editor.setEditable(false)
    button('Edit HTML').click()
    expect(el.querySelector('.editor-kept-object textarea')).toBeNull()
    done()
  })
})

describe('keepUnknown: editing never loses kept parts; they go only when the user removes them', () => {
  const old = '<p class="lead">Intro</p><p>Some <span class="marker">marked</span> text</p><div class="info-box">Box</div>'

  it('an edit somewhere else leaves every kept part exactly as it was', () => {
    const { el, editor, done } = setup(old)
    selectText(el, 'Box')
    editor.insertText('Box!')
    expect(editor.getHTML()).toBe('<p class="lead">Intro</p><p>Some <span class="marker">marked</span> text</p><div class="info-box">Box!</div>')
    done()
  })

  it('typing inside kept text keeps it (like bold); deleting all of its text removes it', () => {
    const { el, editor, done } = setup(old)
    selectText(el, 'marked')
    editor.insertText('still marked')
    expect(editor.getHTML()).toContain('<span class="marker">still marked</span>')
    selectText(el, 'still marked')
    key(el, { key: 'Backspace' })
    expect(editor.getHTML()).not.toContain('marker')
    done()
  })

  it('paragraph → heading keeps its class; Remove format clears kept marks and kept block attributes', () => {
    const { el, editor, done } = setup(old, { removeFormat: true })
    selectText(el, 'Intro')
    pick(el, 'Heading', 'Heading 2')
    expect(editor.getHTML()).toMatch(/^<h2 class="lead">Intro<\/h2>/)
    selectText(el, 'marked')
    ctrl(el, '\\')
    expect(editor.getHTML()).toContain('<p>Some marked text</p>')
    done()
  })

  it('a kept element is saved as the mark keep_inline, which the format painter never copies', () => {
    const editor = load('<p><span class="marker">a</span></p>')
    expect(editor.getContent().doc.content![0].content![0].marks).toEqual([{ type: 'keep_inline', attrs: { tag: 'span', attrs: { class: 'marker' } } }])
    expect(schema.marks.keep_inline.spec.formatting).toBe(false)
  })
})

describe('keepUnknown: off stays off', () => {
  it("never keeps what one of our features handles while that feature is off: its tags, markers, text styles", () => {
    expect(html('<p><b>b</b> <u class="x">u</u> <span style="color: red; font-size: 20px">c</span> <span data-mention data-id="1">@Ada</span></p>', { bold: false })).toBe(
      '<p>b <span class="x">u</span> c @Ada</p>',
    )
    expect(html('<table class="t"><tr><td>a</td></tr></table><h1 class="h">T</h1>', { heading: { levels: [2] } })).toBe('<p>a</p><div class="h">T</div>')
    expect(html('<pre class="lang-ruby"><code>x</code></pre>')).toBe('<p>x</p>')
  })

  it('keepUnknown: false drops it all, as before; kept parts in JSON are rejected or left out', () => {
    const editor = load('<p class="lead"><span class="marker">a</span></p><div class="box">b</div>', { keepUnknown: false })
    expect(editor.getHTML()).toBe('<p>a</p><p>b</p>')
    expect(() => editor.setContent(v({ type: 'doc', content: [{ type: 'keep_textblock', attrs: { tag: 'div', attrs: {} } }] }))).toThrow()
    editor.setContent(v({ type: 'doc', content: [{ type: 'paragraph', attrs: { keep: { class: 'x' } } }] })) // an attribute the schema lacks: left out
    expect(editor.getHTML()).toBe('<p></p>')
  })
})

describe('keepUnknown: saved JSON', () => {
  it('content with nothing kept saves exactly as before (no keep attribute); kept parts save as checked data', () => {
    expect(load('<p><strong>a</strong></p>').getContent()).toEqual(v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'bold' }] }] }] }))
    const kept = load('<p class="lead">a</p>').getContent()
    expect(kept.doc.content![0]).toEqual({ type: 'paragraph', attrs: { keep: { class: 'lead' } }, content: [{ type: 'text', text: 'a' }] })
    expect(contentToHTML(kept)).toBe('<p class="lead">a</p>')
  })

  it('JSON is checked like HTML: unsafe attributes, styles, tags and addresses are rejected', () => {
    const editor = load('')
    const bad = [
      { type: 'paragraph', attrs: { keep: { onclick: 'alert(1)' } } },
      { type: 'paragraph', attrs: { keep: { style: 'background: url(javascript:alert(1))' } } },
      { type: 'paragraph', attrs: { keep: { style: 'position: fixed' } } },
      { type: 'paragraph', attrs: { keep: { cite: 'javascript:alert(1)' } } },
      { type: 'paragraph', attrs: { keep: { id: 'cookie' } } },
      { type: 'paragraph', attrs: { keep: 'class="x"' } },
      { type: 'keep_textblock', attrs: { tag: 'script', attrs: {} } },
      { type: 'keep_textblock', attrs: { tag: 'div', attrs: { srcdoc: '<b>' } } },
      { type: 'keep_object', attrs: { tag: 'iframe', attrs: { src: 'https://x.io' } } },
      { type: 'keep_object', attrs: { tag: 'video', attrs: { src: 'javascript:alert(1)' } } },
      { type: 'keep_object', attrs: { tag: 'video', attrs: {}, children: [{ tag: 'script', attrs: {} }] } },
    ]
    for (const block of bad) expect(() => editor.setContent(v({ type: 'doc', content: [block] })), JSON.stringify(block)).toThrow()
  })
})

describe('keepUnknown: security (nothing that runs, loads or covers the page is ever kept)', () => {
  const attacks = [
    '<p onclick="alert(1)" onmouseover="alert(1)">a</p>',
    '<img src=x onerror="alert(1)">',
    '<svg onload="alert(1)"><a xlink:href="javascript:alert(1)"><text>t</text></a></svg>',
    '<math><mtext><a href="javascript:alert(1)">m</a></mtext></math>',
    '<iframe src="javascript:alert(1)"></iframe><iframe srcdoc="<script>alert(1)</script>"></iframe><iframe src="https://evil.example"></iframe>',
    '<object data="javascript:alert(1)"></object><embed src="javascript:alert(1)">',
    '<form action="https://evil.example"><input name="password" onfocus="alert(1)" autofocus><button formaction="javascript:alert(1)">Go</button></form>',
    '<div style="background: url(javascript:alert(1))">u</div><div style="width: expression(alert(1))">e</div><div style="position: fixed; inset: 0; z-index: 9">overlay</div>',
    '<div style="background-image: image-set(\'x.png\' 1x)">i</div><div style="behavior: url(x.htc); -moz-binding: url(x)">b</div>',
    '<style>body { display: none }</style><script>alert(1)</script><base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><link rel="stylesheet" href="https://evil.example/x.css">',
    '<a href="javascript:alert(1)" class="c">l</a><a href="data:text/html,<script>alert(1)</script>">d</a>',
    '<blockquote cite="javascript:alert(1)">q</blockquote><q cite="vbscript:x">q</q>',
    '<div id="cookie">c</div><div id="getElementById">g</div><div id="location">l</div><span name="body">n</span>',
    '<span data-x="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">v</span>',
    '<template><script>alert(1)</script></template><noscript><img src=x onerror=alert(1)></noscript>',
    '<video src="https://x.io/v.mp4" onloadstart="alert(1)" autoplay></video><audio src="javascript:alert(1)"></audio>',
    '<div class="ProseMirror editor-toolbar">x</div>',
  ]

  for (const attack of attacks) {
    it(attack.slice(0, 80), () => {
      for (const features of [{}, { link: true, image: true, video: true, table: true, blockquote: true }] as Features[]) {
        const out = html(attack, features)
        expect(out).not.toMatch(/\son\w+=|javascript:|vbscript:|data:text|url\(|expression|image-set|position|z-index|behavior|binding|srcdoc|formaction|autoplay|xlink/i)
        expect(out).not.toMatch(/<(script|style|iframe|object|embed|form|input|button|base|meta|link|svg|math|template|noscript|img)\b/i)
        expect(out).not.toMatch(/id="(cookie|getElementById|location)"|name=|ProseMirror|editor-toolbar/)
        expect(contentToHTML(attack)).not.toMatch(/\son\w+=|javascript:|<script|<iframe src="https:\/\/evil/i)
      }
    })
  }

  it('an attribute value can never become markup (it is set as text)', () => {
    const editor = load('<p><span data-x="&quot;&gt;&lt;b&gt;x">v</span></p>')
    expect(editor.getContent().doc.content![0].content![0].marks![0].attrs!.attrs).toEqual({ 'data-x': '"><b>x' })
    expect(editor.getHTML()).toBe('<p><span data-x="&quot;&gt;&lt;b&gt;x">v</span></p>')
  })
})

describe('keepUnknown: paste', () => {
  it('one rule for loading and paste: pasted classes and boxes are kept and editable', () => {
    const { el, editor, done } = setup('<p></p>')
    paste(el, '<div class="tip">Pasted <span class="marker">tip</span></div>')
    expect(editor.getHTML()).toContain('<div class="tip">Pasted <span class="marker">tip</span></div>')
    done()
  })

  it('from Word / Google Docs with pasteFromOffice: their own layout (Mso classes, indents, dir, ids) is left out', () => {
    const { el, editor, done } = setup('<p></p>', { pasteFromOffice: true })
    paste(el, '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><p class="MsoNormal" style="margin-left:36pt;text-indent:-18pt;mso-pagination:none" lang="EN-US" dir="ltr">Word</p></body></html>')
    expect(editor.getHTML()).toBe('<p>Word</p>')
    done()
  })

  it('a list copied from a web app looks like ours: no margin / padding of its own, no empty line from trailing breaks', () => {
    const { el, editor, done } = setup('<p></p>')
    paste(el, '<ul class="app-list" style="margin: 4px 0px 0px; padding: 0px 0px 0px 28px; list-style-type: none"><li style="margin-bottom: 0px; margin-left: 28px">One</li></ul><br><br>')
    expect(editor.getHTML()).toBe('<ul class="app-list"><li><p>One</p></li></ul>')
    expect(html('<div class="box" style="padding: 8px">kept on a box</div>')).toContain('style="padding: 8px;"') // a box of its own keeps its spacing
    done()
  })
})
