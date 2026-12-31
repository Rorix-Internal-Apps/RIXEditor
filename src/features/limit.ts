import { Fragment, Slice, type Node } from 'prosemirror-model'
import { Plugin, type EditorState, type Transaction } from 'prosemirror-state'
import { footerPart, textStats } from '../engine/helpers.js'
import type { Feature } from '../registry/feature.js'

type Stats = { words: number; characters: number }

/** The `limit` option: at most this many characters and / or words. */
export interface Limit {
  /** Characters, spaces included (an emoji is one); a mention counts as its text, e.g. "@Ada". */
  characters?: number
  /** Words: what the word count counts. */
  words?: number
  /** "120 / 500 characters" in the footer, warning colour from 90%, red at the limit. Default true. */
  counter?: boolean
  /** Called when typing is stopped or a paste is cut at the limit, with the count at that moment. */
  onLimit?: (stats: Stats) => void
}

const UNITS = ['characters', 'words'] as const

/** Checks the option; throws on anything else. */
export function checkLimit(limit: unknown): Limit | null {
  if (limit === undefined) return null
  const ok =
    typeof limit === 'object' && limit !== null &&
    UNITS.every((u) => { const n = (limit as Limit)[u]; return n === undefined || (Number.isInteger(n) && n > 0) }) &&
    UNITS.some((u) => (limit as Limit)[u] !== undefined) &&
    ['undefined', 'boolean'].includes(typeof (limit as Limit).counter) &&
    ['undefined', 'function'].includes(typeof (limit as Limit).onLimit)
  if (!ok) throw new Error('limit must be like { characters: 500 } or { words: 100 } (whole numbers above 0), with optional counter (boolean) and onLimit (function)')
  return limit as Limit
}

/**
 * The `limit` option (top-level: `createEditor(el, { limit: { characters: 500 } })`; the editor passes it here). A
 * feature so /core leaves it out unless `use: [limit]`. `true` (loaded, no limit set) does nothing.
 */
export const limit: Feature<Limit | null> = {
  name: 'limit',
  defaultOn: false,
  settings: (value) => (value === true ? null : checkLimit(value)),
  plugins: (_schema, settings) => (settings ? [limitPlugin(settings)] : []),
}

/**
 * The character / word limit: an edit that would go over it and adds to the count is stopped (deleting always works,
 * also when loaded content is already over); a paste is cut to what still fits. Undo / redo are never stopped.
 */
export function limitPlugin(limit: Limit): Plugin {
  const grows = (before: Stats, after: Stats) => UNITS.some((u) => limit[u] !== undefined && after[u] > limit[u]! && after[u] > before[u])
  let say = (_message: string) => {} // the counter's screen-reader line, once it exists
  const reached = (stats: Stats) => {
    say(`${limit.characters !== undefined && stats.characters >= limit.characters ? 'Character' : 'Word'} limit reached`)
    limit.onLimit?.(stats)
  }
  // Paste: the longest start of the pasted content that still fits (found by halving, ~15 tries for a long paste)
  const fit = (state: EditorState, slice: Slice): Slice | null => {
    const result = (end: number): Node => {
      const content = slice.content.cut(0, end)
      return state.tr.replaceSelection(new Slice(content, slice.openStart, Slice.maxOpen(content).openEnd)).doc
    }
    const before = textStats(state.doc)
    if (!grows(before, textStats(result(slice.content.size)))) return null // it all fits
    let [low, high] = [0, slice.content.size]
    while (low < high) {
      const mid = Math.ceil((low + high) / 2)
      if (grows(before, textStats(result(mid)))) high = mid - 1
      else low = mid
    }
    const content = low ? slice.content.cut(0, low) : Fragment.empty
    return new Slice(content, Math.min(slice.openStart, Slice.maxOpen(content).openStart), Slice.maxOpen(content).openEnd)
  }
  return new Plugin({
    filterTransaction(tr: Transaction, state: EditorState) {
      if (!tr.docChanged || tr.getMeta('history$')) return true
      const before = textStats(state.doc)
      const after = textStats(tr.doc)
      if (!grows(before, after)) return true
      reached(before)
      return false
    },
    props: {
      handlePaste(view, _event, slice) {
        const cut = fit(view.state, slice)
        if (!cut) return false
        if (cut.size) view.dispatch(view.state.tr.replaceSelection(cut).scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'))
        reached(textStats(view.state.doc))
        return true
      },
    },
    view(view) {
      if (limit.counter === false) return {}
      const part = footerPart(view, 'editor-limit')
      part.el.dataset.counts = UNITS.filter((u) => limit[u] !== undefined).join(' ') // word count leaves these out
      const count = part.el.appendChild(view.dom.ownerDocument.createElement('span'))
      const live = part.el.appendChild(view.dom.ownerDocument.createElement('span'))
      live.className = 'editor-sr-only'
      live.setAttribute('aria-live', 'polite')
      say = (message) => {
        live.textContent = ''
        setTimeout(() => (live.textContent = message)) // a change after a clear: announced again on each try
      }
      const show = () => {
        const stats = textStats(view.state.doc)
        count.textContent = UNITS.filter((u) => limit[u] !== undefined).map((u) => `${stats[u]} / ${limit[u]} ${u}`).join(' · ')
        const share = Math.max(...UNITS.map((u) => (limit[u] === undefined ? 0 : stats[u] / limit[u]!)))
        part.el.dataset.state = share >= 1 ? 'full' : share >= 0.9 ? 'near' : ''
      }
      show()
      return {
        update: (_view, previous) => {
          if (view.state.doc !== previous.doc) show()
        },
        destroy() {
          say = () => {}
          part.remove()
        },
      }
    },
  })
}
