import { bulletList, orderedList, listItem, liftListItem, splitListItem, sinkListItem } from 'prosemirror-schema-list'
import { DOMSerializer, type Schema } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
import { findList, toggleList } from '../core/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

/**
 * Copied lists as most apps write them, `<li>text<ul>…` (no paragraph first in an item), so chat boxes and mail keep
 * the nesting. Pasting back reads the same (an item's text becomes its paragraph again).
 */
function copySerializer(schema: Schema): DOMSerializer {
  const base = DOMSerializer.fromSchema(schema)
  const copy = new DOMSerializer(base.nodes, base.marks)
  copy.serializeFragment = (fragment, options, target) => {
    const out = base.serializeFragment(fragment, options, target)
    if (!target) for (const p of out.querySelectorAll('li > p:first-child')) if (!p.attributes.length) p.replaceWith(...p.childNodes)
    return out
  }
  return copy
}

/** Bullet and numbered lists, with nesting (Tab / Shift+Tab). On by default. */
export const lists: Feature = {
  name: 'lists',
  defaultOn: true,
  nodes: () => ({
    // Group 'list': list helpers (toggleList, findList) work with every kind of list, checklists included.
    bullet_list: { ...bulletList, group: 'block list', content: 'list_item+' },
    ordered_list: {
      ...orderedList,
      group: 'block list',
      content: 'list_item+',
      // `order` = the number the list starts at (<ol start="3">). Only whole numbers are allowed.
      attrs: {
        order: {
          default: 1,
          validate: (order: unknown) => {
            if (!Number.isInteger(order)) throw new RangeError(`Invalid list start: ${order}`)
          },
        },
      },
      parseDOM: [
        {
          tag: 'ol',
          getAttrs: (dom: HTMLElement) => {
            const start = Number(dom.getAttribute('start') ?? 1)
            return { order: Number.isInteger(start) ? start : 1 }
          },
        },
      ],
    },
    list_item: { ...listItem, content: 'paragraph block*' },
  }),
  plugins: (schema) => [new Plugin({ props: { clipboardSerializer: copySerializer(schema) } })],
  // Outside a list these do nothing, so Enter types normally and Tab moves focus as usual.
  keys: (schema) => ({
    Enter: splitListItem(schema.nodes.list_item), // new item (on an empty item: leave the list)
    Tab: sinkListItem(schema.nodes.list_item), // indent: make it a sub-item of the item above
    'Shift-Tab': liftListItem(schema.nodes.list_item), // outdent
    'Shift-Mod-7': toggleList(schema.nodes.ordered_list), // as in Google Docs
    'Shift-Mod-8': toggleList(schema.nodes.bullet_list),
  }),
  toolbar: (schema) => {
    const { bullet_list, ordered_list } = schema.nodes
    return {
      bulletList: { type: 'button', icon: icons.bulletList, title: 'Bullet list (Ctrl/Cmd+Shift+8)', run: toggleList(bullet_list), active: (s) => findList(s)?.node.type === bullet_list },
      numberedList: { type: 'button', icon: icons.orderedList, title: 'Numbered list (Ctrl/Cmd+Shift+7)', run: toggleList(ordered_list), active: (s) => findList(s)?.node.type === ordered_list },
    }
  },
}
