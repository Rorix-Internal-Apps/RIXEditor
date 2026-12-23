import { Plugin } from 'prosemirror-state'
import { footerPart, textStats } from '../core/helpers.js'
import type { Feature } from './feature.js'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Word count: a footer under the text, "12 words · 64 characters", updated as you type. Opt-in. (Apps can also read `editor.getStats()`.) */
export const wordCount: Feature = {
  name: 'wordCount',
  defaultOn: false,
  plugins: () => [
    new Plugin({
      view(view) {
        const part = footerPart(view, 'editor-word-count')
        const show = () => {
          const { words, characters } = textStats(view.state.doc)
          part.el.textContent = `${plural(words, 'word')} · ${plural(characters, 'character')}`
        }
        show()
        return {
          update: (_view, previous) => {
            if (view.state.doc !== previous.doc) show()
          },
          destroy: () => part.remove(),
        }
      },
    }),
  ],
}
