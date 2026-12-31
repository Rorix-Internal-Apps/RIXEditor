import type { Node, NodeType } from 'prosemirror-model'
import { Plugin, type Command } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import { findList, toggleList } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Ctrl/Cmd+Enter: tick / untick the checklist item the cursor is in. */
const toggleChecked =
  (item: NodeType): Command =>
  (state, dispatch) => {
    const { $from } = state.selection
    if ($from.depth < 2 || $from.node(-1).type !== item || $from.parent !== $from.node(-1).firstChild) return false
    if (dispatch) dispatch(state.tr.setNodeAttribute($from.before(-1), 'checked', !$from.node(-1).attrs.checked))
    return true
  }

/**
 * Enter: a new item, unticked. At the start of a line the new (empty) item goes above, so that one is unticked
 * and the text keeps its tick. On an empty item: leave the list (as in other lists).
 */
export const splitItem =
  (item: NodeType): Command =>
  (state, dispatch) => {
    const { $from } = state.selection
    if ($from.parentOffset > 0 || !$from.parent.content.size || $from.node(-1).type !== item) return splitListItem(item, { checked: false })(state, dispatch)
    const pos = $from.before(-1)
    return splitListItem(item)(state, dispatch && ((tr) => dispatch(tr.setNodeAttribute(pos, 'checked', false))))
  }

/** In the editor, the checkbox is a real, clickable one; clicking it changes the document (one Undo step). */
function checklistItemView(node: Node, view: EditorView, getPos: () => number | undefined) {
  const doc = view.dom.ownerDocument
  const dom = doc.createElement('li')
  const box = doc.createElement('input')
  box.type = 'checkbox'
  box.setAttribute('contenteditable', 'false')
  box.tabIndex = -1 // keyboard: Ctrl/Cmd+Enter in the item
  box.title = 'Done (Ctrl/Cmd+Enter)'
  box.setAttribute('aria-label', 'Done')
  const content = doc.createElement('div')
  dom.append(box, content)
  const show = (n: Node) => {
    box.checked = n.attrs.checked
    dom.dataset.checked = String(n.attrs.checked)
  }
  show(node)
  box.addEventListener('change', () => {
    const pos = getPos()
    if (pos === undefined) return
    if (!view.editable) return show(view.state.doc.nodeAt(pos)!) // read-only: the tick stays as saved
    view.dispatch(view.state.tr.setNodeAttribute(pos, 'checked', box.checked))
  })
  return {
    dom,
    contentDOM: content,
    update(next: Node) {
      if (next.type !== node.type) return false
      show(next)
      return true
    },
    stopEvent: (event: Event) => event.target === box, // the editor ignores clicks on the box itself
    ignoreMutation: (mutation: { target: globalThis.Node }) => mutation.target === box || mutation.target === dom,
  }
}

/**
 * To-do checklist: items with a checkbox, saved as `checked: true/false` in the JSON. Opt-in.
 * HTML: `<ul data-checklist><li data-checked="true"><input type="checkbox" checked disabled><div>…</div></li></ul>`,
 * so the ticks show anywhere, even without our CSS. Enter / Tab / Shift+Tab work as in other lists.
 */
export const checklist: Feature = {
  name: 'checklist',
  defaultOn: false,
  nodes: () => ({
    checklist: {
      group: 'block list',
      content: 'checklist_item+',
      // Ours, and other editors' task lists (data-type). Higher priority than the plain <ul> rule of bullet lists.
      parseDOM: [{ tag: 'ul[data-checklist]', priority: 60 }, { tag: 'ul[data-type="taskList"]', priority: 60 }],
      toDOM: () => ['ul', { 'data-checklist': '' }, 0],
    },
    checklist_item: {
      content: 'paragraph block*',
      defining: true,
      attrs: {
        checked: {
          default: false,
          validate: (value: unknown) => {
            if (typeof value !== 'boolean') throw new RangeError(`Invalid checklist item checked: ${value}`)
          },
        },
      },
      parseDOM: [
        {
          tag: 'li',
          context: 'checklist/',
          priority: 60, // before the <li> rule of normal lists
          getAttrs: (dom: HTMLElement) => ({
            checked: dom.getAttribute('data-checked') === 'true' || !!dom.querySelector(':scope > input[type="checkbox"][checked], :scope > label > input[type="checkbox"][checked]'),
          }),
        },
      ],
      toDOM: (node) => [
        'li',
        { 'data-checked': String(node.attrs.checked) },
        ['input', { type: 'checkbox', disabled: '', ...(node.attrs.checked && { checked: '' }) }],
        ['div', 0],
      ],
    },
  }),
  keys: (schema) => {
    const item = schema.nodes.checklist_item
    return {
      Enter: splitItem(item),
      Tab: sinkListItem(item),
      'Shift-Tab': liftListItem(item),
      'Mod-Enter': toggleChecked(item),
    }
  },
  plugins: () => [new Plugin({ props: { nodeViews: { checklist_item: checklistItemView } } })],
  toolbar: (schema) => ({
    checklist: {
      type: 'button',
      icon: icons.checklist,
      title: 'Checklist',
      run: toggleList(schema.nodes.checklist),
      active: (s) => findList(s)?.node.type === schema.nodes.checklist,
    },
  }),
}
