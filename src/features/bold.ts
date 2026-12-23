import { toggleMark } from 'prosemirror-commands'
import { markButton } from '../core/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

/** Bold: `<strong>` (also reads `<b>`), Ctrl/Cmd+B. On by default. */
export const bold: Feature = {
  name: 'bold',
  defaultOn: true,
  marks: () => ({ bold: { parseDOM: [
        { tag: 'strong' },
        // <b>, but not Google Docs' whole-paste wrapper <b style="font-weight:normal">
        { tag: 'b', getAttrs: (node: HTMLElement) => (/^(normal|[1-5]00)$/.test(node.style.fontWeight) ? false : null) },
        // The inline style Google Docs and Word use (and that pasted web pages often have)
        { style: 'font-weight', getAttrs: (value: string) => (/^(bold|bolder|[6-9]00)$/.test(value) ? null : false) },
      ], toDOM: () => ['strong', 0] } }),
  keys: (schema) => ({ 'Mod-b': toggleMark(schema.marks.bold) }),
  toolbar: (schema) => ({ bold: markButton(schema.marks.bold, icons.bold, 'Bold (Ctrl/Cmd+B)') }),
}
