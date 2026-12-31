import type { Mark } from 'prosemirror-model'
import { Plugin, PluginKey, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** The copied text styles while the painter is on; null when it's off. */
const key = new PluginKey<readonly Mark[] | null>('formatPainter')

/** Text styles the painter copies: every mark except ones marked `formatting: false` in their spec (links). */
const isFormatting = (mark: Mark) => mark.type.spec.formatting !== false

/** The text styles where the selection starts (or at the cursor). */
function stylesAt(state: EditorState): readonly Mark[] {
  const { from, to, empty, $from } = state.selection
  if (empty) return (state.storedMarks ?? $from.marks()).filter(isFormatting)
  let marks: readonly Mark[] | null = null
  state.doc.nodesBetween(from, to, (node) => {
    if (marks === null && node.isText) marks = node.marks
    return marks === null
  })
  return (marks ?? []).filter(isFormatting)
}

/** The button: copies the styles at the selection (painter on), or turns the painter off. */
const togglePainter: Command = (state, dispatch) => {
  if (!state.selection.$from.parent.inlineContent) return false
  if (dispatch) dispatch(state.tr.setMeta(key, key.getState(state) ? null : stylesAt(state)))
  return true
}

const cancelPainter: Command = (state, dispatch) => {
  if (!key.getState(state)) return false
  if (dispatch) dispatch(state.tr.setMeta(key, null))
  return true
}

/** Gives the selected text exactly the copied styles (others removed), then turns the painter off. One Undo step. */
function paint(view: EditorView) {
  const marks = key.getState(view.state)
  const { from, to, empty } = view.state.selection
  if (!marks || empty || !view.editable) return
  const tr = view.state.tr
  for (const type of Object.values(view.state.schema.marks)) if (type.spec.formatting !== false) tr.removeMark(from, to, type)
  for (const mark of marks) tr.addMark(from, to, mark)
  view.dispatch(tr.setMeta(key, null))
}

/**
 * Format painter: click the button where the text has the look you want (bold, colour, size…), then select other
 * text: it gets the same look. Keyboard: select with Shift+arrows; releasing Shift applies it. Escape cancels.
 * Copies text styles only (not links, not block settings like alignment). Opt-in.
 */
export const formatPainter: Feature = {
  name: 'formatPainter',
  defaultOn: false,
  keys: () => ({ Escape: cancelPainter }),
  plugins: () => {
    let pointerDown = false
    return [
      new Plugin<readonly Mark[] | null>({
        key,
        state: {
          init: () => null,
          apply: (tr, marks) => {
            const meta = tr.getMeta(key)
            return meta !== undefined ? meta : marks
          },
        },
        props: {
          handleDOMEvents: {
            mousedown: () => ((pointerDown = true), false),
            // After ProseMirror has read the new selection (it does that on mouseup too).
            mouseup: (view) => ((pointerDown = false), setTimeout(() => !view.isDestroyed && paint(view)), false),
            keyup: (view, event) => (event.key === 'Shift' && !pointerDown && paint(view), false),
          },
        },
        view(view) {
          const root = view.dom.parentElement!
          const update = () => root.classList.toggle('editor-painting', !!key.getState(view.state))
          update()
          return { update, destroy: () => root.classList.remove('editor-painting') }
        },
      }),
    ]
  },
  toolbar: () => ({
    formatPainter: {
      type: 'button',
      icon: icons.formatPainter,
      title: 'Format painter: copy the look, then select text (Escape cancels)',
      run: togglePainter,
      active: (state) => !!key.getState(state),
    },
  }),
}
