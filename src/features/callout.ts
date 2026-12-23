import type { NodeType } from 'prosemirror-model'
import type { Command, EditorState } from 'prosemirror-state'
import { findAround, unwrapBlocks, wrapBlocks } from '../core/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

/** The kinds of callout box, in menu order. Each has its own colour and icon (style.css). */
export const CALLOUT_KINDS = ['info', 'tip', 'warning', 'error'] as const
export type CalloutKind = (typeof CALLOUT_KINDS)[number]
const isKind = (value: unknown): value is CalloutKind => CALLOUT_KINDS.includes(value as CalloutKind)
const LABELS: Record<CalloutKind, string> = { info: 'Info', tip: 'Tip', warning: 'Warning', error: 'Error' }

/** Not in a callout: wrap the selected blocks in one of this kind (a list line: the whole list). In one: switch its kind. */
const setCallout =
  (type: NodeType, kind: CalloutKind): Command =>
  (state, dispatch) => {
    const found = findAround(state, type)
    if (!found) return wrapBlocks(type, { kind })(state, dispatch)
    if (dispatch && found.node.attrs.kind !== kind) dispatch(state.tr.setNodeMarkup(found.pos, undefined, { kind }))
    return true
  }

/**
 * Callout: a coloured box with an icon (Info, Tip, Warning, Error) around paragraphs, headings and lists, like Notion
 * and Confluence. HTML: `<aside data-callout="warning" role="note">`; the icon and colours come from CSS, so saved
 * HTML shows them too. Opt-in.
 */
export const callout: Feature = {
  name: 'callout',
  defaultOn: false,
  nodes: () => ({
    callout: {
      group: 'block',
      content: 'block+',
      defining: true, // pasting over a whole callout keeps it a callout
      attrs: {
        kind: {
          default: 'info',
          validate: (value) => {
            if (!isKind(value)) throw new RangeError(`Invalid callout kind: ${String(value)}`)
          },
        },
      },
      parseDOM: [{ tag: 'aside[data-callout]', getAttrs: (dom) => (isKind(dom.getAttribute('data-callout')) ? { kind: dom.getAttribute('data-callout') } : false) }],
      toDOM: (node) => ['aside', { 'data-callout': node.attrs.kind, role: 'note' }, 0],
    },
  }),
  // Enter on an empty last line leaves the callout (ProseMirror's base keymap, as in a quote).
  toolbar: (schema) => {
    const type = schema.nodes.callout
    return {
      callout: {
        type: 'dropdown',
        title: 'Callout',
        icon: icons.callout,
        options: [
          ...CALLOUT_KINDS.map((kind) => ({ label: LABELS[kind], previewClass: `editor-callout-preview editor-callout-${kind}`, run: setCallout(type, kind), active: (state: EditorState) => findAround(state, type)?.node.attrs.kind === kind })),
          { label: 'Remove callout', divider: true, run: unwrapBlocks(type) },
        ],
      },
    }
  },
}
