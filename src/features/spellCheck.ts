import type { Node } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { Feature } from '../registry/feature.js'

/** Code (code blocks, inline code) is never spell-checked: editor-only attributes, never in the saved HTML. */
function codeDecorations(doc: Node): DecorationSet {
  const off = { spellcheck: 'false' }
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.type.spec.code) {
      decorations.push(Decoration.node(pos, pos + node.nodeSize, off))
      return false
    }
    if (node.isText && node.marks.some((mark) => mark.type.spec.code)) decorations.push(Decoration.inline(pos, pos + node.nodeSize, off))
  })
  return DecorationSet.create(doc, decorations)
}

/**
 * Spell check: the browser's own (red underline, right-click suggestions); nothing is downloaded or sent anywhere.
 * `{ lang: 'en-GB' }` = the language to check in. Code is skipped. Off: the browser's default. Opt-in.
 */
export const spellCheck: Feature<string | null> = {
  name: 'spellCheck',
  defaultOn: false,
  settings: (value) => {
    if (value === true) return null
    const lang = (value as { lang?: unknown } | null)?.lang
    if (typeof lang === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang)) return lang
    throw new RangeError("spellCheck must be true, false or { lang: 'en-GB' }")
  },
  plugins: (_schema, lang) => [
    new Plugin<DecorationSet>({
      state: {
        init: (_config, state) => codeDecorations(state.doc),
        apply: (tr, set) => (tr.docChanged ? codeDecorations(tr.doc) : set),
      },
      props: {
        attributes: lang ? { spellcheck: 'true', lang } : { spellcheck: 'true' },
        decorations(state) {
          return this.getState(state)
        },
      },
    }),
  ],
}
