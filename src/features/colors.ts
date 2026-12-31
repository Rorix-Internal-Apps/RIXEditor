import type { MarkSpec } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { markAttr, setMark, toHex } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

export interface ColorOption {
  /** The colour's name: the tooltip and what screen readers say, e.g. 'Brand blue'. */
  label: string
  /** A hex colour, '#rrggbb'. */
  color: string
}

export interface ColorSettings {
  colors: ColorOption[]
  /** Adds 'Custom…' (the browser's colour picker). */
  custom: boolean
}

const c = (label: string, color: string): ColorOption => ({ label, color })

export const DEFAULT_TEXT_COLORS: ColorOption[] = [
  c('Black', '#000000'), c('Dark grey', '#4a4a4a'), c('Grey', '#8a8a8a'), c('Light grey', '#c8c8c8'), c('White', '#ffffff'),
  c('Red', '#d32f2f'), c('Orange', '#ef6c00'), c('Yellow', '#f9a825'), c('Green', '#2e7d32'), c('Teal', '#00838f'),
  c('Blue', '#1565c0'), c('Indigo', '#3949ab'), c('Purple', '#7b1fa2'), c('Pink', '#c2185b'), c('Brown', '#6d4c41'),
]

export const DEFAULT_HIGHLIGHT_COLORS: ColorOption[] = [
  c('Yellow', '#fff59d'), c('Green', '#c5e1a5'), c('Blue', '#b3e5fc'), c('Pink', '#f8bbd0'),
  c('Orange', '#ffcc80'), c('Purple', '#e1bee7'), c('Red', '#ffcdd2'), c('Grey', '#e0e0e0'),
]

export { toHex } // engine/helpers.ts (table cell colours use it too)

/**
 * hsl() colours (another editor's palette) → '#rrggbb' before the browser reads them: browsers round them to rgb()
 * differently, so the same HTML would save different colours in Chrome and Safari.
 */
const hslToHex = (css: string) =>
  css.replace(/hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:[,/]\s*1(?:\.0*)?\s*)?\)/gi, (_, h: string, s: string, l: string) => {
    const hue = ((+h % 360) + 360) % 360
    const light = Math.min(+l, 100) / 100
    const a = (Math.min(+s, 100) / 100) * Math.min(light, 1 - light)
    const part = (n: number) => {
      const k = (n + hue / 30) % 12
      return Math.round(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) + 1e-6).toString(16).padStart(2, '0') // 76.4999… is 76.5: round up, as Chrome does
    }
    return `#${part(0)}${part(8)}${part(4)}`
  })

/** In the inert document of HTML being read (never the page), before its styles are read through CSSOM. */
const readHsl = (root: ParentNode) => {
  for (const el of root.querySelectorAll('[style*="hsl" i]')) el.setAttribute('style', hslToHex(el.getAttribute('style')!))
}

function readSettings(value: unknown, name: string, defaults: ColorOption[]): ColorSettings {
  if (value === true) return { colors: defaults, custom: false }
  const { colors = defaults, custom = false } = (value ?? {}) as Partial<ColorSettings>
  const ok =
    Array.isArray(colors) &&
    colors.length > 0 &&
    colors.every((o) => typeof o?.label === 'string' && typeof o?.color === 'string' && toHex(o.color) === o.color.toLowerCase()) &&
    typeof custom === 'boolean'
  if (!ok) throw new RangeError(`${name} must be true, false or { colors: [{ label, color: '#rrggbb' }], custom: boolean }`)
  return { colors: colors.map((o) => ({ label: o.label, color: o.color.toLowerCase() })), custom }
}

/** Builds a colour feature (text colour, highlight): a palette dropdown, an optional custom picker, one mark with a `color`. */
function colorFeature(opts: {
  name: string
  mark: string
  title: string
  noneLabel: string
  icon: string
  defaults: ColorOption[]
  /** The mark's HTML recipes, given a check for allowed colours. */
  spec: (allowed: (hex: string | null) => string | null, colors: ColorOption[]) => Pick<MarkSpec, 'parseDOM' | 'toDOM'>
}): Feature<ColorSettings> {
  return {
    name: opts.name,
    defaultOn: false,
    settings: (value) => readSettings(value, opts.name, opts.defaults),
    readAll: { colors: opts.defaults, custom: true },
    readHTML: () => readHsl,
    marks: ({ colors, custom }) => {
      // Allowed: a palette colour, or any '#rrggbb' when custom colours are on.
      const allowed = (hex: string | null) => (hex && (custom || colors.some((o) => o.color === hex)) ? hex : null)
      return {
        [opts.mark]: {
          attrs: {
            color: {
              validate: (color: unknown) => {
                if (typeof color !== 'string' || allowed(toHex(color)) !== color) throw new RangeError(`Colour not allowed: ${color}`)
              },
            },
          },
          ...opts.spec(allowed, colors),
        },
      }
    },
    toolbar: (schema, { colors, custom }) => {
      const type = schema.marks[opts.mark]
      const current = (state: EditorState) => markAttr(state, type, 'color') as string | null
      return {
        [opts.name]: {
          type: 'dropdown',
          title: opts.title,
          icon: opts.icon,
          indicator: current,
          options: [
            { label: opts.noneLabel, className: 'editor-option-none', run: setMark(type, null), active: (s) => current(s) === null },
            ...colors.map(({ label, color }) => ({ label, color, run: setMark(type, { color }), active: (s: EditorState) => current(s) === color })),
          ],
          custom: custom ? (color: string) => setMark(type, { color: toHex(color) ?? '#000000' }) : undefined,
        },
      }
    },
  }
}

/** Text colour: `<span style="color: #d32f2f">`. Opt-in. Settings: `true` or `{ colors: [...], custom: true }`. */
export const textColor = colorFeature({
  name: 'textColor',
  mark: 'textColor',
  title: 'Text color',
  noneLabel: 'Default',
  icon: icons.textColor,
  defaults: DEFAULT_TEXT_COLORS,
  spec: (allowed) => ({
    parseDOM: [
      {
        style: 'color',
        getAttrs: (value: string) => {
          const color = allowed(toHex(value))
          return color ? { color } : false
        },
      },
    ],
    toDOM: (mark) => ['span', { style: `color: ${mark.attrs.color}` }, 0],
  }),
})

/** Highlight: `<mark style="background-color: #fff59d">`. Opt-in. Settings: `true` or `{ colors: [...], custom: true }`. */
export const highlight = colorFeature({
  name: 'highlight',
  mark: 'highlight',
  title: 'Highlight',
  noneLabel: 'No highlight',
  icon: icons.highlight,
  defaults: DEFAULT_HIGHLIGHT_COLORS,
  spec: (allowed, colors) => ({
    parseDOM: [
      // A bare <mark> gets the first palette colour; one with a class has its colour elsewhere (another editor's CSS):
      // never invent one (read rules can map such classes).
      {
        tag: 'mark',
        getAttrs: (dom: HTMLElement) => {
          const color = allowed(toHex(dom.style.backgroundColor))
          return color ? { color } : dom.classList.length ? false : { color: colors[0].color }
        },
      },
      // Only on text (span, font): a background on a table, cell, paragraph or list fills its box, it isn't a highlight.
      // Low priority, so a span that is something else (a mention) stays that.
      ...['span', 'font'].map((tag) => ({
        tag,
        priority: 40,
        getAttrs: (dom: HTMLElement) => {
          const color = allowed(toHex(dom.style.backgroundColor))
          return color ? { color } : false
        },
      })),
    ],
    toDOM: (mark) => ['mark', { style: `background-color: ${mark.attrs.color}` }, 0],
  }),
})
