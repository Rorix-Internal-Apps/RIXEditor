import { Plugin } from 'prosemirror-state'
import { footerPart, textStats } from '../engine/helpers.js'
import type { Feature } from '../registry/feature.js'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Word count: a footer under the text, "12 words · 64 characters", updated as you type. Opt-in. (Apps can also read
 * `editor.getStats()`.) A figure another footer part already shows (its `data-counts`, e.g. the limit counter's
 * "12 / 500 words") is left out, so nothing shows twice.
 */
export const wordCount: Feature = {
  name: 'wordCount',
  defaultOn: false,
  plugins: () => [
    new Plugin({
      view(view) {
        const part = footerPart(view, 'editor-word-count')
        // Parts made before this one (the limit counter comes first) say what they count
        const shown = [...part.el.parentElement!.querySelectorAll<HTMLElement>('[data-counts]')].flatMap((p) => p.dataset.counts!.split(' '))
        const show = () => {
          const stats = textStats(view.state.doc)
          const figures = (['words', 'characters'] as const).filter((u) => !shown.includes(u)).map((u) => plural(stats[u], u.slice(0, -1)))
          part.el.textContent = figures.join(' · ')
          part.el.hidden = !figures.length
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
