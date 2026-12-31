import { toggleMark } from 'prosemirror-commands'
import { markButton } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Inline code: `<code>`, Ctrl/Cmd+E. Opt-in. */
export const code: Feature = {
  name: 'code',
  defaultOn: false,
  marks: () => ({
    code: {
      // Code is plain monospace text: it can't be combined with other text styles (bold, colour…).
      // Turning code on removes them; other styles can't be added inside code.
      excludes: '_',
      code: true,
      parseDOM: [{ tag: 'code' }],
      toDOM: () => ['code', 0],
    },
  }),
  keys: (schema) => ({ 'Mod-e': toggleMark(schema.marks.code) }),
  toolbar: (schema) => ({ code: markButton(schema.marks.code, icons.code, 'Code (Ctrl/Cmd+E)') }),
}
