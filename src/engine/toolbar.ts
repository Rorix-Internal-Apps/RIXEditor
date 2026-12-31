import { Plugin, type Command, type EditorState, type Selection } from 'prosemirror-state'
import type { Schema } from 'prosemirror-model'
import { DEFAULT_TOOLBAR } from '../config.js'
import type { ActiveFeature, ContextToolbar, DropdownField, ToolbarButton, ToolbarControl, ToolbarDropdown } from '../registry/feature.js'
import { Bubble } from './bubble.js'
import { textHidden } from './helpers.js'
import { closeOnScroll, fitPopup, unfitPopup } from './popup.js'
import * as icons from '../icons.js'

/** One drawn control: its element, how to refresh it, how to clean up. */
interface Part {
  element: HTMLElement
  update(state: EditorState): void
  destroy?(): void
}

type Run = (command: Command) => void

function makeButton(doc: Document, className: string, html: string, onClick: (event: MouseEvent) => void): HTMLButtonElement {
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = className
  button.innerHTML = html // only our own constant strings, never user content
  button.addEventListener('click', onClick)
  return button
}

function drawButton(doc: Document, control: ToolbarButton, run: Run): Part {
  const button = makeButton(doc, 'editor-button', typeof control.icon === 'string' ? control.icon : '', () => run(control.run))
  if (typeof control.icon !== 'string') button.append(control.icon.cloneNode(true))
  button.title = control.title
  button.setAttribute('aria-label', control.title)
  if (control.label) {
    const label = button.appendChild(doc.createElement('span'))
    label.className = 'editor-button-label'
    label.textContent = control.label
  }
  return {
    element: button,
    update(state) {
      // A command called without `dispatch` only answers "could I run?" and changes nothing.
      button.disabled = !control.run(state)
      if (control.active) button.setAttribute('aria-pressed', String(control.active(state)))
    },
  }
}

/**
 * An input under a dropdown's options: a number box, or an on/off switch (role="switch").
 * Changes run with `apply` (the menu stays open); Enter in the number box applies and returns to the text with `run`.
 */
function drawField(doc: Document, field: DropdownField, apply: Run, run: Run, close: () => void): Part & { control: HTMLElement } {
  const row = doc.createElement('label')
  row.className = 'editor-field'
  const text = doc.createElement('span')
  text.textContent = field.label
  if (field.type === 'text') {
    // A text box (e.g. an image's alternative text): applied on change; Enter applies, closes and returns to the text.
    const input = doc.createElement('input')
    input.type = 'text'
    input.placeholder = field.placeholder ?? ''
    input.addEventListener('change', () => apply(field.run(input.value)))
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      close()
      run(field.run(input.value))
    })
    row.classList.add('editor-field-text')
    row.append(text, input)
    return {
      element: row,
      control: input,
      update(state) {
        const value = field.value(state)
        row.hidden = value === null
        if (value !== null && doc.activeElement !== input) input.value = value
      },
    }
  }
  if (field.type === 'number') {
    const input = doc.createElement('input')
    input.type = 'number'
    input.step = '1'
    if (field.min !== undefined) input.min = String(field.min)
    const parsed = () => {
      const n = Number(input.value)
      return input.value !== '' && Number.isInteger(n) && (field.min === undefined || n >= field.min) ? n : null // bad input: ignored
    }
    input.addEventListener('change', () => {
      const n = parsed()
      if (n !== null) apply(field.run(n))
    })
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      const n = parsed()
      close()
      if (n !== null) run(field.run(n))
    })
    row.append(text, input)
    return {
      element: row,
      control: input,
      update(state) {
        const value = field.value(state)
        row.hidden = value === null
        if (value !== null && doc.activeElement !== input) input.value = String(value) // don't overwrite while typing
      },
    }
  }
  const toggle = makeButton(doc, 'editor-switch', '<span class="editor-switch-knob"></span>', () => apply(field.run(toggle.getAttribute('aria-checked') !== 'true')))
  toggle.setAttribute('role', 'switch')
  row.append(text, toggle)
  return {
    element: row,
    control: toggle,
    update(state) {
      const value = field.value(state)
      row.hidden = value === null
      toggle.setAttribute('aria-checked', String(!!value))
    },
  }
}

/** Puts a split dropdown and the button before it in one group (one rounded control), so the two never wrap apart. */
function joinSplit(doc: Document, button: HTMLElement, dropdown: HTMLElement) {
  const group = doc.createElement('span')
  group.className = 'editor-split'
  button.replaceWith(group)
  group.append(button, dropdown)
}

/**
 * A popup opened with the mouse leaves the keyboard in the text, so the selection stays visible. Until it closes, keys
 * pressed in that editor's text (or outside the editor, but not in a field) go to the popup: ↓ / ↑ move into it (`focusIn(true)` for ↑: the last item), Escape
 * closes it, any other key closes it and then does what it always does. Returns the remover (call it on close).
 */
const listening: ((e: KeyboardEvent) => void)[] = [] // open popups taking keys from the text; the last opened (innermost) acts
function keysFromText(anchor: HTMLElement, focusIn: (last: boolean) => void, close: () => void): () => void {
  const root = anchor.closest('.editor-root')
  const text = root?.querySelector('.ProseMirror')
  if (!root || !text) return () => {}
  const doc = anchor.ownerDocument
  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement
    const inText = text.contains(target)
    // Focus may be outside the editor (a click on the page or a button before the menu): the menu keys work from there too,
    // but never from another field being typed in, nor from the editor's own controls and menus (they handle their keys).
    if (listening[listening.length - 1] !== onKey || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
    if (!inText && (root.contains(target) || target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') focusIn(e.key === 'ArrowUp')
    else if (e.key === 'Escape') close()
    else return inText && close() // a letter typed in the text closes the menu and types on; elsewhere it's left alone
    e.preventDefault()
    e.stopPropagation() // not on to the text (capture on the document: the text never sees it)
  }
  doc.addEventListener('keydown', onKey, true)
  listening.push(onKey)
  return () => {
    doc.removeEventListener('keydown', onKey, true)
    listening.splice(listening.indexOf(onKey), 1)
  }
}

/** A menu button (WAI-ARIA menu-button pattern). Its button shows the active option's label. */
function drawDropdown(doc: Document, control: ToolbarDropdown, run: Run, apply: Run): Part {
  const isPalette = control.options.some((item) => item.color)
  const isTiles = control.options.some((item) => item.icon)
  const isChars = control.options.some((item) => item.text)
  const dropdown = doc.createElement('div')
  dropdown.className = ['editor-dropdown', control.split && 'editor-dropdown-split', control.className].filter(Boolean).join(' ')
  const menu = doc.createElement('div')
  menu.className = ['editor-dropdown-menu', isPalette && 'editor-palette', isTiles && 'editor-tiles', isChars && 'editor-chars'].filter(Boolean).join(' ')
  menu.setAttribute('role', 'menu')
  let fromText: (() => void) | null = null // keys from the text, after a mouse click opened the menu
  const setOpen = (open: boolean) => {
    fromText?.()
    fromText = null
    menu.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    // Inside the window; in a scrolling panel (More, menu bar, a bubble) placed in window coordinates so it isn't cut off.
    if (open) fitPopup(menu, toggle, { side: !!dropdown.closest('.editor-menubar-panel'), fixed: !!dropdown.closest('.editor-more-panel, .editor-menubar-panel, .editor-bubble') })
    else unfitPopup(menu)
  }
  const enabledOptions = () => options.filter((o) => !o.disabled && !o.hidden)
  /** Focus the current option (or the first one); `last`: the last one. */
  const focusOption = (last = false) =>
    (last ? enabledOptions().slice(-1)[0] : (options.find((o) => o.getAttribute('aria-checked') === 'true' && !o.disabled) ?? enabledOptions()[0])) ?? cells[0] ?? visibleFields()[0]
  /** Open the menu. From the keyboard, focus goes to the current option (or the first one); a mouse click leaves it in the text (arrows there move into the menu: keysFromText). A search box always takes focus. */
  const openMenu = (fromKeyboard = true) => {
    setOpen(true)
    if (search) {
      search.value = ''
      filter()
      search.focus()
    } else if (fromKeyboard) focusOption()?.focus()
    else fromText = keysFromText(toggle, (last) => focusOption(last)?.focus(), () => setOpen(false))
  }
  // The button shows the current option's label, or an icon (with an optional colour bar under it).
  const face = control.icon
    ? `<span class="editor-dropdown-icon">${control.icon}<span class="editor-indicator"></span></span>`
    : '<span></span>'
  // `detail` is 0 when Enter / Space pressed the button, the number of clicks for a mouse.
  const toggle = makeButton(doc, 'editor-dropdown-toggle', `${face}${icons.chevron}`, (e) => (menu.hidden ? openMenu(e.detail === 0) : setOpen(false)))
  toggle.setAttribute('aria-label', control.title)
  toggle.setAttribute('aria-haspopup', 'menu')
  if (control.icon) toggle.title = control.title
  const toggleText = toggle.firstElementChild as HTMLElement
  const indicator = toggle.querySelector<HTMLElement>('.editor-indicator')
  const addOption = (label: string, onClick: () => void, className = '') => {
    const option = makeButton(doc, `editor-option ${className}`.trim(), '', () => {
      setOpen(false)
      onClick()
    })
    option.setAttribute('role', 'menuitemradio')
    option.tabIndex = -1 // arrow keys move between options, Tab leaves the menu
    option.textContent = label
    menu.append(option)
    return option
  }
  // A search box (e.g. many templates): hides options whose label and description don't contain the text.
  let search: HTMLInputElement | null = null
  const noMatch = doc.createElement('div')
  noMatch.className = 'editor-menu-empty'
  noMatch.textContent = 'No matches'
  noMatch.hidden = true
  const filter = () => {
    const query = search!.value.trim().toLowerCase()
    control.options.forEach((item, i) => (options[i].hidden = !!query && !`${item.label} ${item.description ?? ''}`.toLowerCase().includes(query)))
    noMatch.hidden = options.some((o) => !o.hidden)
  }
  if (control.search) {
    search = doc.createElement('input')
    search.type = 'search'
    search.className = 'editor-menu-search'
    search.placeholder = control.search
    search.setAttribute('aria-label', control.search)
    search.addEventListener('input', filter)
    menu.append(search)
  }
  // Groups (e.g. emoji): a row of tabs that jump to each group's heading in the scrolling grid.
  const groups = [...new Set(control.options.flatMap((item) => (item.group ? [item.group] : [])))]
  const headings = new Map<string, HTMLElement>()
  if (groups.length) {
    const tabs = doc.createElement('div')
    tabs.className = 'editor-group-tabs'
    for (const group of groups) {
      const tab = makeButton(doc, 'editor-group-tab', '', () => headings.get(group)?.scrollIntoView?.({ block: 'nearest' }))
      tab.textContent = group
      tab.tabIndex = -1 // keyboard users reach every option with the arrow keys
      tab.setAttribute('role', 'menuitem') // everything in a menu is a menu item (screen readers count them)
      tabs.append(tab)
    }
    menu.append(tabs)
  }
  let lastGroup: string | undefined
  const options = control.options.map((item) => {
    if (item.group && item.group !== lastGroup) {
      const heading = doc.createElement('div')
      heading.className = 'editor-group-heading'
      heading.textContent = item.group
      headings.set(item.group, heading)
      menu.append(heading)
      lastGroup = item.group
    }
    if (item.divider) {
      const line = doc.createElement('div')
      line.className = 'editor-menu-divider'
      line.setAttribute('role', 'separator')
      menu.append(line)
    }
    const option = addOption(item.label, () => run(item.run), item.className)
    if (item.style) Object.assign(option.style, item.style)
    if (!item.active) option.setAttribute('role', 'menuitem') // an action (e.g. insert a template); there's no "current" one
    if (item.description || item.symbol) {
      // Icon, then the label with a smaller line under it. All text, so config strings can never become HTML.
      const span = (className: string, text: string) => {
        const el = doc.createElement('span')
        el.className = className
        el.textContent = text
        return el
      }
      const body = span('editor-option-body', '')
      body.append(span('editor-option-name', item.label))
      if (item.description) body.append(span('editor-option-description', item.description))
      option.replaceChildren(...(item.symbol ? [span('editor-option-symbol', item.symbol)] : []), body)
      option.classList.add('editor-option-rich')
    }
    if (item.previewClass) {
      // The label inside an element with the app's class, so it shows that class's look (our button styles stay outside).
      const preview = doc.createElement('span')
      preview.className = `editor-option-preview ${item.previewClass}`
      preview.textContent = item.label
      option.replaceChildren(preview)
    }
    if (item.icon) {
      option.innerHTML = item.icon // our own constant SVG, never user content
      option.classList.add('editor-tile')
      option.title = item.label
      option.setAttribute('aria-label', item.label)
    }
    if (item.text) {
      option.textContent = item.text // text, so characters from the config can never become HTML
      option.classList.add('editor-char')
      option.setAttribute('role', 'menuitem') // inserts something; there's no "current" one
      option.title = item.label
      option.setAttribute('aria-label', item.label)
    }
    if (item.color) {
      option.textContent = ''
      option.classList.add('editor-swatch')
      option.style.backgroundColor = item.color
      option.title = item.label
      option.setAttribute('aria-label', item.label)
    }
    return option
  })
  if (search) menu.append(noMatch)
  if (control.custom) {
    // 'Custom…' opens the browser's colour picker (a hidden <input type="color">).
    const picker = doc.createElement('input')
    picker.type = 'color'
    picker.className = 'editor-color-input'
    picker.tabIndex = -1
    picker.setAttribute('aria-hidden', 'true')
    picker.addEventListener('change', () => run(control.custom!(picker.value)))
    const custom = addOption('Custom…', () => picker.click(), 'editor-option-custom')
    custom.setAttribute('role', 'menuitem')
    options.push(custom)
    dropdown.append(picker)
  }
  // A size picker (e.g. table rows × columns): cells light up to the one under the mouse or the keyboard focus.
  const cells: HTMLButtonElement[] = []
  if (control.grid) {
    const { rows, cols, run: pick } = control.grid
    menu.classList.add('editor-grid-menu')
    const grid = doc.createElement('div')
    grid.className = 'editor-grid'
    grid.style.gridTemplateColumns = `repeat(${cols}, auto)`
    const size = doc.createElement('div')
    size.className = 'editor-grid-size'
    size.setAttribute('aria-hidden', 'true') // each cell has its own aria-label
    const mark = (r: number, c: number) => {
      cells.forEach((cell, i) => cell.classList.toggle('editor-grid-on', Math.floor(i / cols) < r && i % cols < c))
      size.textContent = `${r} × ${c}`
    }
    for (let r = 1; r <= rows; r++) {
      for (let c = 1; c <= cols; c++) {
        const cell = makeButton(doc, 'editor-grid-cell', '', () => {
          setOpen(false)
          run(pick(r, c))
        })
        cell.setAttribute('role', 'menuitem')
        cell.setAttribute('aria-label', `${r} × ${c}`)
        cell.tabIndex = -1
        cell.addEventListener('mouseenter', () => mark(r, c))
        cell.addEventListener('focus', () => mark(r, c))
        cells.push(cell)
      }
    }
    grid.append(...cells)
    menu.append(grid, size)
    mark(1, 1)
  }

  // Inputs under the options (e.g. "Start at"), in their own section.
  const fieldsBox = doc.createElement('div')
  fieldsBox.className = 'editor-fields'
  if (control.fieldsTitle) {
    const title = doc.createElement('div')
    title.className = 'editor-fields-title'
    title.textContent = control.fieldsTitle
    fieldsBox.append(title)
  }
  const fields = (control.fields ?? []).map((field) =>
    drawField(doc, field, apply, run, () => {
      setOpen(false)
      toggle.focus()
    }),
  )
  fieldsBox.append(...fields.map((f) => f.element))
  if (fields.length) menu.append(fieldsBox)
  const visibleFields = () => fields.filter((f) => !f.element.hidden).map((f) => f.control)

  setOpen(false)
  dropdown.prepend(toggle, menu)

  // Keyboard: ↓/↑ open the menu from the button; inside it ↓ ↑ (→ ← in colour grids) Home End move, Escape closes, Tab leaves.
  dropdown.addEventListener('keydown', (e) => {
    if (e.target === search) {
      // In the search box: ↓ to the first match, Enter inserts it, Escape closes, Tab leaves.
      if (e.key === 'ArrowDown') enabledOptions()[0]?.focus()
      else if (e.key === 'Enter') enabledOptions()[0]?.click()
      else if (e.key === 'Escape') {
        setOpen(false)
        toggle.focus()
      } else if (e.key === 'Tab') return setOpen(false)
      else return
      e.preventDefault()
      return
    }
    if (fieldsBox.contains(e.target as globalThis.Node)) {
      // In a field the keys keep their normal meaning (arrows change the number); Escape closes the menu.
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        toggle.focus()
      }
      return
    }
    if (menu.hidden) {
      if (e.target === toggle && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        openMenu()
      }
      return
    }
    const at = cells.indexOf(doc.activeElement as HTMLButtonElement)
    if (at >= 0 && control.grid) {
      // In the size grid, arrows move in two directions (and stop at the edges).
      const { cols } = control.grid
      const step = { ArrowRight: at % cols < cols - 1 ? 1 : 0, ArrowLeft: at % cols ? -1 : 0, ArrowDown: at + cols < cells.length ? cols : 0, ArrowUp: at >= cols ? -cols : 0 }[e.key]
      if (step !== undefined) {
        e.preventDefault()
        cells[at + step].focus()
        return
      }
    }
    const enabled = enabledOptions()
    const i = enabled.indexOf(doc.activeElement as HTMLButtonElement)
    let next: HTMLElement | undefined
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = enabled[(i + 1) % enabled.length]
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = enabled[(i <= 0 ? enabled.length : i) - 1]
    else if (e.key === 'Home') next = enabled[0]
    else if (e.key === 'End') next = enabled[enabled.length - 1]
    else if (e.key === 'Escape') next = toggle
    else if (e.key === 'Tab' && !e.shiftKey && visibleFields().length) next = visibleFields()[0] // Tab: on to the fields
    else if (e.key === 'Tab') return setOpen(false)
    else return
    e.preventDefault()
    if (next === toggle) setOpen(false)
    next?.focus()
  })
  const closeOnOutsideClick = (e: Event) => {
    if (!dropdown.contains(e.target as Node)) setOpen(false)
  }
  doc.addEventListener('mousedown', closeOnOutsideClick)
  const stopScrollWatch = closeOnScroll(menu, () => setOpen(false))
  // Focus leaving the dropdown (e.g. Tab out of the last field) closes it.
  dropdown.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !dropdown.contains(e.relatedTarget as globalThis.Node)) setOpen(false)
  })

  return {
    element: dropdown,
    update(state) {
      control.options.forEach((item, i) => {
        const on = item.active?.(state) ?? false
        if (!item.text && item.active) options[i].setAttribute('aria-checked', String(on))
        options[i].disabled = !on && !item.run(state)
      })
      if (control.custom) options[options.length - 1].disabled = !control.custom('#000000')(state)
      if (!control.icon) {
        // (A split dropdown hides its text: only the arrow shows, so its name stays the title.)
        // The name includes what the button shows ("Heading: Paragraph"), so voice control ("click Paragraph") finds it.
        const current = control.options.find((item) => item.active?.(state)) ?? control.options[0]
        const label = current.label
        toggleText.textContent = current === control.options[0] && control.unset ? control.unset : label
        if (!control.split) toggle.setAttribute('aria-label', `${control.title}: ${label}`)
      }
      if (indicator) indicator.style.backgroundColor = control.indicator?.(state) ?? ''
      fields.forEach((field) => field.update(state))
      fieldsBox.hidden = fields.every((field) => field.element.hidden)
      toggle.disabled = control.grid
        ? !control.grid.run(1, 1)(state)
        : options.length
          ? options.every((o) => o.disabled || o.getAttribute('aria-checked') === 'true')
          : fields.every((field) => field.element.hidden) // a menu of fields only (e.g. alternative text)
      if (toggle.disabled) setOpen(false)
    },
    destroy() {
      fromText?.()
      doc.removeEventListener('mousedown', closeOnOutsideClick)
      stopScrollWatch()
    },
  }
}

/**
 * Draws the toolbar above the editor from the controls the enabled features provide, and refreshes it
 * after every change. `layout` = names in order ('|' = separator); without it, `DEFAULT_TOOLBAR`. Buttons of features
 * that are off are skipped; a name that is no toolbar button at all (a typo) throws; a name listed twice is drawn once,
 * at its first place. `remove` = buttons left out.
 * One row: controls that don't fit move into a "More" (⋮) panel at the end. `wrap` = wrap onto more rows instead,
 * while the bar is at least `WRAP_MIN_WIDTH` wide (on a phone, rows of buttons would push the text off the screen).
 */
const WRAP_MIN_WIDTH = 600
export function toolbar(controls: Record<string, ToolbarControl>, layout?: readonly string[], wrap = false, bottom = false, remove: readonly string[] = []): Plugin {
  const known = (name: unknown) => typeof name === 'string' && (name in controls || (DEFAULT_TOOLBAR as readonly string[]).includes(name))
  for (const name of layout ?? []) {
    if (name !== '|' && !known(name)) throw new RangeError(`Toolbar item "${name}" is unknown (every button name is in defaultToolbar)`)
  }
  if (!Array.isArray(remove)) throw new TypeError("toolbar remove must be a list of button names, e.g. remove: ['print']")
  for (const name of remove) if (!known(name)) throw new RangeError(`toolbar remove: "${String(name)}" is not a toolbar button (every button name is in defaultToolbar)`)
  const seen = new Set<string>() // a name listed twice is drawn once, at its first place: [...mine, ...defaultToolbar]
  const names = (layout ?? DEFAULT_TOOLBAR).filter((name) => name === '|' || (name in controls && !remove.includes(name) && !seen.has(name) && !!seen.add(name)))
  if (!names.some((name) => name !== '|')) return new Plugin({}) // no button (every feature off): no empty bar
  const atEnd = (name: string) => name !== '|' && controls[name].type === 'button' && !!(controls[name] as ToolbarButton).end
  let focusBar: (() => void) | null = null

  return new Plugin({
    props: {
      // Alt+F10 in the text: to the toolbar (to a context toolbar instead while one shows, e.g. table tools).
      handleKeyDown(view, event) {
        if (event.key !== 'F10' || !event.altKey || !focusBar) return false
        const contextShown = [...(view.dom.parentElement?.querySelectorAll('.editor-context-toolbar') ?? [])].some((bar) => !bar.closest('[hidden]'))
        if (contextShown) return false
        focusBar()
        return true
      },
    },
    view(view) {
      const doc = view.dom.ownerDocument
      const bar = doc.createElement('div')
      bar.className = 'editor-toolbar'
      bar.setAttribute('role', 'toolbar')
      // Keep the text selection when clicking (but let number boxes in menus take focus).
      bar.addEventListener('mousedown', (e) => {
        if (!(e.target as Element).closest('input')) e.preventDefault()
      })

      const apply: Run = (command) => command(view.state, view.dispatch, view)
      // After a button, back to the text, unless the command moved focus elsewhere on purpose (e.g. into the link bubble).
      const run: Run = (command) => {
        apply(command)
        const active = doc.activeElement
        if (!active || active === doc.body || bar.contains(active)) view.focus()
      }

      const drawn = drawControls(doc, bar, names.filter((name) => !atEnd(name)), controls, run, apply)
      bottom ? view.dom.after(bar) : view.dom.before(bar) // under the text: also after it in Tab order and for screen readers
      const keys = rovingFocus(bar, () => view.focus())
      focusBar = keys.focus
      // `end` buttons (an app's Send): a group after the ⋮ button, so they stay in the bar
      const endNames = names.filter(atEnd)
      const end = endNames.length ? doc.createElement('span') : undefined
      const endDrawn = end && drawControls(doc, end, endNames, controls, run, apply)
      const overflow = moreMenu(doc, bar, keys.refresh, wrap ? WRAP_MIN_WIDTH : Infinity, end)
      if (end) bar.append(Object.assign(end, { className: 'editor-toolbar-end' }))
      const update = () => {
        drawn.update(view.state, view.editable)
        endDrawn?.update(view.state, view.editable)
        keys.refresh() // buttons turn on and off
      }
      update()

      return {
        update,
        destroy() {
          focusBar = null
          drawn.destroy()
          endDrawn?.destroy()
          overflow?.destroy()
          bar.remove()
        },
      }
    },
  })
}

/**
 * Draws controls into `container` in `names` order. A '|' becomes a separator only between two controls (never at the
 * ends, never doubled); a split dropdown joins the control before it. `update` refreshes them and, when the editor is
 * read-only, disables every control that changes the document.
 */
function drawControls(doc: Document, container: HTMLElement, names: string[], controls: Record<string, ToolbarControl>, run: Run, apply: Run) {
  const parts: Part[] = []
  const drawn: { element: HTMLElement; control: ToolbarControl }[] = []
  let separatorWanted = false
  let previous: HTMLElement | null = null // the control drawn just before, when nothing separates them
  for (const name of names) {
    if (name === '|') {
      separatorWanted = true
      continue
    }
    if (separatorWanted && parts.length) {
      previous = null
      const separator = doc.createElement('span')
      separator.className = 'editor-separator'
      separator.setAttribute('role', 'separator')
      container.append(separator)
    }
    separatorWanted = false
    const control = controls[name]
    const part = control.type === 'button' ? drawButton(doc, control, run) : drawDropdown(doc, control, run, apply)
    part.element.dataset.command = name // for the app's tests and CSS, e.g. [data-command="bold"]
    if (control.type === 'dropdown' && control.split && previous) {
      joinSplit(doc, previous, part.element)
      previous = null
    } else {
      container.append(part.element)
      previous = part.element
    }
    parts.push(part)
    drawn.push({ element: part.element, control })
  }
  return {
    update(state: EditorState, editable: boolean) {
      parts.forEach((part) => part.update(state))
      // Read-only: only `readOnly` buttons work. Text hidden (source view): only `whileTextHidden` buttons work.
      const hidden = textHidden(state)
      if (editable && !hidden) return
      for (const { element, control } of drawn) {
        if (control.type === 'button' && (hidden ? control.whileTextHidden : control.readOnly)) continue
        if (element instanceof HTMLButtonElement) element.disabled = true
        element.querySelectorAll('button').forEach((button) => (button.disabled = true))
      }
    },
    destroy: () => parts.forEach((part) => part.destroy?.()),
  }
}

/**
 * Keyboard in the toolbar (WAI-ARIA toolbar pattern): the whole bar is one Tab stop (the control used last, else the
 * first one that works); ← → Home End move between its controls, Escape goes back to the text (`back`). Controls in
 * an open dropdown or the open ⋮ panel keep their own keys. `refresh` after controls turn on/off or move; `focus` for
 * Alt+F10.
 */
function rovingFocus(bar: HTMLElement, back: () => void) {
  let current: HTMLButtonElement | null = null
  // The bar's own controls: not inside a dropdown's menu, not in the closed ⋮ panel, not disabled.
  const own = () => [...bar.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.closest('.editor-dropdown-menu'))
  const items = () => own().filter((b) => !b.disabled && !b.closest('[hidden]'))
  const refresh = () => {
    const list = items()
    if (!current || !list.includes(current)) current = list[0] ?? null
    for (const b of own()) b.tabIndex = b === current ? 0 : -1
  }
  bar.addEventListener('focusin', (e) => {
    if (items().includes(e.target as HTMLButtonElement)) {
      current = e.target as HTMLButtonElement
      refresh()
    }
  })
  bar.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return // a dropdown or the ⋮ panel handled it
    const list = items()
    const at = list.indexOf(e.target as HTMLButtonElement)
    if (at < 0) return // in a menu, a field…
    let next: HTMLButtonElement | undefined
    if (e.key === 'ArrowRight') next = list[(at + 1) % list.length]
    else if (e.key === 'ArrowLeft') next = list[(at - 1 + list.length) % list.length]
    else if (e.key === 'Home') next = list[0]
    else if (e.key === 'End') next = list[list.length - 1]
    else if (e.key === 'Escape') back()
    else return
    e.preventDefault()
    next?.focus()
  })
  return {
    refresh,
    focus() {
      refresh()
      current?.focus()
    },
  }
}

/** Every toolbar control of the enabled features, by toolbar name. */
export const toolbarControls = (schema: Schema, active: ActiveFeature[]): Record<string, ToolbarControl> =>
  Object.assign({}, ...active.map(({ feature, settings }) => feature.toolbar?.(schema, settings)))

/**
 * A menu bar (e.g. Edit, View, Insert, Format) above the toolbar. Each menu lists controls by toolbar name, drawn like
 * the toolbar's (buttons with their name, dropdowns opening to the side); names of turned-off features are skipped,
 * and an empty menu is left out. A menu closes after a command runs, on Escape, or on a click outside; while one is
 * open, pointing at another title opens that one.
 */
export function menuBar(menus: { label: string; items: string[] }[], controls: Record<string, ToolbarControl>): Plugin {
  return new Plugin({
    view(view) {
      const doc = view.dom.ownerDocument
      const bar = doc.createElement('div')
      bar.className = 'editor-menubar'
      bar.setAttribute('aria-label', 'Menu')
      bar.addEventListener('mousedown', (e) => {
        if (!(e.target as Element).closest('input')) e.preventDefault()
      })

      const opened: { title: HTMLButtonElement; panel: HTMLElement }[] = []
      let fromText: (() => void) | null = null // keys from the text, after a mouse click opened a menu
      const closeAll = () => {
        fromText?.()
        fromText = null
        opened.forEach(({ title, panel }) => ((panel.hidden = true), title.setAttribute('aria-expanded', 'false'), unfitPopup(panel)))
      }
      /** A menu's own items: its buttons and dropdown buttons (not what's inside those dropdowns). */
      const itemsOf = (panel: HTMLElement) => [...panel.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled), :scope > .editor-dropdown > .editor-dropdown-toggle:not(:disabled)')]
      const open = (i: number, focus: boolean) => {
        closeAll()
        const { panel, title } = opened[i]
        panel.hidden = false
        title.setAttribute('aria-expanded', 'true')
        fitPopup(panel, title, { fixed: true }) // the menu bar scrolls sideways on phones, which would cut the panel off
        if (focus) itemsOf(panel)[0]?.focus()
        else fromText = keysFromText(title, (last) => itemsOf(panel).slice(last ? -1 : 0)[0]?.focus(), closeAll)
      }
      const apply: Run = (command) => command(view.state, view.dispatch, view)
      const run: Run = (command) => {
        closeAll()
        apply(command)
        const active = doc.activeElement
        if (!active || active === doc.body || bar.contains(active)) view.focus()
      }

      const drawn = menus.flatMap((menu) => {
        const names = menu.items.filter((name) => name === '|' || name in controls)
        if (!names.some((name) => name !== '|')) return []
        const wrapper = doc.createElement('div')
        wrapper.className = 'editor-menubar-menu'
        const panel = doc.createElement('div')
        panel.className = 'editor-toolbar editor-menubar-panel' // same look and button styles as the toolbar
        panel.setAttribute('role', 'group')
        panel.setAttribute('aria-label', menu.label)
        panel.hidden = true
        const i = opened.length
        const title = makeButton(doc, 'editor-menubar-title', '', (e) => (panel.hidden ? open(i, e.detail === 0) : closeAll()))
        title.textContent = menu.label
        title.setAttribute('aria-haspopup', 'true')
        title.setAttribute('aria-expanded', 'false')
        title.addEventListener('mouseenter', () => opened.some((m) => !m.panel.hidden) && panel.hidden && open(i, false))
        title.addEventListener('keydown', (e) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
          if (step) opened[(i + step + opened.length) % opened.length].title.focus()
          else if (e.key === 'ArrowDown') open(i, true)
          else return
          e.preventDefault()
        })
        const parts = drawControls(doc, panel, names, controls, run, apply)
        // Each item shows its name, e.g. "Bold" (the tooltip's text without the shortcut).
        panel.querySelectorAll<HTMLButtonElement>('.editor-button, .editor-dropdown-toggle').forEach((button) => {
          const label = doc.createElement('span')
          label.className = 'editor-menu-label'
          label.textContent = (button.getAttribute('aria-label') ?? '').replace(/ \(.*\)$/, '')
          button.append(label)
        })
        panel.addEventListener('keydown', (e) => {
          // A dropdown inside handles its own keys first (and stops them there).
          if (e.defaultPrevented) return
          if (e.key === 'Escape') {
            closeAll()
            title.focus()
          } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.target as Element).parentElement === panel) {
            const items = itemsOf(panel)
            const at = items.indexOf(e.target as HTMLButtonElement)
            items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
            e.preventDefault()
          }
        })
        wrapper.append(title, panel)
        bar.append(wrapper)
        opened.push({ title, panel })
        const stopScrollWatch = closeOnScroll(panel, closeAll)
        return [{ update: parts.update, destroy: () => (parts.destroy(), stopScrollWatch()) }]
      })

      const closeOnOutsideClick = (e: MouseEvent) => {
        if (!bar.contains(e.target as globalThis.Node)) closeAll()
      }
      doc.addEventListener('mousedown', closeOnOutsideClick)
      bar.addEventListener('focusout', (e) => {
        if (e.relatedTarget && !bar.contains(e.relatedTarget as globalThis.Node)) closeAll()
      })

      view.dom.before(bar)
      // Above the toolbar, which the toolbar plugin put right before the text.
      const toolbarEl = bar.previousElementSibling
      if (toolbarEl?.classList.contains('editor-toolbar')) toolbarEl.before(bar)
      const update = () => drawn.forEach((parts) => parts.update(view.state, view.editable))
      update()
      return {
        update,
        destroy() {
          closeAll()
          drawn.forEach((parts) => parts.destroy())
          doc.removeEventListener('mousedown', closeOnOutsideClick)
          bar.remove()
        },
      }
    },
  })
}

/**
 * The "More" (⋮) button at the end of a one-row toolbar. Whenever the bar's size changes, the controls that don't fit
 * move (in order) into its panel; separators at the edges are dropped. The panel stays open while you use it, and closes
 * with the button, Escape, or a click outside. Without ResizeObserver (old browsers, tests) everything stays in the bar.
 * `wrapFrom`: from this bar width on, wrap onto more rows instead (Infinity = always one row).
 */
function moreMenu(doc: Document, bar: HTMLElement, onLayout: () => void, wrapFrom: number, end?: HTMLElement): { destroy(): void } {
  const Observer = doc.defaultView?.ResizeObserver
  if (!Observer) return { destroy() {} }
  if (wrapFrom === Infinity) bar.classList.add('editor-toolbar-row')
  const items = Array.from(bar.children) as HTMLElement[]
  const more = doc.createElement('div')
  more.className = 'editor-more'
  const panel = doc.createElement('div')
  panel.className = 'editor-more-panel'
  panel.setAttribute('role', 'group')
  panel.hidden = true
  let fromText: (() => void) | null = null // keys from the text, after a mouse click opened the panel
  const setOpen = (open: boolean) => {
    fromText?.()
    fromText = null
    panel.hidden = !open
    button.setAttribute('aria-expanded', String(open))
    if (open) fitPopup(panel, button)
    else unfitPopup(panel)
  }
  const controls = () => [...panel.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled), :scope > * > button:not(:disabled)')]
  const button = makeButton(doc, 'editor-button editor-more-toggle', icons.more, (e) => {
    const open = panel.hidden !== false
    setOpen(open)
    // From the keyboard (Enter / Space: detail 0), on to the first control inside; arrows move on from there.
    // From the mouse the keyboard stays in the text, where ↓ / ↑ move into the panel.
    if (open && e.detail === 0) controls()[0]?.focus()
    else if (open) fromText = keysFromText(button, (last) => controls().slice(last ? -1 : 0)[0]?.focus(), () => setOpen(false))
  })
  button.title = 'More'
  button.setAttribute('aria-label', 'More')
  button.setAttribute('aria-haspopup', 'true')
  setOpen(false)
  more.append(button, panel)
  more.hidden = true
  bar.append(more)

  panel.addEventListener('keydown', (e) => {
    // A dropdown inside handles its own Escape first (and stops it there).
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault() // back to ⋮, not on to the text
      setOpen(false)
      button.focus()
    }
  })
  const closeOnOutsideClick = (e: MouseEvent) => {
    if (!more.contains(e.target as globalThis.Node)) setOpen(false)
  }
  doc.addEventListener('mousedown', closeOnOutsideClick)
  const stopScrollWatch = closeOnScroll(panel, () => setOpen(false))

  const isSeparator = (el: Element) => el.classList.contains('editor-separator')
  /** The separators worth showing in a row of items: only between two controls (never at the ends, never doubled). */
  const between = (row: HTMLElement[]) =>
    row.filter((el, i) => !isSeparator(el) || (i > 0 && !isSeparator(row[i - 1]) && row.slice(i + 1).some((x) => !isSeparator(x)) && row.slice(0, i).some((x) => !isSeparator(x))))
  /**
   * What goes into ⋮ when the bar is too narrow (phones): menus first (heading, styles, font… big, used less), then
   * buttons from the right, so Bold and Italic stay in view longest. Generic: by kind and place, never by feature name.
   */
  const layout = () => {
    setOpen(false)
    for (const item of items) {
      bar.insertBefore(item, more)
      if (isSeparator(item)) item.hidden = false // hidden last time (no place in the panel)
    }
    more.hidden = true
    const box = bar.getBoundingClientRect()
    const wraps = box.width >= wrapFrom
    bar.classList.toggle('editor-toolbar-row', !wraps)
    if (wraps) return
    const css = getComputedStyle(bar)
    const right = (el: Element) => el.getBoundingClientRect().right
    const edge = box.right - parseFloat(css.paddingRight || '0') - (end ? end.getBoundingClientRect().width + 2 : 0)
    if (!items.length || right(items[items.length - 1]) <= edge) return
    more.hidden = false
    const limit = edge - more.getBoundingClientRect().width - 2
    const isMenu = (el: Element) => el.classList.contains('editor-dropdown')
    const queue = items.filter((el) => !isSeparator(el)).reverse()
    queue.sort((a, b) => Number(!isMenu(a)) - Number(!isMenu(b))) // stable: menus first, each kind right to left
    const moved = new Set<HTMLElement>()
    const lastRight = () => {
      const shown = items.filter((el) => el.parentElement === bar)
      return shown.length ? right(shown[shown.length - 1]) : 0
    }
    // Move one at a time and measure the real row (margins, fonts), until what stays fits
    while (queue.length && lastRight() > limit) {
      moved.add(queue.shift()!)
      const stay = new Set(between(items.filter((el) => !moved.has(el)))) // separators only between kept controls
      for (const el of items) if (!stay.has(el)) panel.append(el)
    }
    const inPanel = between(items.filter((el) => el.parentElement === panel))
    for (const el of items) {
      if (el.parentElement !== panel) continue
      panel.append(el) // the panel in the bar's order
      if (isSeparator(el)) el.hidden = !inPanel.includes(el) // a separator with no place on either side
    }
  }
  const relayout = () => {
    layout()
    onLayout() // the Tab stop may have moved into the panel
  }
  let frame = 0
  const observer = new Observer(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(relayout)
  })
  observer.observe(bar)
  return {
    destroy() {
      fromText?.()
      observer.disconnect()
      cancelAnimationFrame(frame)
      doc.removeEventListener('mousedown', closeOnOutsideClick)
      stopScrollWatch()
    },
  }
}

/**
 * A floating toolbar under part of the document (e.g. table tools while the cursor is in a table), drawn with the same
 * buttons and dropdowns as the main toolbar. Shown while the editor (or the bar) has focus; Alt+F10 moves focus into it,
 * Escape hides it until the cursor moves.
 */
export function contextToolbar(spec: ContextToolbar): Plugin {
  let bar: HTMLElement | null = null
  let bubble: Bubble | null = null
  return new Plugin({
    props: {
      handleKeyDown(_view, event) {
        if (event.key !== 'F10' || !event.altKey || !bubble?.open) return false
        bar!.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
        return true
      },
    },
    view(view) {
      const doc = view.dom.ownerDocument
      let dismissed: Selection | null = null
      const box = (bubble = new Bubble(view, () => ((dismissed = view.state.selection), box.hide()), false))
      bar = doc.createElement('div')
      bar.className = 'editor-toolbar editor-context-toolbar'
      const apply: Run = (command) => command(view.state, view.dispatch, view)
      const run: Run = (command) => {
        apply(command)
        const active = doc.activeElement
        if (!active || active === doc.body || box.dom.contains(active)) view.focus()
      }
      const parts = spec.controls.map((control) => {
        const part = control.type === 'button' ? drawButton(doc, control, run) : drawDropdown(doc, control, run, apply)
        const previous = bar!.lastElementChild as HTMLElement | null
        if (control.type === 'dropdown' && control.split && previous?.classList.contains('editor-button')) joinSplit(doc, previous, part.element)
        else bar!.append(part.element)
        return part
      })

      const update = () => {
        const { state } = view
        const range = spec.range(state)
        const focused = view.hasFocus() || box.dom.contains(doc.activeElement)
        if (dismissed && !state.selection.eq(dismissed)) dismissed = null
        if (!range || !focused || dismissed || !view.editable) return box.hide()
        parts.forEach((part) => part.update(state))
        if (!box.open) box.show([bar!], range.from, range.to, spec.label, 'toolbar')
        // Centred above the part (e.g. the table) when it's one element, like most editors do; else under the text.
        const target = view.nodeDOM(range.from)
        if (target instanceof HTMLElement) box.placeOver(target)
        else box.place(range.from, range.to)
      }
      // Focus leaving both the text and the bar hides it; coming back shows it again.
      const onFocusOut = (e: FocusEvent) => {
        const to = e.relatedTarget as Node | null
        if (!to || !(box.dom.contains(to) || view.dom.contains(to))) box.hide()
      }
      view.dom.addEventListener('focus', update)
      view.dom.addEventListener('focusout', onFocusOut)
      box.dom.addEventListener('focusout', onFocusOut)
      update()
      return {
        update,
        destroy() {
          view.dom.removeEventListener('focus', update)
          view.dom.removeEventListener('focusout', onFocusOut)
          parts.forEach((part) => part.destroy?.())
          box.destroy()
        },
      }
    },
  })
}
