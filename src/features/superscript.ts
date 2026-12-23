import { toggleMark } from 'prosemirror-commands'
import { markButton } from '../core/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

/** Superscript: `<sup>` (x²), Ctrl/Cmd+. (as in Google Docs). Opt-in. */
export const superscript: Feature = {
  name: 'superscript',
  defaultOn: false,
  marks: () => ({
    superscript: {
      // Group 'script' + excludes 'script': text can't be superscript and subscript at once;
      // turning one on replaces the other.
      group: 'script',
      excludes: 'script',
      // <sup>, or the inline style that Google Docs and Word use. The style itself is never kept.
      parseDOM: [{ tag: 'sup' }, { style: 'vertical-align=super' }],
      toDOM: () => ['sup', 0],
    },
  }),
  keys: (schema) => ({ 'Mod-.': toggleMark(schema.marks.superscript) }),
  toolbar: (schema) => ({ superscript: markButton(schema.marks.superscript, icons.superscript, 'Superscript (Ctrl/Cmd+.)') }),
}
