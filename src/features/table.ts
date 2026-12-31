import type { DOMOutputSpec, Node, NodeSpec, TagParseRule } from 'prosemirror-model'
import { Plugin, Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import {
  CellSelection,
  TableMap,
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  columnIsHeader,
  columnResizing,
  deleteColumn,
  deleteRow,
  deleteTable,
  findTable,
  goToNextCell,
  isInTable,
  mergeCells,
  nextCell,
  rowIsHeader,
  selectedRect,
  selectionCell,
  setCellAttr,
  tableEditing,
  tableNodes,
  tableNodeTypes,
  toggleHeader,
} from 'prosemirror-tables'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { canInsertBlock, insertBlockNode, toHex } from '../engine/helpers.js'
import { contextToolbar } from '../engine/toolbar.js'
import * as icons from '../icons.js'
import type { DropdownOption, Feature } from '../registry/feature.js'
import type { ColorOption } from './colors.js'

export interface TableSettings {
  /** Drag column borders to change widths (saved as `colwidth` on cells). */
  resize: boolean
  /** Cell colours in the table toolbar (light tints, so text stays readable). */
  colors: ColorOption[]
  /** Any cell colour: a "Custom…" picker, and any colour in loaded HTML kept (else only the listed ones). */
  custom: boolean
}

/** Light cell colours: text stays readable on them in both themes (CSS keeps text dark on a coloured cell). */
export const DEFAULT_CELL_COLORS: ColorOption[] = [
  { label: 'Grey', color: '#eeeeee' },
  { label: 'Red', color: '#fde2e1' },
  { label: 'Orange', color: '#fdebd3' },
  { label: 'Yellow', color: '#fff3bf' },
  { label: 'Green', color: '#dcf5e3' },
  { label: 'Blue', color: '#dbeafe' },
  { label: 'Purple', color: '#ede4fb' },
  { label: 'Pink', color: '#fbe3ef' },
]
const MAX_CAPTION = 500

const MAX_SPAN = 1000 // rows/columns one cell may span
const MAX_WIDTH = 10000 // px

const isSpan = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_SPAN
const isWidths = (v: unknown) => Array.isArray(v) && v.every((n) => Number.isInteger(n) && n >= 0 && n <= MAX_WIDTH)

/** Table cells: prosemirror-tables' specs, with stricter checks on spans, widths and colours (from JSON and from HTML). */
function safeCell(spec: NodeSpec, allowed: (hex: string | null) => string | null): NodeSpec {
  const rule = spec.parseDOM![0] as TagParseRule
  const read = rule.getAttrs as (dom: HTMLElement) => Record<string, unknown>
  return {
    ...spec,
    attrs: {
      ...spec.attrs,
      colspan: { default: 1, validate: (v) => { if (!isSpan(v)) throw new RangeError(`Bad table colspan: ${v}`) } },
      rowspan: { default: 1, validate: (v) => { if (!isSpan(v)) throw new RangeError(`Bad table rowspan: ${v}`) } },
      colwidth: { default: null, validate: (v) => { if (v !== null && !isWidths(v)) throw new RangeError('Bad table colwidth') } },
      background: { default: null, validate: (v) => { if (v !== null && (typeof v !== 'string' || allowed(v) !== v)) throw new RangeError(`Cell colour not allowed: ${v}`) } },
    },
    parseDOM: [
      {
        ...rule,
        getAttrs: (dom: HTMLElement) => {
          const attrs = read(dom)
          const colspan = isSpan(attrs.colspan) ? attrs.colspan : 1
          const rowspan = isSpan(attrs.rowspan) ? attrs.rowspan : 1
          const colwidth = isWidths(attrs.colwidth) && (attrs.colwidth as number[]).length === colspan ? attrs.colwidth : null
          return { ...attrs, colspan, rowspan, colwidth, background: allowed(attrs.background as string | null) }
        },
      },
    ],
  }
}

/**
 * A cell's colour from HTML: its own, else its row's or table's (a colour on a row or table fills its cells), from
 * `background-color` / `background` or the old `bgcolor` attribute: what editors, word processors and web pages write.
 */
function cellColor(dom: HTMLElement): string | null {
  for (const el of [dom, dom.closest('tr'), dom.closest('table')] as (HTMLElement | null)[]) {
    const value = el?.style.backgroundColor || el?.getAttribute('bgcolor')
    if (value) return toHex(value)
  }
  return null
}

const cleanCaption = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION)

/** A caption next to a table in a <figure> (HTML5, some editors) → the table's own <caption>, which the table reads. */
function figureCaptions(root: ParentNode) {
  for (const figure of root.querySelectorAll('figure')) {
    const table = figure.querySelector(':scope > table')
    const caption = figure.querySelector(':scope > figcaption')
    if (!table || !caption) continue
    if (!table.querySelector(':scope > caption')) table.prepend(Object.assign(figure.ownerDocument.createElement('caption'), { textContent: caption.textContent }))
    caption.remove()
  }
}

/** The table's caption (a plain-text title, under the table): '' removes it. */
const setCaption =
  (text: string): Command =>
  (state, dispatch) => {
    const found = findTable(state.selection.$from)
    if (!found) return false
    dispatch?.(state.tr.setNodeMarkup(found.pos, null, { ...found.node.attrs, caption: cleanCaption(text) }))
    return true
  }

/** The colour of the cell with the cursor (null: none). */
const cellColorAt = (state: EditorState): string | null => (isInTable(state) ? (selectionCell(state).nodeAfter?.attrs.background ?? null) : null)

/**
 * The caption in the editor: drawn under the table as a widget (the table's DOM may be prosemirror-tables' own view,
 * without it); changed from the table toolbar. Saved HTML has a real <caption>.
 */
const captions = new Plugin({
  props: {
    decorations(state) {
      const widgets: Decoration[] = []
      state.doc.descendants((node, pos) => {
        if (node.type.name !== 'table') return true
        if (node.attrs.caption) {
          widgets.push(
            Decoration.widget(pos + node.nodeSize, (view) => Object.assign(view.dom.ownerDocument.createElement('div'), { className: 'editor-table-caption', textContent: node.attrs.caption, contentEditable: 'false' }), { side: -1, key: `caption:${node.attrs.caption}` }),
          )
        }
        return false
      })
      return DecorationSet.create(state.doc, widgets)
    },
  },
})

/** Column widths from the first row (null = no width set). */
function columnWidths(table: Node): (number | null)[] {
  const widths: (number | null)[] = []
  table.firstChild?.forEach((cell) => {
    for (let i = 0; i < cell.attrs.colspan; i++) widths.push(cell.attrs.colwidth?.[i] || null)
  })
  return widths
}

/** Inserts an empty rows × cols table at the cursor and puts the cursor in its first cell. Not inside code. */
export const insertTable =
  (rows: number, cols: number): Command =>
  (state, dispatch) => {
    const types = tableNodeTypes(state.schema)
    if (!canInsertBlock(state, types.table)) return false
    if (dispatch) {
      const row = () => types.row.create(null, Array.from({ length: cols }, () => types.cell.createAndFill()!))
      const { tr, pos } = insertBlockNode(state, types.table.create(null, Array.from({ length: rows }, row)))!
      dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))).scrollIntoView())
    }
    return true
  }

/** Tab: the next cell; in the last cell, adds a row and goes to its first cell. */
const nextCellOrNewRow: Command = (state, dispatch) => {
  if (goToNextCell(1)(state, dispatch)) return true
  if (!isInTable(state)) return false
  if (dispatch) {
    addRowAfter(state, (tr) => {
      const table = findTable(tr.doc.resolve(tr.mapping.map(state.selection.from)))!
      const lastRow = table.pos + table.node.nodeSize - 1 - table.node.lastChild!.nodeSize
      dispatch(tr.setSelection(Selection.near(tr.doc.resolve(lastRow + 1))).scrollIntoView())
    })
  }
  return true
}

/** The cell with the cursor, when there is one cell (not a selection of several). */
function singleCell(state: EditorState) {
  if (!isInTable(state)) return null
  const { selection } = state
  if (selection instanceof CellSelection && selection.$anchorCell.pos !== selection.$headCell.pos) return null
  const $cell = selectionCell(state)
  const table = $cell.node(-1)
  const start = $cell.start(-1)
  const map = TableMap.get(table)
  return { $cell, cell: $cell.nodeAfter!, table, start, map, rect: map.findCell($cell.pos - start) }
}

/** Merge the cell with the cursor with its neighbour (up / right / down / left), when the two line up exactly. */
const mergeWith =
  (axis: 'horiz' | 'vert', dir: 1 | -1): Command =>
  (state, dispatch) => {
    const here = singleCell(state)
    const $next = here && nextCell(here.$cell, axis, dir)
    if (!here || !$next) return false
    const other = here.map.findCell($next.pos - here.start)
    const { rect } = here
    if (axis === 'horiz' ? other.top !== rect.top || other.bottom !== rect.bottom : other.left !== rect.left || other.right !== rect.right) return false
    // Select both cells and use prosemirror-tables' merge (it joins their content).
    const both = state.apply(state.tr.setSelection(new CellSelection(here.$cell, $next)))
    return mergeCells(both, dispatch)
  }

/** Splits a list of column widths at index i into two halves (null stays null). */
const halve = (widths: number[] | null, i: number) => (widths ? [...widths.slice(0, i), Math.ceil(widths[i] / 2), Math.floor(widths[i] / 2), ...widths.slice(i + 1)] : null)

/**
 * Split the cell with the cursor in two: side by side ('columns') or one above the other ('rows'). A merged cell is
 * divided; a single cell gets a new column / row, and the cells next to it grow to span it, so nothing else moves.
 */
const splitInto =
  (axis: 'columns' | 'rows'): Command =>
  (state, dispatch) => {
    const here = singleCell(state)
    if (!here) return false
    if (dispatch) {
      const { $cell, cell, table, start, map, rect } = here
      const { colspan, rowspan, colwidth } = cell.attrs
      const tr = state.tr
      const after = $cell.pos + cell.nodeSize
      const make = (attrs: Record<string, unknown>) => cell.type.createAndFill({ ...cell.attrs, ...attrs })!
      if (axis === 'columns' && colspan > 1) {
        const k = Math.ceil(colspan / 2)
        tr.setNodeMarkup($cell.pos, null, { ...cell.attrs, colspan: k, colwidth: colwidth?.slice(0, k) ?? null })
        tr.insert(after, make({ colspan: colspan - k, colwidth: colwidth?.slice(k) ?? null }))
      } else if (axis === 'columns') {
        // A new column right after this cell: the other cells in its column span it.
        for (const pos of map.cellsInRect({ left: rect.left, right: rect.right, top: 0, bottom: map.height })) {
          if (start + pos === $cell.pos) continue
          const other = table.nodeAt(pos)!
          const i = rect.left - map.findCell(pos).left
          tr.setNodeMarkup(start + pos, null, { ...other.attrs, colspan: other.attrs.colspan + 1, colwidth: halve(other.attrs.colwidth, i) })
        }
        const widths = halve(colwidth, 0)
        tr.setNodeMarkup($cell.pos, null, { ...cell.attrs, colwidth: widths && [widths[0]] })
        tr.insert(after, make({ colwidth: widths && [widths[1]] }))
      } else if (rowspan > 1) {
        const k = Math.ceil(rowspan / 2)
        tr.setNodeMarkup($cell.pos, null, { ...cell.attrs, rowspan: k })
        tr.insert(start + map.positionAt(rect.top + k, rect.left, table), make({ rowspan: rowspan - k }))
      } else {
        // A new row right after this cell's row: the other cells in its row span it.
        for (const pos of map.cellsInRect({ left: 0, right: map.width, top: rect.top, bottom: rect.top + 1 })) {
          if (start + pos === $cell.pos) continue
          const other = table.nodeAt(pos)!
          tr.setNodeMarkup(start + pos, null, { ...other.attrs, rowspan: other.attrs.rowspan + 1 })
        }
        let rowEnd = start
        for (let i = 0; i <= rect.top; i++) rowEnd += table.child(i).nodeSize
        tr.insert(rowEnd, tableNodeTypes(state.schema).row.create(null, make({})))
      }
      dispatch(tr.scrollIntoView())
    }
    return true
  }

const headerOn = (type: 'row' | 'column') => (state: EditorState) => {
  if (!isInTable(state)) return false
  const { map, table } = selectedRect(state)
  return type === 'row' ? rowIsHeader(map, table, 0) : columnIsHeader(map, table, 0)
}

const action = (label: string, run: Command, divider = false): DropdownOption => ({ label, run, active: () => false, divider })

/**
 * Tables (prosemirror-tables): an Insert table size picker in the toolbar, and table tools under the table while the
 * cursor is in it (rows, columns, header row/column, merge with a neighbour or the selected cells, split, delete). Tab / Shift+Tab move between cells; Tab in
 * the last cell adds a row. Column borders can be dragged to resize. Opt-in. Settings: `{ resize: false }`.
 */
export const table: Feature<TableSettings> = {
  name: 'table',
  defaultOn: false,
  settings: (value) => {
    const o = (value === true ? {} : value) as Record<string, unknown>
    const message = "table must be true, false or { resize?: boolean, colors?: [{ label, color: '#rrggbb' }], custom?: boolean }"
    if (!o || typeof o !== 'object' || Object.keys(o).some((k) => !['resize', 'colors', 'custom'].includes(k))) throw new RangeError(message)
    const { resize = true, colors = DEFAULT_CELL_COLORS, custom = false } = o as Partial<TableSettings>
    const ok =
      typeof resize === 'boolean' && typeof custom === 'boolean' && Array.isArray(colors) &&
      colors.every((c) => typeof c?.label === 'string' && typeof c?.color === 'string' && toHex(c.color) === c.color.toLowerCase())
    if (!ok) throw new RangeError(message)
    return { resize, colors: colors.map((c) => ({ label: c.label, color: c.color.toLowerCase() })), custom }
  },
  readAll: { resize: true, colors: DEFAULT_CELL_COLORS, custom: true },
  nodes: ({ colors, custom }) => {
    const allowed = (hex: string | null) => (hex && (custom || colors.some((c) => c.color === hex)) ? hex : null)
    const nodes = tableNodes({
      tableGroup: 'block',
      cellContent: 'block+',
      cellAttributes: {
        background: {
          default: null,
          getFromDOM: (dom) => cellColor(dom),
          setDOMAttr: (value, attrs) => {
            if (value) attrs.style = `${attrs.style ?? ''}background-color: ${value};`
          },
        },
      },
    })
    return {
      table: {
        ...nodes.table,
        attrs: { ...nodes.table.attrs, caption: { default: '', validate: (v) => { if (typeof v !== 'string' || v !== cleanCaption(v)) throw new RangeError('Table caption must be one line of text (at most 500 characters)') } } },
        parseDOM: [
          { tag: 'table', getAttrs: (dom) => ({ caption: cleanCaption(dom.querySelector(':scope > caption')?.textContent ?? '') }) },
          { tag: 'caption', ignore: true }, // read by the table above, not as text inside it
        ],
        // Column widths as a <colgroup>, so the table looks the same outside the editor.
        toDOM(node) {
          const caption: DOMOutputSpec[] = node.attrs.caption ? [['caption', node.attrs.caption]] : []
          const widths = columnWidths(node)
          if (!widths.some(Boolean)) return ['table', ...caption, ['tbody', 0]]
          const total = widths.every(Boolean) ? { style: `width: ${widths.reduce((a, b) => a! + b!, 0)}px` } : {}
          return ['table', total, ...caption, ['colgroup', ...widths.map((w) => ['col', w ? { style: `width: ${w}px` } : {}])], ['tbody', 0]]
        },
      },
      table_row: nodes.table_row,
      table_cell: safeCell(nodes.table_cell, allowed),
      table_header: safeCell(nodes.table_header, allowed),
    }
  },
  readHTML: () => figureCaptions,
  keys: () => ({
    Tab: nextCellOrNewRow,
    'Shift-Tab': goToNextCell(-1),
  }),
  plugins: (_schema, settings) => [...(settings.resize ? [columnResizing()] : []), tableEditing(), captions, floatingToolbar(settings)],
  toolbar: () => ({
    insertTable: { type: 'dropdown', title: 'Insert table', icon: icons.table, options: [], grid: { rows: 8, cols: 10, run: insertTable } },
  }),
}

/** The floating toolbar above the table while the cursor is in it (engine/toolbar.ts draws it). */
const floatingToolbar = ({ colors, custom }: TableSettings) =>
  contextToolbar({
    label: 'Table',
    range: (state) => {
      const found = findTable(state.selection.$from)
      return found && { from: found.pos, to: found.pos + found.node.nodeSize }
    },
    controls: [
      {
        type: 'dropdown',
        title: 'Column',
        icon: icons.tableColumn,
        options: [
          { label: 'Header column', run: toggleHeader('column'), active: headerOn('column') },
          action('Insert column left', addColumnBefore, true),
          action('Insert column right', addColumnAfter),
          action('Delete column', deleteColumn, true),
        ],
      },
      {
        type: 'dropdown',
        title: 'Row',
        icon: icons.tableRow,
        options: [
          { label: 'Header row', run: toggleHeader('row'), active: headerOn('row') },
          action('Insert row above', addRowBefore, true),
          action('Insert row below', addRowAfter),
          action('Delete row', deleteRow, true),
        ],
      },
      // Merge the selected cells (the button), or one cell with a neighbour / split it (the ▾).
      { type: 'button', title: 'Merge cells', icon: icons.tableMerge, run: mergeCells },
      {
        type: 'dropdown',
        title: 'Merge and split',
        split: true,
        options: [
          action('Merge cell up', mergeWith('vert', -1)),
          action('Merge cell right', mergeWith('horiz', 1)),
          action('Merge cell down', mergeWith('vert', 1)),
          action('Merge cell left', mergeWith('horiz', -1)),
          action('Split cell vertically', splitInto('columns'), true),
          action('Split cell horizontally', splitInto('rows')),
        ],
      },
      {
        type: 'dropdown',
        title: 'Cell color',
        icon: icons.cellColor,
        indicator: cellColorAt,
        options: [
          { label: 'No color', className: 'editor-option-none', run: setCellAttr('background', null), active: (s) => cellColorAt(s) === null },
          ...colors.map(({ label, color }) => ({ label, color, run: setCellAttr('background', color), active: (s: EditorState) => cellColorAt(s) === color })),
        ],
        custom: custom ? (color: string) => setCellAttr('background', toHex(color) ?? '#ffffff') : undefined,
      },
      {
        type: 'dropdown',
        title: 'Table caption',
        icon: icons.caption,
        options: [],
        fields: [{ type: 'text', label: 'Caption', placeholder: 'A title for the table', value: (s) => findTable(s.selection.$from)?.node.attrs.caption ?? null, run: setCaption }],
      },
      { type: 'button', title: 'Delete table', icon: icons.remove, run: deleteTable },
    ],
  })
