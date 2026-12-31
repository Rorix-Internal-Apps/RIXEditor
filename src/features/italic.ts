import { toggleMark } from 'prosemirror-commands'
import { markButton } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Italic: `<em>` (also reads `<i>`), Ctrl/Cmd+I. On by default. */
export const italic: Feature = {
  name: 'italic',
  defaultOn: true,
  marks: () => ({ italic: { parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] } }),
  keys: (schema) => ({ 'Mod-i': toggleMark(schema.marks.italic) }),
  toolbar: (schema) => ({ italic: markButton(schema.marks.italic, icons.italic, 'Italic (Ctrl/Cmd+I)') }),
}
