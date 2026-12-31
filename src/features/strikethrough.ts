import { toggleMark } from 'prosemirror-commands'
import { markButton } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Strikethrough: `<s>`, Ctrl/Cmd+Shift+X. Opt-in. */
export const strikethrough: Feature = {
  name: 'strikethrough',
  defaultOn: false,
  marks: () => ({
    strike: {
      // <s>, the older <strike> and <del>, or the inline style that word processors use. The style itself is never kept.
      parseDOM: [
        { tag: 's' },
        { tag: 'strike' },
        { tag: 'del' },
        { style: 'text-decoration', consuming: false, getAttrs: (value: string) => (value.includes('line-through') ? null : false) },
      ],
      toDOM: () => ['s', 0],
    },
  }),
  keys: (schema) => ({ 'Shift-Mod-x': toggleMark(schema.marks.strike) }),
  toolbar: (schema) => ({ strikethrough: markButton(schema.marks.strike, icons.strikethrough, 'Strikethrough (Ctrl/Cmd+Shift+X)') }),
}
