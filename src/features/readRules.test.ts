import { describe, expect, it } from 'vitest'
import { contentToHTML, createEditor, htmlToContent, type Features } from '../index.js'
import type { ReadStep } from './readRules.js'

const html = (input: string, features: Features) => contentToHTML(htmlToContent(input, { features }), { features })

describe('readRules (opt-in)', () => {
  it('rules add styles, set or remove attributes, rename, unwrap and remove elements, in order; functions run too', () => {
    const rules: ReadStep[] = [
      { match: 'span.big', style: { 'font-size': '24px' }, attrs: { class: null } },
      { match: 'p.centre', style: { 'text-align': 'center' } },
      { match: 'b.title', tag: 'h2' }, // a block that was a bold line
      { match: 'section.wrap', unwrap: true },
      { match: 'div.ad', remove: true },
      (root) => root.querySelectorAll('i.old').forEach((el) => el.replaceWith(...el.childNodes)),
      { match: 'a.go', attrs: { href: (el) => el.getAttribute('data-url') } },
    ]
    const out = html(
      '<b class="title">Title</b><section class="wrap"><p class="centre" style="color:#ff0000"><span class="big">big</span> <i class="old">plain</i> <a class="go" data-url="https://example.com/">go</a></p></section><div class="ad">Buy now</div>',
      { readRules: rules, fontSize: { sizes: [24] }, alignment: true, textColor: { custom: true }, link: true },
    )
    expect(out).toMatch(/^<h2 class="title">Title<\/h2><p style="text-align: center;" class="centre">/) // classes the rules leave are kept (keepUnknown)
    expect(out).toMatch(/<span style="font-size: 24px;"><span style="color: (#ff0000|rgb\(255, 0, 0\));">big<\/span><\/span>/) // size from the rule, colour kept
    expect(out).toMatch(/> plain <\/span><a href="https:\/\/example.com\/"[^>]*><span[^>]*>go<\/span><\/a>/) // <i> gone, href from the function
    expect(out).not.toContain('Buy now')
  })

  it('features still check what rules make: a size not in the list, an unsafe link, a video from another site are dropped', () => {
    const rules: ReadStep[] = [
      { match: 'span.big', style: { 'font-size': '23px' } },
      { match: 'a', attrs: { href: 'javascript:alert(1)' } },
      { match: 'x-video', tag: 'iframe', attrs: { src: 'https://evil.example/embed/1' } },
    ]
    const out = html('<p><span class="big">a</span> <a href="https://ok.example/">b</a></p><x-video></x-video>', { readRules: rules, fontSize: true, link: true, video: true })
    expect(out).toBe('<p><span class="big">a</span> b</p>') // the class the rule left is kept (keepUnknown); the size isn't
  })

  it('reads every load path: setContent, contentToHTML', () => {
    const features: Features = { readRules: [{ match: 'span.big', style: { 'font-size': '24px' } }], fontSize: { sizes: [24] } }
    const input = '<p><span class="big">big</span></p>'
    const editor = createEditor(document.createElement('div'), { features })
    editor.setContent(input)
    expect(editor.getHTML()).toBe('<p><span class="big"><span style="font-size: 24px;">big</span></span></p>') // the class the rule left is kept
    editor.destroy()
    expect(contentToHTML(input, { features })).toContain('font-size: 24px')
  })

  it('a rule keeps the styles already on the element (also where parsed styles are empty: strict CSP)', () => {
    const out = html('<p><span class="big" style="color:#ff0000">a</span></p>', { readRules: [{ match: '.big', style: { 'font-size': '24px' } }], fontSize: { sizes: [24] }, textColor: { custom: true } })
    expect(out).toMatch(/color: (#ff0000|rgb\(255, 0, 0\))/)
    expect(out).toContain('font-size: 24px')
  })

  it('rejects bad rules when the editor is made', () => {
    const make = (readRules: unknown) => () => htmlToContent('<p>a</p>', { features: { readRules } as Features })
    expect(make('x')).toThrow(/readRules must be a list/)
    expect(make([{ match: '' }])).toThrow(/readRules/)
    expect(make([{ match: 'p', colour: 'red' }])).toThrow(/readRules/)
    expect(make([{ match: 'p', tag: 'h2 onclick' }])).toThrow(/readRules/)
    expect(make([{ match: 'p[' }])).toThrow()
    expect(make(true)).not.toThrow()
  })
})
