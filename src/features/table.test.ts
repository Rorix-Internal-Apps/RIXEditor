import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { key, labels, toolbarButton, v } from '../testing.js'

const title = 'Insert table'
const cell = (text: string, type = 'table_cell', attrs: Record<string, unknown> = {}) => ({ type, attrs, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const tableDoc = (...cells: unknown[]): Content => v({ type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: cells }] }] })
const rows = (el: HTMLElement) => el.querySelectorAll('.ProseMirror tr').length
const tab = (el: HTMLElement, shiftKey = false) => key(el, { key: 'Tab', shiftKey })

describe('table (opt-in)', () => {
  it('is off by default: no button, <table> HTML keeps only its text, table JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<table><tr><td>a</td><td>b</td></tr></table>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>ab</p>')
    expect(() => editor.setContent(tableDoc(cell('a')))).toThrow()
  })

  it('the size picker inserts a rows × columns table, with an empty paragraph after it', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { table: true }, content: '<p></p>' })
    const picker = toolbarButton(el, title).parentElement!
    expect(picker.querySelectorAll('.editor-grid-cell').length).toBe(80) // 8 rows × 10 columns
    const twoByThree = picker.querySelector<HTMLButtonElement>('[aria-label="2 × 3"]')!
    twoByThree.dispatchEvent(new MouseEvent('mouseenter'))
    expect(picker.querySelector('.editor-grid-size')!.textContent).toBe('2 × 3')
    expect(picker.querySelectorAll('.editor-grid-on').length).toBe(6)
    twoByThree.click()
    const row = '<tr><td><p></p></td><td><p></p></td><td><p></p></td></tr>'
    expect(editor.getHTML()).toBe(`<table><tbody>${row}${row}</tbody></table><p></p>`)
  })

  it('size picker keyboard: ↓ opens on 1 × 1, arrows move in two directions', () => {
    const el = document.body.appendChild(document.createElement('div'))
    createEditor(el, { features: { table: true } })
    const toggle = toolbarButton(el, title)
    const press = (k: string) => (document.activeElement ?? toggle).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
    toggle.focus()
    press('ArrowDown')
    expect(document.activeElement!.getAttribute('aria-label')).toBe('1 × 1')
    press('ArrowRight')
    press('ArrowDown')
    press('ArrowLeft')
    press('ArrowLeft') // stops at the edge
    expect(document.activeElement!.getAttribute('aria-label')).toBe('2 × 1')
    press('Escape')
    expect(document.activeElement).toBe(toggle)
    el.remove()
  })

  it('is disabled inside a code block', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { table: true, codeBlock: true }, content: '<pre><code>a</code></pre>' })
    expect(toolbarButton(el, title).disabled).toBe(true)
  })

  it('loads HTML: header cells, spans and widths; bad spans are dropped; widths go out as a <colgroup>', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { table: true } })
    editor.setContent('<table onclick="x()" class="big"><tr><th>H</th><th colspan="0">I</th></tr><tr><td rowspan="99999">a</td><td colspan="abc" style="color:red">b</td></tr></table>')
    expect(editor.getHTML()).toBe('<table class="big"><tbody><tr><th><p>H</p></th><th><p>I</p></th></tr><tr><td><p>a</p></td><td><p>b</p></td></tr></tbody></table>') // class kept (keepUnknown)
    editor.setContent('<table><tr><td colspan="2" data-colwidth="100,150">a</td></tr><tr><td>b</td><td>c</td></tr></table>')
    const html = editor.getHTML()
    expect(html).toMatch(/^<table style="width: 250px;?"><colgroup><col style="width: 100px;?"><col style="width: 150px;?"><\/colgroup><tbody>/)
    expect(html).toContain('<td colspan="2" data-colwidth="100,150"><p>a</p></td>')
    editor.setContent(html) // round trip
    expect(editor.getHTML()).toBe(html)
  })

  it('JSON: spans must be whole numbers from 1, widths numbers', () => {
    const editor = createEditor(document.createElement('div'), { features: { table: true } })
    expect(() => editor.setContent(tableDoc(cell('a', 'table_header'), cell('b', 'table_cell', { colspan: 1, rowspan: 1, colwidth: [80] })))).not.toThrow()
    expect(() => editor.setContent(tableDoc(cell('a', 'table_cell', { colspan: 0 })))).toThrow(/colspan/)
    expect(() => editor.setContent(tableDoc(cell('a', 'table_cell', { rowspan: 1.5 })))).toThrow(/rowspan/)
    expect(() => editor.setContent(tableDoc(cell('a', 'table_cell', { colwidth: ['x'] })))).toThrow(/colwidth/)
    expect(contentToHTML(tableDoc(cell('a')))).toBe('<table><tbody><tr><td><p>a</p></td></tr></tbody></table>')
  })

  it('Tab / Shift+Tab move between cells; Tab in the last cell adds a row; outside tables Tab falls through', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { table: true }, content: tableDoc(cell('a'), cell('b')) })
    // Cursor starts in the first cell. Tab → b, Shift+Tab → a, Tab → b, Tab → new row, Tab → its 2nd cell.
    for (const shift of [false, true, false, false, false]) tab(el, shift)
    expect(rows(el)).toBe(2) // Shift+Tab worked: otherwise the last Tab would have added a third row
    editor.setContent('<p>a</p>')
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    el.querySelector('.ProseMirror')!.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('resize (default): columns can be dragged; { resize: false } turns it off; bad config throws', () => {
    const on = document.createElement('div')
    createEditor(on, { features: { table: true }, content: tableDoc(cell('a')) })
    expect(on.querySelector('.ProseMirror .tableWrapper')).not.toBeNull()
    const off = document.createElement('div')
    createEditor(off, { features: { table: { resize: false } }, content: tableDoc(cell('a')) })
    expect(off.querySelector('.ProseMirror .tableWrapper')).toBeNull()
    expect(() => createEditor(document.createElement('div'), { features: { table: { resize: 'yes' as never } } })).toThrow(/table/)
  })
})

describe('table: cell colours and captions from any HTML', () => {
  const load = (html: string, table: unknown = true) => createEditor(document.createElement('div'), { features: { table } as never, content: html })
  const colors = (editor: ReturnType<typeof createEditor>) =>
    editor.getContent().doc.content![0].content!.flatMap((row) => row.content!.map((c) => c.attrs!.background))

  it('reads background-color, background, bgcolor; a cell without one takes its row\'s, then its table\'s', () => {
    const editor = load('<table bgcolor="#eeeeee"><tr style="background-color: #fde2e1"><td style="background-color: rgb(255, 243, 191)">a</td><td>b</td></tr><tr><td style="background: #dbeafe">c</td><td bgcolor="#EEEEEE">d</td><td>e</td></tr></table>')
    expect(colors(editor)).toEqual(['#fff3bf', '#fde2e1', '#dbeafe', '#eeeeee', '#eeeeee'])
  })

  it('a colour not in the palette is dropped, unless custom colours are on; a saved one always shows', () => {
    const html = '<table><tr><td style="background-color: #123456">a</td><td style="background-color: url(x)">b</td></tr></table>'
    expect(colors(load(html))).toEqual([null, null])
    expect(colors(load(html, { custom: true }))).toEqual(['#123456', null])
    expect(contentToHTML(v({ type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: [cell('a', 'table_cell', { background: '#123456' })] }] }] }))).toMatch(/background-color/)
    expect(() => load('').setContent(tableDoc(cell('a', 'table_cell', { background: '#123456' })))).toThrow(/colour/)
  })

  it('captions: <caption> or a <figure> with a <figcaption> around the table; one line of text', () => {
    const caption = (html: string) => load(html).getContent().doc.content![0].attrs!.caption
    expect(caption('<table><caption>Our <b>prices</b></caption><tr><td>a</td></tr></table>')).toBe('Our prices')
    expect(caption('<figure><table><tr><td>a</td></tr></table><figcaption>Prices</figcaption></figure>')).toBe('Prices')
    expect(load('<figure><table><tr><td>a</td></tr></table><figcaption>Prices</figcaption></figure>').getText()).not.toMatch(/Prices/)
    expect(() => load('').setContent(v({ type: 'doc', content: [{ type: 'table', attrs: { caption: 'a\nb' }, content: [{ type: 'table_row', content: [cell('a')] }] }] }))).toThrow(/caption/)
  })

  it('bad config throws', () => {
    expect(() => load('', { colors: [{ label: 'X', color: 'red' }] })).toThrow()
    expect(() => load('', { custom: 'yes' })).toThrow()
  })
})

describe('table tools (under the table)', () => {
  const setup = (content: Content | string) => {
    const el = document.body.appendChild(document.createElement('div'))
    const editor = createEditor(el, { features: { table: true }, content })
    const bar = () => el.querySelector<HTMLElement>('.editor-bubble')!
    const option = (menu: string, label: string) => {
      const dropdown = [...bar().querySelectorAll('.editor-dropdown')].find((d) => d.firstElementChild!.getAttribute('aria-label') === menu)!
      return [...dropdown.querySelectorAll<HTMLButtonElement>('.editor-option')].find((o) => (o.getAttribute('aria-label') ?? o.textContent) === label)!
    }
    el.querySelector<HTMLElement>('.ProseMirror')!.focus()
    return { el, editor, bar, option, done: () => (editor.destroy(), el.remove()) }
  }

  it('shows while the cursor is in a table: Column, Row, Merge cells + Merge and split ▾, Delete table', () => {
    const { bar, done } = setup(tableDoc(cell('a'), cell('b')))
    expect(bar().hidden).toBe(false)
    expect(bar().getAttribute('role')).toBe('toolbar')
    expect(bar().getAttribute('aria-label')).toBe('Table')
    expect([...bar().querySelectorAll('.editor-button, .editor-dropdown-toggle')].map((b) => b.getAttribute('aria-label'))).toEqual(['Column', 'Row', 'Merge cells', 'Merge and split', 'Cell color', 'Table caption', 'Delete table'])
    done()
  })

  it('is hidden outside tables', () => {
    const { bar, done } = setup('<p>a</p>')
    expect(bar().hidden).toBe(true)
    done()
  })

  it('rows and columns: insert, delete, header row (checked when on)', () => {
    const { el, editor, option, done } = setup(tableDoc(cell('a'), cell('b')))
    option('Row', 'Insert row below').click()
    expect(rows(el)).toBe(2)
    option('Column', 'Insert column right').click()
    expect(el.querySelectorAll('.ProseMirror tr:first-child td').length).toBe(3)
    option('Row', 'Header row').click()
    expect(editor.getHTML()).toMatch(/^<table><tbody><tr><th><p>a<\/p><\/th><th><p><\/p><\/th><th><p>b<\/p><\/th><\/tr>/)
    expect(option('Row', 'Header row').getAttribute('aria-checked')).toBe('true')
    option('Row', 'Delete row').click()
    expect(rows(el)).toBe(1)
    done()
  })

  it('menus are split into groups by divider lines', () => {
    const { bar, done } = setup(tableDoc(cell('a')))
    const menu = bar().querySelector('[aria-label="Row"]')!.parentElement!.querySelector('[role="menu"]')!
    expect([...menu.children].map((c) => (c.getAttribute('role') === 'separator' ? '|' : c.textContent))).toEqual(['Header row', '|', 'Insert row above', 'Insert row below', '|', 'Delete row'])
    done()
  })

  it('merge with a neighbour: only where one exists and lines up; one cell joins the content', () => {
    const grid = v({ type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: [cell('a'), cell('b')] }, { type: 'table_row', content: [cell('c'), cell('d')] }] }] })
    const { editor, bar, option, done } = setup(grid) // cursor in "a" (top left)
    expect(bar().querySelector<HTMLButtonElement>('[aria-label="Merge cells"]')!.disabled).toBe(true) // needs a selection of cells
    expect(option('Merge and split', 'Merge cell up').disabled).toBe(true)
    expect(option('Merge and split', 'Merge cell left').disabled).toBe(true)
    option('Merge and split', 'Merge cell right').click()
    expect(editor.getHTML()).toBe('<table><tbody><tr><td colspan="2"><p>a</p><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>')
    // The wide cell and "c" below it don't line up: Merge cell down is off.
    expect(option('Merge and split', 'Merge cell down').disabled).toBe(true)
    done()
  })

  it('split vertically / horizontally: a single cell gets a new column / row; its neighbours span it', () => {
    const grid = v({ type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: [cell('a'), cell('b')] }, { type: 'table_row', content: [cell('c'), cell('d')] }] }] })
    const { editor, option, done } = setup(grid)
    option('Merge and split', 'Split cell vertically').click()
    expect(editor.getHTML()).toBe('<table><tbody><tr><td><p>a</p></td><td><p></p></td><td><p>b</p></td></tr><tr><td colspan="2"><p>c</p></td><td><p>d</p></td></tr></tbody></table>')
    editor.setContent(grid)
    option('Merge and split', 'Split cell horizontally').click()
    expect(editor.getHTML()).toBe('<table><tbody><tr><td><p>a</p></td><td rowspan="2"><p>b</p></td></tr><tr><td><p></p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>')
    done()
  })

  it('split a merged cell: it is divided in two (widths too); Delete table removes the table', () => {
    const merged = v({ type: 'doc', content: [{ type: 'table', content: [
      { type: 'table_row', content: [cell('a', 'table_cell', { colspan: 2, rowspan: 2, colwidth: [100, 60] }), cell('b')] },
      { type: 'table_row', content: [cell('c')] },
    ] }, { type: 'paragraph' }] })
    const { editor, bar, option, done } = setup(merged)
    option('Merge and split', 'Split cell vertically').click()
    expect(editor.getHTML()).toContain('<tr><td rowspan="2" data-colwidth="100"><p>a</p></td><td rowspan="2" data-colwidth="60"><p></p></td><td><p>b</p></td></tr>')
    option('Merge and split', 'Split cell horizontally').click()
    expect(editor.getHTML()).toContain('<tr><td data-colwidth="100"><p>a</p></td><td rowspan="2" data-colwidth="60"><p></p></td><td><p>b</p></td></tr><tr><td data-colwidth="100"><p></p></td><td><p>c</p></td></tr>')
    bar().querySelector<HTMLButtonElement>('[aria-label="Delete table"]')!.click()
    expect(editor.getHTML()).toBe('<p></p>')
    expect(bar().hidden).toBe(true)
    done()
  })

  it('Cell color: palette tints, No color; checked shows the current one; one cell at a time', () => {
    const { editor, bar, option, done } = setup(tableDoc(cell('a'), cell('b')))
    expect(option('Cell color', 'No color').getAttribute('aria-checked')).toBe('true')
    option('Cell color', 'Yellow').click()
    expect(editor.getContent().doc.content![0].content![0].content!.map((c) => c.attrs!.background)).toEqual(['#fff3bf', null])
    expect(editor.getHTML()).toMatch(/<td style="background-color: (#fff3bf|rgb\(255, 243, 191\));?"><p>a<\/p><\/td><td><p>b<\/p><\/td>/)
    expect(option('Cell color', 'Yellow').getAttribute('aria-checked')).toBe('true')
    option('Cell color', 'No color').click()
    expect(editor.getHTML()).not.toMatch(/background/)
    expect(bar().querySelector('.editor-color-input')).toBeNull() // custom colours are opt-in
    done()
  })

  it('Table caption: a text field; under the table in the editor, a real <caption> in HTML; empty removes it', () => {
    const { el, editor, bar, done } = setup(tableDoc(cell('a')))
    const toggle = [...bar().querySelectorAll('.editor-dropdown-toggle')].find((b) => b.getAttribute('aria-label') === 'Table caption')!
    const input = toggle.parentElement!.querySelector<HTMLInputElement>('input')!
    input.value = '  Prices \t 2026 '
    input.dispatchEvent(new Event('change'))
    expect(editor.getContent().doc.content![0].attrs!.caption).toBe('Prices 2026')
    expect(editor.getHTML()).toMatch(/^<table><caption>Prices 2026<\/caption><tbody>/)
    expect(el.querySelector('.editor-table-caption')!.textContent).toBe('Prices 2026')
    input.value = ''
    input.dispatchEvent(new Event('change'))
    expect(editor.getHTML()).not.toMatch(/caption/)
    expect(el.querySelector('.editor-table-caption')).toBeNull()
    done()
  })

  it('Alt+F10 moves focus into it; Escape hides it and returns to the text', () => {
    const { el, bar, done } = setup(tableDoc(cell('a')))
    key(el, { key: 'F10', altKey: true })
    expect(document.activeElement!.getAttribute('aria-label')).toBe('Column')
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(bar().hidden).toBe(true)
    expect(document.activeElement).toBe(el.querySelector('.ProseMirror'))
    done()
  })
})
