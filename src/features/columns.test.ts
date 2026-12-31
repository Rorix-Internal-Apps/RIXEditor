import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { dropdownOptions, key, labels, pick, toolbarButton, v, opensWithout } from '../testing.js'

const p = (text?: string) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })
const column = (size: number, ...blocks: object[]) => ({ type: 'column', attrs: { size }, content: blocks })
const cols = (...columns: object[]) => ({ type: 'columns', content: columns })
const doc = (...blocks: object[]): Content => v({ type: 'doc', content: blocks })

function setup(content: Content | string) {
  const el = document.body.appendChild(document.createElement('div'))
  const editor = createEditor(el, { features: { columns: true }, content })
  /** Alt+F10 inside the columns: into their toolbar. */
  const tools = () => (el.querySelector<HTMLElement>('.ProseMirror')!.focus(), key(el, { key: 'F10', altKey: true }))
  /** The context toolbar's Layout menu (the main toolbar has the Columns menu). */
  const layout = (label: string) => (tools(), [...toolbarButton(el, 'Layout').parentElement!.querySelectorAll<HTMLButtonElement>('.editor-option')].find((o) => o.getAttribute('aria-label') === label)!.click())
  return { el, editor, layout, tools }
}

describe('columns (opt-in)', () => {
  it('the columns toolbar shows while the cursor is in the columns; Delete columns removes them with their content', () => {
    const { el, editor, tools } = setup(doc(cols(column(1, p('a')), column(1, p('b'))), p('end')))
    const bar = () => el.querySelector<HTMLElement>('.editor-context-toolbar')
    tools() // the cursor is in the first column
    expect(bar()!.contains(document.activeElement)).toBe(true) // focus moved into it
    toolbarButton(el, 'Delete columns').click()
    expect(editor.getContent()).toEqual(doc(p('end')))
    editor.setContent(doc(cols(column(1, p('a')), column(1, p('b'))))) // the only block: an empty line stays
    tools()
    toolbarButton(el, 'Delete columns').click()
    expect(editor.getContent()).toEqual(doc(p()))
  })

  it('an empty column shows "Type or drop here" while it is empty; never saved', () => {
    const { el, editor } = setup(doc(cols(column(1, p('a')), column(1, p()))))
    const hint = () => [...el.querySelectorAll('.editor-column-empty')].map((e) => e.getAttribute('data-placeholder'))
    expect(hint()).toEqual(['Type or drop here'])
    expect(editor.getHTML()).not.toContain('Type or drop')
    expect(JSON.stringify(editor.getContent())).not.toContain('Type or drop')
    editor.setContent(doc(cols(column(1, p('a')), column(1, p('b')))))
    expect(hint()).toEqual([])
  })

  it('is off by default: no button, column HTML keeps its content as plain blocks, columns JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<div data-columns><div data-column><p>a</p></div><div data-column><p>b</p></div></div>' })
    expect(labels(el)).not.toContain('Columns')
    expect(editor.getHTML()).toBe('<p>a</p><p>b</p>')
    expect(opensWithout(editor, doc(cols(column(1, p('a')), column(1, p('b')))))).toBe(true)
  })

  it('the Columns menu (4 layouts) puts the block at the cursor into the first column; the others start empty', () => {
    const { el, editor } = setup(doc(p('Hello'), p('after')))
    expect(dropdownOptions(el, 'Columns').map((o) => o.getAttribute('aria-label'))).toEqual(['2 columns', '3 columns', '2 columns, narrow + wide', '2 columns, wide + narrow'])
    pick(el, 'Columns', '2 columns, narrow + wide')
    expect(editor.getContent()).toEqual(doc(cols(column(1, p('Hello')), column(2, p())), p('after')))
    expect(dropdownOptions(el, 'Columns')[2].getAttribute('aria-checked')).toBe('true') // the cursor is in it
  })

  it('HTML: flex inline styles (stacks under 200 px per column without our CSS), and it loads back the same', () => {
    const content = doc(cols(column(1, p('a')), column(2, p('b'))))
    const { editor } = setup(content)
    const html = editor.getHTML()
    expect(html).toMatch(/^<div data-columns="1:2" style="display: flex; flex-wrap: wrap; gap: 16px;?"><div data-column="" style="flex: 1 1 0(px)?; min-width: min\(200px, 100%\);?"><p>a<\/p><\/div><div data-column="" data-size="2" style="flex: 2 1 0(px)?;/)
    editor.setContent(html)
    expect(editor.getContent()).toEqual(content)
    expect(contentToHTML(content)).toBe(html)
    expect(opensWithout(editor, doc(cols(column(3, p('a')), column(1, p('b')))))).toBe(true) // size 1 or 2 only
    expect(opensWithout(editor, doc(cols(column(1, p('a')))))).toBe(true) // 2 or 3 columns
  })

  it('never nested: not inside columns (JSON rejected; pasted HTML is flattened); inside columns the menu changes the layout', () => {
    const { el, editor } = setup(doc(cols(column(1, p('a')), column(1, p('b')))))
    expect(opensWithout(editor, doc(cols(column(1, cols(column(1, p('x')), column(1, p('y')))), column(1, p('b')))))).toBe(true)
    editor.setContent('<div data-columns><div data-column><div data-columns><div data-column><p>x</p></div><div data-column><p>y</p></div></div></div><div data-column><p>b</p></div></div>')
    const nested = (n: { type: string; content?: object[] }, inColumns = false): boolean =>
      (inColumns && n.type === 'columns') || (n.content ?? []).some((c) => nested(c as typeof n, inColumns || n.type === 'columns'))
    expect(nested(editor.getContent().doc as never)).toBe(false) // split into columns one after another, never nested
    editor.setContent(doc(cols(column(1, p('a')), column(1, p('b')))))
    pick(el, 'Columns', '3 columns')
    expect(editor.getContent()).toEqual(doc(cols(column(1, p('a')), column(1, p('b')), column(1, p()))))
  })

  it('Layout (above the columns): 2 → 3 adds an empty column; 3 → 2 moves the last column\'s content into the one before', () => {
    const { editor, layout } = setup(doc(cols(column(1, p('a')), column(1, p('b')))))
    layout('3 columns')
    expect(editor.getContent()).toEqual(doc(cols(column(1, p('a')), column(1, p('b')), column(1, p()))))
    layout('2 columns, wide + narrow') // the empty third column just goes
    expect(editor.getContent()).toEqual(doc(cols(column(2, p('a')), column(1, p('b')))))
    editor.setContent(doc(cols(column(1, p('a')), column(1, p('b')), column(1, p('c')))))
    layout('2 columns')
    expect(editor.getContent()).toEqual(doc(cols(column(1, p('a')), column(1, p('b'), p('c')))))
  })

  it('Remove columns keeps the content, one column after the other (empty columns dropped)', () => {
    const { el, editor, tools } = setup(doc(cols(column(1, p('a'), p('a2')), column(1, p()), column(1, p('c'))), p('end')))
    tools()
    toolbarButton(el, 'Remove columns (keep the content)').click()
    expect(editor.getContent()).toEqual(doc(p('a'), p('a2'), p('c'), p('end')))
  })
})
