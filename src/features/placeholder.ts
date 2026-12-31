import { Plugin } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { Feature } from '../registry/feature.js'

/**
 * Placeholder: grey hint text while the document is empty (one empty paragraph or heading). It's a decoration (CSS
 * `::before` with the text from an attribute), so it is never part of the content. Opt-in.
 * Settings: the text, e.g. `placeholder: 'Write a comment…'` (`true` = "Start writing…").
 */
export const placeholder: Feature<string> = {
  name: 'placeholder',
  defaultOn: false,
  settings: (value) => {
    if (value === true) return 'Start writing…'
    if (typeof value === 'string' && value.trim()) return value.trim()
    throw new RangeError("placeholder must be true, false or a text, e.g. 'Write a comment…'")
  },
  plugins: (_schema, text) => [
    new Plugin({
      props: {
        attributes: { 'aria-placeholder': text }, // screen readers announce it
        decorations({ doc }) {
          const only = doc.firstChild
          if (doc.childCount !== 1 || !only?.isTextblock || only.content.size) return null
          return DecorationSet.create(doc, [Decoration.node(0, only.nodeSize, { class: 'editor-placeholder', 'data-placeholder': text })])
        },
      },
    }),
  ],
}
