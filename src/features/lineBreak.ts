import type { Command } from 'prosemirror-state'
import type { Feature } from '../registry/feature.js'

/** Shift+Enter: a line break (`<br>`) in a paragraph or heading, without starting a new paragraph. */
const insertBreak: Command = (state, dispatch) => {
  const { $from } = state.selection
  if (!$from.parent.type.spec.textStyles) return false // not in code blocks (Enter adds a line there) or captions (one line)
  dispatch?.(state.tr.replaceSelectionWith(state.schema.nodes.hard_break.create()).scrollIntoView())
  return true
}

/** Line break: Shift+Enter inserts `<br>`; `<br>` in loaded or pasted HTML is kept. A core feature: on by default (`lineBreak: false` turns it off). */
export const lineBreak: Feature = {
  name: 'lineBreak',
  defaultOn: true,
  nodes: () => ({
    hard_break: {
      inline: true,
      group: 'inline',
      selectable: false,
      leafText: () => '\n', // word count, find and plain-text copy see a line end
      parseDOM: [{ tag: 'br' }],
      toDOM: () => ['br'],
    },
  }),
  keys: () => ({ 'Shift-Enter': insertBreak }),
}
