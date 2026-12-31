import { Plugin, PluginKey, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { Bubble } from '../engine/bubble.js'
import { icon } from '../icons.js'
import type { Feature, Shortcut, ToolbarControl } from '../registry/feature.js'

/** One entry of the menu. `name` is searched too (e.g. h2, bulletList). */
interface Item {
  name: string
  label: string
  icon?: string
  /** A text icon from the config (a template's emoji); set as text, never HTML. */
  symbol?: string
  run: Command
}

/** The menu's state while open: where the `/` is, what was typed after it, the highlighted item (any number: see `current`). */
interface Slash {
  from: number
  query: string
  index: number
}

type Meta = { index: number } | { close: true }

/** Our own small text icon, e.g. H1 or ¶. */
const textIcon = (text: string) => icon(`<text x="10" y="14.5" text-anchor="middle" font-size="${text.length > 1 ? 9 : 13}" font-weight="700" font-family="sans-serif" fill="currentColor" stroke="none">${text}</text>`)

/** The blocks to insert, from the toolbar controls of the features that are on (fixed order). */
function menuItems(controls: Record<string, ToolbarControl>): Item[] {
  const items: Item[] = []
  const button = (name: string, label: string) => {
    const control = controls[name]
    if (control?.type === 'button') items.push({ name, label, icon: control.icon as string, run: control.run }) // named features: our SVGs
  }
  const heading = controls.heading
  if (heading?.type === 'dropdown') {
    for (const option of heading.options) {
      const level = /\d$/.exec(option.label)?.[0]
      items.push(level ? { name: `h${level}`, label: option.label, icon: textIcon(`H${level}`), run: option.run } : { name: 'paragraph', label: 'Text', icon: textIcon('¶'), run: option.run })
    }
  }
  button('ai', 'Ask AI')
  button('bulletList', 'Bullet list')
  button('numberedList', 'Numbered list')
  button('checklist', 'Checklist')
  button('blockquote', 'Quote')
  const callout = controls.callout
  if (callout?.type === 'dropdown') for (const option of callout.options) if (!option.divider) items.push({ name: 'callout', label: `${option.label} callout`, icon: callout.icon, run: option.run })
  const code = controls.codeBlock
  const plain = code?.type === 'dropdown' ? code.options.find((o) => o.label === 'Plain text') : undefined
  if (code?.type === 'dropdown' && plain) items.push({ name: 'codeBlock', label: 'Code block', icon: code.icon, run: plain.run })
  button('horizontalLine', 'Horizontal line')
  const table = controls.insertTable
  if (table?.type === 'dropdown' && table.grid) items.push({ name: 'insertTable', label: 'Table', icon: table.icon, run: table.grid.run(3, 3) })
  const columns = controls.columns
  if (columns?.type === 'dropdown') for (const option of columns.options) items.push({ name: 'columns', label: option.label.replace(/^\w/, (c) => c.toUpperCase()), icon: option.icon, run: option.run })
  button('insertImage', 'Image')
  button('insertVideo', 'Video')
  button('insertFile', 'File')
  const templates = controls.insertTemplate
  if (templates?.type === 'dropdown') {
    for (const option of templates.options) items.push({ name: 'template', label: option.label, icon: option.symbol ? undefined : templates.icon, symbol: option.symbol, run: option.run })
  }
  return items
}

/**
 * Where a `/` was just typed: the cursor is right after it, at the line start or after a space ("and/or" and web
 * addresses don't count), and not in code. Read from the text, not from key events, so Android keyboards work too.
 */
const typedSlash = (state: EditorState): number | null => {
  const { empty, $from } = state.selection
  if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return null
  if ((state.storedMarks ?? $from.marks()).some((mark) => mark.type.spec.code)) return null
  const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 2), $from.parentOffset, undefined, '￼')
  return /(^|\s)\/$/.test(before) ? $from.pos - 1 : null
}

let menus = 0

/**
 * Slash menu: `/` at the start of a line or after a space opens a list of blocks to insert under the cursor; typing
 * filters it (`/tab` → Table). ↑/↓ choose, Enter or a click inserts (the `/text` is removed), Escape closes and keeps
 * the text. Closes when nothing matches. Only the features that are on; never in code or read-only. Opt-in.
 */
export const slashMenu: Feature = {
  name: 'slashMenu',
  defaultOn: false,
  plugins: (_schema, _settings, controls) => {
    const items = menuItems(controls)
    const key = new PluginKey<Slash | null>('slashMenu')
    const id = `editor-slash-${++menus}`
    const named = (query: string) => {
      const q = query.toLowerCase()
      return items.filter((item) => item.label.toLowerCase().includes(q) || item.name.toLowerCase().includes(q))
    }
    /** The items that match and can run here. Only with a finished state (view, keys): never inside `apply`, where the
     * state is still being built and later plugins' states don't exist yet (running a command there can crash them). */
    const matches = (state: EditorState, query: string) => named(query).filter((item) => item.run(state))
    /** The shown items and the highlighted one (the index wraps around the list). */
    const current = (state: EditorState) => {
      const slash = key.getState(state)
      const list = slash ? matches(state, slash.query) : []
      return list.length ? { list, index: ((slash!.index % list.length) + list.length) % list.length } : null
    }
    const pick = (view: EditorView, item: Item) => {
      const slash = key.getState(view.state)
      if (!slash) return
      view.dispatch(view.state.tr.delete(slash.from, view.state.selection.from).setMeta(key, { close: true }))
      item.run(view.state, view.dispatch, view)
      view.focus()
    }

    return [
      new Plugin<Slash | null>({
        key,
        shortcuts: [['While typing', 'Insert menu (at a line start)', '/']] satisfies Shortcut[],
        state: {
          init: () => null,
          apply(tr, value, _old, state) {
            const meta = tr.getMeta(key) as Meta | undefined
            if (meta && 'close' in meta) return null
            const slash = !value && tr.docChanged ? typedSlash(state) : null
            const opening = slash !== null
            if (opening) value = { from: slash, query: '', index: 0 }
            if (!value) return null
            // Still open while the cursor is right after "/query" on the same line. (The open step's position is already final.)
            const from = opening ? value.from : tr.mapping.map(value.from)
            const { empty, $from } = state.selection
            if (!empty || from < $from.start() || $from.pos <= from) return null
            const text = state.doc.textBetween(from, $from.pos, '\n', '￼')
            if (!text.startsWith('/') || /\n|￼/.test(text)) return null
            const query = text.slice(1)
            if (!named(query).length) return null // nothing by that name (what can run here is checked when drawn)
            const index = meta && 'index' in meta ? meta.index : query === value.query ? value.index : 0
            return { from, query, index }
          },
        },
        props: {
          handleKeyDown(view, event) {
            const shown = current(view.state)
            if (!shown) return false // closed, or nothing that can run here: keys work as usual
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') view.dispatch(view.state.tr.setMeta(key, { index: shown.index + (event.key === 'ArrowDown' ? 1 : -1) }))
            else if (event.key === 'Enter') pick(view, shown.list[shown.index])
            else if (event.key === 'Escape') view.dispatch(view.state.tr.setMeta(key, { close: true }))
            else return false
            return true
          },
          // Focus stays in the text; screen readers hear the highlighted item (combobox pattern).
          attributes: (state): Record<string, string> => {
            const shown = current(state)
            return shown ? { 'aria-controls': id, 'aria-activedescendant': `${id}-${shown.index}` } : {}
          },
        },
        view(view) {
          const bubble = new Bubble(view, () => view.dispatch(view.state.tr.setMeta(key, { close: true })))
          bubble.dom.classList.add('editor-slash-bubble')
          bubble.dom.id = id // the listbox the text points to (aria-controls)
          const doc = view.dom.ownerDocument
          const update = () => {
            const slash = key.getState(view.state)
            const shown = current(view.state)
            if (!slash || !shown) return bubble.hide()
            const list = doc.createElement('div')
            list.className = 'editor-slash-menu'
            shown.list.forEach((item, i) => {
              const option = doc.createElement('div')
              option.id = `${id}-${i}`
              option.className = 'editor-slash-item'
              option.setAttribute('role', 'option')
              option.setAttribute('aria-selected', String(i === shown.index))
              const picture = doc.createElement('span')
              picture.className = 'editor-slash-icon'
              if (item.icon) picture.innerHTML = item.icon // our own constant SVG, never user content
              else picture.textContent = item.symbol ?? ''
              const label = doc.createElement('span')
              label.className = 'editor-slash-label'
              label.textContent = item.label
              option.append(picture, label)
              option.addEventListener('click', () => pick(view, item))
              list.append(option)
            })
            bubble.show([list], slash.from, slash.from, 'Insert block', 'listbox')
            list.children[shown.index]?.scrollIntoView?.({ block: 'nearest' })
          }
          update()
          return { update, destroy: () => bubble.destroy() }
        },
      }),
    ]
  },
}
