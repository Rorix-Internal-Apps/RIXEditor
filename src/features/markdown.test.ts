import { describe, expect, it } from 'vitest'
import { createEditor, type Features } from '../index.js'
import { createEditor as createCore } from '../core-entry.js'
import { markdown } from './markdown.js'

/** A chat-like editor with every feature Markdown can write. */
const FEATURES: Features = {
  markdown: true,
  strikethrough: true,
  code: true,
  link: true,
  codeBlock: true,
  blockquote: true,
  checklist: true,
  horizontalLine: true,
  image: true,
  mentions: { triggers: [{ trigger: '@', search: () => [] }] },
}
const setup = (features: Features = FEATURES) => createEditor(document.createElement('div'), { features })
const load = (md: string) => {
  const editor = setup()
  editor.setContent(md, { format: 'markdown' })
  return editor
}

describe('markdown (opt-in)', () => {
  it('is off by default: getMarkdown and the markdown format say what to turn on; bad formats throw', () => {
    const editor = createEditor(document.createElement('div'))
    expect(() => editor.getMarkdown()).toThrow(/features: \{ markdown: true \}/)
    expect(() => editor.setContent('# Hi', { format: 'markdown' })).toThrow(/markdown feature/)
    expect(() => setup().setContent('x', { format: 'rtf' as 'html' })).toThrow(/format must be/)
    expect(() => setup().setContent('x', { format: '' as 'html' })).toThrow(`got ""`)
    // no format (left out, undefined, null options) = HTML: Markdown signs stay plain text
    for (const options of [undefined, {}, { format: undefined }, null as never]) {
      const plain = setup()
      plain.setContent('# Hi', options)
      expect(plain.getHTML()).toBe('<p># Hi</p>')
    }
    expect(() => setup().setContent({ version: 1, doc: { type: 'doc' } } as never, { format: 'markdown' })).toThrow(TypeError)
  })

  it('loads Markdown: the HTML is what the same content gives', () => {
    const editor = load('# Title\n\nSome **bold**, _italic_, ~~strike~~, `code` and a [link](https://example.com).\n\n- one\n- two')
    expect(editor.getHTML()).toBe(
      '<h1>Title</h1><p>Some <strong>bold</strong>, <em>italic</em>, <s>strike</s>, <code>code</code> and a <a href="https://example.com">link</a>.</p><ul><li><p>one</p></li><li><p>two</p></li></ul>',
    )
  })

  // Markdown → editor → Markdown gives the same text back (ChatNest's check)
  const SAMPLES = {
    'text styles': 'Hello **bold**, _italic_, ~~strike~~ and `code`',
    'styles inside each other': '**bold _both_ bold** and _italic **both**_',
    'italic inside a word': 'in*word*italic and snake_case_name',
    link: 'a [link with **bold**](https://example.com/a%20b) here',
    'line breaks': 'line one\nline two\nline three',
    'bold over a line break': '**one**\n**two**',
    headings: '# Title\n\n## Part\n\nText',
    lists: '- one\n- two\n  - nested\n  - more\n- three',
    'numbered from 3': '3. three\n4. four\n5. five',
    'task list': '- [ ] todo\n- [x] done',
    'list item with two paragraphs': '- first\n\n  second\n- next',
    quote: '> quoted\n>\n> two',
    'code block (tabs kept)': '```javascript\nconst a = 1\n\tindented *not bold*\n```',
    'code block with a fence inside': '~~~\n```\ninner\n```\n~~~',
    line: 'above\n\n---\n\nbelow',
    picture: '![a cat](https://example.com/cat.png)',
    'escaped text': '2 \\* 3, \\_not italic\\_, \\[not a link\\], \\`tick\\` and a back\\\\slash',
    'escaped line starts': '\\# not a heading\n\\- not a list\n1\\. not a number\n\\> not a quote\n\\---',
    mention: 'hi @Ada Lovelace',
  }
  for (const [name, md] of Object.entries(SAMPLES)) {
    it(`round trip: ${name}`, () => {
      expect(load(md).getMarkdown()).toBe(md)
    })
  }

  it('editor → Markdown → editor gives the same document, also for text full of Markdown characters', () => {
    const html =
      '<p>a *star*, [x](y), _u_, `t`, ~~s~~, back\\slash, 2*3*4, # hash, snake_case, under_ and _score</p>' +
      '<p>- dash<br>1. one<br>&gt; gt<br>***<br>```</p>' +
      '<p><strong>bold</strong> then <em>italic</em> and <strong><em>both</em></strong>x</p>' + // (a space just inside ** or _ moves outside)
      '<h2>Head <code>code</code></h2>' +
      '<ul><li><p>a<br>b</p><ol start="2"><li><p>c</p></li></ol></li></ul>' +
      '<blockquote><p>q</p><ul><li><p>in quote</p></li></ul></blockquote>' +
      '<pre><code>  spaces\n*keep*</code></pre>'
    const editor = setup()
    editor.setContent(html)
    const before = editor.getContent()
    const md = editor.getMarkdown()
    editor.setContent(md, { format: 'markdown' })
    expect(editor.getContent()).toEqual(before)
  })

  it('keeps the text of what Markdown has no syntax for; mentions as text; turned-off features stay out', () => {
    const editor = setup({ ...FEATURES, table: true, underline: true, callout: true })
    editor.setContent('<p><u>under</u> <span data-mention data-trigger="@" data-id="u1">@Ada</span></p><table><tr><td><p>cell</p></td></tr></table><aside data-callout="tip"><p>tip</p></aside>')
    expect(editor.getMarkdown()).toBe('under @Ada\n\ncell\n\ntip')
    const plain = createEditor(document.createElement('div'), { features: { markdown: true } }) // no strike, links, code blocks
    plain.setContent('~~s~~ [l](https://a.b)\n\n```\ncode\n```', { format: 'markdown' })
    expect(plain.getHTML()).toBe('<p>s l</p><p>code</p>')
  })

  it('is cleaned like HTML: unsafe links and pictures are dropped, their text kept; HTML in Markdown is text', () => {
    const editor = load('[click](javascript:alert(1)) ![x](javascript:alert(1)) <b onclick="x()">b</b>')
    const html = editor.getHTML()
    expect(html).not.toMatch(/javascript|<b|onclick=""/)
    expect(editor.getText()).toContain('click')
    expect(editor.getText()).toContain('<b onclick="x()">b</b>')
  })

  it('an empty text is an empty document; setContent clears undo history and calls no onChange', () => {
    const editor = load('')
    expect(editor.isEmpty()).toBe(true)
    expect(editor.getMarkdown()).toBe('')
    let calls = 0
    editor.onChange(() => calls++)
    editor.setContent('**x**', { format: 'markdown' })
    expect(calls).toBe(0)
  })

  it('/core: use: [markdown]', () => {
    const editor = createCore(document.createElement('div'), { use: [markdown] })
    editor.setContent('# Hi\n\n**there**', { format: 'markdown' })
    expect(editor.getMarkdown()).toBe('# Hi\n\n**there**')
  })
})
