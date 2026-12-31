import type { NodeType } from 'prosemirror-model'
import type { Command, EditorState } from 'prosemirror-state'
import { andThen, findList, toggleList } from '../engine/helpers.js'
import type { BlockStyle, DropdownField, DropdownOption, Feature, ToolbarControl } from '../registry/feature.js'

export type NumberedListStyle = 'decimal' | 'lower-alpha' | 'upper-alpha' | 'lower-roman' | 'upper-roman'
export type BulletListStyle = 'disc' | 'circle' | 'square'

/** Tooltip / screen reader name, and the three markers drawn in the preview tile. */
const NUMBERED: Record<NumberedListStyle, [string, string[]]> = {
  decimal: ['Numbers (1, 2, 3)', ['1.', '2.', '3.']],
  'lower-alpha': ['Lowercase letters (a, b, c)', ['a.', 'b.', 'c.']],
  'upper-alpha': ['Uppercase letters (A, B, C)', ['A.', 'B.', 'C.']],
  'lower-roman': ['Lowercase Roman (i, ii, iii)', ['i.', 'ii.', 'iii.']],
  'upper-roman': ['Uppercase Roman (I, II, III)', ['I.', 'II.', 'III.']],
}
const dot = (fill: boolean) => (y: number) => `<circle cx="6" cy="${y - 3}" r="2.6" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.3"'}/>`
const BULLET: Record<BulletListStyle, [string, (y: number) => string]> = {
  disc: ['Filled circle', dot(true)],
  circle: ['Empty circle', dot(false)],
  square: ['Square', (y) => `<rect x="3.4" y="${y - 5.6}" width="5.2" height="5.2" fill="currentColor"/>`],
}

/** A small picture of a list in this style: three markers, each followed by a grey line of "text". Our own SVG. */
function tile(marker: (y: number, i: number) => string): string {
  const rows = [10, 21, 32].map((y, i) => `${marker(y, i)}<rect x="17" y="${y - 4.2}" width="22" height="2.6" rx="1.3" fill="currentColor" opacity=".25"/>`).join('')
  return `<svg viewBox="0 0 40 36" width="40" height="36" aria-hidden="true">${rows}</svg>`
}
const numberTile = (markers: string[]) =>
  tile((y, i) => `<text x="14" y="${y}" text-anchor="end" font-size="9.5" font-family="sans-serif" font-weight="600" fill="currentColor">${markers[i]}</text>`)
/** The old HTML `type` attribute (`<ol type="a">`, also what word processors paste). */
const HTML_TYPE: Record<string, string> = { '1': 'decimal', a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman', disc: 'disc', circle: 'circle', square: 'square' }

interface ListStyleSettings {
  numbered: NumberedListStyle[]
  bullet: BulletListStyle[]
  /** "Start at" number box in the numbered menu (`<ol start="5">`). */
  startAt: boolean
  /** "Reverse order" switch in the numbered menu (`<ol reversed>`: 3, 2, 1). */
  reversed: boolean
}

/** What the browser shows for a list without a style: 1. 2. 3., and bullets by nesting level (●, then ○, then ■). */
function shownStyle(state: EditorState, list: NonNullable<ReturnType<typeof findList>>): string {
  if (list.node.attrs.listStyle) return list.node.attrs.listStyle
  if (list.node.type.name === 'ordered_list') return 'decimal'
  let level = 0
  for (let depth = list.depth - 1; depth > 0; depth--) if (state.selection.$from.node(depth).type.isInGroup('list')) level++
  return (['disc', 'circle'] as const)[level] ?? 'square'
}

/** Sets an attribute of the nearest list around the cursor, if it is of this type. */
const setListAttr =
  (type: NodeType, attr: string, value: unknown): Command =>
  (state, dispatch) => {
    const list = findList(state)
    if (list?.node.type !== type) return false
    if (dispatch) dispatch(state.tr.setNodeAttribute(list.pos, attr, value))
    return true
  }

/** An attribute of the nearest list, when it is of this type; null otherwise (then the field is hidden). */
const listAttr = (state: EditorState, type: NodeType, attr: string) => {
  const list = findList(state)
  return list?.node.type === type ? list.node.attrs[attr] : null
}

/** Set the style of the list at the cursor; outside a list of this type, make one first (one Undo step). */
function setListStyle(type: NodeType, style: string): Command {
  const set = setListAttr(type, 'listStyle', style)
  return (state, dispatch) => (findList(state)?.node.type === type ? set : andThen(toggleList(type), set))(state, dispatch)
}

function settingsList<T extends string>(value: unknown, known: Record<T, unknown>, name: string): T[] {
  if (value === undefined) return Object.keys(known) as T[]
  if (!Array.isArray(value) || !value.every((v) => v in known)) throw new RangeError(`listStyles.${name} must be a list of: ${Object.keys(known).join(', ')}`)
  return value
}

/**
 * List styles: a small ▾ next to the Bullet / Numbered list buttons picks the style of that list
 * (1 / a / A / i / I, ● / ○ / ■). Saved as `attrs: { listStyle: 'lower-alpha' }` on the list, written as
 * `style="list-style-type: lower-alpha"`. Each nested list has its own style. Needs `lists`. Opt-in.
 * Settings: `{ numbered: ['decimal', 'lower-alpha'], bullet: ['disc', 'square'] }` = only those.
 * The numbered menu also has "Start at" and "Reverse order" (turn off with `{ startAt: false, reversed: false }`).
 * Reversed is saved as `reversed: true` on the list and written as `<ol reversed>`.
 */
export const listStyles: Feature<ListStyleSettings> = {
  name: 'listStyles',
  defaultOn: false,
  settings: (value) => {
    const config = value === true ? {} : (value as Record<string, unknown>)
    if (typeof config !== 'object' || config === null) throw new RangeError("listStyles must be true, false or { numbered: ['decimal', 'lower-alpha'], bullet: ['disc'], startAt?: false, reversed?: false }")
    const flag = (name: 'startAt' | 'reversed') => {
      if (config[name] !== undefined && typeof config[name] !== 'boolean') throw new RangeError(`listStyles.${name} must be true or false`)
      return config[name] !== false
    }
    return { numbered: settingsList(config.numbered, NUMBERED, 'numbered'), bullet: settingsList(config.bullet, BULLET, 'bullet'), startAt: flag('startAt'), reversed: flag('reversed') }
  },
  blockStyles: ({ numbered, bullet, reversed }): Record<string, BlockStyle> => ({
    ...(reversed && {
      reversed: {
        nodes: ['ordered_list'],
        default: false,
        validate: (value) => {
          if (typeof value !== 'boolean') throw new RangeError(`Invalid list reversed: ${value}`)
        },
        parse: (dom) => dom.hasAttribute('reversed'),
        attrs: () => ({ reversed: '' }),
      },
    }),
    listStyle: {
      nodes: ['bullet_list', 'ordered_list'],
      default: null,
      validate: (value) => {
        if (value !== null && !(numbered as string[]).includes(value as string) && !(bullet as string[]).includes(value as string)) {
          throw new RangeError(`Invalid list style: ${value}`)
        }
      },
      parse: (dom) => {
        const style = dom.style.listStyleType || HTML_TYPE[dom.getAttribute('type') ?? '']
        const allowed: string[] = dom.nodeName === 'OL' ? numbered : bullet
        return allowed.includes(style) ? style : null
      },
      css: (value) => `list-style-type: ${value}`,
    },
  }),
  toolbar: (schema, { numbered, bullet, startAt, reversed }) => {
    const controls: Record<string, ToolbarControl> = {}
    const picker = (type: NodeType | undefined, styles: string[], look: (style: string) => [string, string], title: string) => {
      if (!type || !styles.length) return
      const options: DropdownOption[] = styles.map((style) => ({
        label: look(style)[0],
        icon: look(style)[1],
        run: setListStyle(type, style),
        active: (state) => {
          const list = findList(state)
          return list?.node.type === type && shownStyle(state, list) === style
        },
      }))
      return { type: 'dropdown' as const, title, split: true, options }
    }
    const { ordered_list } = schema.nodes
    const fields: DropdownField[] = []
    if (ordered_list && startAt) {
      fields.push({ type: 'number', label: 'Start at', min: 0, value: (s) => listAttr(s, ordered_list, 'order'), run: (n) => setListAttr(ordered_list, 'order', n) })
    }
    if (ordered_list && reversed) {
      fields.push({ type: 'switch', label: 'Reverse order', value: (s) => listAttr(s, ordered_list, 'reversed'), run: (on) => setListAttr(ordered_list, 'reversed', on) })
    }
    const bulletPicker = picker(schema.nodes.bullet_list, bullet, (s) => [BULLET[s as BulletListStyle][0], tile(BULLET[s as BulletListStyle][1])], 'Bullet list style')
    const numberedPicker = picker(schema.nodes.ordered_list, numbered, (s) => [NUMBERED[s as NumberedListStyle][0], numberTile(NUMBERED[s as NumberedListStyle][1])], 'Numbered list style')
    if (bulletPicker) controls.bulletListStyle = bulletPicker
    if (numberedPicker) controls.numberedListStyle = { ...numberedPicker, fields, fieldsTitle: 'Numbering' }
    return controls
  },
}
