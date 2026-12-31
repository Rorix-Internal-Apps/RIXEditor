import type { NodeType } from 'prosemirror-model'
import { TextSelection, type Command } from 'prosemirror-state'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Insert a line at the cursor (splitting the paragraph if needed). Not inside code. */
const insertLine =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const { $from } = state.selection
    if ($from.parent.type.spec.code) return false
    let allowed = false
    for (let depth = $from.depth; depth >= 0 && !allowed; depth--) allowed = $from.node(depth).canReplaceWith($from.index(depth), $from.index(depth), type)
    if (!allowed) return false
    if (dispatch) {
      const tr = state.tr.replaceSelectionWith(type.create())
      // Nothing to type in after the line (it went at the end): add an empty paragraph there and put the cursor in it.
      if (!tr.selection.$from.parent.inlineContent) {
        const after = tr.selection.to
        tr.insert(after, type.schema.nodes.paragraph.create()).setSelection(TextSelection.create(tr.doc, after + 1))
      }
      dispatch(tr.scrollIntoView())
    }
    return true
  }

/** Horizontal line: `<hr>`, inserted with a toolbar button. Opt-in. */
export const horizontalLine: Feature = {
  name: 'horizontalLine',
  defaultOn: false,
  nodes: () => ({
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
  }),
  toolbar: (schema) => ({
    horizontalLine: { type: 'button', icon: icons.horizontalLine, title: 'Horizontal line', run: insertLine(schema.nodes.horizontal_rule) },
  }),
}
