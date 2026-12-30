import { describe, it, expect } from 'vitest'
import { EditorState, TextSelection } from 'prosemirror-state'
import { createEditor, contentToHTML, schema, type Content } from '../index.js'
import { cleanHref, linkAt, removeLink, setLink } from './link.js'
import { v } from '../testing.js'

const linked = (href: string, target: string | null = null, text = 'a'): Content =>
  v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'link', attrs: { href, target } }] }] }] })

/** A state with this HTML, selection from..to (positions). */
function stateWith(html: string, from: number, to = from) {
  const editor = createEditor(document.createElement('div'), { features: { link: true, bookmark: true }, content: html })
  const doc = schema.nodeFromJSON(editor.getContent().doc)
  return EditorState.create({ schema, doc, selection: TextSelection.create(doc, from, to) })
}
const run = (state: EditorState, command: (s: EditorState, d: (tr: import('prosemirror-state').Transaction) => void) => boolean) => {
  let next = state
  const ok = command(state, (tr) => (next = state.apply(tr)))
  return { ok, html: contentToHTML(v(next.doc.toJSON())) }
}

describe('cleanHref: which addresses are allowed', () => {
  it('web, email, phone and #bookmark; adds https:// or mailto: when missing', () => {
    expect(cleanHref('https://example.com/a?b=1#c')).toBe('https://example.com/a?b=1#c')
    expect(cleanHref('  http://x.io ')).toBe('http://x.io')
    expect(cleanHref('mailto:a@b.co')).toBe('mailto:a@b.co')
    expect(cleanHref('tel:+15551234')).toBe('tel:+15551234')
    expect(cleanHref('#intro')).toBe('#intro')
    expect(cleanHref('example.com')).toBe('https://example.com')
    expect(cleanHref('www.example.com/docs')).toBe('https://www.example.com/docs')
    expect(cleanHref('name@example.com')).toBe('mailto:name@example.com')
  })

  it('refuses everything else', () => {
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', '/relative', '../up', 'http://', 'https:///x', '#1bad', '#a b', 'hello', '', 'https://a.com/"onmouseover="x', 'https://a.com\u0000']) {
      expect(cleanHref(bad), bad).toBeNull()
    }
  })
})

describe('link (opt-in)', () => {
  it('is off by default: <a href> keeps only its text, link JSON is rejected', () => {
    const editor = createEditor(document.createElement('div'), { content: '<p><a href="https://x.io">a</a></p>' })
    expect(editor.getHTML()).toBe('<p>a</p>')
    expect(() => editor.setContent(linked('https://x.io'))).toThrow()
  })

  it('loads links from HTML: bad addresses lose the link (text stays), new tab gets rel="noopener noreferrer"', () => {
    const editor = createEditor(document.createElement('div'), { features: { link: true } })
    editor.setContent('<p><a href="https://x.io" target="_blank" onclick="alert(1)" class="c">a</a> <a href="javascript:alert(1)">b</a> <a href="example.com">c</a></p>')
    expect(editor.getHTML()).toBe('<p><a href="https://x.io" target="_blank" rel="noopener noreferrer" class="c">a</a> b <a href="https://example.com">c</a></p>') // class kept (keepUnknown)
    editor.setContent('<p><a href="https://x.io" target="evil">a</a></p>')
    expect(editor.getContent()).toEqual(linked('https://x.io'))
  })

  it('JSON: only allowed, already-clean addresses and targets', () => {
    const editor = createEditor(document.createElement('div'), { features: { link: true }, content: linked('mailto:a@b.co', '_blank') })
    expect(editor.getHTML()).toBe('<p><a href="mailto:a@b.co" target="_blank" rel="noopener noreferrer">a</a></p>')
    expect(() => editor.setContent(linked('javascript:alert(1)'))).toThrow(/not allowed/)
    expect(() => editor.setContent(linked('example.com'))).toThrow(/not allowed/) // must be saved cleaned (https://)
    expect(() => editor.setContent(linked('https://x.io', '_top'))).toThrow(/target/)
    expect(contentToHTML(linked('#intro'))).toBe('<p><a href="#intro">a</a></p>')
  })

  it("openInNewTab: 'always' / 'never' decide target for every link", () => {
    const always = createEditor(document.createElement('div'), { features: { link: { openInNewTab: 'always' } }, content: '<p><a href="https://x.io">a</a></p>' })
    expect(always.getHTML()).toBe('<p><a href="https://x.io" target="_blank" rel="noopener noreferrer">a</a></p>')
    const never = createEditor(document.createElement('div'), { features: { link: { openInNewTab: 'never' } }, content: linked('https://x.io', '_blank') })
    expect(never.getHTML()).toBe('<p><a href="https://x.io">a</a></p>')
    expect(() => createEditor(document.createElement('div'), { features: { link: { openInNewTab: 'maybe' as never } } })).toThrow(/openInNewTab/)
  })

  it('setLink on a selection, inside a link (changes it), or at a cursor (inserts the address); refuses bad addresses', () => {
    const type = schema.marks.link
    expect(run(stateWith('<p>ab</p>', 1, 3), setLink(type, 'x.io', false)).html).toBe('<p><a href="https://x.io">ab</a></p>')
    expect(run(stateWith('<p><a href="https://x.io">ab</a></p>', 2), setLink(type, 'https://y.io', true)).html).toBe(
      '<p><a href="https://y.io" target="_blank" rel="noopener noreferrer">ab</a></p>',
    )
    expect(run(stateWith('<p>a</p>', 2), setLink(type, 'https://y.io', false)).html).toBe('<p>a<a href="https://y.io">https://y.io</a></p>')
    expect(run(stateWith('<p>ab</p>', 1, 3), setLink(type, 'javascript:alert(1)', false)).ok).toBe(false)
  })

  it('removeLink at a cursor removes the whole link; linkAt finds its range', () => {
    const type = schema.marks.link
    const state = stateWith('<p>x <a href="https://x.io">abc</a> y</p>', 4)
    expect(linkAt(state, type)).toMatchObject({ from: 3, to: 6 })
    expect(run(state, removeLink(type)).html).toBe('<p>x abc y</p>')
    expect(run(stateWith('<p>x</p>', 1), removeLink(type)).ok).toBe(false)
  })
})

describe('link bubble (UI)', () => {
  /** An editor on the page (focus needs it), its bubble, and helpers. */
  function setup(content: string, features: object = { link: true }) {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features, content })
    const bubble = () => [...el.querySelectorAll<HTMLElement>('.editor-bubble')].find((b) => !b.hidden) ?? el.querySelector<HTMLElement>('.editor-bubble')!
    const field = (label: string) =>
      [...bubble().querySelectorAll('label')].find((l) => l.firstElementChild?.textContent === label)?.querySelector('input') as HTMLInputElement | undefined
    const button = (name: string) =>
      [...bubble().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name) as HTMLButtonElement
    const done = () => (editor.destroy(), el.remove())
    return { el, editor, bubble, field, button, done }
  }
  const enter = (input: HTMLElement) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))

  it('the Link button opens the form under the text, focus in Link URL; Insert links the selection', () => {
    const { el, editor, bubble, field, button, done } = setup('<p>docs</p>')
    selectAllText(el)
    toolbar(el, 'Link (Ctrl/Cmd+K)').click()
    expect(bubble().hidden).toBe(false)
    expect(bubble().getAttribute('role')).toBe('dialog')
    expect(bubble().querySelector('.editor-bubble-title')!.textContent).toBe('Link')
    expect(document.activeElement).toBe(field('Link URL'))
    field('Link URL')!.value = 'example.com/docs'
    button('Insert').click()
    expect(editor.getHTML()).toBe('<p><a href="https://example.com/docs">docs</a></p>')
    expect(el.querySelector<HTMLElement>('.editor-bubble')!.hidden).toBe(true) // the form closed
    done()
  })

  it('Ctrl/Cmd+K at a cursor: Displayed text + URL insert a new link; empty text uses the address', () => {
    const { el, editor, field, done } = setup('<p>a</p>')
    ctrlK(el)
    field('Displayed text')!.value = 'our site'
    field('Link URL')!.value = 'https://x.io'
    enter(field('Link URL')!)
    expect(editor.getHTML()).toBe('<p><a href="https://x.io">our site</a>a</p>')
    done()
  })

  it('a bad address shows an error and changes nothing', () => {
    const { el, editor, bubble, field, button, done } = setup('<p>a</p>')
    ctrlK(el)
    field('Link URL')!.value = 'javascript:alert(1)'
    button('Insert').click()
    const error = bubble().querySelector<HTMLElement>('.editor-bubble-error')!
    expect(error.hidden).toBe(false)
    expect(error.getAttribute('role')).toBe('alert')
    expect(field('Link URL')!.getAttribute('aria-invalid')).toBe('true')
    expect(editor.getHTML()).toBe('<p>a</p>')
    done()
  })

  it('Open in new tab: a checkbox, off by default', () => {
    const { el, editor, bubble, field, button, done } = setup('<p>a</p>')
    ctrlK(el)
    const box = bubble().querySelector<HTMLInputElement>('.editor-bubble-check input[type="checkbox"]')!
    expect(box.checked).toBe(false)
    expect(box.parentElement!.textContent).toBe('Open in new tab')
    box.checked = true
    field('Link URL')!.value = 'https://x.io'
    button('Insert').click()
    expect(editor.getHTML()).toBe('<p><a href="https://x.io" target="_blank" rel="noopener noreferrer">https://x.io</a>a</p>')
    done()
  })

  it("no checkbox when openInNewTab is 'always' or 'never'", () => {
    const { el, bubble, done } = setup('<p>a</p>', { link: { openInNewTab: 'never' } })
    ctrlK(el)
    expect(bubble().querySelector('input[type="checkbox"]')).toBeNull()
    done()
  })

  it('bookmarks are suggested in the Link URL box (#name)', () => {
    const { el, field, done } = setup('<p>a<a id="intro"></a><a id="usage"></a></p>', { link: true, bookmark: true })
    ctrlK(el)
    const list = document.getElementById(field('Link URL')!.getAttribute('list')!)!
    expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual(['#intro', '#usage'])
    done()
  })

  it('cursor in a link: a bar with the address, Edit and Remove link; Edit opens the filled-in form', () => {
    const { el, editor, bubble, field, button, done } = setup('<p><a href="https://x.io" target="_blank">ab</a></p>')
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    expect(bubble().getAttribute('role')).toBe('toolbar')
    const address = bubble().querySelector<HTMLAnchorElement>('.editor-bubble-url')!
    expect([address.textContent, address.getAttribute('rel')]).toEqual(['https://x.io', 'noopener noreferrer'])
    button('Edit link').click()
    expect(bubble().querySelector('.editor-bubble-title')!.textContent).toBe('Edit link')
    expect(field('Link URL')!.value).toBe('https://x.io')
    expect(field('Displayed text')!.value).toBe('ab')
    field('Link URL')!.value = 'https://y.io'
    button('Update').click()
    expect(editor.getHTML()).toBe('<p><a href="https://y.io" target="_blank" rel="noopener noreferrer">ab</a></p>')
    done()
  })

  it('Remove link (from the bar) and Escape (closes the form)', () => {
    const { el, editor, bubble, button, done } = setup('<p><a href="https://x.io">ab</a></p>')
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    ctrlK(el)
    bubble().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(bubble().getAttribute('role')).toBe('toolbar')
    button('Remove link').click()
    expect(editor.getHTML()).toBe('<p>ab</p>')
    done()
  })
})

function selectAllText(el: HTMLElement) {
  el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }))
}
function ctrlK(el: HTMLElement) {
  el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
}
function toolbar(el: HTMLElement, label: string) {
  return el.querySelector<HTMLButtonElement>(`.editor-toolbar [aria-label="${label}"]`)!
}
