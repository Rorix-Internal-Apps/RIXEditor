import type { EditorState } from 'prosemirror-state'
import { blockAttr, setBlockAttr } from '../core/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

export const DEFAULT_LINE_HEIGHTS = [1, 1.15, 1.5, 2]

/**
 * Line height of paragraphs and headings: a dropdown with the configured values (multiples of the font size).
 * Saved as `attrs: { lineHeight: 1.5 }`, written as `style="line-height: 1.5"`. Opt-in.
 * Settings: `true` = 1, 1.15, 1.5, 2 (single … double) · `{ heights: [1.2, 1.8] }` = your own list.
 */
export const lineHeight: Feature<number[]> = {
  name: 'lineHeight',
  defaultOn: false,
  settings: (value) => {
    const heights = value === true ? DEFAULT_LINE_HEIGHTS : (value as { heights?: unknown })?.heights
    if (!Array.isArray(heights) || !heights.length || !heights.every((n) => typeof n === 'number' && n > 0 && n <= 10)) {
      throw new RangeError('lineHeight must be true, false or { heights: [numbers like 1.5] }')
    }
    return [...new Set(heights as number[])].sort((a, b) => a - b)
  },
  blockStyles: (heights) => ({
    lineHeight: {
      default: null,
      validate: (value) => {
        if (value !== null && !heights.includes(value as number)) throw new RangeError(`Line height not allowed: ${value}`)
      },
      parse: (dom) => {
        const value = Number(dom.style.lineHeight) // unitless values only ("1.5"); "24px" etc. are dropped
        return heights.includes(value) ? value : null
      },
      css: (value) => `line-height: ${value}`,
    },
  }),
  toolbar: (_schema, heights) => {
    const current = (state: EditorState) => blockAttr(state, 'lineHeight')
    return {
      lineHeight: {
        type: 'dropdown',
        title: 'Line height',
        icon: icons.lineHeight,
        options: [
          { label: 'Default', run: setBlockAttr('lineHeight', null), active: (s) => current(s) === null },
          ...heights.map((height) => ({
            label: String(height),
            run: setBlockAttr('lineHeight', height),
            active: (s: EditorState) => current(s) === height,
          })),
        ],
      },
    }
  },
}
