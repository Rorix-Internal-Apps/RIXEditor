import { toggleMark } from 'prosemirror-commands'
import { markButton } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Subscript: `<sub>` (H₂O), Ctrl/Cmd+,. Opt-in. */
export const subscript: Feature = {
  name: 'subscript',
  defaultOn: false,
  marks: () => ({
    subscript: {
      // Same group as superscript: text can't be both; turning one on replaces the other.
      group: 'script',
      excludes: 'script',
      // <sub>, or the inline style that word processors use. The style itself is never kept.
      parseDOM: [{ tag: 'sub' }, { style: 'vertical-align=sub' }],
      toDOM: () => ['sub', 0],
    },
  }),
  keys: (schema) => ({ 'Mod-,': toggleMark(schema.marks.subscript) }),
  toolbar: (schema) => ({ subscript: markButton(schema.marks.subscript, icons.subscript, 'Subscript (Ctrl/Cmd+,)') }),
}
