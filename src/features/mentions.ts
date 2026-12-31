import { Plugin, PluginKey, TextSelection, type EditorState } from 'prosemirror-state'
import { Fragment, type Node, type NodeSpec, type NodeType } from 'prosemirror-model'
import type { EditorView, NodeView } from 'prosemirror-view'
import { Bubble } from '../engine/bubble.js'
import type { Content } from '../content.js'
import { cleanSrc } from '../engine/helpers.js'
import type { Feature, Shortcut } from '../registry/feature.js'

/** A suggestion from the app's `search`. Extra fields are allowed and ignored. */
export interface MentionItem {
  /** Your id for the person or thing, e.g. a user id. Saved with the mention: trust this one. */
  id: string
  /** The name shown, e.g. 'Ada Lovelace'. */
  label: string
  /** Avatar picture (safe image URLs only: http(s), same-site path, data:image). Without it: initials. */
  image?: string
  /** A second, smaller line, e.g. a job title or an email. */
  subtitle?: string
}

/** A mention in the document (this is all that's saved). */
export interface Mention {
  trigger: string
  id: string
  label: string
}

/** Where a trigger's suggestions come from: your list (filtered for you) or your own search. One of the two. */
export type MentionSource =
  | {
      /** A fixed list: filtered by label as the user types (case ignored), in your order. */
      items: MentionItem[]
      search?: never
    }
  | {
      /** Your search: an API call, anything. Called with what was typed after the trigger ('' at first). */
      search: (query: string) => Promise<MentionItem[]> | MentionItem[]
      items?: never
    }

/** One trigger character and its options (all optional except the source). */
export interface MentionOptions {
  /** Hex colour of this trigger's chips, e.g. '#7048e8'. Default: blue. */
  color?: string
  /** Hex colour per mention, e.g. by team; asked when the chip is drawn (also after loading). Wins over `color`. */
  getColor?: (mention: Mention) => string | null | undefined
  /** Characters to type before the list opens. Default 0 (it opens on the trigger). */
  minChars?: number
  /** Most suggestions shown. Default 8. */
  maxItems?: number
  /** The list's name for screen readers, e.g. 'People to mention'. Default 'Suggestions'. */
  label?: string
  /**
   * Search on across single spaces ('@Oliver B' finds Oliver Bennett), as chat apps do. Default false. The list
   * then closes when the search finds nobody (after a space), at two spaces in a row, on Escape, or when the cursor leaves.
   */
  allowSpaces?: boolean
}

/** A trigger in the full form: `{ trigger: '$', items }` or `{ trigger: '%', search }`. */
export type MentionTrigger = MentionSource & MentionOptions & {
  /** One character that isn't a space, e.g. '@', '#', '$'. */
  trigger: string
}

/** Called when a mention is clicked (or Enter on it), also in read-only, e.g. to open a profile. */
type OnClick = (mention: Mention) => void

/**
 * The mentions config, simplest first:
 * - a list: `[{ id, label }, …]` (trigger '@', filtered for you);
 * - one trigger with options: `{ items | search, trigger?: '@', color?, getColor?, minChars?, maxItems?, label?, onClick? }`;
 * - several triggers: `{ triggers: [{ trigger: '$', items }, { trigger: '%', search }], onClick? }`.
 */
export type MentionsConfig =
  | MentionItem[]
  | (MentionSource & MentionOptions & {
      /** The character that opens the list. Default '@'. */
      trigger?: string
      /** Called on a click on a mention, e.g. to open a profile. */
      onClick?: OnClick
    })
  | {
      /** One entry per character that opens a list: `[{ trigger: '@', items }, { trigger: '#', search }]`. */
      triggers: MentionTrigger[]
      /** Called on a click on a mention, e.g. to open a profile. */
      onClick?: OnClick
    }

interface Settings {
  triggers: { trigger: string; search: (query: string) => Promise<MentionItem[]> | MentionItem[]; color?: string; getColor?: MentionOptions['getColor']; minChars: number; maxItems: number; label: string; allowSpaces: boolean }[]
  onClick?: OnClick
}
type TriggerSettings = Settings['triggers'][number]

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const isHex = (value: unknown): value is string => typeof value === 'string' && HEX.test(value)
/** ids and labels: text, not empty, not huge. */
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= 500
const DEBOUNCE = 200

/** Matches by label, case ignored, keeping the list's order. */
const filterItems = (items: MentionItem[]) => (query: string) => {
  const q = query.toLowerCase()
  return items.filter((item) => item.label.toLowerCase().includes(q))
}

function settings(value: unknown): Settings {
  if (value === true) return { triggers: [] } // only show mentions (any trigger), no suggestions: read-only pages, contentToHTML
  const bad = (why: string) => new RangeError(`mentions: ${why}. Give a list [{ id, label }], { items | search, … } or { triggers: [{ trigger, items | search }] }`)
  if (Array.isArray(value)) value = { items: value } // the simplest form: just a list
  const config = value as Record<string, unknown> | null
  if (!config || typeof config !== 'object') throw bad('not a mentions config')
  const onClick = config.onClick
  if (onClick !== undefined && typeof onClick !== 'function') throw bad('onClick must be a function')
  const OPTIONS = ['items', 'search', 'trigger', 'color', 'getColor', 'minChars', 'maxItems', 'label', 'allowSpaces']
  let list: unknown[]
  if ('triggers' in config) {
    if (Object.keys(config).some((k) => k !== 'triggers' && k !== 'onClick')) throw bad('with triggers, only onClick goes next to it (the rest goes in each trigger)')
    if (!Array.isArray(config.triggers) || !config.triggers.length) throw bad('triggers must be a list of at least one trigger')
    list = config.triggers
  } else {
    if (Object.keys(config).some((k) => k !== 'onClick' && !OPTIONS.includes(k))) throw bad('unknown option')
    const { onClick: _, ...one } = config
    list = [{ trigger: '@', ...one }]
  }
  const seen = new Set<string>()
  const triggers = list.map((raw) => {
    const t = raw as Record<string, unknown> | null
    if (!t || typeof t !== 'object' || Array.isArray(t)) throw bad('each trigger must be an object')
    if (Object.keys(t).some((k) => !OPTIONS.includes(k))) throw bad('unknown trigger option')
    if (typeof t.trigger !== 'string' || [...t.trigger].length !== 1 || /\s/.test(t.trigger)) throw bad('trigger must be one character that is not a space')
    if (seen.has(t.trigger)) throw bad(`trigger "${t.trigger}" is given twice`)
    seen.add(t.trigger)
    if ((t.items === undefined) === (t.search === undefined)) throw bad('give each trigger either items (a list) or search (a function), not both')
    if (t.search !== undefined && typeof t.search !== 'function') throw bad('search must be a function')
    if (t.items !== undefined && (!Array.isArray(t.items) || !t.items.every((item) => item && isText(item.id) && isText(item.label)))) {
      throw bad('items must be a list of { id, label } (text)')
    }
    if (t.color !== undefined && !isHex(t.color)) throw bad('color must be a hex colour like #7048e8')
    if (t.getColor !== undefined && typeof t.getColor !== 'function') throw bad('getColor must be a function')
    if (t.label !== undefined && !isText(t.label)) throw bad('label must be a text, e.g. "People to mention"')
    if (t.allowSpaces !== undefined && typeof t.allowSpaces !== 'boolean') throw bad('allowSpaces must be true or false')
    const count = (v: unknown, min: number, fallback: number) => {
      if (v === undefined) return fallback
      if (!Number.isInteger(v) || (v as number) < min || (v as number) > 50) throw bad(`minChars / maxItems must be whole numbers (${min}–50)`)
      return v as number
    }
    const search = (t.search as TriggerSettings['search'] | undefined) ?? filterItems(t.items as MentionItem[])
    return {
      trigger: t.trigger,
      search,
      color: t.color as string | undefined,
      getColor: t.getColor as MentionOptions['getColor'],
      minChars: count(t.minChars, 0, 0),
      maxItems: count(t.maxItems, 1, 8),
      label: (t.label as string | undefined) ?? 'Suggestions',
      allowSpaces: t.allowSpaces === true,
    }
  })
  return { triggers, onClick: onClick as OnClick | undefined }
}

/** The colour of a chip: `getColor` (if it gives a hex), else the trigger's `color`, else none (CSS default blue). */
function colorOf(triggers: TriggerSettings[], mention: Mention): string | null {
  const t = triggers.find((x) => x.trigger === mention.trigger)
  try {
    const own = t?.getColor?.(mention)
    if (isHex(own)) return own
  } catch {
    // the app's getColor failed: use the default
  }
  return t?.color ?? null
}

/** A configured trigger; with no triggers (mentions: true), any one non-space character. */
const knownTrigger = (s: Settings) => (trigger: unknown) =>
  s.triggers.length ? s.triggers.some((t) => t.trigger === trigger) : typeof trigger === 'string' && [...trigger].length === 1 && !/\s/.test(trigger)

const WORD_CHAR = /[\p{L}\p{N}_]/u
/**
 * Loaded text → mentions again (`setContent(markdown, { format: 'markdown', mentions })`): each `@label` of a given
 * mention, as a whole word, becomes that mention; the longest first, never inside code. Unknown triggers stay text.
 */
function restoreMentions(doc: Node, type: NodeType, value: unknown, known: (trigger: unknown) => boolean): Node {
  if (!Array.isArray(value) || !value.every((m) => m && isText(m.trigger) && isText(m.id) && isText(m.label)))
    throw new TypeError('mentions must be a list of { trigger, id, label }, e.g. from mentionsOf()')
  const byText = new Map<string, Mention>()
  for (const m of value as Mention[]) if (known(m.trigger) && !byText.has(m.trigger + m.label)) byText.set(m.trigger + m.label, m)
  if (!byText.size) return doc
  const texts = [...byText.keys()].sort((a, b) => b.length - a.length)
  const find = new RegExp(texts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gu')
  const inText = (node: Node): Node[] => {
    if (!node.isText || node.marks.some((m) => m.type.spec.code)) return [node]
    const text = node.text!
    const out: Node[] = []
    let last = 0
    for (const match of text.matchAll(find)) {
      const end = match.index! + match[0].length
      if (WORD_CHAR.test(text[match.index! - 1] ?? '') || WORD_CHAR.test(text[end] ?? '')) continue // whole words only
      if (match.index! > last) out.push(node.cut(last, match.index))
      const { trigger, id, label } = byText.get(match[0])!
      out.push(type.create({ trigger, id, label }, null, node.marks))
      last = end
    }
    if (!out.length) return [node]
    if (last < text.length) out.push(node.cut(last))
    return out
  }
  const map = (node: Node): Node => {
    if (node.isLeaf || node.type.spec.code) return node
    const children: Node[] = []
    node.forEach((child) => children.push(...(node.isTextblock ? inText(child) : [map(child)])))
    const content = Fragment.from(children)
    return node.type.validContent(content) ? node.copy(content) : node
  }
  return map(doc)
}

const mentionOf = (node: Node): Mention => ({ trigger: node.attrs.trigger, id: node.attrs.id, label: node.attrs.label })

/** Every mention in saved JSON (each trigger + id once, in order), e.g. to send notifications. Trust `id`, not `label`. */
export function mentionsOf(content: Content): Mention[] {
  const found = new Map<string, Mention>()
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const { type, attrs, content: children } = node as { type?: unknown; attrs?: Record<string, unknown>; content?: unknown }
    if (type === 'mention' && attrs && isText(attrs.trigger) && isText(attrs.id) && isText(attrs.label)) {
      const key = `${attrs.trigger}\u0000${attrs.id}`
      if (!found.has(key)) found.set(key, { trigger: attrs.trigger, id: attrs.id, label: attrs.label })
    }
    if (Array.isArray(children)) children.forEach(walk)
  }
  walk(content?.doc)
  return [...found.values()]
}

/** The open list: where the trigger is, which one, what was typed after it, the highlighted row. */
interface Open {
  from: number
  trigger: string
  query: string
  index: number
}
/** `closedAt`: a trigger closed with Escape (or picked) stays closed until the user types a new one. */
interface State {
  open: Open | null
  closedAt: number | null
}
type Meta = { close: true } | { index: number }

/** The trigger right before the cursor (at a word start, nothing but non-space characters after it), or null. */
function findTrigger(state: EditorState, triggers: TriggerSettings[]): Omit<Open, 'index'> | null {
  const { selection } = state
  if (!selection.empty || !(selection instanceof TextSelection)) return null
  const $from = selection.$from
  if (!$from.parent.isTextblock || $from.parent.type.spec.code || $from.marks().some((m) => m.type.spec.code)) return null
  // One character per position (inline nodes as one placeholder), so string offsets are document offsets.
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼')
  const match = /(^|\s)(\S)(\S*)$/.exec(text)
  if (match && triggers.some((t) => t.trigger === match[2]) && !match[3].includes('￼'))
    return { from: $from.start() + match.index + match[1].length, trigger: match[2], query: match[3] }
  // allowSpaces: the last such trigger at a word start, then single spaces only (two in a row end it), not too far back
  const spaced = triggers.filter((t) => t.allowSpaces).map((t) => ({ t, at: text.lastIndexOf(t.trigger) })).sort((a, b) => b.at - a.at)[0]
  if (!spaced || spaced.at < 0 || /\S/.test(text[spaced.at - 1] ?? ' ')) return null
  const query = text.slice(spaced.at + spaced.t.trigger.length)
  if (query.length > 60 || !/^\S(?:\S| (?! ))*$/.test(query) || query.includes('￼')) return null
  return { from: $from.start() + spaced.at, trigger: spaced.t.trigger, query }
}

/** A chip in the editor: coloured, and focusable in read-only when there's an onClick. */
class ChipView implements NodeView {
  dom: HTMLElement
  constructor(node: Node, view: EditorView, triggers: TriggerSettings[]) {
    const mention = mentionOf(node)
    this.dom = view.dom.ownerDocument.createElement('span')
    this.dom.className = 'editor-mention'
    this.dom.dataset.mention = ''
    this.dom.dataset.trigger = mention.trigger
    this.dom.dataset.id = mention.id
    this.dom.textContent = mention.trigger + mention.label // text only, never HTML
    const color = colorOf(triggers, mention)
    if (color) this.dom.style.setProperty('--re-mention-color', color)
  }
  ignoreMutation = () => true // tabindex / role are set by the plugin in read-only
}

let lists = 0

/**
 * Mentions: a trigger (`@`, `#`…) at a word start opens suggestions from the app's `search`; picking one inserts a chip
 * (one atomic item) saved as `{ trigger, id, label }`. `mentionsOf(content)` lists them. Opt-in.
 */
export const mentions: Feature<Settings> = {
  name: 'mentions',
  defaultOn: false,
  settings,
  nodes: (s) => {
    const known = knownTrigger(s)
    const check = (name: string, ok: (v: unknown) => boolean) => ({
      validate: (value: unknown) => {
        if (!ok(value)) throw new RangeError(`Invalid mention ${name}: ${String(value)}`)
      },
    })
    const spec: NodeSpec = {
      group: 'inline',
      inline: true,
      atom: true,
      selectable: false,
      attrs: { trigger: check('trigger', known), id: check('id', isText), label: check('label', isText) },
      leafText: (node) => node.attrs.trigger + node.attrs.label, // word count, plain-text copy
      // Only a valid mention of a configured trigger; anything else stays plain text (its text is kept).
      parseDOM: [
        {
          tag: 'span[data-mention]',
          getAttrs: (dom: HTMLElement) => {
            const trigger = dom.getAttribute('data-trigger')
            const id = dom.getAttribute('data-id')
            const text = (dom.textContent ?? '').trim()
            const label = trigger && text.startsWith(trigger) ? text.slice(trigger.length).trim() : text
            return known(trigger) && isText(id) && isText(label) ? { trigger, id, label } : false
          },
        },
      ],
      toDOM: (node) => ['span', { 'data-mention': '', 'data-trigger': node.attrs.trigger, 'data-id': node.attrs.id }, node.attrs.trigger + node.attrs.label],
    }
    return { mention: spec }
  },
  loadOptions: (schema, s) => ({ mentions: (doc, value) => restoreMentions(doc, schema.nodes.mention, value, knownTrigger(s)) }),
  plugins: (schema, s) => {
    const key = new PluginKey<State>('mentions')
    const id = `editor-mentions-${++lists}`
    // Suggestions for the open list (one editor per plugin): filled by the async search in the view.
    let items: MentionItem[] = []
    const triggerOf = (open: Open) => s.triggers.find((t) => t.trigger === open.trigger)!

    const pick = (view: EditorView, item: MentionItem) => {
      const open = key.getState(view.state)?.open
      if (!open || !isText(item?.id) || !isText(item?.label)) return
      const node = schema.nodes.mention.create({ trigger: open.trigger, id: item.id, label: item.label.trim() })
      const tr = view.state.tr.replaceWith(open.from, view.state.selection.from, [node, schema.text(' ')])
      view.dispatch(tr.setSelection(TextSelection.create(tr.doc, open.from + 2)).setMeta(key, { close: true }).scrollIntoView())
      view.focus()
    }

    const onClick = s.onClick
    const clicked = (view: EditorView, target: EventTarget | null) => {
      const chip = target instanceof Element ? target.closest('.editor-mention') : null
      if (!onClick || !chip || !view.dom.contains(chip)) return false
      const node = view.state.doc.nodeAt(view.posAtDOM(chip, 0))
      if (node?.type !== schema.nodes.mention) return false
      onClick(mentionOf(node))
      return true
    }

    return [
      new Plugin<State>({
        key,
        shortcuts: (s.triggers.length ? [['While typing', 'Mention someone', s.triggers.map((t) => t.trigger).join(' / ')]] : []) satisfies Shortcut[],
        state: {
          init: (config) => {
            // `/` belongs to the slash menu when it's on (its plugin key is 'slashMenu$…').
            const slashMenuOn = config.plugins?.some((p) => /^slashMenu\$/.test((p as unknown as { key: string }).key))
            if (slashMenuOn && s.triggers.some((t) => t.trigger === '/')) throw new RangeError('mentions: "/" is the slash menu\'s key; use another trigger')
            return { open: null, closedAt: null }
          },
          apply(tr, value, _old, state) {
            const meta = tr.getMeta(key) as Meta | undefined
            if (meta && 'close' in meta) return { open: null, closedAt: value.open?.from ?? null }
            if (meta && 'index' in meta) return value.open ? { ...value, open: { ...value.open, index: meta.index } } : value
            if (!tr.docChanged && !tr.selectionSet) return value
            const closedAt = value.closedAt === null ? null : tr.mapping.map(value.closedAt)
            const found = findTrigger(state, s.triggers)
            if (!found || found.from === closedAt) return { open: null, closedAt: found ? closedAt : null }
            const same = value.open && value.open.from === tr.mapping.map(value.open.from) && value.open.query === found.query
            return { open: { ...found, index: same ? value.open!.index : 0 }, closedAt }
          },
        },
        props: {
          nodeViews: { mention: (node, view) => new ChipView(node, view, s.triggers) },
          handleKeyDown(view, event) {
            const open = key.getState(view.state)?.open
            if (!open || open.query.length < triggerOf(open).minChars) return false // no list shown
            if (event.key === 'Escape') {
              view.dispatch(view.state.tr.setMeta(key, { close: true }))
              return true
            }
            if (!items.length) return false // loading / no results: keys work as usual
            const count = items.length
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              view.dispatch(view.state.tr.setMeta(key, { index: (open.index + (event.key === 'ArrowDown' ? 1 : -1) + count) % count }))
            } else if (event.key === 'Enter' || event.key === 'Tab') pick(view, items[Math.min(open.index, count - 1)])
            else return false
            return true
          },
          handleDOMEvents: {
            click: (view, event) => clicked(view, event.target),
            keydown: (view, event) => {
              // A focused chip in read-only: Enter / Space "clicks" it.
              if ((event.key !== 'Enter' && event.key !== ' ') || view.editable || !clicked(view, event.target)) return false
              event.preventDefault()
              return true
            },
          },
          // Focus stays in the text; screen readers hear the highlighted suggestion (combobox pattern).
          attributes: (state): Record<string, string> => {
            const open = key.getState(state)?.open
            return open && items.length ? { 'aria-controls': id, 'aria-activedescendant': `${id}-${Math.min(open.index, items.length - 1)}` } : {}
          },
        },
        view(view) {
          const doc = view.dom.ownerDocument
          const bubble = new Bubble(view, () => view.dispatch(view.state.tr.setMeta(key, { close: true })))
          bubble.dom.classList.add('editor-mentions-bubble')
          bubble.dom.id = id
          let status: 'loading' | 'done' | 'error' = 'done'
          let asked = '' // trigger + query of the last search
          let listAt: number | null = null // where the shown list's trigger is (typing on in it keeps what still fits)
          let ticket = 0 // answers to older searches are ignored
          let timer: ReturnType<typeof setTimeout> | undefined
          let editable: boolean | null = null

          const row = (className: string, text: string) => Object.assign(doc.createElement('div'), { className, textContent: text })
          const draw = () => {
            const open = key.getState(view.state)?.open
            if (!open || open.query.length < triggerOf(open).minChars) return bubble.hide()
            const list = doc.createElement('div')
            list.className = 'editor-mentions-list'
            if (status === 'loading' && !items.length) list.append(row('editor-mentions-note', 'Loading…'))
            else if (status === 'error') list.append(row('editor-mentions-note', "Couldn't load"))
            else if (!items.length) list.append(row('editor-mentions-note', 'No results'))
            const index = Math.min(open.index, items.length - 1)
            items.forEach((item, i) => {
              const option = doc.createElement('div')
              option.id = `${id}-${i}`
              option.className = 'editor-mentions-item'
              option.setAttribute('role', 'option')
              option.setAttribute('aria-selected', String(i === index))
              const src = cleanSrc(item.image)
              const avatar = src ? Object.assign(doc.createElement('img'), { className: 'editor-mentions-avatar', alt: '', src }) : row('editor-mentions-avatar', initials(item.label))
              const text = doc.createElement('div')
              text.className = 'editor-mentions-text'
              text.append(row('editor-mentions-label', item.label))
              if (typeof item.subtitle === 'string' && item.subtitle) text.append(row('editor-mentions-subtitle', item.subtitle))
              option.append(avatar, text)
              option.addEventListener('click', () => pick(view, item))
              list.append(option)
            })
            bubble.show([list], open.from, open.from, triggerOf(open).label, 'listbox')
            list.children[index]?.scrollIntoView?.({ block: 'nearest' })
          }

          const search = (open: Open) => {
            const trigger = triggerOf(open)
            const mine = ++ticket
            status = 'loading'
            Promise.resolve()
              .then(() => trigger.search(open.query))
              .then(
                (found) => {
                  if (mine !== ticket) return // an older search: a newer one is on its way
                  items = (Array.isArray(found) ? found : []).filter((item) => item && isText(item.id) && isText(item.label)).slice(0, trigger.maxItems)
                  status = 'done'
                },
                () => {
                  if (mine !== ticket) return
                  items = []
                  status = 'error'
                },
              )
              .then(() => {
                if (mine !== ticket) return
                // allowSpaces: nobody found after a space = not a mention; closed until a new trigger (no more searches)
                const closing = status === 'done' && !items.length && trigger.allowSpaces && open.query.includes(' ')
                view.dispatch(view.state.tr.setMeta(key, closing ? { close: true } : { index: 0 })) // redraws, updates aria-activedescendant
              })
          }

          const update = () => {
            // Read-only: chips with an onClick can be focused with Tab (Enter clicks them).
            if (onClick && editable !== view.editable) {
              editable = view.editable
              view.dom.querySelectorAll<HTMLElement>('.editor-mention').forEach((chip) => {
                if (editable) {
                  chip.removeAttribute('tabindex')
                  chip.removeAttribute('role')
                } else {
                  chip.tabIndex = 0
                  chip.setAttribute('role', 'button')
                }
              })
            }
            const open = key.getState(view.state)?.open
            const now = open && open.query.length >= triggerOf(open).minChars ? open.trigger + open.query : ''
            if (now !== asked) {
              asked = now
              clearTimeout(timer)
              ticket++ // what's on the way is out of date
              // Typing on in the same list: keep the people shown whose name still has what's typed (no "Loading…"
              // flash, and Enter never picks someone who no longer fits) until the new answer comes
              const query = open?.query.toLowerCase() ?? ''
              items = open && now && open.from === listAt ? items.filter((item) => item.label.toLowerCase().includes(query)) : []
              listAt = open && now ? open.from : null
              if (open && now) {
                status = 'loading'
                timer = setTimeout(() => search(open), DEBOUNCE)
              }
            }
            draw()
          }
          update()
          return {
            update: (v, prev) => {
              if (v.state.doc !== prev.doc) editable = null // new chips: set read-only focus again
              update()
            },
            destroy: () => {
              clearTimeout(timer)
              ticket++
              bubble.destroy()
            },
          }
        },
      }),
    ]
  },
}

/** Up to two initials: 'Ada Lovelace' → 'AL'. */
const initials = (label: string) =>
  label
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join('')
    .toUpperCase()
