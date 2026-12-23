import type { Command } from 'prosemirror-state'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

/**
 * Removes formatting from the selection: every text style (bold, colour, font size…) and the block
 * styles (alignment, line height, indent). Headings and lists stay. Can run only when there's something to remove.
 */
const removeFormatting: Command = (state, dispatch) => {
  const { from, to, empty, $from } = state.selection
  const tr = state.tr
  if (empty) {
    // Just a cursor: what you type next is plain.
    if ((state.storedMarks ?? $from.marks()).length) tr.setStoredMarks([])
  } else {
    tr.removeMark(from, to, null)
  }
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return
    for (const name of (node.type.spec.styleAttrs as string[] | undefined) ?? []) {
      const initial = (node.type.spec.attrs?.[name] as { default: unknown }).default
      if (node.attrs[name] !== initial) tr.setNodeAttribute(pos, name, initial)
    }
  })
  if (!tr.docChanged && !tr.storedMarksSet) return false
  if (dispatch) dispatch(tr.scrollIntoView())
  return true
}

/** "Remove formatting" button, Ctrl/Cmd+\ (as in Google Docs). Opt-in. */
export const removeFormat: Feature = {
  name: 'removeFormat',
  defaultOn: false,
  keys: () => ({ 'Mod-\\': removeFormatting }),
  toolbar: () => ({ removeFormat: { type: 'button', icon: icons.removeFormat, title: 'Remove formatting (Ctrl/Cmd+\\)', run: removeFormatting } }),
}
