import type { NodeType } from 'prosemirror-model'
import type { Command } from 'prosemirror-state'
import { findAround, unwrapBlocks, wrapBlocks } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Not in a quote: wrap the selected blocks in one (a list line: the whole list). In a quote: take them out of it. */
const toggleQuote =
  (quote: NodeType): Command =>
  (state, dispatch) =>
    (findAround(state, quote) ? unwrapBlocks(quote) : wrapBlocks(quote))(state, dispatch)

/** Block quote: `<blockquote>`, Ctrl/Cmd+Shift+9. Can hold paragraphs, headings and lists. Opt-in. */
export const blockquote: Feature = {
  name: 'blockquote',
  defaultOn: false,
  nodes: () => ({
    blockquote: {
      group: 'block',
      content: 'block+',
      defining: true, // pasting over a whole quote keeps it a quote
      parseDOM: [{ tag: 'blockquote' }],
      toDOM: () => ['blockquote', 0],
    },
  }),
  // Enter on an empty last line already leaves the quote (ProseMirror's base keymap).
  keys: (schema) => ({ 'Shift-Mod-9': toggleQuote(schema.nodes.blockquote) }),
  toolbar: (schema) => ({
    blockquote: {
      type: 'button',
      icon: icons.blockquote,
      title: 'Quote (Ctrl/Cmd+Shift+9)',
      run: toggleQuote(schema.nodes.blockquote),
      active: (state) => !!findAround(state, schema.nodes.blockquote),
    },
  }),
}
