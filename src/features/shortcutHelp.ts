import { Plugin, PluginKey } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { formPlugin, openForm } from '../engine/bubble.js'
import { isMac } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature, Shortcut, ToolbarControl } from '../registry/feature.js'

const key = new PluginKey<boolean>('shortcutHelp')
const open = openForm(key)

/** 'Ctrl/Cmd+Shift+9' → '⌘⇧9' on a Mac, 'Ctrl+Shift+9' elsewhere. */
const forPlatform = (keys: string) =>
  isMac()
    ? keys.replace(/Ctrl\/Cmd\+?/g, '⌘').replace(/Ctrl\+?/g, '⌃').replace(/Alt\+?/g, '⌥').replace(/Shift\+?/g, '⇧')
    : keys.replace(/Ctrl\/Cmd/g, 'Ctrl')

/** A tooltip like 'Bold (Ctrl/Cmd+B)': [label, keys]. */
const SHORTCUT = /^(.+?) \(((?:Ctrl\/Cmd|Ctrl|Alt|Shift)\+[^)]*)\)$/

/** The group of a button's shortcut, by its toolbar name; any other button is 'Text'. */
const GROUP: Record<string, Shortcut[0]> = {
  bulletList: 'Blocks & lists', numberedList: 'Blocks & lists', blockquote: 'Blocks & lists', indent: 'Blocks & lists', outdent: 'Blocks & lists',
  undo: 'Editing', redo: 'Editing', findReplace: 'Editing', print: 'Editing',
  shortcutHelp: 'Moving around',
}
const GROUPS: Shortcut[0][] = ['Text', 'Blocks & lists', 'Editing', 'While typing', 'Moving around']

/**
 * Every shortcut that works in this editor right now: read from the tooltips of the features that are on (so a new
 * feature with a shortcut in its tooltip is listed by itself), the keys features list in their plugin spec
 * (`shortcuts`, e.g. markdown typing), and the keys every editor has.
 */
function shortcuts(view: EditorView, controls: Record<string, ToolbarControl>): Shortcut[] {
  const { nodes } = view.state.schema
  const rows: Shortcut[] = []
  for (const [name, control] of Object.entries(controls)) {
    const match = control.title.match(SHORTCUT)
    if (match) rows.push([GROUP[name] ?? 'Text', match[1], match[2]])
  }
  if (controls.redo) rows.push(['Editing', 'Redo', 'Ctrl/Cmd+Shift+Z'])
  const heading = controls.heading
  const levels = heading?.type === 'dropdown' ? heading.options.map((o) => o.label.match(/^Heading (\d)$/)?.[1]).filter(Boolean) : []
  if (levels.length) rows.push(['Blocks & lists', 'Paragraph', 'Ctrl/Cmd+Alt+0'], ['Blocks & lists', `Heading ${levels.join(', ')}`, `Ctrl/Cmd+Alt+${levels.join(' / ')}`])
  if (nodes.hard_break) rows.push(['Blocks & lists', 'Line break', 'Shift+Enter'])
  if (Object.values(nodes).some((n) => n.spec.group?.split(' ').includes('list'))) rows.push(['Blocks & lists', 'Indent / outdent a list item', 'Tab / Shift+Tab'])
  if (nodes.checklist_item) rows.push(['Blocks & lists', 'Tick a checklist item', 'Ctrl/Cmd+Enter'])
  if (nodes.table) rows.push(['Moving around', 'Next / previous table cell', 'Tab / Shift+Tab'])
  rows.push(['Editing', 'Select all', 'Ctrl/Cmd+A'], ['Editing', 'Paste as plain text', 'Ctrl/Cmd+Shift+V'])
  for (const plugin of view.state.plugins) rows.push(...((plugin.spec.shortcuts as Shortcut[] | undefined) ?? []))
  if (view.dom.parentElement?.querySelector('.editor-toolbar')) rows.push(['Moving around', 'Go to the toolbar', 'Alt+F10'])
  rows.push(['Moving around', 'Close a menu or popup', 'Escape'])
  // One row per action: a second key for the same action (Redo) joins the first.
  const merged = new Map<string, Shortcut>()
  for (const [group, label, keys] of rows) {
    const had = merged.get(group + label)?.[2]
    merged.set(group + label, [group, label, had && had !== keys ? `${had} / ${keys}` : keys])
  }
  return [...merged.values()]
}

/**
 * Keyboard shortcuts help: Ctrl/Cmd+/ (or its button) shows every shortcut of the features that are on, grouped, with
 * a search box, in a big panel at the top of the text, with the keys of this computer (⌘ on a Mac). Works in read-only
 * mode too. Opt-in.
 */
export const shortcutHelp: Feature = {
  name: 'shortcutHelp',
  defaultOn: false,
  plugins: (_schema, _settings, controls) => [
    formPlugin(key, 'Keyboard shortcuts', (bubble, view) => {
      bubble.readOnly = true // information only: also while read-only
      bubble.wide = true
      bubble.dom.classList.add('editor-shortcuts-panel')
      const doc = view.dom.ownerDocument
      const rows = shortcuts(view, controls)
      const groups = bubble.group('editor-shortcuts-groups')
      for (const name of GROUPS) {
        const list = rows.filter(([group]) => group === name)
        if (!list.length) continue
        const table = groups.appendChild(doc.createElement('table'))
        table.className = 'editor-shortcuts'
        table.createCaption().textContent = name
        for (const [, label, keys] of list) {
          const row = table.insertRow()
          row.dataset.find = `${label} ${keys} ${forPlatform(keys)}`.toLowerCase()
          row.insertCell().textContent = label
          row.insertCell().appendChild(doc.createElement('kbd')).textContent = forPlatform(keys)
        }
      }
      const none = bubble.text('editor-shortcuts-none', 'No shortcut matches')
      none.hidden = true
      const search = doc.createElement('input')
      search.type = 'search'
      search.className = 'editor-shortcuts-search'
      search.placeholder = 'Search shortcuts'
      search.setAttribute('aria-label', 'Search shortcuts')
      search.addEventListener('input', () => {
        const query = search.value.trim().toLowerCase()
        for (const table of groups.querySelectorAll('table')) {
          let shown = false
          for (const row of table.rows) shown = !(row.hidden = !row.dataset.find!.includes(query)) || shown
          table.hidden = !shown
        }
        none.hidden = !!groups.querySelector('table:not([hidden])')
      })
      // The magnifier inside the box, on the left (our own constant SVG, hidden from screen readers; a click on it focuses the box)
      const find = doc.createElement('label')
      find.className = 'editor-shortcuts-find'
      const magnifier = find.appendChild(doc.createElement('span'))
      magnifier.className = 'editor-shortcuts-icon'
      magnifier.setAttribute('aria-hidden', 'true')
      magnifier.innerHTML = icons.search
      find.append(search)
      const close = bubble.button('Close', () => view.dispatch(view.state.tr.setMeta(key, false)))
      // A phone's keyboard would cover the list: there the focus goes to Close, elsewhere to the search box.
      const touch = doc.defaultView?.matchMedia?.('(pointer: coarse)').matches
      return { parts: [bubble.group('editor-shortcuts-top', bubble.group('editor-shortcuts-head', bubble.text('editor-shortcuts-title', 'Keyboard shortcuts'), close), find), groups, none], focus: touch ? close : search }
    }),
    // Ctrl/Cmd+/ here, not in `keys`: shortcuts don't run in read-only mode, and this one should.
    new Plugin({
      props: {
        handleDOMEvents: {
          keydown: (view, event) => {
            if (event.key !== '/' || !(isMac() ? event.metaKey : event.ctrlKey) || event.altKey) return false
            if (event.shiftKey && /^Digit/.test(event.code)) return false // '/' is Shift+7 on German keyboards: that's Numbered list
            event.preventDefault()
            return open(view.state, view.dispatch)
          },
        },
      },
    }),
  ],
  toolbar: () => ({
    shortcutHelp: { type: 'button', icon: icons.keyboard, title: 'Keyboard shortcuts (Ctrl/Cmd+/)', run: open, readOnly: true },
  }),
}
