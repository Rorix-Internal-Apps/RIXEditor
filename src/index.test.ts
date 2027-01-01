import { describe, it, expect, vi } from 'vitest'
import { createEditor, contentToDOM, contentToHTML, defaultToolbar, htmlToContent, mentionsOf, repairContent, type Content, type DocJSON, type Features, type ToolbarItem } from './index.js'
import { ctrl, selectText, opensWithout } from './testing.js' // also fills jsdom gaps (layout, hit testing)
import { fitPopup } from './engine/popup.js'
import { readFileSync } from 'node:fs'
import { Node as ProseMirrorNode } from 'prosemirror-model'
import { featureList } from './registry/featureList.js'
import { allFeaturesOn } from './config.js'
import { createSchema } from './engine/schema.js'
import { contentToDoc, docToHTML } from './content.js'
import { EditorState, TextSelection } from 'prosemirror-state'
import { steadyCaret } from './engine/helpers.js'

/** Wrap a document in our saved format. */
const v = (doc: DocJSON): Content => ({ version: 1, doc })

const doc: DocJSON = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Hello ' },
        { type: 'text', text: 'world', marks: [{ type: 'bold' }, { type: 'italic' }] },
      ],
    },
  ],
}

const key = (el: HTMLElement, init: KeyboardEventInit) =>
  el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))

describe('createEditor', () => {
  it('starts with one empty paragraph', () => {
    const editor = createEditor(document.createElement('div'))
    expect(editor.getContent()).toEqual(v({ type: 'doc', content: [{ type: 'paragraph' }] }))
  })

  it('renders bold and italic', () => {
    const el = document.createElement('div')
    createEditor(el, { content: v(doc) })
    expect(el.querySelector('strong em, em strong')?.textContent).toBe('world')
  })

  it('a caret between blocks goes back into the text; formatting picked before typing stays while the caret stays', () => {
    const schema = createSchema(allFeaturesOn(featureList))
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('ab')]), schema.node('paragraph', null, [schema.text('c')])])
    let state = EditorState.create({ doc, plugins: [steadyCaret()], selection: TextSelection.create(doc, 3) }) // after "ab"
    const run = (tr: ReturnType<typeof state.tr.setMeta>) => (state = state.applyTransaction(tr).state)
    const marks = () => state.storedMarks?.map((mark) => mark.type.name)
    run(state.tr.addStoredMark(schema.marks.bold.create()).addStoredMark(schema.marks.italic.create()))
    run(state.tr.setSelection(TextSelection.create(state.doc, 3))) // clicked again at the same place
    expect(marks()).toEqual(['bold', 'italic'])
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) // ProseMirror warns about a caret between blocks
    run(state.tr.setSelection(TextSelection.create(state.doc, 4))) // a double click below a line can put it there
    warn.mockRestore()
    expect(state.selection.head).toBe(3) // back at the end of the line before
    expect(marks()).toEqual(['bold', 'italic'])
    run(state.tr.removeStoredMark(schema.marks.bold)) // Bold clicked off: stays off
    run(state.tr.setSelection(TextSelection.create(state.doc, 3)))
    expect(marks()).toEqual(['italic'])
    run(state.tr.setSelection(TextSelection.create(state.doc, 2))) // the caret moved over text: the picked formatting goes
    expect(state.storedMarks).toBeNull()
    run(state.tr.setSelection(TextSelection.create(state.doc, 3)).addStoredMark(schema.marks.bold.create()))
    run(state.tr.setSelection(TextSelection.create(state.doc, 5))) // to the next line: goes too
    expect(state.storedMarks).toBeNull()
  })

  it('saved JSON that does not fit opens without what does not fit', () => {
    const editor = createEditor(document.createElement('div'))
    expect(opensWithout(editor, v({ type: 'doc', content: [{ type: 'image' }] }))).toBe(true)
    expect(opensWithout(editor, v({ type: 'doc', content: [] }))).toBe(true)
    expect(opensWithout(editor, v({ type: 'doc', content: [{ type: 'heading', attrs: { level: 7 } }] }))).toBe(true)
    expect(opensWithout(editor, v({ type: 'doc', content: [{ type: 'bullet_list', content: [] }] }))).toBe(true)
    expect(opensWithout(editor, v({ type: 'doc', content: [{ type: 'ordered_list', attrs: { order: 'x' }, content: [{ type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }] }] }))).toBe(true)
    expect(editor.getText()).toBe('one') // the text stays
  })

  it('calls onChange on edits, and undo/redo restore content', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: v(doc) })
    const seen: Content[] = []
    const off = editor.onChange((c) => seen.push(c))

    key(el, { key: 'Enter' }) // split paragraph
    expect(seen).toHaveLength(1)
    expect((editor.getContent().doc.content as unknown[]).length).toBe(2)

    expect(seen[0].version).toBe(1)
    expect(seen[0]).toEqual(editor.getContent())

    key(el, { key: 'z', ctrlKey: true })
    expect(editor.getContent()).toEqual(v(doc))

    key(el, { key: 'y', ctrlKey: true })
    expect((editor.getContent().doc.content as unknown[]).length).toBe(2)

    off()
    key(el, { key: 'Enter' })
    expect(seen).toHaveLength(3)
  })

  it('destroy removes the editor from the page', () => {
    const el = document.createElement('div')
    const editor = createEditor(el)
    editor.destroy()
    expect(el.querySelector('.ProseMirror')).toBeNull()
  })
})

const t = (text: string, marks?: unknown[]) => ({ type: 'text', text, ...(marks && { marks }) })
const p = (...content: unknown[]) => ({ type: 'paragraph', content })
const every: DocJSON = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 4, align: 'center', lineHeight: 1.5, indent: 1, className: 'lead' }, content: [t('Heading')] },
    {
      type: 'paragraph',
      attrs: { align: 'justify', lineHeight: 2, indent: 2, className: 'note', keep: { class: 'lead', 'data-x': '1', lang: 'en' } },
      content: [
        t('marks', [{ type: 'bold' }, { type: 'italic' }, { type: 'underline' }, { type: 'strike' }]),
        t(' sup', [{ type: 'superscript' }]),
        t(' sub', [{ type: 'subscript' }]),
        t(' kept', [{ type: 'keep_inline', attrs: { tag: 'abbr', attrs: { title: 'Kept' } } }, { type: 'bold', attrs: { keep: { class: 'b' } } }]),
        t(' code', [{ type: 'code' }]),
        t(' styled', [{ type: 'fontFamily', attrs: { family: 'Georgia, serif' } }, { type: 'fontSize', attrs: { size: 18 } }, { type: 'textColor', attrs: { color: '#d32f2f' } }, { type: 'highlight', attrs: { color: '#fff59d' } }]),
        t(' link', [{ type: 'link', attrs: { href: 'https://example.com/a', target: '_blank' } }]),
        { type: 'hard_break' },
        { type: 'mention', attrs: { trigger: '@', id: 'u1', label: 'Ada' } },
        t(' '),
        { type: 'bookmark', attrs: { id: 'top' } },
        t('end'),
      ],
    },
    { type: 'bullet_list', attrs: { listStyle: 'square' }, content: [{ type: 'list_item', content: [p(t('bullet'))] }] },
    { type: 'ordered_list', attrs: { order: 3, reversed: true, listStyle: 'lower-roman' }, content: [{ type: 'list_item', content: [p(t('numbered'))] }] },
    { type: 'checklist', content: [{ type: 'checklist_item', attrs: { checked: true }, content: [p(t('done'))] }, { type: 'checklist_item', attrs: { checked: false }, content: [p(t('open'))] }] },
    { type: 'blockquote', content: [p(t('quote'))] },
    { type: 'callout', attrs: { kind: 'warning' }, content: [p(t('careful'))] },
    { type: 'code_block', attrs: { language: 'javascript' }, content: [t('let a = 1\n  b')] },
    { type: 'horizontal_rule' },
    {
      type: 'table',
      attrs: { caption: 'Prices' },
      content: [
        { type: 'table_row', content: [{ type: 'table_header', attrs: { colspan: 1, rowspan: 1, colwidth: [120], background: '#fff3e0' }, content: [p(t('H'))] }, { type: 'table_header', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [p(t('H2'))] }] },
        { type: 'table_row', content: [{ type: 'table_cell', attrs: { colspan: 2, rowspan: 1, colwidth: null, background: '#e3f2fd' }, content: [p(t('wide'))] }] },
      ],
    },
    { type: 'image', attrs: { src: 'https://example.com/a.png', alt: 'A', width: 50, align: 'right', href: 'https://example.com/big', target: '_blank' }, content: [{ type: 'image_caption', content: [t('Caption')] }] },
    { type: 'video', attrs: { src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', width: 75, align: 'left' } },
    { type: 'link_cards', content: [{ type: 'link_card', attrs: { href: 'https://example.com/', title: 'Example', description: 'About', image: 'https://example.com/i.png', site: 'example.com', icon: 'https://example.com/f.png' } }] },
    { type: 'columns', content: [{ type: 'column', attrs: { size: 2 }, content: [p(t('left'))] }, { type: 'column', attrs: { size: 1 }, content: [p(t('right'))] }] },
    p(t('file '), { type: 'file', attrs: { url: 'https://example.com/f.pdf', name: 'f.pdf', size: 1234, type: 'application/pdf' } }),
    { type: 'keep_block', attrs: { tag: 'section', attrs: { class: 'box', style: 'border: 1px solid rgb(204, 204, 204); padding: 8px' } }, content: [p(t('in a box'))] },
    { type: 'keep_textblock', attrs: { tag: 'div', attrs: { class: 'info' }, align: 'center', lineHeight: 1.5, indent: 1, className: 'note' }, content: [t('info')] },
    { type: 'keep_object', attrs: { tag: 'video', attrs: { src: 'https://example.com/v.mp4', controls: '' }, children: [{ tag: 'track', attrs: { src: '/v.vtt', kind: 'captions' } }] } },
  ],
}

describe('HTML as the only saved format (getHTML → setContent)', () => {
  it('every block, text style and setting comes back the same (and the test covers every one)', () => {
    const schema = createSchema(allFeaturesOn(featureList))
    const doc = ProseMirrorNode.fromJSON(schema, every)
    doc.check()
    const html = docToHTML(doc)
    const back = contentToDoc(html, schema)
    expect(back.toJSON()).toEqual(doc.toJSON())
    expect(docToHTML(back)).toBe(html)
    // A new feature's node, mark or setting must be added above
    const nodes = new Set<string>(), marks = new Set<string>(), attrs = new Set<string>()
    doc.descendants((node) => {
      nodes.add(node.type.name)
      node.marks.forEach((m) => marks.add(m.type.name))
      for (const [name, value] of Object.entries(node.attrs)) if (value !== node.type.spec.attrs?.[name]?.default) attrs.add(`${node.type.name}.${name}`)
    })
    nodes.add('doc')
    expect([...nodes].sort()).toEqual(Object.keys(schema.nodes).sort())
    expect([...marks].sort()).toEqual(Object.keys(schema.marks).sort())
    const settable = Object.values(schema.nodes).flatMap((type) => Object.keys(type.spec.attrs ?? {}).map((a) => `${type.name}.${a}`))
    // (left at their defaults: other cells show them)
    // (keep: one of each kind above; the rest of the nodes work the same)
    expect(settable.filter((a) => !attrs.has(a) && !a.endsWith('.keep')).sort()).toEqual(['table_cell.colwidth', 'table_cell.rowspan', 'table_header.colspan', 'table_header.rowspan'])
  })

  it('reads other editors\' colours and boxes correctly', () => {
    const schema = createSchema(allFeaturesOn(featureList))
    const json = (html: string) => JSON.stringify(contentToDoc(html, schema).toJSON())
    // A background on a table, a cell or a paragraph fills its box: not a highlight on the text
    expect(json('<table style="background-color:#eeeeee"><tr><td style="background-color:green">A</td><td>B</td></tr></table><p style="background-color:#ffff00">p</p>')).not.toContain('highlight')
    expect(json('<p><span style="background-color:#ffff00">y</span></p>')).toContain('"highlight","attrs":{"color":"#ffff00"')
    // A <mark> coloured by its class (another editor's CSS) gets no invented colour; a bare one gets the first
    expect(json('<p><mark class="pen-green">g</mark></p>')).not.toContain('highlight')
    expect(json('<p><mark>m</mark></p>')).toContain('"highlight"')
    // hsl() colours become the same hex in every browser (round halves up)
    expect(json('<p><span style="color:hsl(0, 75%, 60%)">r</span> <span style="background-color:hsl(60,75%,60%)">y</span></p>')).toMatch(/"color":"#e64d4d".*"color":"#e6e64d"/)
  })
})

describe('saving and loading', () => {
  const rich: DocJSON = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Hi ' }, { type: 'text', text: 'there', marks: [{ type: 'bold' }] }] },
      { type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }] },
      {
        type: 'ordered_list',
        attrs: { order: 3 },
        content: [{ type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two', marks: [{ type: 'italic' }] }] }] }],
      },
    ],
  }
  const html =
    '<h2>Title</h2><p>Hi <strong>there</strong></p><ul><li><p>one</p></li></ul><ol start="3"><li><p><em>two</em></p></li></ol>'

  it('getContent has a version field', () => {
    const editor = createEditor(document.createElement('div'))
    expect(editor.getContent()).toMatchObject({ version: 1, doc: { type: 'doc' } })
  })

  it('JSON round-trip: what you save is what you load', () => {
    const editor = createEditor(document.createElement('div'))
    editor.setContent(v(rich))
    const saved = JSON.parse(JSON.stringify(editor.getContent())) // like saving to a database and reading it back
    expect(saved).toEqual(v(rich))

    const other = createEditor(document.createElement('div'), { content: saved })
    expect(other.getContent()).toEqual(saved)
  })

  it('rejects an unknown or missing version', () => {
    const editor = createEditor(document.createElement('div'))
    expect(() => editor.setContent({ version: 2, doc: rich } as unknown as Content)).toThrow(/version/)
    expect(() => editor.setContent(rich as unknown as Content)).toThrow(/version/)
    // Not saved content at all (no doc): an error, never an empty editor that could be saved over the post
    expect(() => editor.setContent({ version: 1 } as unknown as Content)).toThrow()
    expect(() => editor.setContent({ version: 1, doc: { type: 'paragraph' } } as unknown as Content)).toThrow()
  })

  it('getHTML returns clean HTML', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: v(rich) })
    expect(editor.getHTML()).toBe(html)
    expect(el.querySelector('.ProseMirror')!.getAttribute('contenteditable')).toBe('true') // the screen has editor attributes...
    expect(editor.getHTML()).not.toMatch(/class=|contenteditable|ProseMirror/) // ...the HTML does not
  })

  it('contentToHTML gives the same HTML as getHTML, without an editor', () => {
    expect(contentToHTML(v(rich))).toBe(html)
    expect(() => contentToHTML({ version: 2, doc: rich } as unknown as Content)).toThrow(/version/)
    expect(contentToHTML(v({ type: 'doc', content: [{ type: 'image' }, { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] }))).toBe('<p>a</p>') // an image without its address: left out
  })

  it('contentToHTML / contentToDOM show any safe value an editor may have saved (own lists, custom colours); editors stay strict', () => {
    const text = (marks: unknown[]) => [{ type: 'text', text: 'x', marks }]
    const saved = v({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 5 }, content: text([{ type: 'textColor', attrs: { color: '#123456' } }, { type: 'highlight', attrs: { color: '#abcdef' } }]) },
        { type: 'paragraph', attrs: { lineHeight: 1.8 }, content: text([{ type: 'fontSize', attrs: { size: 20 } }, { type: 'fontFamily', attrs: { family: 'Inter, sans-serif' } }]) },
        { type: 'code_block', attrs: { language: 'rust' }, content: [{ type: 'text', text: 'fn' }] },
      ],
    } as DocJSON)
    const html = contentToHTML(saved)
    expect(html).toMatch(/^<h5[^>]*>/)
    expect(html).toMatch(/color: (#123456|rgb\(18, 52, 86\))/)
    expect(html).toMatch(/background-color: (#abcdef|rgb\(171, 205, 239\))/)
    expect(html).toMatch(/line-height: 1\.8/)
    expect(html).toMatch(/font-size: 20px/)
    expect(html).toMatch(/font-family: Inter, sans-serif/)
    expect(html).toContain('<code class="language-rust">')
    expect(contentToHTML(html)).toBe(html) // the same HTML read back keeps all of it
    const box = document.createElement('div')
    box.append(contentToDOM(saved))
    expect(box.innerHTML).toBe(html)
    // Only safe values: a font that could break out of the style is left out (its text shown)
    expect(contentToHTML(v({ type: 'doc', content: [{ type: 'paragraph', content: text([{ type: 'fontFamily', attrs: { family: 'x; background: url(y)' } }]) }] }))).not.toMatch(/url|font-family/)
    // An app's own features still decide when given (a size not in its list: normal size), and an editor keeps its own lists
    expect(contentToHTML(saved, { features: { fontSize: { sizes: [12] } } })).not.toMatch(/font-size/)
    const editor = createEditor(document.createElement('div'), { features: { textColor: true } })
    expect(opensWithout(editor, v({ type: 'doc', content: [{ type: 'paragraph', content: text([{ type: 'textColor', attrs: { color: '#123456' } }]) }] }))).toBe(true)
    editor.destroy()
  })

  it('contentToDOM gives the same elements as a fragment (no HTML string), and throws like contentToHTML', () => {
    const box = document.createElement('div')
    box.append(contentToDOM(v(rich)))
    expect(box.innerHTML).toBe(html)
    const styled = v({ type: 'doc', content: [{ type: 'paragraph', attrs: { align: 'center' }, content: [{ type: 'text', text: 'c', marks: [{ type: 'textColor', attrs: { color: '#d32f2f' } }] }] }] })
    box.replaceChildren(contentToDOM(styled))
    expect([box.querySelector('p')!.style.textAlign, box.querySelector('span')!.style.color]).toEqual(['center', 'rgb(211, 47, 47)'])
    expect(() => contentToDOM({ version: 2, doc: rich } as unknown as Content)).toThrow(/version/)
  })

  it('contentToHTML and contentToDOM also take HTML, cleaned like setContent', () => {
    const bad = '<p>hi<img src=x onerror=alert(1)><script>1</script></p>'
    expect(contentToHTML(bad)).toBe('<p>hi</p>')
    const box = document.createElement('div')
    box.append(contentToDOM(bad))
    expect(box.innerHTML).toBe('<p>hi</p>')
  })

  it('htmlToContent: HTML → saved JSON with the editor\'s features, so it loads in that editor', () => {
    expect(htmlToContent('<p><b>x</b></p>')).toEqual(v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'bold' }] }] }] }))
    const table = '<table><tr><td>cell</td></tr></table><p><a href="javascript:alert(1)">bad</a></p>'
    const plain = htmlToContent(table) // the core features: no table, no link; their text stays
    expect(JSON.stringify(plain)).not.toMatch(/table|link|javascript/)
    expect(() => createEditor(document.createElement('div'), { content: plain })).not.toThrow()
    const withTable = htmlToContent(table, { features: { table: true } })
    expect(JSON.stringify(withTable)).toContain('"table"')
    expect(createEditor(document.createElement('div'), { content: withTable, features: { table: true } }).getContent()).toEqual(withTable)
    expect(() => htmlToContent(v(rich) as never)).toThrow(TypeError)
    expect(() => htmlToContent('<p>x</p>', { features: { nope: true } as never })).toThrow()
  })

  describe('repairContent: saved JSON that no longer loads → what can be kept, and what was dropped', () => {
    const para = (...content: DocJSON[]) => ({ type: 'paragraph', content })
    const text = (t: string, marks?: DocJSON[]) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) })
    const load = (content: Content, features = {}) => createEditor(document.createElement('div'), { content, features })

    it('a feature turned off since (table): the post opens, the cell text is kept, table is reported', () => {
      const saved = htmlToContent('<p>Intro</p><table><tr><td>cell</td></tr></table>', { features: { table: true } })
      expect(load(saved).getText()).toBe('Intro\ncell') // loading opens it the same way by itself
      const { content, dropped } = repairContent(saved)
      expect(load(content).getText()).toBe('Intro\ncell')
      expect(load(saved).getContent()).toEqual(content)
      expect(dropped).toEqual(expect.arrayContaining(['table', 'table_row', 'table_cell']))
    })

    it('a bad link: the link goes, the text and its other marks stay', () => {
      const saved = v({ type: 'doc', content: [para(text('Hi '), text('there', [{ type: 'bold' }, { type: 'link', attrs: { href: 'javascript:alert(1)' } }]))] })
      expect(load(saved as Content, { link: true }).getHTML()).toBe('<p>Hi <strong>there</strong></p>')
      const { content, dropped } = repairContent(saved as Content, { features: { link: true } })
      expect(load(content, { link: true }).getHTML()).toBe('<p>Hi <strong>there</strong></p>')
      expect(dropped).toEqual(['link'])
    })

    it('an unknown block keeps its text; a heading level no longer allowed keeps its text; good content comes back as it is', () => {
      const saved = v({ type: 'doc', content: [{ type: 'widget', content: [para(text('inside'))] }, { type: 'heading', attrs: { level: 6 }, content: [text('Six')] }, para(text('ok', [{ type: 'italic' }]))] })
      const { content, dropped } = repairContent(saved as Content)
      expect(load(content).getHTML()).toBe('<p>inside</p><p>Six</p><p><em>ok</em></p>')
      expect(dropped.sort()).toEqual(['heading', 'widget'])
      const good = v(rich)
      expect(repairContent(good)).toEqual({ content: good, dropped: [] })
      expect(() => repairContent({ version: 2, doc: { type: 'doc' } } as never)).toThrow(/version/)
    })
  })

  it('mentionsOf comes from the main entry too', () => {
    const saved = v({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { trigger: '@', id: 'u1', label: 'Ada' } }] }] })
    expect(mentionsOf(saved)).toEqual([{ trigger: '@', id: 'u1', label: 'Ada' }])
  })

  it('HTML round-trip: load HTML, get the same HTML and document back', () => {
    const editor = createEditor(document.createElement('div'))
    editor.setContent(html)
    expect(editor.getHTML()).toBe(html)
    expect(editor.getContent()).toEqual(v(rich))
  })

  it('HTML can be passed as the starting content, and <b>/<i> become bold/italic', () => {
    const editor = createEditor(document.createElement('div'), { content: '<p><b>a</b><i>b</i></p>' })
    expect(editor.getHTML()).toBe('<p><strong>a</strong><em>b</em></p>')
  })

  it('removes unsafe HTML on load: scripts, javascript: links, event handlers, styles, images', () => {
    const editor = createEditor(document.createElement('div'))
    editor.setContent(
      '<p>Hi<script>alert(1)</script></p>' +
        '<script>alert(2)</script>' +
        '<p><a href="javascript:alert(3)" onclick="alert(4)">click me</a></p>' +
        '<img src="x" onerror="alert(5)">' +
        '<p style="color:red" onmouseover="alert(6)" class="x">plain</p>' + // the class is kept (keepUnknown), the rest dropped
        '<iframe src="https://example.com"></iframe>' +
        '<ol start="javascript:1"><li>item</li></ol>',
    )
    const out = editor.getHTML()
    expect(out).toBe('<p>Hi</p><p>click me</p><p class="x">plain</p><ol><li><p>item</p></li></ol>')
    expect(out).not.toMatch(/script|alert|javascript|onclick|onerror|onmouseover|style|<a|<img|<iframe/)
  })

  it('loading HTML does not run scripts', () => {
    const w = window as unknown as { hacked?: boolean }
    const editor = createEditor(document.createElement('div'))
    editor.setContent('<img src="x" onerror="window.hacked = true"><script>window.hacked = true</script><p>ok</p>')
    expect(w.hacked).toBeUndefined()
    expect(editor.getHTML()).toBe('<p>ok</p>')
  })

  it('empty or junk HTML gives one empty paragraph', () => {
    const editor = createEditor(document.createElement('div'))
    editor.setContent('')
    expect(editor.getContent()).toEqual(v({ type: 'doc', content: [{ type: 'paragraph' }] }))
    editor.setContent('<script>x</script>')
    expect(editor.getHTML()).toBe('<p></p>')
  })
})

describe('toolbar', () => {
  const setup = (content?: DocJSON) => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: content && v(content) })
    /** Find a dropdown option by its text ("Heading 2"), or another button by the start of its label ("Bold"). */
    const button = (name: string) =>
      ([...el.querySelectorAll('[role=menuitemradio]')].find((b) => b.textContent === name) ??
        [...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label')?.startsWith(name))) as HTMLButtonElement
    const menu = () => el.querySelector('[role=menu]') as HTMLElement
    const blocks = () => (editor.getContent().doc.content as Content[]).map((n) => n.type)
    return { el, editor, button, menu, blocks }
  }
  const pressed = (b: HTMLButtonElement) => b.getAttribute('aria-pressed')
  const checked = (b: HTMLButtonElement) => b.getAttribute('aria-checked')

  it('shows the heading dropdown and icon buttons above the editor', () => {
    const { el, menu } = setup()
    const bar = el.firstElementChild!
    expect(bar.getAttribute('role')).toBe('toolbar')
    expect(bar.nextElementSibling!.classList.contains('ProseMirror')).toBe(true)

    const icons = [...bar.querySelectorAll('.editor-button')]
    expect(icons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', 'Bullet list (Ctrl/Cmd+Shift+8)', 'Numbered list (Ctrl/Cmd+Shift+7)', 'Undo (Ctrl/Cmd+Z)', 'Redo (Ctrl/Cmd+Y)',
    ])
    icons.forEach((b) => expect(b.querySelector('svg')).not.toBeNull())
    expect(bar.querySelectorAll('.editor-separator')).toHaveLength(3)

    expect([...menu().querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Paragraph', 'Heading 1', 'Heading 2', 'Heading 3',
    ])
  })

  it('marks Bold and Italic active when the cursor is in bold italic text', () => {
    const { button } = setup({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi', marks: [{ type: 'bold' }, { type: 'italic' }] }] }],
    })
    expect(pressed(button('Bold'))).toBe('true')
    expect(pressed(button('Italic'))).toBe('true')
  })

  it('Bold toggles its active state', () => {
    const { button } = setup()
    expect(pressed(button('Bold'))).toBe('false')
    button('Bold').click()
    expect(pressed(button('Bold'))).toBe('true')
    button('Bold').click()
    expect(pressed(button('Bold'))).toBe('false')
  })

  it('dropdown opens, sets a heading, closes, and shows the current style', () => {
    const { editor, button, menu } = setup()
    const toggle = button('Heading')
    expect(toggle.textContent).toBe('Paragraph')
    expect(menu().hidden).toBe(true)

    toggle.click()
    expect(menu().hidden).toBe(false)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')

    button('Heading 2').click()
    expect(editor.getContent().doc.content).toEqual([{ type: 'heading', attrs: { level: 2 } }])
    expect(menu().hidden).toBe(true)
    expect(toggle.textContent).toBe('Heading 2')
    expect(checked(button('Heading 2'))).toBe('true')
    expect(checked(button('Paragraph'))).toBe('false')

    toggle.click()
    button('Paragraph').click()
    expect(editor.getContent().doc.content).toEqual([{ type: 'paragraph' }])
    expect(toggle.textContent).toBe('Paragraph')
  })

  it('dropdown closes on Escape and on a click outside', () => {
    const { el, button, menu } = setup()
    button('Heading').click()
    menu().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(menu().hidden).toBe(true)

    button('Heading').click()
    menu().dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) // inside: stays open
    expect(menu().hidden).toBe(false)
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) // outside: closes
    expect(menu().hidden).toBe(true)
  })

  it('list buttons make a list, switch its type, and remove it', () => {
    const { button, blocks } = setup()
    button('Bullet list (Ctrl/Cmd+Shift+8)').click()
    expect(blocks()).toEqual(['bullet_list'])
    expect(pressed(button('Bullet list (Ctrl/Cmd+Shift+8)'))).toBe('true')

    button('Numbered list (Ctrl/Cmd+Shift+7)').click()
    expect(blocks()).toEqual(['ordered_list'])
    expect(pressed(button('Bullet list (Ctrl/Cmd+Shift+8)'))).toBe('false')
    expect(pressed(button('Numbered list (Ctrl/Cmd+Shift+7)'))).toBe('true')

    button('Numbered list (Ctrl/Cmd+Shift+7)').click()
    expect(blocks()).toEqual(['paragraph'])
  })

  it('Ctrl/Cmd+Shift+8 / 7 make a bullet / numbered list, whatever the keyboard layout', () => {
    const { el, blocks } = setup()
    const key = (box: HTMLElement, init: KeyboardEventInit) => box.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))
    const shiftDigit = (digit: number, k: string) => key(el, { key: k, code: `Digit${digit}`, keyCode: 48 + digit, ctrlKey: true, shiftKey: true })
    shiftDigit(8, '*') // US layout: Shift+8 types *
    expect(blocks()).toEqual(['bullet_list'])
    shiftDigit(7, '7') // French layout: the digit needs Shift
    expect(blocks()).toEqual(['ordered_list'])
    shiftDigit(7, '&')
    expect(blocks()).toEqual(['paragraph'])
    el.remove()
    // German layout: Shift+7 types '/', so Ctrl+Shift+7 is Numbered list there, not the shortcuts help.
    const de = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(de, { features: { shortcutHelp: true } })
    key(de, { key: '/', code: 'Digit7', keyCode: 55, ctrlKey: true, shiftKey: true })
    expect((editor.getContent().doc.content as Content[])[0].type).toBe('ordered_list')
    expect(de.querySelector('.editor-shortcuts')).toBeNull()
    de.remove()
  })

  it('list button on a heading turns it into a list item (one undo step)', () => {
    const { editor, button, blocks } = setup({
      type: 'doc',
      content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] }],
    })
    expect(button('Bullet list (Ctrl/Cmd+Shift+8)').disabled).toBe(false)
    button('Bullet list (Ctrl/Cmd+Shift+8)').click()
    expect(editor.getContent().doc.content).toEqual([
      { type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Title' }] }] }] },
    ])
    expect(button('Heading').textContent).toBe('Paragraph')

    button('Undo').click()
    expect(blocks()).toEqual(['heading'])
  })

  it('heading option inside a list item takes the line out of the list (one undo step)', () => {
    const { editor, button, blocks } = setup({
      type: 'doc',
      content: [{ type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'paragraph' }] }] }],
    })
    expect(button('Heading').disabled).toBe(false)
    button('Heading 2').click()
    expect(editor.getContent().doc.content).toEqual([{ type: 'heading', attrs: { level: 2 } }])

    button('Undo').click()
    expect(blocks()).toEqual(['bullet_list'])
  })

  it('dropdown works with the keyboard', () => {
    const { el, button, menu } = setup()
    document.body.append(el) // focus only works on elements in the page
    const key = (k: string) =>
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
    const focused = () => document.activeElement?.textContent
    const toggle = button('Heading')

    toggle.focus()
    key('ArrowDown') // opens, focus on the current style
    expect(menu().hidden).toBe(false)
    expect(focused()).toBe('Paragraph')

    key('ArrowDown')
    expect(focused()).toBe('Heading 1')
    key('End')
    expect(focused()).toBe('Heading 3')
    key('ArrowDown') // wraps around
    expect(focused()).toBe('Paragraph')
    key('ArrowUp') // wraps around
    expect(focused()).toBe('Heading 3')
    key('Home')
    expect(focused()).toBe('Paragraph')

    key('Escape') // closes, focus back on the dropdown button
    expect(menu().hidden).toBe(true)
    expect(document.activeElement).toBe(toggle)

    key('ArrowUp')
    expect(menu().hidden).toBe(false)
    key('Tab') // leaving the menu closes it
    expect(menu().hidden).toBe(true)
    el.remove()
  })

  it('a mouse click opens the dropdown without moving focus; a keyboard press (Enter/Space) focuses the current option', () => {
    const { el, button, menu } = setup()
    document.body.append(el)
    const toggle = button('Heading')
    toggle.focus()
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })) // mouse: detail = number of clicks
    expect(menu().hidden).toBe(false)
    expect(document.activeElement).toBe(toggle) // no focus ring jumps onto an option
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    expect(menu().hidden).toBe(true)
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })) // Enter / Space: detail = 0
    expect(document.activeElement?.textContent).toBe('Paragraph')
    el.remove()
  })

  it('Tab indents a list item, Shift+Tab outdents it', () => {
    const item = { type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }
    const { el, editor } = setup({ type: 'doc', content: [{ type: 'bullet_list', content: [item] }] })
    const key = (init: KeyboardEventInit) =>
      el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))
    const topItems = () => ((editor.getContent().doc.content as Content[])[0].content as Content[]).length

    key({ key: 'Enter' }) // two items now, cursor in the second
    expect(topItems()).toBe(2)
    key({ key: 'Tab' }) // second becomes a sub-item of the first
    expect(topItems()).toBe(1)
    key({ key: 'Tab', shiftKey: true })
    expect(topItems()).toBe(2)
  })

  it('Undo/Redo are disabled until there is something to undo/redo', () => {
    const { button, blocks } = setup()
    expect(button('Undo').disabled).toBe(true)
    expect(button('Redo').disabled).toBe(true)

    button('Heading 1').click()
    expect(button('Undo').disabled).toBe(false)

    button('Undo').click()
    expect(blocks()).toEqual(['paragraph'])
    expect(button('Redo').disabled).toBe(false)

    button('Redo').click()
    expect(blocks()).toEqual(['heading'])
  })

  it('toolbar clicks call onChange', () => {
    const { editor, button } = setup()
    const seen: Content[] = []
    editor.onChange((c) => seen.push(c))
    button('Heading 3').click()
    button('Undo').click()
    expect(seen).toHaveLength(2)
  })

  it('Enter in a list item adds a new item; Enter in an empty item leaves the list', () => {
    const item = { type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }
    const { el, editor, blocks } = setup({ type: 'doc', content: [{ type: 'bullet_list', content: [item] }] })
    const enter = () =>
      el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    enter() // cursor is at the start of "one": splits into an empty item + "one"
    const list = (editor.getContent().doc.content as Content[])[0]
    expect((list.content as Content[]).length).toBe(2)

    editor.setContent(v({ type: 'doc', content: [{ type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'paragraph' }] }] }] }))
    enter()
    expect(blocks()).toEqual(['paragraph'])
  })

  it('destroy removes the toolbar too', () => {
    const { el, editor } = setup()
    editor.destroy()
    expect(el.innerHTML).toBe('')
  })
})

describe('configuration', () => {
  const labels = (el: HTMLElement) => [...el.querySelectorAll('.editor-toolbar .editor-button, .editor-toolbar .editor-dropdown-toggle')].map((b) => b.getAttribute('aria-label'))
  const heading = (level: number) => v({ type: 'doc', content: [{ type: 'heading', attrs: { level }, content: [{ type: 'text', text: 'T' }] }] })
  const ctrl = (el: HTMLElement, k: string) => key(el, { key: k, ctrlKey: true })

  it('heading: false and lists: false remove them everywhere (comment box)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { heading: false, lists: false } })
    expect(labels(el)).toEqual(['Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', 'Undo (Ctrl/Cmd+Z)', 'Redo (Ctrl/Cmd+Y)'])
    expect(el.querySelectorAll('.editor-separator')).toHaveLength(1)
    expect(opensWithout(editor, heading(1))).toBe(true) // saved JSON with a turned-off feature is rejected
    editor.setContent('<h1>Title</h1><ul><li>one</li></ul>') // HTML is cleaned: text kept as paragraphs
    expect(editor.getHTML()).toBe('<p>Title</p><p>one</p>')
  })

  it('heading: { levels } allows only those levels', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { heading: { levels: [1, 2] } } })
    expect([...el.querySelectorAll('[role=menuitemradio]')].map((b) => b.textContent)).toEqual(['Paragraph', 'Heading 1', 'Heading 2'])
    expect(opensWithout(editor, heading(3))).toBe(true)
    editor.setContent('<h2>a</h2><h3>b</h3>')
    expect(editor.getHTML()).toBe('<h2>a</h2><p>b</p>')
  })

  it('bold: false removes the button, the shortcut and bold from loaded HTML', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { bold: false }, content: '<p><b>a</b><i>b</i></p>' })
    expect(labels(el)).not.toContain('Bold (Ctrl/Cmd+B)')
    expect(editor.getHTML()).toBe('<p>a<em>b</em></p>')
    ctrl(el, 'b')
    expect(editor.getHTML()).toBe('<p>a<em>b</em></p>')
  })

  it('history: false removes Undo/Redo', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { history: false }, content: v(doc) })
    expect(labels(el)).not.toContain('Undo (Ctrl/Cmd+Z)')
    key(el, { key: 'Enter' })
    ctrl(el, 'z')
    expect((editor.getContent().doc.content as unknown[]).length).toBe(2) // not undone
  })

  it('toolbar: false hides the toolbar, shortcuts still work', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { toolbar: false, content: v(doc) })
    expect(el.querySelector('.editor-toolbar')).toBeNull()
    expect(el.querySelector('.ProseMirror.editor-content')).not.toBeNull() // still gets our box and spacing styles
    key(el, { key: 'Enter' })
    ctrl(el, 'z')
    expect(editor.getContent()).toEqual(v(doc))
  })

  it('every feature with a button off: no empty toolbar (the text keeps its box), also with a list naming an off button', () => {
    const off = { heading: false, bold: false, italic: false, lists: false, history: false } as const
    const el = document.createElement('div')
    createEditor(el, { features: off, content: '<p>a</p>' })
    expect(el.querySelector('.editor-toolbar')).toBeNull()
    expect(el.querySelector('.ProseMirror.editor-content')).not.toBeNull()
    const listed = document.createElement('div')
    createEditor(listed, { features: off, toolbar: ['bold'] })
    expect(listed.querySelector('.editor-toolbar')).toBeNull()
  })

  // What the toolbar shows: aria-label for buttons, class for the rest (separators, dropdowns), in order
  const barOf = (el: Element) => [...el.querySelector('.editor-toolbar')!.children].map((c) => c.getAttribute('data-command') ?? c.className)

  it('toolbar: a name that is no button at all (a typo) throws; a button whose feature is off is skipped', () => {
    expect(() => createEditor(document.createElement('div'), { toolbar: ['bolt' as ToolbarItem] })).toThrow('Toolbar item "bolt" is unknown')
    const el = document.createElement('div')
    createEditor(el, { toolbar: ['bold', 'insertTable', '|', 'italic'] }) // table is off
    expect(barOf(el)).toEqual(['bold', 'editor-separator', 'italic'])
  })

  it('toolbar: { remove } leaves buttons out of the default toolbar (or of items); separators stay clean', () => {
    const el = document.createElement('div')
    createEditor(el, { toolbar: { remove: ['undo', 'redo'] } })
    expect(barOf(el)).toEqual(['heading', 'editor-separator', 'bold', 'italic', 'editor-separator', 'bulletList', 'numberedList'])
    const two = document.createElement('div')
    createEditor(two, { toolbar: { items: ['bold', 'italic', '|', 'undo', 'redo'], remove: ['italic', 'undo', 'redo'] } })
    expect(barOf(two)).toEqual(['bold']) // no trailing separator
    const wrap = document.createElement('div')
    createEditor(wrap, { toolbar: { remove: ['heading'], wrap: true } })
    expect(barOf(wrap)[0]).toBe('bold') // no leading separator
    expect(() => createEditor(document.createElement('div'), { toolbar: { remove: ['prnt' as ToolbarItem] } })).toThrow('toolbar remove: "prnt" is not a toolbar button')
    expect(() => createEditor(document.createElement('div'), { toolbar: { remove: 'print' as never } })).toThrow(/list of button names/)
    expect(() => createEditor(document.createElement('div'), { toolbar: { remove: ['print'] } })).not.toThrow() // off feature: fine
  })

  it('toolbar: a name listed twice is drawn once, at its first place, so [...mine, ...defaultToolbar] keeps the rest', () => {
    const el = document.createElement('div')
    const mine: ToolbarItem[] = ['heading', '|', 'bold', 'italic', 'underline', '|', 'undo', 'redo']
    createEditor(el, { features: { underline: true, link: true }, toolbar: [...mine, '|', ...defaultToolbar] })
    expect(barOf(el)).toEqual(['heading', 'editor-separator', 'bold', 'italic', 'underline', 'editor-separator', 'undo', 'redo', 'editor-separator', 'link', 'editor-separator', 'bulletList', 'numberedList'])
  })

  it('defaultToolbar: the default order, read-only; a changed copy works whatever is off', () => {
    expect(Object.isFrozen(defaultToolbar)).toBe(true)
    const el = document.createElement('div')
    createEditor(el, { features: { link: true, underline: true } })
    const shown = barOf(el).filter((n) => n !== 'editor-separator')
    expect(shown).toEqual(defaultToolbar.filter((n) => shown.includes(n))) // drawn in defaultToolbar's order
    // Start: undo / redo first. Middle: link just after bold. End: heading last.
    const items = defaultToolbar.filter((n) => !['undo', 'redo', 'link', 'heading'].includes(n))
    items.splice(items.indexOf('bold') + 1, 0, 'link')
    const moved = document.createElement('div')
    createEditor(moved, { features: { link: true, underline: true }, toolbar: ['undo', 'redo', '|', ...items, '|', 'heading'] })
    expect(barOf(moved)).toEqual(['undo', 'redo', 'editor-separator', 'bold', 'link', 'italic', 'underline', 'editor-separator', 'bulletList', 'numberedList', 'editor-separator', 'heading'])
  })

  it('toolbar: [...] sets the buttons and their order; left-out buttons still work by shortcut', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { toolbar: ['undo', 'redo', '|', '|', 'italic', 'heading', '|'], content: '<p>a</p>' })
    const bar = el.querySelector('.editor-toolbar')!
    expect([...bar.children].map((c) => c.getAttribute('aria-label') ?? c.className)).toEqual([
      'Undo (Ctrl/Cmd+Z)', 'Redo (Ctrl/Cmd+Y)', 'editor-separator', 'Italic (Ctrl/Cmd+I)', 'editor-dropdown editor-dropdown-heading',
    ]) // double and trailing separators are dropped
    key(el, { key: 'a', ctrlKey: true }) // select all
    ctrl(el, 'b') // no Bold button, but the feature is on
    expect(editor.getHTML()).toBe('<p><strong>a</strong></p>')
  })

  it('toolbar: one row; what does not fit goes into the More panel (wrap: true wraps instead from 600px wide)', () => {
    // Fake layout: the bar is 200px wide (then 700px), each control 40px, side by side.
    vi.stubGlobal('ResizeObserver', class { constructor(private cb: () => void) {} observe() { this.cb() } disconnect() {} })
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => (cb(), 1))
    let barWidth = 200
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('editor-toolbar')) return { right: barWidth, width: barWidth } as DOMRect
      return { right: ([...(this.parentElement?.children ?? [])].indexOf(this) + 1) * 40, width: 40 } as DOMRect
    })
    try {
      const toolbar: ToolbarItem[] = ['undo', 'redo', '|', 'bold', 'italic', '|', 'heading']
      const el = document.createElement('div')
      createEditor(el, { toolbar: { items: toolbar } })
      const bar = el.querySelector('.editor-toolbar')!
      const names = (parent: Element) => [...parent.children].map((c) => c.getAttribute('aria-label') ?? c.className)
      expect(names(bar)).toEqual(['Undo (Ctrl/Cmd+Z)', 'Redo (Ctrl/Cmd+Y)', 'editor-more'])
      const panel = bar.querySelector('.editor-more-panel') as HTMLElement
      expect(names(panel)).toEqual(['editor-separator', 'Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', 'editor-separator', 'editor-dropdown editor-dropdown-heading'])
      const more = bar.querySelector<HTMLButtonElement>('.editor-more-toggle')!
      expect(panel.hidden).toBe(true)
      more.click()
      expect([panel.hidden, more.getAttribute('aria-expanded')]).toEqual([false, 'true'])
      panel.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(panel.hidden).toBe(true)

      // wrap: true on a narrow (phone) bar is one row with ⋮ too; from 600px wide it wraps, with no ⋮.
      const narrow = document.createElement('div')
      createEditor(narrow, { toolbar: { items: toolbar, wrap: true } })
      expect(names(narrow.querySelector('.editor-toolbar')!)).toEqual(['Undo (Ctrl/Cmd+Z)', 'Redo (Ctrl/Cmd+Y)', 'editor-more'])
      barWidth = 700
      const wide = document.createElement('div')
      createEditor(wide, { toolbar: { items: toolbar, wrap: true } })
      const wideBar = wide.querySelector('.editor-toolbar')!
      expect(wideBar.classList.contains('editor-toolbar-row')).toBe(false)
      expect((wideBar.querySelector('.editor-more') as HTMLElement).hidden).toBe(true)
      expect(wideBar.querySelectorAll('.editor-more-panel > *')).toHaveLength(0)

      // Phones: menus go into ⋮ first, then buttons from the right, so Bold and Italic stay in view
      barWidth = 230
      const phone = document.createElement('div')
      createEditor(phone, { toolbar: ['heading', 'bold', 'italic', '|', 'undo', 'redo'] })
      const phoneBar = phone.querySelector('.editor-toolbar')!
      expect(names(phoneBar)).toEqual(['Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', 'editor-separator', 'Undo (Ctrl/Cmd+Z)', 'editor-more'])
      const phonePanel = phoneBar.querySelector('.editor-more-panel')!
      expect(names(phonePanel)).toEqual(['editor-dropdown editor-dropdown-heading', 'Redo (Ctrl/Cmd+Y)']) // in the bar's order
    } finally {
      rect.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('toolbar item for a turned-off feature is skipped, as in the default toolbar', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { lists: false }, toolbar: ['bulletList', 'bold', 'link'] }) // lists off, link not turned on
    expect(barOf(el)).toEqual(['bold'])
  })

  it('rejects an invalid config', () => {
    const create = (features: object) => () => createEditor(document.createElement('div'), { features })
    expect(create({ heading: { levels: [7] } })).toThrow(/heading level/)
    expect(create({ heading: {} })).toThrow(/heading must be/)
    expect(create({ underlin: true })).toThrow(/Unknown feature "underlin"/) // typos show up right away
  })
})

describe('a line to type on after the last block', () => {
  const YT = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  const setup = (content: Content) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { video: true }, content })
    const changes: Content[] = []
    editor.onChange((c) => changes.push(c))
    const pm = el.querySelector<HTMLElement>('.ProseMirror')!
    return { el, editor, pm, changes, done: () => (editor.destroy(), el.remove()) }
  }
  const endsWithVideo = v({ type: 'doc', content: [{ type: 'video', attrs: { src: YT } }] })

  it('↓ on a video at the end adds an empty paragraph and moves the cursor there', () => {
    const { el, editor, changes, done } = setup(endsWithVideo) // the video starts selected (nothing else to select)
    key(el, { key: 'ArrowDown' })
    expect(editor.getHTML()).toMatch(/<\/figure><p><\/p>$/)
    expect(changes).toHaveLength(1)
    key(el, { key: 'ArrowDown' }) // already a line: nothing more
    expect(changes).toHaveLength(1)
    done()
  })

  it('a click below the last block adds the line; not when the document already ends with text', () => {
    const { pm, editor, done } = setup(endsWithVideo)
    pm.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientY: 500 }))
    expect(editor.getHTML()).toMatch(/<\/figure><p><\/p>$/)
    pm.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientY: 500 }))
    expect(editor.getHTML().match(/<p>/g)).toHaveLength(1)
    done()
  })
})

describe('the container is the editor box', () => {
  it('gets the editor-root class (for the fill-and-scroll layout); destroy() takes it away again', () => {
    const el = document.createElement('div')
    el.className = 'mine'
    const editor = createEditor(el)
    expect(el.className).toBe('mine editor-root')
    editor.destroy()
    expect(el.className).toBe('mine')
  })
})

describe('theme (light / dark)', () => {
  it('sets data-theme on the element; destroy() puts back what the app had; no option = no attribute', () => {
    const el = document.createElement('div')
    el.dataset.theme = 'app'
    const editor = createEditor(el, { theme: 'dark' })
    expect(el.dataset.theme).toBe('dark')
    editor.destroy()
    expect(el.dataset.theme).toBe('app')
    const plain = document.createElement('div')
    createEditor(plain)
    expect(plain.hasAttribute('data-theme')).toBe(false)
  })

  it('rejects an unknown theme', () => {
    expect(() => createEditor(document.createElement('div'), { theme: 'blue' as never })).toThrow(/theme/)
  })

  // The stylesheet: colours only in the theme block, and readable text (WCAG AA) in both themes
  const css = readFileSync('src/content.css', 'utf8') + readFileSync('src/style.css', 'utf8') // style.css imports content.css (tests run from the package folder)
  const block = css.slice(css.indexOf(':where(.editor-root, :not'), css.indexOf('}', css.indexOf(':where(.editor-root, :not')))
  const vars = Object.fromEntries([...block.matchAll(/--re-([\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]))

  it('has no colour outside the theme block, and uses only variables it defines', () => {
    expect(css.replace(block, '').replace(/\/\*[^]*?\*\//g, '').match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi)).toBeNull()
    const used = new Set([...css.matchAll(/var\(--re-([\w-]+)\)/g)].map((m) => m[1]))
    expect([...used].filter((name) => !(name in vars) && name !== 'color')).toEqual([]) // --re-color: set by the app only
  })

  it('--re-color: one brand colour gives readable accent, button and link shades in both themes (white text readable on it)', () => {
    /** A --re-color-* shade for one theme, worked out like the browser does (color-mix in srgb = a plain mix). */
    const shade = (name: string, color: number[], dark: boolean) => {
      const value = vars[`color-${name}`]
      let part = value
      if (value.startsWith('light-dark(')) {
        const inner = value.slice(11, -1)
        let depth = 0
        const comma = [...inner].findIndex((ch) => ((depth += ch === '(' ? 1 : ch === ')' ? -1 : 0), ch === ',' && depth === 0))
        part = dark ? inner.slice(comma + 1).trim() : inner.slice(0, comma)
      }
      const m = part.match(/color-mix\(in srgb, var\(--re-color\) (\d+)%, (#\w+)\)/)
      if (!m) return color // var(--re-color) itself
      const other = m[2].length === 4 ? m[2].replace(/\w/g, (c) => c + c) : m[2]
      return mix(color, [1, 3, 5].map((i) => parseInt(other.slice(i, i + 2), 16)), Number(m[1]) / 100)
    }
    for (const hex of ['#c23a57', '#4a6ad0', '#1e7d45', '#e0245e', '#6b7385']) {
      const color = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
      for (const dark of [false, true]) {
        const s = (name: string) => shade(name, color, dark)
        const bg = rgb('bg', dark)
        const checks: [string, number, number][] = [
          ['accent-text on accent-soft', contrast(s('accent-text'), s('accent-soft')), 4.5],
          ['on-primary on primary', contrast(rgb('on-primary', dark), s('primary')), 4.5],
          ['on-primary on primary-hover', contrast(rgb('on-primary', dark), s('primary-hover')), 4.5],
          ['link on bg', contrast(s('link'), bg), 4.5],
          ['accent on bg', contrast(s('accent'), bg), 3],
        ]
        for (const [what, ratio, min] of checks) expect([hex, dark, what, ratio >= min]).toEqual([hex, dark, what, true])
      }
    }
  })

  /** One theme's value of a variable, as [r, g, b]. */
  const rgb = (name: string, dark: boolean): number[] => {
    const value = vars[name].match(/light-dark\((#\w+), (#\w+)\)/)?.[dark ? 2 : 1] ?? vars[name]
    const hex = value.length === 4 ? value.replace(/\w/g, (c) => c + c) : value
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  }
  const mix = (a: number[], b: number[], share: number) => a.map((x, i) => x * share + b[i] * (1 - share))
  const luminance = (c: number[]) => {
    const [r, g, b] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a: number[], b: number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }

  for (const dark of [false, true]) {
    it(`text is readable in the ${dark ? 'dark' : 'light'} theme (4.5:1; 3:1 for field borders and focus rings)`, () => {
      const c = (name: string) => rgb(name, dark)
      const text: [string, number[], number[]][] = [
        ...['bg', 'surface', 'subtle-bg', 'hover', 'match', 'match-current'].map((bg): [string, number[], number[]] => [`text on ${bg}`, c('text'), c(bg)]),
        ['text-muted on bg', c('text-muted'), c('bg')],
        ['text-muted on surface', c('text-muted'), c('surface')],
        ['placeholder (text-faint) on bg', c('text-faint'), c('bg')],
        ['link on bg', c('link'), c('bg')],
        ['danger on bg', c('danger'), c('bg')],
        ['danger on danger-bg', c('danger'), c('danger-bg')],
        ['danger on surface (limit counter)', c('danger'), c('surface')],
        ['warning on surface (limit counter)', c('warning'), c('surface')],
        ['accent-text on accent-soft', c('accent-text'), c('accent-soft')],
        ['on-primary on primary', c('on-primary'), c('primary')],
        ['on-primary on primary-hover', c('on-primary'), c('primary-hover')],
        ['mention chip', mix(c('mention-color'), c('text'), 0.65), mix(c('mention-color'), c('bg'), 0.14)],
        ...['info', 'tip', 'warning', 'error'].map((kind): [string, number[], number[]] => [`text on the ${kind} callout`, c('text'), c(`callout-${kind}-bg`)]),
      ]
      for (const [what, fg, bg] of text) expect([what, contrast(fg, bg) >= 4.5]).toEqual([what, true])
      for (const kind of ['info', 'tip', 'warning', 'error']) expect([kind, contrast(c(`callout-${kind}`), c(`callout-${kind}-bg`)) >= 3]).toEqual([kind, true]) // icon and border
      for (const name of ['input-border', 'accent']) expect([name, contrast(c(name), c('bg')) >= 3]).toEqual([name, true])
    })
  }
})

describe('paste as plain text (Ctrl/Cmd+Shift+V, paste: { plainText })', () => {
  const HTML = '<p><b>Bold</b> and <a href="https://x.io">a link</a><img src="https://x.io/a.png"></p><p>Second</p>'
  const TEXT = 'Bold and https://x.io\nSecond\n\nThird'
  /** A paste as the browser sends it: HTML, its text and any files. */
  const paste = (el: HTMLElement, files: File[] = []) => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { types: ['text/html', 'text/plain'], files, getData: (type: string) => (type === 'text/html' ? HTML : type === 'text/plain' ? TEXT : '') } })
    el.querySelector('.ProseMirror')!.dispatchEvent(event)
  }
  const shortcut = (el: HTMLElement) => key(el, { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true })
  const setup = (options: Parameters<typeof createEditor>[1] = {}) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { content: '<p></p>', ...options, features: { link: true, autoLink: true, image: true, ...options.features } })
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    return { el, editor }
  }
  const PLAIN = '<p>Bold and https://x.io</p><p>Second</p><p>Third</p>'

  it('a normal paste keeps the formatting', () => {
    const { el, editor } = setup()
    paste(el)
    expect(editor.getHTML()).toMatch(/<strong>Bold<\/strong>.*<a href="https:\/\/x.io"/)
    el.remove()
  })

  it('Ctrl/Cmd+Shift+V pastes only the text: each line a paragraph, no styles, links or pictures', () => {
    const { el, editor } = setup()
    shortcut(el)
    paste(el)
    expect(editor.getHTML()).toBe(PLAIN)
    el.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Shift', keyCode: 16 })) // keys let go
    paste(el) // the next paste (no shortcut) is a normal one again
    expect(editor.getHTML()).toContain('<strong>Bold</strong>')
    el.remove()
  })

  it('Ctrl/Cmd+Shift+V with a copied picture inserts no picture (the upload is not called)', () => {
    const upload = vi.fn(async () => ({ url: 'https://x.io/b.png' }))
    const { el, editor } = setup({ features: { image: { upload } } })
    shortcut(el)
    paste(el, [new File(['x'], 'a.png', { type: 'image/png' })])
    expect(upload).not.toHaveBeenCalled()
    expect(editor.getHTML()).toBe(PLAIN)
    el.remove()
  })

  it('a click between the shortcut and the paste makes it a normal paste (Safari fires no paste for Cmd+Shift+V)', () => {
    const { el, editor } = setup()
    shortcut(el)
    el.querySelector('.ProseMirror')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    paste(el)
    expect(editor.getHTML()).toContain('<strong>Bold</strong>')
    el.remove()
  })

  it('paste: { plainText: true } makes every paste plain text', () => {
    const { el, editor } = setup({ paste: { plainText: true } })
    paste(el)
    expect(editor.getHTML()).toBe(PLAIN)
    el.remove()
  })

  it('in a code block the text goes in as it is, line breaks included', () => {
    const { el, editor } = setup({ paste: { plainText: true }, content: '<pre><code>x</code></pre>', features: { codeBlock: true } })
    paste(el)
    expect(editor.getContent().doc.content![0].content![0].text).toBe(TEXT + 'x')
    el.remove()
  })

  it('does nothing in read-only', () => {
    const { el, editor } = setup({ paste: { plainText: true } })
    editor.setEditable(false)
    paste(el)
    expect(editor.getHTML()).toBe('<p></p>')
    el.remove()
  })

  it('rejects a bad paste option', () => {
    expect(() => createEditor(document.createElement('div'), { paste: true as never })).toThrow(/paste/)
    expect(() => createEditor(document.createElement('div'), { paste: { plainText: 'yes' as never } })).toThrow(/paste/)
  })
})

describe('tables when tables are off: each row a readable line, never glued', () => {
  const TABLE = '<table border="1" style="width:100%"><tr><th>Name</th><th>Role</th></tr><tr><td>Asha</td><td>HR</td></tr></table>'
  const load = (html: string, features: Features = {}) => createEditor(document.createElement('div'), { features, content: html }).getHTML()

  it('each row becomes a line, its cells joined by " · " (load, paste and the strictest setup alike)', () => {
    expect(load(`<h2>Title</h2>${TABLE}<p>After</p>`)).toBe('<h2>Title</h2><p>Name · Role</p><p>Asha · HR</p><p>After</p>')
    expect(load(TABLE, { keepUnknown: false })).toBe('<p>Name · Role</p><p>Asha · HR</p>')
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { content: '<p></p>' })
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { types: ['text/html'], files: [], getData: (type: string) => (type === 'text/html' ? TABLE : '') } })
    el.querySelector('.ProseMirror')!.dispatchEvent(event)
    expect(editor.getHTML()).toBe('<p>Name · Role</p><p>Asha · HR</p>')
    editor.destroy()
    el.remove()
  })

  it("cells keep their bold and links; empty rows are skipped; a cell laid out with several blocks keeps them", () => {
    expect(load('<table><tr><td><p>Asha</p></td><td><p><strong>HR</strong> <a href="https://x.io">team</a></p></td></tr><tr><td></td><td> </td></tr></table>', { link: true })).toBe(
      '<p>Asha · <strong>HR</strong> <a href="https://x.io">team</a></p>',
    )
    expect(load('<table><tr><td><h3>News</h3><p>One</p></td><td><p>Side</p></td></tr></table>')).toBe('<h3>News</h3><p>One</p><p>Side</p>')
    expect(load('<table><caption>Staff</caption><tr><td>A<table><tr><td>x</td><td>y</td></tr></table></td><td>B</td></tr></table>')).toBe('<p>Staff</p><p>A</p><p>x · y</p><p>B</p>')
  })

  it('with tables on, nothing changes; an old post with a table, opened with tables off, reads in lines too', () => {
    expect(load(TABLE, { table: true })).toMatch(/^<table [^>]*><tbody><tr><th><p>Name<\/p><\/th>/) // kept as it is, border and width too
    const cell = (text: string) => ({ type: 'table_cell', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const saved = v({ type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: [cell('Name'), cell('Role')] }] }] })
    expect(createEditor(document.createElement('div'), { content: saved }).getHTML()).toBe('<p>Name · Role</p>')
  })
})

describe("pasted from a web page: the page's own colours go, real colours and highlights stay", () => {
  // As Chrome and Edge copy a light page (shortened): its normal text colour on every block, white behind part of a line
  const LIGHT =
    '<h2 style="color: rgb(200, 0, 0); font-family: system-ui, sans-serif; font-style: normal;">Red heading</h2>' +
    '<blockquote style="font-style: italic; color: rgb(33, 37, 41); font-family: system-ui, sans-serif;"><p>A quote with <a href="https://example.com/">a link</a>.</p></blockquote>' +
    '<p style="color: rgb(33, 37, 41); font-size: medium;"><span style="font-weight: bold;">Bold</span>, <span style="color: rgb(211, 47, 47);">red words</span>, <span style="background: rgb(255, 245, 157);">a highlight</span> and plain.</p>' +
    '<p><span style="color: rgb(33, 37, 41); background-color: rgb(255, 255, 255); display: inline !important; float: none;">part of a line</span></p>'
  const COLORS: Features = { textColor: { custom: true }, highlight: { custom: true }, blockquote: true, link: true }
  /** Pastes `html` into a new editor: its HTML and JSON. */
  const paste = (html: string, features: Features = {}) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { content: '<p></p>', features })
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { types: ['text/html'], files: [], getData: (type: string) => (type === 'text/html' ? html : '') } })
    el.querySelector('.ProseMirror')!.dispatchEvent(event)
    const result = { html: editor.getHTML(), content: editor.getContent() }
    editor.destroy()
    el.remove()
    return result
  }
  /** Every colour in the JSON: 'textColor #d32f2f red words'. */
  const colorsOf = (content: Content) => {
    const found: string[] = []
    const walk = (node: DocJSON) => {
      for (const mark of (node.marks ?? []) as DocJSON[]) if ((mark.attrs as { color?: string })?.color) found.push(`${mark.type} ${(mark.attrs as { color: string }).color} ${node.text}`)
      for (const child of (node.content ?? []) as DocJSON[]) walk(child)
    }
    walk(content.doc)
    return found
  }

  it('from a light page: its near-black text and white backgrounds go; the red heading, red words and the highlight stay', () => {
    const { html, content } = paste(LIGHT, COLORS)
    expect(colorsOf(content)).toEqual(['textColor #c80000 Red heading', 'textColor #d32f2f red words', 'highlight #fff59d a highlight'])
    expect(html).not.toMatch(/33, 37, 41|255, 255, 255/)
    // The page's italic quote comes too: Chrome writes the look its CSS gave (font-style) into the copy
    expect(html).toContain('<blockquote><p><em>A quote with </em><a href="https://example.com/"><em>a link</em></a><em>.</em></p></blockquote>')
  })

  it('a white box on a paragraph (kept HTML) and a document\'s black text on a see-through background go; a coloured box stays', () => {
    // In the middle of the paste: a first or last paragraph joins the line pasted into, without its own box styles
    const box = (style: string) => paste(`<p>Before</p><p style="${style}">Box</p><p>After</p>`).html
    expect(box('background: rgb(255, 255, 255); color: rgb(33, 37, 41);')).toBe('<p>Before</p><p>Box</p><p>After</p>')
    const doc = paste('<p><span style="color: rgb(0, 0, 0); background-color: transparent;">Black from a document</span></p>', { textColor: true, highlight: true })
    expect(doc.html).toBe('<p>Black from a document</p>') // black is in the default palette: still the page's, not a choice
    expect(box('background: rgb(255, 243, 205);')).toMatch(/<p style="background(-color)?: rgb\(255, 243, 205\);?">Box<\/p>/)
  })

  it('from a dark page: its light grey text and dark background go, its red stays', () => {
    const { html, content } = paste('<p><span style="color: rgb(230, 230, 230); background-color: rgb(30, 30, 30);">Light text from a dark page, </span><span style="color: rgb(239, 83, 80);">red</span></p>', COLORS)
    expect(colorsOf(content)).toEqual(['textColor #ef5350 red'])
    expect(html).not.toMatch(/230, 230, 230|30, 30, 30/)
  })

  it('a paste all in one real colour keeps it', () => {
    expect(colorsOf(paste('<p><span style="color: rgb(21, 101, 192);">All blue text</span></p>', COLORS).content)).toEqual(['textColor #1565c0 All blue text'])
  })

  it('loaded HTML and saved JSON keep every colour (only paste and drop leave the page colours out)', () => {
    const editor = createEditor(document.createElement('div'), { features: COLORS, content: LIGHT })
    expect(colorsOf(editor.getContent())).toContain('textColor #212529 part of a line')
    const saved = editor.getContent()
    editor.setContent(saved)
    expect(editor.getContent()).toEqual(saved)
  })
})

describe('dropped files: the browser never opens them', () => {
  /** A drop (or dragover) of files as the browser sends it. */
  const drag = (target: Element, files: File[], type = 'drop') => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperties(event, {
      dataTransfer: { value: { files, types: ['Files'], getData: () => '', dropEffect: 'copy' } },
      clientX: { value: 10 },
      clientY: { value: 10 },
    })
    target.dispatchEvent(event)
    return event as Event & { dataTransfer: { dropEffect: string } }
  }
  const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' })
  const png = new File(['x'], 'b.png', { type: 'image/png' })
  const setup = (options: Parameters<typeof createEditor>[1] = {}) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { content: '<p>Text</p>', ...options })
    return { el, editor, text: el.querySelector('.ProseMirror')!, messages: () => [...el.querySelectorAll('.editor-upload-failed')].map((m) => m.textContent) }
  }

  it('a file no feature takes: "not allowed" in the text (× closes it), the document is unchanged', () => {
    const { el, editor, text, messages } = setup()
    expect(drag(text, [pdf]).defaultPrevented).toBe(true)
    expect(messages()).toEqual(["Can't add a.pdf: this file type isn't allowed×"])
    expect(editor.getHTML()).toBe('<p>Text</p>')
    el.querySelector<HTMLElement>('.editor-upload-dismiss')!.click()
    expect(messages()).toEqual([])
    el.remove()
  })

  it('several files: each goes to the feature that takes it, the others get the message', () => {
    const upload = vi.fn(() => new Promise<{ url: string }>(() => {}))
    const { el, text, messages } = setup({ features: { image: { upload } } })
    drag(text, [png, pdf])
    expect(upload).toHaveBeenCalledWith(png, expect.any(Function))
    expect(upload).toHaveBeenCalledTimes(1)
    expect(messages()).toEqual(["Can't add a.pdf: this file type isn't allowed×"])
    el.remove()
  })

  it('over the toolbar or a read-only text: "not allowed" pointer, nothing happens', () => {
    const { el, editor, text, messages } = setup()
    const toolbar = el.querySelector('.editor-toolbar')!
    const over = drag(toolbar, [pdf], 'dragover')
    expect([over.defaultPrevented, over.dataTransfer.dropEffect]).toEqual([true, 'none'])
    expect(drag(toolbar, [pdf]).defaultPrevented).toBe(true)
    editor.setEditable(false)
    expect(drag(text, [pdf]).defaultPrevented).toBe(true)
    expect(messages()).toEqual([])
    expect(editor.getHTML()).toBe('<p>Text</p>')
    el.remove()
  })

  it('dragging text (no files) over the toolbar is left alone', () => {
    const { el } = setup()
    const event = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { files: [], types: ['text/plain'] } })
    el.querySelector('.editor-toolbar')!.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    el.remove()
  })
})

describe('chat box layouts: frame: false and the toolbar under the text', () => {
  it('frame: false marks the box (CSS drops the frame); destroy removes the mark; a bad value throws', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { frame: false })
    expect(el.classList.contains('editor-no-frame')).toBe(true)
    editor.destroy()
    expect(el.classList.contains('editor-no-frame')).toBe(false)
    createEditor(el).destroy()
    expect(el.classList.contains('editor-no-frame')).toBe(false) // the default keeps the frame
    expect(() => createEditor(document.createElement('div'), { frame: 'no' as never })).toThrow(/frame/)
  })

  it("toolbar: { position: 'bottom' } puts the toolbar after the text (also in Tab order), before the footer", () => {
    const el = document.createElement('div')
    createEditor(el, { toolbar: { position: 'bottom' }, features: { wordCount: true } })
    expect([...el.children].map((child) => child.className.split(' ')[0])).toEqual(['ProseMirror', 'editor-toolbar', 'editor-footer'])
    const top = document.createElement('div')
    createEditor(top, { toolbar: { position: 'top' } })
    expect(top.firstElementChild!.className).toBe('editor-toolbar')
    expect(() => createEditor(document.createElement('div'), { toolbar: { position: 'left' as never } })).toThrow(/position/)
  })
})

describe("custom toolbar buttons: the app's own buttons in the toolbar", () => {
  const button = (el: HTMLElement, name: string) => el.querySelector<HTMLButtonElement>(`.editor-toolbar [data-command="${name}"]`)!

  it('runs with the editor, is greyed out while enabled() is false, and sits at the end with end: true', () => {
    const el = document.createElement('div')
    const sent: string[] = []
    const editor = createEditor(el, {
      toolbar: ['bold', { name: 'send', title: 'Send (Enter)', icon: '➤', end: true, enabled: (e) => !e.isEmpty(), run: (e) => (sent.push(e.getText()), e.setContent('')) }, 'italic'],
    })
    const send = button(el, 'send')
    expect(send.title).toBe('Send (Enter)')
    expect(send.getAttribute('aria-label')).toBe('Send (Enter)')
    expect(send.textContent).toBe('➤')
    expect(send.parentElement!.className).toBe('editor-toolbar-end') // after the other buttons, never in ⋮
    expect(el.querySelector('.editor-toolbar')!.lastElementChild).toBe(send.parentElement)
    expect(send.disabled).toBe(true) // empty: from the start
    editor.insertText('hi')
    expect(send.disabled).toBe(false)
    send.click()
    expect(sent).toEqual(['hi'])
    expect(button(el, 'send').disabled).toBe(true) // cleared by run (setContent draws the toolbar again)
    editor.insertText('x')
    expect(button(el, 'send').disabled).toBe(false)
    editor.setEditable(false)
    expect(button(el, 'send').disabled).toBe(true) // read-only: like our buttons
  })

  it('a text icon stays text; an element is copied; no icon shows the title; our buttons get data-command too', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const items = [{ name: 'a', title: 'A', icon: '<img src=x onerror=alert(1)>', run() {} }, { name: 'b', title: 'B', icon: svg, run() {} }, { name: 'c', title: 'Attach', run() {} }, 'bold' as const]
    const one = document.createElement('div')
    const two = document.createElement('div')
    createEditor(one, { toolbar: items })
    createEditor(two, { toolbar: items }) // the same element in two editors: each gets its own copy
    expect(button(one, 'a').textContent).toBe('<img src=x onerror=alert(1)>')
    expect(button(one, 'a').querySelector('img')).toBeNull()
    expect(button(one, 'b').querySelector('svg')).not.toBe(svg)
    expect(button(two, 'b').querySelector('svg')).toBeTruthy()
    expect(button(one, 'c').textContent).toBe('Attach')
    expect(button(one, 'bold').title).toMatch(/^Bold/)
  })

  it('a bad button throws', () => {
    const make = (item: unknown) => () => createEditor(document.createElement('div'), { toolbar: [item as never] })
    const run = () => {}
    expect(make(null)).toThrow(/name/)
    expect(make({ name: 'a b', title: 'x', run })).toThrow(/name/)
    expect(make({ name: 'bold', title: 'x', run })).toThrow(/already used/)
    expect(make({ name: 'a', run })).toThrow(/title/)
    expect(make({ name: 'a', title: 'x' })).toThrow(/run/)
    expect(make({ name: 'a', title: 'x', run, icon: 5 })).toThrow(/icon/)
    expect(make({ name: 'a', title: 'x', run, enabled: true })).toThrow(/enabled/)
    expect(make({ name: 'a', title: 'x', run, end: 'yes' })).toThrow(/end/)
  })
})

describe('onFiles: pasted and dropped files no feature takes go to the app', () => {
  const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' })
  const png = new File(['x'], 'b.png', { type: 'image/png' })
  const drop = (el: HTMLElement, files: File[]) => {
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperties(event, { dataTransfer: { value: { files, types: ['Files'], getData: () => '' } }, clientX: { value: 10 }, clientY: { value: 10 } })
    el.querySelector('.ProseMirror')!.dispatchEvent(event)
    return event
  }
  /** A paste of files; `text` adds HTML and text, as word processors do (with a picture of the copied text). */
  const paste = (el: HTMLElement, files: File[], text = '') => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    const data: Record<string, string> = text ? { 'text/html': `<p>${text}</p>`, 'text/plain': text } : {}
    Object.defineProperty(event, 'clipboardData', { value: { types: [...Object.keys(data), 'Files'], files, getData: (t: string) => data[t] ?? '' } })
    el.querySelector('.ProseMirror')!.dispatchEvent(event)
    return event
  }
  const setup = (features = {}) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { content: '<p>Text</p>', features })
    const got = vi.fn()
    const remove = editor.onFiles(got)
    return { el, editor, got, remove, messages: () => el.querySelectorAll('.editor-upload-failed').length }
  }

  it('a dropped or pasted file goes to the listener instead of "not allowed"; the document is unchanged', () => {
    const { el, editor, got, messages } = setup()
    expect(drop(el, [pdf]).defaultPrevented).toBe(true)
    expect(got).toHaveBeenLastCalledWith([pdf], 'drop')
    expect(paste(el, [pdf, png]).defaultPrevented).toBe(true)
    expect(got).toHaveBeenLastCalledWith([pdf, png], 'paste')
    expect([messages(), editor.getHTML()]).toEqual([0, '<p>Text</p>'])
    el.remove()
  })

  it('features take their files first; the listener gets the rest', () => {
    const upload = vi.fn(() => new Promise<{ url: string }>(() => {}))
    const { el, got } = setup({ image: { upload } })
    drop(el, [png, pdf])
    expect(upload).toHaveBeenCalledWith(png, expect.any(Function))
    expect(got).toHaveBeenCalledWith([pdf], 'drop')
    paste(el, [png])
    expect(got).toHaveBeenCalledTimes(1) // all taken: the listener is not called
    el.remove()
  })

  it('a paste with text (from a document) pastes the text; read-only and a removed listener get nothing', () => {
    const { el, editor, got, remove, messages } = setup()
    paste(el, [png], 'From a document')
    expect(got).not.toHaveBeenCalled()
    expect(editor.getText()).toContain('From a document')
    editor.setEditable(false)
    drop(el, [pdf])
    expect(got).not.toHaveBeenCalled()
    editor.setEditable(true)
    remove()
    drop(el, [pdf])
    expect([got.mock.calls.length, messages()]).toEqual([0, 1]) // no listener: "not allowed" as before
    el.remove()
  })
})

describe('strict CSP (style-src without unsafe-inline): styles are read from the attribute', () => {
  // Chrome and Safari leave el.style empty in parsed HTML under such a CSP: simulate it, the attribute stays.
  const blockParsedStyles = () => {
    const parse = DOMParser.prototype.parseFromString
    return vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(function (this: DOMParser, html: string, type: DOMParserSupportedType) {
      const doc = parse.call(this, html, type)
      const css = new Map<HTMLElement, string>() // jsdom ties the attribute to el.style: keep it aside
      for (const el of doc.querySelectorAll<HTMLElement>('[style]')) css.set(el, el.getAttribute('style')!)
      for (const [el, attr] of css) {
        el.style.cssText = '' // empty CSSOM until readStyles sets it; the attribute is still there (matched by [style])
        Object.defineProperty(el, 'getAttribute', { value: (name: string) => (name === 'style' ? attr : Element.prototype.getAttribute.call(el, name)) })
      }
      return doc
    })
  }

  it('loading HTML keeps colours and alignment', () => {
    const spy = blockParsedStyles()
    const editor = createEditor(document.createElement('div'), { features: { textColor: true, alignment: true } })
    editor.setContent('<p style="text-align: center"><span style="color: #d32f2f">red</span></p>')
    spy.mockRestore()
    expect(editor.getContent().doc.content).toEqual([{ type: 'paragraph', attrs: { align: 'center' }, content: [{ type: 'text', text: 'red', marks: [{ type: 'textColor', attrs: { color: '#d32f2f' } }] }] }])
  })
})

describe('events and state: onFocus, onBlur, isEmpty, isDirty, markClean', () => {
  /** An edit like a user's: a plain-text paste at the cursor. */
  const typeText = (el: HTMLElement, text: string) => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { types: ['text/plain'], files: [], getData: (t: string) => (t === 'text/plain' ? text : '') } })
    el.querySelector('.ProseMirror')!.dispatchEvent(event)
  }
  const tick = () => new Promise((done) => setTimeout(done))

  it('isEmpty: true only for a single empty paragraph', () => {
    const editor = createEditor(document.createElement('div'))
    expect(editor.isEmpty()).toBe(true)
    for (const html of ['<p>x</p>', '<h1></h1>', '<p></p><p></p>', '<ul><li><p></p></li></ul>']) {
      editor.setContent(html)
      expect([html, editor.isEmpty()]).toEqual([html, false])
    }
  })

  it('isDirty: after an edit; clean again when the text is back to what was loaded; markClean and setContent reset it', () => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { content: '<p>Hi</p>' })
    expect(editor.isDirty()).toBe(false)
    typeText(el, '!')
    expect(editor.isDirty()).toBe(true)
    ;[...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Undo (Ctrl/Cmd+Z)')!.click()
    expect([editor.getHTML(), editor.isDirty()]).toEqual(['<p>Hi</p>', false])
    typeText(el, '?')
    editor.markClean()
    expect(editor.isDirty()).toBe(false)
    typeText(el, '?')
    editor.setContent('<p>New</p>')
    expect(editor.isDirty()).toBe(false)
    el.remove()
  })

  it('onFocus / onBlur: once when the focus comes in and once when it leaves the whole editor, not while it moves inside', async () => {
    const el = document.body.appendChild(document.createElement('div'))
    const outside = document.body.appendChild(document.createElement('input'))
    const editor = createEditor(el, { features: { link: true } })
    const log: string[] = []
    editor.onFocus(() => log.push('focus'))
    const stop = editor.onBlur(() => log.push('blur'))
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    await tick()
    el.querySelector<HTMLElement>('.editor-toolbar button')!.focus() // the toolbar is still the editor
    await tick()
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    await tick()
    outside.focus()
    await tick()
    expect(log).toEqual(['focus', 'blur'])
    stop() // the remover works
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    await tick()
    outside.focus()
    await tick()
    expect(log).toEqual(['focus', 'blur', 'focus'])
    editor.destroy()
    el.remove()
    outside.remove()
  })

  it('getText: one line per block, line breaks and mentions as text, images left out', () => {
    const editor = createEditor(document.createElement('div'), {
      features: { image: true, mentions: [{ id: 'u1', label: 'Ada' }] },
      content: '<h1>Title</h1><p>One<br>two <b>bold</b></p><ul><li><p>a</p></li><li><p>b</p></li></ul><p>Hi <span data-mention="u1" data-trigger="@">@Ada</span><img src="https://x.io/a.png"></p>',
    })
    expect(editor.getText()).toBe('Title\nOne\ntwo bold\na\nb\nHi @Ada')
    editor.setContent('<p></p>')
    expect(editor.getText()).toBe('')
  })

  it('onChange { wait }: one call with the latest content once edits pause; made before setContent loads and on destroy; removable', () => {
    vi.useFakeTimers()
    try {
      const el = document.body.appendChild(document.createElement('div'))
      const editor = createEditor(el, { content: '<p>Hi</p>' })
      const saved: string[] = []
      const text = (c: Content) => JSON.stringify(c).match(/"text":"([^"]*)"/g)!.join('')
      editor.onChange((c) => saved.push(text(c)), { wait: 1000 })
      typeText(el, 'a')
      vi.advanceTimersByTime(600)
      typeText(el, 'b') // within the wait: starts it again
      vi.advanceTimersByTime(600)
      expect(saved).toEqual([])
      vi.advanceTimersByTime(400)
      expect(saved).toEqual(['"text":"abHi"']) // once, the latest
      typeText(el, 'c')
      editor.setContent('<p>Other</p>') // the waiting call is made first, with the old content; loading itself is no edit
      expect(saved).toEqual(['"text":"abHi"', '"text":"abcHi"'])
      vi.advanceTimersByTime(2000)
      expect(saved.length).toBe(2)
      typeText(el, 'd')
      editor.destroy() // a pending auto-save still happens
      expect(saved).toEqual(['"text":"abHi"', '"text":"abcHi"', '"text":"dOther"'])
      el.remove()

      const el2 = document.body.appendChild(document.createElement('div'))
      const editor2 = createEditor(el2)
      const calls: unknown[] = []
      const stop = editor2.onChange((c) => calls.push(c), { wait: 500 })
      typeText(el2, 'x')
      stop() // removing the listener cancels a waiting call
      vi.advanceTimersByTime(1000)
      editor2.destroy()
      expect(calls).toEqual([])
      el2.remove()
      for (const wait of [-1, Infinity, NaN, '1000']) expect(() => createEditor(document.createElement('div')).onChange(() => {}, { wait: wait as number })).toThrow(/wait/)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('focus and insertText', () => {
  it('focus() puts the focus in the text', () => {
    const el = document.createElement('div')
    document.body.append(el)
    const editor = createEditor(el, { content: '<p>hi</p>' })
    editor.focus()
    expect(document.activeElement).toBe(el.querySelector('.ProseMirror'))
    el.remove()
  })

  it('insertText replaces the selection, keeps the style there, and is one Undo step', () => {
    const el = document.createElement('div')
    document.body.append(el)
    const editor = createEditor(el, { content: '<p>say <strong>hi</strong> now</p>' })
    selectText(el, 'hi')
    editor.insertText('😀 yo')
    expect(editor.getHTML()).toBe('<p>say <strong>😀 yo</strong> now</p>')
    ctrl(el, 'z')
    expect(editor.getHTML()).toBe('<p>say <strong>hi</strong> now</p>')
    expect(() => editor.insertText(5 as unknown as string)).toThrow(TypeError)
    el.remove()
  })

  it('a new line becomes a line break; in a code block a new line; a space with lineBreak: false', () => {
    const lines = createEditor(document.createElement('div'), { content: '<p></p>' })
    lines.insertText('a\nb\r\nc')
    expect(lines.getHTML()).toBe('<p>a<br>b<br>c</p>')
    const code = createEditor(document.createElement('div'), { content: '<pre><code></code></pre>', features: { codeBlock: true } })
    code.insertText('a\nb')
    expect(code.getText()).toBe('a\nb')
    const noBreaks = createEditor(document.createElement('div'), { content: '<p></p>', features: { lineBreak: false } })
    noBreaks.insertText('a\nb')
    expect(noBreaks.getHTML()).toBe('<p>a b</p>')
  })

  it('calls onChange like an edit', () => {
    const editor = createEditor(document.createElement('div'))
    const changes: Content[] = []
    editor.onChange((c) => changes.push(c))
    editor.insertText('x')
    expect(changes).toHaveLength(1)
    editor.insertText('')
    expect(changes).toHaveLength(1) // nothing changed
  })
})

describe('read-only (setEditable)', () => {
  it('false: not editable, editing buttons disabled, shortcuts do nothing; true: back to normal', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>ab</p>' })
    const pm = el.querySelector('.ProseMirror')!
    const bold = el.querySelector<HTMLButtonElement>('button[aria-label^="Bold"]')!
    editor.setEditable(false)
    expect(pm.getAttribute('contenteditable')).toBe('false')
    expect([...el.querySelectorAll<HTMLButtonElement>('.editor-toolbar button')].every((b) => b.disabled)).toBe(true)
    key(el, { key: 'a', ctrlKey: true })
    key(el, { key: 'b', ctrlKey: true })
    expect(editor.getHTML()).toBe('<p>ab</p>')
    editor.setEditable(true)
    expect(pm.getAttribute('contenteditable')).toBe('true')
    expect(bold.disabled).toBe(false)
  })
})

describe('popups stay inside the editor box (or the window when it is too small)', () => {
  // jsdom has no layout: give the window a height, the button a place and the menu a content height.
  const place = (el: Element, top: number, bottom: number) => (el.getBoundingClientRect = () => ({ top, bottom, height: bottom - top, left: 10, right: 90 }) as DOMRect)
  const tall = (el: Element, height: number) => Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => height })
  const open = (toggle: HTMLButtonElement) => toggle.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }))
  const setup = (features: object = { fontFamily: true }) => {
    vi.stubGlobal('innerHeight', 400)
    const el = document.createElement('div')
    document.body.append(el)
    createEditor(el, { features })
    return el
  }

  it('a long menu near the bottom opens upward, capped at 70% of the window; it scrolls inside', () => {
    const el = setup()
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label^="Font family"]')!
    const menu = toggle.nextElementSibling as HTMLElement
    place(toggle, 350, 380)
    tall(menu, 500)
    open(toggle)
    expect(menu.classList.contains('editor-popup-up')).toBe(true)
    expect(menu.style.maxHeight).toBe('280px') // room above: 342px; 70% of 400: 280px
    vi.unstubAllGlobals()
  })

  it('a short menu with room below opens downward, capped at the room it has', () => {
    const el = setup()
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label^="Font family"]')!
    const menu = toggle.nextElementSibling as HTMLElement
    place(toggle, 100, 130)
    tall(menu, 200)
    open(toggle)
    expect(menu.classList.contains('editor-popup-up')).toBe(false)
    expect(menu.style.maxHeight).toBe('262px') // 400 - 130 - 8
    vi.unstubAllGlobals()
  })

  it('inside the editor box when it leaves enough room (about 2 items)', () => {
    const el = setup()
    place(el, 0, 300) // the editor box
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label^="Font family"]')!
    const menu = toggle.nextElementSibling as HTMLElement
    place(toggle, 40, 70)
    tall(menu, 500)
    open(toggle)
    expect(menu.classList.contains('editor-popup-up')).toBe(false)
    expect(menu.style.maxHeight).toBe('226px') // editor bottom 300 - 4 - button bottom 70
    vi.unstubAllGlobals()
  })

  it('a small editor box with room for 2–3 items: still inside it', () => {
    const el = setup()
    place(el, 0, 180)
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label^="Font family"]')!
    const menu = toggle.nextElementSibling as HTMLElement
    place(toggle, 40, 76)
    tall(menu, 500)
    open(toggle)
    expect(menu.style.maxHeight).toBe('100px') // editor bottom 180 - 4 - 76
    vi.unstubAllGlobals()
  })

  it('an editor box with room for less than 2 items: the window instead, so the menu stays usable', () => {
    const el = setup()
    place(el, 0, 150)
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label^="Font family"]')!
    const menu = toggle.nextElementSibling as HTMLElement
    place(toggle, 40, 70)
    tall(menu, 500)
    open(toggle)
    expect(menu.style.maxHeight).toBe('280px') // window: 322px below, capped at 70% of 400
    vi.unstubAllGlobals()
  })

  it('a small card that must not scroll (whole): the editor box only when it fits there whole', () => {
    const root = document.createElement('div')
    root.className = 'editor-root'
    const card = document.createElement('div')
    root.append(card)
    document.body.append(root)
    vi.stubGlobal('innerHeight', 400)
    place(root, 0, 160)
    tall(card, 130) // needs 130 px; the editor box has 86 below the text, 26 above
    const text = { top: 30, bottom: 70, left: 10, right: 10 }
    fitPopup(card, text)
    expect(card.style.maxHeight).toBe('86px') // a list: inside the box, scrolling
    fitPopup(card, text, { whole: true })
    expect(card.style.maxHeight).toBe('280px') // a card: the window, nothing cut off
    vi.unstubAllGlobals()
    root.remove()
  })

  it('a whole card keeps off the toolbar: its box is the text area, not the whole editor', () => {
    const root = document.createElement('div')
    root.className = 'editor-root'
    const text = document.createElement('div')
    text.className = 'ProseMirror'
    const card = document.createElement('div')
    root.append(text, card)
    document.body.append(root)
    vi.stubGlobal('innerHeight', 400)
    place(root, 0, 200) // toolbar 0–80, text area 80–200
    place(text, 80, 200)
    tall(card, 100)
    const line = { top: 150, bottom: 170, left: 10, right: 10 } // the selected text, near the bottom
    // The editor box would fit it above (over the toolbar); the text area doesn't, so the window, below.
    expect(fitPopup(card, line, { whole: true })).toBe(false)
    expect(card.style.maxHeight).toBe('222px') // 400 - 8 - 170
    vi.unstubAllGlobals()
    root.remove()
  })

  it('a menu that would stick out on the right is moved left into the editor box', () => {
    const root = document.createElement('div')
    root.className = 'editor-root'
    const menu = document.createElement('div')
    root.append(menu)
    document.body.append(root)
    vi.stubGlobal('innerHeight', 400)
    vi.stubGlobal('innerWidth', 1000)
    root.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300, left: 0, right: 500 }) as DOMRect
    menu.getBoundingClientRect = () => ({ top: 40, bottom: 140, height: 100, left: 420, right: 560 }) as DOMRect
    tall(menu, 100)
    fitPopup(menu, { top: 10, bottom: 36, left: 420, right: 450 })
    expect(menu.style.left).toBe('-64px') // right edge 560 → box right 500 - 4
    menu.getBoundingClientRect = () => ({ top: 40, bottom: 140, height: 100, left: 10, right: 90 }) as DOMRect
    menu.style.left = ''
    fitPopup(menu, { top: 10, bottom: 36, left: 10, right: 40 })
    expect(menu.style.left).toBe('') // fits: left alone
    vi.unstubAllGlobals()
    root.remove()
  })

  it('a short menu that fits in a small editor box stays inside it', () => {
    const el = setup()
    place(el, 0, 150)
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label^="Font family"]')!
    const menu = toggle.nextElementSibling as HTMLElement
    place(toggle, 40, 70)
    tall(menu, 60)
    open(toggle)
    expect(menu.style.maxHeight).toBe('76px') // editor bottom 150 - 4 - 70
    vi.unstubAllGlobals()
  })

  it('a menu inside a menu bar panel is placed in window coordinates (the panel can scroll); scrolling the page closes it', () => {
    const el = setup({ menuBar: true, fontFamily: true })
    const format = [...el.querySelectorAll<HTMLButtonElement>('.editor-menubar-title')].find((b) => b.textContent === 'Format')!
    open(format)
    const panel = format.nextElementSibling as HTMLElement
    expect(panel.style.maxHeight).not.toBe('')
    const toggle = panel.querySelector<HTMLButtonElement>('[aria-label^="Font family"]')!
    const menu = toggle.nextElementSibling as HTMLElement
    open(toggle)
    expect(menu.style.position).toBe('fixed')
    document.dispatchEvent(new Event('scroll'))
    expect(menu.hidden).toBe(true)
    expect(menu.style.position).toBe('') // back to its CSS placement
    vi.unstubAllGlobals()
  })
})

describe('accessibility: the text box and the toolbar keyboard', () => {
  const make = (options: Parameters<typeof createEditor>[1] = {}, attrs: Record<string, string> = {}) => {
    const el = document.createElement('div')
    for (const [k, value] of Object.entries(attrs)) el.setAttribute(k, value)
    document.body.append(el)
    return { el, editor: createEditor(el, options), text: el.querySelector<HTMLElement>('.ProseMirror')! }
  }
  const down = (target: Element, init: KeyboardEventInit) => target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  const stops = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>('.editor-toolbar button')].filter((b) => b.tabIndex === 0)
  const name = (b: Element | null) => b?.getAttribute('aria-label')

  it('the text is a multi-line text box named like the app\'s box (aria-labelledby, aria-label), else "Rich text editor"', () => {
    const { text } = make()
    expect(text.getAttribute('role')).toBe('textbox')
    expect(text.getAttribute('aria-multiline')).toBe('true')
    expect(text.getAttribute('aria-label')).toBe('Rich text editor')
    expect(make({}, { 'aria-label': 'Article body' }).text.getAttribute('aria-label')).toBe('Article body')
    const labelled = make({}, { 'aria-labelledby': 'body-label' }).text
    expect(labelled.getAttribute('aria-labelledby')).toBe('body-label')
    expect(labelled.hasAttribute('aria-label')).toBe(false)
  })

  it('read-only is announced (aria-readonly) and goes away when editable again', () => {
    const { editor, text } = make()
    editor.setEditable(false)
    expect(text.getAttribute('aria-readonly')).toBe('true')
    editor.setEditable(true)
    expect(text.hasAttribute('aria-readonly')).toBe(false)
  })

  it('a text dropdown is named with what it shows ("Heading: Paragraph"), so voice control finds it', () => {
    const { el, editor } = make({ content: '<h2>Title</h2>' })
    expect(name(el.querySelector('.editor-dropdown-heading .editor-dropdown-toggle'))).toBe('Heading: Heading 2')
    editor.setContent('<p>x</p>')
    expect(name(el.querySelector('.editor-dropdown-heading .editor-dropdown-toggle'))).toBe('Heading: Paragraph')
  })

  it('the toolbar is one Tab stop; ← → Home End move (skipping disabled buttons), the last one used stays the stop', () => {
    const { el } = make({ content: '<p>x</p>' })
    expect(stops(el).map(name)).toEqual(['Heading: Paragraph']) // Undo / Redo are disabled: never a stop
    const first = stops(el)[0]
    first.focus()
    down(first, { key: 'ArrowRight' })
    expect(name(document.activeElement)).toBe('Bold (Ctrl/Cmd+B)')
    down(document.activeElement!, { key: 'End' })
    expect(name(document.activeElement)).toBe('Numbered list (Ctrl/Cmd+Shift+7)')
    down(document.activeElement!, { key: 'ArrowRight' }) // wraps around
    expect(name(document.activeElement)).toBe('Heading: Paragraph')
    down(document.activeElement!, { key: 'ArrowLeft' })
    expect(name(document.activeElement)).toBe('Numbered list (Ctrl/Cmd+Shift+7)')
    expect(stops(el).map(name)).toEqual(['Numbered list (Ctrl/Cmd+Shift+7)'])
    down(document.activeElement!, { key: 'Home' })
    expect(name(document.activeElement)).toBe('Heading: Paragraph')
  })

  it('Escape in the toolbar goes back to the text; Alt+F10 in the text comes to the toolbar', () => {
    const { el, text } = make({ content: '<p>x</p>' })
    const bold = el.querySelector<HTMLButtonElement>('[aria-label^="Bold"]')!
    bold.focus()
    down(bold, { key: 'Escape' })
    expect(document.activeElement).toBe(text)
    down(text, { key: 'F10', altKey: true })
    expect(document.activeElement).toBe(bold) // the last one used
  })

  it('arrows and Escape inside an open dropdown stay its own (Escape back to its button, not to the text)', () => {
    const { el } = make({ content: '<p>x</p>' })
    const heading = el.querySelector<HTMLButtonElement>('.editor-dropdown-heading .editor-dropdown-toggle')!
    heading.focus()
    down(heading, { key: 'ArrowDown' }) // opens, focus on the current option
    expect(document.activeElement!.getAttribute('role')).toBe('menuitemradio')
    down(document.activeElement!, { key: 'ArrowRight' })
    expect(document.activeElement!.getAttribute('role')).toBe('menuitemradio') // moved inside the menu
    down(document.activeElement!, { key: 'Escape' })
    expect(document.activeElement).toBe(heading)
  })

  it('symbol and emoji pickers: everything in the menu is a menu item (group tabs too)', () => {
    const { el } = make({ features: { emoji: true, specialCharacters: true } })
    for (const menu of el.querySelectorAll('.editor-chars[role="menu"]'))
      for (const b of menu.querySelectorAll('button')) expect(['menuitem', 'menuitemradio']).toContain(b.getAttribute('role'))
    expect(el.querySelectorAll('.editor-chars').length).toBe(2)
  })

  // A mouse click leaves the keyboard in the text (the selection stays visible); keys there go to the open menu.
  const click = (b: Element) => b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  it('a dropdown opened with the mouse: ↓ in the text goes into the menu, Escape closes it, a letter closes it and types on', () => {
    const { el, editor, text } = make({ content: '<p>x</p>' })
    const toggle = el.querySelector<HTMLButtonElement>('.editor-dropdown-toggle[aria-label^="Heading"]')!
    const menu = () => toggle.parentElement!.querySelector<HTMLElement>('[role="menu"]')!
    click(toggle)
    expect(menu().hidden).toBe(false)
    expect(down(text, { key: 'ArrowDown' })).toBe(false) // handled: not on to the text
    expect(document.activeElement!.getAttribute('aria-checked')).toBe('true') // the current option (Paragraph)
    expect(editor.getHTML()).toBe('<p>x</p>')
    click(toggle) // closes
    click(toggle)
    down(text, { key: 'Escape' })
    expect(menu().hidden).toBe(true)
    click(toggle)
    expect(down(text, { key: 'a' })).toBe(true) // not handled: the letter goes on to the text
    expect(menu().hidden).toBe(true)
  })

  it('a menu bar menu opened with the mouse: ↓ / ↑ in the text go to its first / last item; closing stops listening', () => {
    const { el, text } = make({ content: '<p>x</p>', features: { menuBar: true } })
    const format = [...el.querySelectorAll<HTMLButtonElement>('.editor-menubar-title')].find((b) => b.textContent === 'Format')!
    const panel = format.nextElementSibling as HTMLElement
    click(format)
    expect(panel.hidden).toBe(false)
    down(text, { key: 'ArrowUp' })
    const items = [...panel.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled), :scope > .editor-dropdown > .editor-dropdown-toggle:not(:disabled)')]
    expect(document.activeElement).toBe(items[items.length - 1])
    down(document.activeElement!, { key: 'Escape' }) // from the menu: closes, back to its title
    expect(panel.hidden).toBe(true)
    expect(down(text, { key: 'ArrowDown' })).toBe(true) // closed: arrows are the text's again
  })

  it('a menu opened with the mouse while focus is outside the editor: ↓ still goes in; another field typed in is left alone', () => {
    const { el } = make({ content: '<p>x</p>', features: { menuBar: true } })
    const pageButton = document.body.appendChild(document.createElement('button'))
    const field = document.body.appendChild(document.createElement('input'))
    const format = [...el.querySelectorAll<HTMLButtonElement>('.editor-menubar-title')].find((b) => b.textContent === 'Format')!
    const panel = format.nextElementSibling as HTMLElement
    click(format)
    expect(down(field, { key: 'ArrowDown' })).toBe(true) // a field on the page keeps its keys
    expect(down(pageButton, { key: 'a' })).toBe(true) // a letter outside the text: left alone, menu stays
    expect(panel.hidden).toBe(false)
    pageButton.focus()
    down(pageButton, { key: 'ArrowDown' })
    const first = document.activeElement
    expect(panel.contains(first)).toBe(true)
    down(first!, { key: 'ArrowDown' }) // inside the menu: the menu moves on (not back to the first item)
    expect(document.activeElement).not.toBe(first)
    expect(panel.contains(document.activeElement)).toBe(true)
    pageButton.remove()
    field.remove()
  })
})

describe('tooltips', () => {
  const pointer = (type: string, el: Element, pointerType = 'mouse', relatedTarget: Element | null = null) => {
    const e = new MouseEvent(type, { bubbles: true, relatedTarget })
    Object.defineProperty(e, 'pointerType', { value: pointerType })
    el.dispatchEvent(e)
  }
  const setup = () => {
    const el = document.createElement('div')
    document.body.append(el)
    const editor = createEditor(el)
    const bold = el.querySelector<HTMLButtonElement>('[aria-label^="Bold"]')!
    return { el, editor, bold, tip: () => el.querySelector<HTMLElement>('.editor-tooltip') }
  }

  it('mouse hover: our tooltip after a pause (name, shortcut apart), the browser title moved aside meanwhile; leaving restores it', () => {
    vi.useFakeTimers()
    const { el, editor, bold, tip } = setup()
    pointer('pointerover', bold)
    expect(bold.hasAttribute('title')).toBe(false) // no browser tooltip on top of ours
    expect(tip()?.hidden ?? true).toBe(true) // not yet
    vi.advanceTimersByTime(500)
    expect(tip()!.hidden).toBe(false)
    expect(tip()!.getAttribute('aria-hidden')).toBe('true') // screen readers read the aria-label instead
    expect(tip()!.firstChild!.textContent).toBe('Bold')
    expect(tip()!.querySelector('.editor-tooltip-key')!.textContent).toMatch(/^(Ctrl|Cmd)\+B$/)
    pointer('pointerout', bold, 'mouse', el)
    expect(tip()!.hidden).toBe(true)
    expect(bold.title).toBe('Bold (Ctrl/Cmd+B)')
    editor.destroy()
    expect(tip()).toBeNull()
    vi.useRealTimers()
    el.remove()
  })

  it('never for touch; a press or a key hides it', () => {
    vi.useFakeTimers()
    const { el, editor, bold, tip } = setup()
    pointer('pointerover', bold, 'touch')
    vi.advanceTimersByTime(1000)
    expect(tip()?.hidden ?? true).toBe(true)
    expect(bold.title).toBe('Bold (Ctrl/Cmd+B)')
    pointer('pointerover', bold)
    vi.advanceTimersByTime(500)
    bold.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(tip()!.hidden).toBe(true)
    expect(bold.title).toBe('Bold (Ctrl/Cmd+B)')
    editor.destroy()
    vi.useRealTimers()
    el.remove()
  })
})
