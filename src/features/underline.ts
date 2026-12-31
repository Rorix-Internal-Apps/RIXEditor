import { toggleMark } from 'prosemirror-commands'
import { markButton } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Underline: `<u>`, Ctrl/Cmd+U. Opt-in. */
export const underline: Feature = {
  name: 'underline',
  defaultOn: false,
  marks: () => ({
    underline: {
      // <u>, or the inline style that word processors use. The style itself is never kept.
      // consuming: false = other rules (e.g. strikethrough) may also read the same text-decoration.
      parseDOM: [{ tag: 'u' }, { style: 'text-decoration', consuming: false, getAttrs: (value: string) => (value.includes('underline') ? null : false) }],
      toDOM: () => ['u', 0],
    },
  }),
  keys: (schema) => ({ 'Mod-u': toggleMark(schema.marks.underline) }),
  toolbar: (schema) => ({ underline: markButton(schema.marks.underline, icons.underline, 'Underline (Ctrl/Cmd+U)') }),
}
