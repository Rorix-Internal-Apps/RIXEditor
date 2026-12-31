import type { EditorState } from 'prosemirror-state'
import { markAttr, setMark } from '../engine/helpers.js'
import type { Feature } from '../registry/feature.js'

export const DEFAULT_FONT_SIZES = [12, 14, 16, 18, 24, 32]

/** "18px" or "13.5pt" (what word processors paste) → a whole number of px; null if not a size we can read. */
function toPx(value: string): number | null {
  const match = /^\s*([\d.]+)\s*(px|pt)\s*$/i.exec(value)
  if (!match) return null
  const n = Number(match[1]) * (match[2].toLowerCase() === 'pt' ? 4 / 3 : 1)
  return Number.isFinite(n) ? Math.round(n) : null
}

/**
 * Font size: a dropdown with the configured sizes (px), saved as `{ type: 'fontSize', attrs: { size: 18 } }`
 * and written as `<span style="font-size: 18px">`. Opt-in.
 * Settings: `true` = 12, 14, 16, 18, 24, 32 · `{ sizes: [14, 20] }` = your own list.
 * Only listed sizes are allowed: other sizes in loaded HTML are dropped, in JSON rejected.
 */
export const fontSize: Feature<number[]> = {
  name: 'fontSize',
  defaultOn: false,
  settings: (value) => {
    const sizes = value === true ? DEFAULT_FONT_SIZES : (value as { sizes?: unknown })?.sizes
    if (!Array.isArray(sizes) || !sizes.length || !sizes.every((n) => Number.isInteger(n) && n > 0 && n <= 400)) {
      throw new RangeError('fontSize must be true, false or { sizes: [12, 16, 20] } (whole px numbers)')
    }
    return [...new Set(sizes as number[])].sort((a, b) => a - b)
  },
  readAll: Array.from({ length: 400 }, (_, i) => i + 1), // every size the settings allow
  marks: (sizes) => ({
    fontSize: {
      attrs: {
        size: {
          validate: (size: unknown) => {
            if (!sizes.includes(size as number)) throw new RangeError(`Font size not allowed: ${size}`)
          },
        },
      },
      parseDOM: [
        {
          style: 'font-size',
          getAttrs: (value: string) => {
            const size = toPx(value)
            return size !== null && sizes.includes(size) ? { size } : false
          },
        },
      ],
      toDOM: (mark) => ['span', { style: `font-size: ${mark.attrs.size}px` }, 0],
    },
  }),
  toolbar: (schema, sizes) => {
    const type = schema.marks.fontSize
    const current = (state: EditorState) => markAttr(state, type, 'size')
    return {
      fontSize: {
        type: 'dropdown',
        title: 'Font size',
        unset: 'Size', // "Size" until one is picked (then "18")
        className: 'editor-dropdown-font-size',
        options: [
          { label: 'Default', run: setMark(type, null), active: (s) => current(s) === null },
          ...sizes.map((size) => ({
            label: String(size),
            style: { fontSize: `${Math.min(size, 28)}px` }, // preview, capped so the menu stays usable
            run: setMark(type, { size }),
            active: (s: EditorState) => current(s) === size,
          })),
        ],
      },
    }
  },
}
