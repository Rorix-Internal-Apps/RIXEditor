import type { Node } from 'prosemirror-model'
import { NodeSelection, Plugin, Selection, type Command, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { contextToolbar } from '../engine/toolbar.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** The layouts: each column's share of the width. */
const LAYOUTS = [
  { sizes: [1, 1], label: '2 columns', icon: icons.columns },
  { sizes: [1, 1, 1], label: '3 columns', icon: icons.columns3 },
  { sizes: [1, 2], label: '2 columns, narrow + wide', icon: icons.columnsNarrowWide },
  { sizes: [2, 1], label: '2 columns, wide + narrow', icon: icons.columnsWideNarrow },
]

/** The columns block the cursor is in (or that is selected), with its position. */
function findColumns(state: EditorState): { node: Node; pos: number } | null {
  const { selection } = state
  if (selection instanceof NodeSelection && selection.node.type.name === 'columns') return { node: selection.node, pos: selection.from }
  const { $from } = selection
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type.name === 'columns') return { node: $from.node(depth), pos: $from.before(depth) }
  return null
}

const sizesOf = (columns: Node) => columns.content.content.map((column) => column.attrs.size as number)
const isEmpty = (column: Node) => column.childCount === 1 && column.firstChild!.isTextblock && !column.firstChild!.content.size

/** Puts the top-level block at the cursor into the first column of a new columns block; the others start empty. */
const insertColumns =
  (sizes: number[]): Command =>
  (state, dispatch) => {
    const { columns, column, paragraph } = state.schema.nodes
    const { selection } = state
    const { $from } = selection
    const block = state.doc.maybeChild($from.index(0))
    if (!block || !column.contentMatch.matchType(block.type)) return false
    if (dispatch) {
      const pos = $from.depth ? $from.before(1) : selection.from
      const parts = sizes.map((size, i) => column.create({ size }, i === 0 ? block : paragraph.create()))
      const tr = state.tr.replaceWith(pos, pos + block.nodeSize, columns.create(null, parts))
      tr.setSelection(Selection.near(tr.doc.resolve(selection.from + 2))) // where it was, now in the first column
      dispatch(tr.scrollIntoView())
    }
    return true
  }

/** Changes the layout: 2 ↔ 3 columns adds an empty column, or moves the last one's content into the one before. */
const setLayout =
  (sizes: number[]): Command =>
  (state, dispatch) => {
    const found = findColumns(state)
    if (!found) return false
    if (dispatch) {
      const { column, paragraph } = state.schema.nodes
      const { node, pos } = found
      const tr = state.tr
      const end = pos + node.nodeSize - 1 // inside, after the last column
      if (sizes.length > node.childCount) tr.insert(end, column.create(null, paragraph.create()))
      else if (sizes.length < node.childCount) {
        const last = node.lastChild!
        const at = end - last.nodeSize
        tr.delete(at, end)
        if (!isEmpty(last)) tr.insert(at - 1, last.content) // at the end of the column before it
      }
      tr.doc.nodeAt(pos)!.forEach((_, offset, i) => tr.setNodeMarkup(pos + 1 + offset, undefined, { size: sizes[i] }))
      dispatch(tr)
    }
    return true
  }

/** Removes the columns and keeps their content, one column after the other (empty columns are dropped). */
const removeColumns: Command = (state, dispatch) => {
  const found = findColumns(state)
  if (!found) return false
  if (dispatch) {
    const { node, pos } = found
    const from = state.selection.from
    const blocks: Node[] = []
    let cursor = pos + 1 // where the cursor goes: the same place in the content
    node.forEach((column, offset) => {
      const start = pos + 1 + offset + 1 // the column's content
      if (from >= start && from <= start + column.content.size) cursor = pos + blocks.reduce((sum, b) => sum + b.nodeSize, 0) + (from - start)
      if (!isEmpty(column)) column.forEach((block) => blocks.push(block))
    })
    if (!blocks.length) blocks.push(state.schema.nodes.paragraph.create())
    const tr = state.tr.replaceWith(pos, pos + node.nodeSize, blocks)
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(cursor, tr.doc.content.size))))
    dispatch(tr.scrollIntoView())
  }
  return true
}

/** Deletes the columns and everything in them (an empty line is left when they were the only block). */
const deleteColumns: Command = (state, dispatch) => {
  const found = findColumns(state)
  if (!found) return false
  if (dispatch) {
    const { node, pos } = found
    const tr = state.tr.replaceWith(pos, pos + node.nodeSize, state.doc.childCount === 1 ? [state.schema.nodes.paragraph.create()] : [])
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size))))
    dispatch(tr.scrollIntoView())
  }
  return true
}

/** Inserts columns, or (inside columns) changes their layout. */
const layout =
  (sizes: number[]): Command =>
  (state, dispatch) =>
    (findColumns(state) ? setLayout(sizes) : insertColumns(sizes))(state, dispatch)

const options = () =>
  LAYOUTS.map(({ sizes, label, icon }) => ({
    label,
    icon,
    run: layout(sizes),
    active: (state: EditorState) => {
      const found = findColumns(state)
      return !!found && sizesOf(found.node).join(':') === sizes.join(':')
    },
  }))

/**
 * Layout columns: 2 or 3 side by side (equal, narrow + wide, wide + narrow), each holding any blocks. The Columns
 * menu inserts them (the block at the cursor goes into the first column) or changes the layout; a small toolbar above
 * them changes the layout or removes them (keeping the content). On narrow screens they stack (each column is at
 * least 200 px), also in the saved HTML. Columns are top-level only: never inside columns, tables, lists or quotes.
 * Opt-in.
 */
function emptyColumns(state: EditorState) {
  const marks: Decoration[] = []
  state.doc.forEach((node, pos) => {
    if (node.type.name !== 'columns') return
    node.forEach((column, offset) => {
      const line = column.firstChild!
      if (column.childCount === 1 && line.isTextblock && line.content.size === 0) {
        const at = pos + 1 + offset + 1
        marks.push(Decoration.node(at, at + line.nodeSize, { class: 'editor-placeholder editor-column-empty', 'data-placeholder': 'Type or drop here' }))
      }
    })
  })
  return marks.length ? DecorationSet.create(state.doc, marks) : null
}

/** Layout columns: 2 or 3 side by side (equal, narrow + wide, wide + narrow), any content in each; they stack on narrow screens. Opt-in. */
export const columns: Feature = {
  name: 'columns',
  defaultOn: false,
  nodes: () => ({
    columns: {
      group: 'top',
      content: 'column{2,3}',
      isolating: true,
      parseDOM: [{ tag: 'div[data-columns]' }],
      // <div data-columns="1:2" style="display: flex…">: works without our CSS; wraps when a column would be under 200 px.
      toDOM: (node) => ['div', { 'data-columns': sizesOf(node).join(':'), style: 'display: flex; flex-wrap: wrap; gap: 16px' }, 0],
    },
    column: {
      content: 'block+',
      isolating: true,
      attrs: { size: { default: 1, validate: (v) => { if (v !== 1 && v !== 2) throw new RangeError('Column size must be 1 or 2') } } },
      parseDOM: [{ tag: 'div[data-column]', getAttrs: (dom) => ({ size: (dom as HTMLElement).getAttribute('data-size') === '2' ? 2 : 1 }) }],
      toDOM: (node) => ['div', { 'data-column': '', ...(node.attrs.size === 2 && { 'data-size': '2' }), style: `flex: ${node.attrs.size} 1 0; min-width: min(200px, 100%)` }, 0],
    },
  }),
  // An empty column (one empty line) shows a light "Type or drop here" while editing: a decoration, never saved.
  plugins: () => [
    new Plugin({
      props: {
        decorations: emptyColumns,
        // A click in the gap between the columns selects the whole block (its toolbar shows; Backspace deletes it).
        handleClick: (view, _pos, event) => {
          const target = event.target as HTMLElement
          if (!view.editable || !target.hasAttribute?.('data-columns')) return false
          const at = view.posAtDOM(target, 0) - 1
          if (view.state.doc.nodeAt(at)?.type.name !== 'columns') return false
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)))
          return true
        },
      },
    }),
    floatingToolbar(),
  ],
  toolbar: () => ({
    columns: { type: 'dropdown', title: 'Columns', icon: icons.columns, options: options() },
  }),
}

/** The floating toolbar above the columns block while the cursor is in it (engine/toolbar.ts draws it). */
const floatingToolbar = () =>
  contextToolbar({
    label: 'Columns',
    range: (state) => {
      const found = findColumns(state)
      return found && { from: found.pos, to: found.pos + found.node.nodeSize }
    },
    controls: [
      { type: 'dropdown', title: 'Layout', icon: icons.columns, options: options() },
      { type: 'button', title: 'Remove columns (keep the content)', icon: icons.removeColumns, run: removeColumns },
      { type: 'button', title: 'Delete columns', icon: icons.remove, run: deleteColumns },
    ],
  })
