import type { EditorState } from 'prosemirror-state'
import { markAttr, setMark } from '../engine/helpers.js'
import type { Feature } from '../registry/feature.js'

export const DEFAULT_FONTS = [
  'Arial, Helvetica, sans-serif',
  'Georgia, serif',
  'Times New Roman, Times, serif',
  'Trebuchet MS, sans-serif',
  'Verdana, Geneva, sans-serif',
  'Courier New, Courier, monospace',
]

/** `readAll`: any safe font (this exact list, compared by identity; an app's own list is always another array). */
const ANY_FONT: string[] = []
const SAFE_FONT = /^[\w\s,'"-]{1,200}$/

/** The first font name, without quotes, lower case: "'Times New Roman', serif" → "times new roman". */
const firstFont = (value: string) => value.split(',')[0].trim().replace(/^['"]|['"]$/g, '').toLowerCase()

/**
 * Font family: a dropdown with the configured fonts, saved as `{ type: 'fontFamily', attrs: { family: 'Georgia, serif' } }`
 * and written as `<span style="font-family: Georgia, serif">`. Opt-in.
 * Settings: `true` = a common web-safe list · `{ fonts: ['Inter, sans-serif', ...] }` = your own list.
 * Only listed fonts are allowed. Loaded HTML is matched by the first font name (so "'Georgia'" matches "Georgia, serif").
 */
export const fontFamily: Feature<string[]> = {
  name: 'fontFamily',
  defaultOn: false,
  settings: (value) => {
    const fonts = value === true ? DEFAULT_FONTS : (value as { fonts?: unknown })?.fonts
    // Letters, digits, spaces, commas, hyphens and quotes only, so a font can never break out of the style attribute.
    if (!Array.isArray(fonts) || !fonts.length || !fonts.every((f) => typeof f === 'string' && SAFE_FONT.test(f))) {
      throw new RangeError("fontFamily must be true, false or { fonts: ['Inter, sans-serif', 'Georgia, serif'] } (a font name, then a fallback)")
    }
    return [...new Set(fonts as string[])]
  },
  readAll: ANY_FONT,
  marks: (fonts) => ({
    fontFamily: {
      attrs: {
        family: {
          validate: (family: unknown) => {
            if (fonts === ANY_FONT ? !(typeof family === 'string' && SAFE_FONT.test(family)) : !fonts.includes(family as string)) throw new RangeError(`Font not allowed: ${family}`)
          },
        },
      },
      parseDOM: [
        {
          style: 'font-family',
          getAttrs: (value: string) => {
            const family = fonts === ANY_FONT ? (SAFE_FONT.test(value.trim()) ? value.trim() : null) : fonts.find((font) => firstFont(font) === firstFont(value))
            return family ? { family } : false
          },
        },
      ],
      toDOM: (mark) => ['span', { style: `font-family: ${mark.attrs.family}` }, 0],
    },
  }),
  toolbar: (schema, fonts) => {
    const type = schema.marks.fontFamily
    const current = (state: EditorState) => markAttr(state, type, 'family')
    return {
      fontFamily: {
        type: 'dropdown',
        title: 'Font family',
        className: 'editor-dropdown-font-family',
        unset: 'Font', // "Font" until one is picked (then "Georgia")
        options: [
          { label: 'Default', run: setMark(type, null), active: (s) => current(s) === null },
          ...fonts.map((family) => ({
            label: family.split(',')[0].replace(/['"]/g, '').trim(),
            style: { fontFamily: family }, // each option is shown in its own font
            run: setMark(type, { family }),
            active: (s: EditorState) => current(s) === family,
          })),
        ],
      },
    }
  },
}
