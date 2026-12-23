import type { MarkSpec } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { markAttr, setMark } from '../core/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

export interface ColorOption {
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

/** '#ABC', '#aabbcc' or 'rgb(170, 187, 204)' → '#aabbcc'. Anything else (names, transparent, url(...)) → null. */
export function toHex(value: string): string | null {
  const v = value.trim().toLowerCase()
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v)
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0*)?\s*)?\)$/.exec(v)
  if (rgb && rgb.slice(1).every((n) => Number(n) <= 255)) return '#' + rgb.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')
  return null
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
      // <mark> without an allowed colour gets the first palette colour.
      { tag: 'mark', getAttrs: (dom: HTMLElement) => ({ color: allowed(toHex(dom.style.backgroundColor)) ?? colors[0].color }) },
      {
        style: 'background-color',
        getAttrs: (value: string) => {
          const color = allowed(toHex(value))
          return color ? { color } : false
        },
      },
    ],
    toDOM: (mark) => ['mark', { style: `background-color: ${mark.attrs.color}` }, 0],
  }),
})
