import { Plugin, type Command, type PluginKey } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { fitPopup } from './popup.js'

// A small floating box under a piece of text, used by features for in-place editing (link, bookmark).
// Our own few lines of UI: no popup library. Knows no feature.

export class Bubble {
  readonly dom: HTMLElement
  private readonly doc: Document
  /** Also shown in read-only (it only shows information, e.g. a file's details). */
  readOnly = false
  /** A small card that shouldn't scroll: inside the editor box only when it fits there whole, else the window. */
  whole = false
  /** A big panel (the keyboard shortcuts list): at the top of the visible text area, centred, not under the text. */
  wide = false

  constructor(
    private readonly view: EditorView,
    /** Called when the user dismisses it (Escape, a click outside). */
    onDismiss: () => void,
    /** false: a click outside doesn't dismiss it (a toolbar that comes and goes with the cursor). */
    dismissOnOutsideClick = true,
  ) {
    this.doc = view.dom.ownerDocument
    this.dom = this.doc.createElement('div')
    this.dom.className = 'editor-bubble'
    this.dom.hidden = true
    // Next to the editor, so it scrolls with the text.
    view.dom.after(this.dom)
    // Clicks on buttons keep the text selection; inputs still take focus.
    this.dom.addEventListener('mousedown', (e) => {
      if (!(e.target as Element).closest('input')) e.preventDefault()
    })
    this.dom.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return // e.g. a menu inside it closed first
      e.preventDefault()
      onDismiss()
      view.focus()
    })
    this.closeOnOutsideClick = (e: Event) => {
      if (dismissOnOutsideClick && this.open && !this.dom.contains(e.target as Node) && !view.dom.contains(e.target as Node)) onDismiss()
    }
    this.doc.addEventListener('mousedown', this.closeOnOutsideClick)
    view.dom.addEventListener('scroll', this.follow)
  }

  /** Redoes the last placement (the text scrolled inside the editor). */
  private reposition: (() => void) | null = null
  private readonly follow = () => {
    if (this.open) this.reposition?.()
  }

  /** The visible part of the text area (it can scroll inside its box). */
  private visibleArea() {
    const box = this.view.dom.getBoundingClientRect()
    return { top: Math.max(0, box.top), bottom: Math.min(this.doc.documentElement.clientHeight, box.bottom) }
  }

  /** Hidden (not closed) while what it belongs to is scrolled out of view. */
  private showIf(inView: boolean) {
    this.dom.style.visibility = inView ? '' : 'hidden'
  }

  private readonly closeOnOutsideClick: (e: Event) => void

  get open() {
    return !this.dom.hidden
  }

  /** Shows these parts under the text from..to. `label` names the box for screen readers. */
  show(parts: HTMLElement[], from: number, to: number, label: string, role: 'dialog' | 'toolbar' | 'listbox') {
    if (!this.view.editable && !this.readOnly) return this.hide() // read-only: no editing popups
    this.dom.replaceChildren(...parts)
    this.dom.setAttribute('role', role)
    this.dom.setAttribute('aria-label', label)
    this.dom.hidden = false
    this.place(from, to)
  }

  hide() {
    if (!this.open) return
    this.dom.hidden = true
    this.dom.replaceChildren()
  }

  /** Puts the box under the text (left-aligned with it), kept inside the editor's container; above the text when there's more room there. */
  place(from: number, to: number) {
    if (this.wide) return this.placeTop()
    this.reposition = () => this.place(from, to)
    let start: { left: number; top: number }
    let end: { top: number; bottom: number }
    try {
      start = this.view.coordsAtPos(from)
      end = this.view.coordsAtPos(to)
    } catch {
      return // no layout (e.g. tests without a real browser)
    }
    const parent = this.dom.offsetParent as HTMLElement | null
    const base = parent?.getBoundingClientRect() ?? { left: 0, top: 0 }
    const width = parent?.clientWidth ?? this.doc.documentElement.clientWidth
    const left = start.left - base.left + (parent?.scrollLeft ?? 0)
    this.dom.style.left = `${Math.max(4, Math.min(left, width - this.dom.offsetWidth - 4))}px`
    // Inside the window: capped height (it scrolls), opened upward when there's more room above the text.
    const up = fitPopup(this.dom, { top: start.top - 6, bottom: end.bottom + 6, left: start.left, right: start.left }, { whole: this.whole })
    const top = up ? start.top - 6 - this.dom.offsetHeight : end.bottom + 6
    this.dom.style.top = `${top - base.top + (parent?.scrollTop ?? 0)}px`
    const area = this.visibleArea()
    this.showIf(end.bottom > area.top && end.top < area.bottom)
  }

  private placeTop() {
    this.reposition = null // inside the editor box, which doesn't scroll: it stays put while the text scrolls
    const parent = this.dom.offsetParent as HTMLElement | null
    const base = parent?.getBoundingClientRect() ?? { left: 0, top: 0 }
    const width = parent?.clientWidth ?? this.doc.documentElement.clientWidth
    const top = this.visibleArea().top + 4
    fitPopup(this.dom, { top, bottom: top, left: 0, right: 0 })
    this.dom.style.left = `${Math.max(4, (width - this.dom.offsetWidth) / 2)}px`
    this.dom.style.top = `${top - base.top + (parent?.scrollTop ?? 0)}px`
  }

  /**
   * Puts the box centred above an element (e.g. a table), never over the editor's own toolbar or off the window:
   * under it when there's no room above, else (a tall element) just inside its top edge.
   */
  placeOver(target: HTMLElement) {
    this.reposition = () => this.placeOver(target)
    const rect = target.getBoundingClientRect()
    const parent = this.dom.offsetParent as HTMLElement | null
    const base = parent?.getBoundingClientRect() ?? { left: 0, top: 0 }
    const width = parent?.clientWidth ?? this.doc.documentElement.clientWidth
    const { offsetWidth: w, offsetHeight: h } = this.dom
    const area = this.visibleArea() // the visible text area (below the toolbar, inside the window)
    const top =
      rect.top - h - 8 >= area.top ? rect.top - h - 8
      : rect.bottom + 8 + h <= area.bottom ? rect.bottom + 8
      : Math.max(area.top, rect.top) + 8
    const left = rect.left + rect.width / 2 - w / 2 - base.left + (parent?.scrollLeft ?? 0)
    this.dom.style.left = `${Math.max(4, Math.min(left, width - w - 4))}px`
    this.dom.style.top = `${top - base.top + (parent?.scrollTop ?? 0)}px`
    this.showIf(rect.bottom > area.top && rect.top < area.bottom)
  }

  destroy() {
    this.doc.removeEventListener('mousedown', this.closeOnOutsideClick)
    this.view.dom.removeEventListener('scroll', this.follow)
    this.dom.remove()
  }

  // Small builders for the bubble's content (text set with textContent, never HTML).

  /** A labelled text box. */
  field(label: string, value: string, placeholder = ''): { row: HTMLElement; input: HTMLInputElement } {
    const row = this.doc.createElement('label')
    row.className = 'editor-bubble-field'
    const text = this.doc.createElement('span')
    text.textContent = label
    const input = this.doc.createElement('input')
    input.type = 'text'
    input.value = value
    input.placeholder = placeholder
    input.spellcheck = false
    row.append(text, input)
    return { row, input }
  }

  /** A button: text, or an icon (our own constant SVG) with a tooltip. */
  button(text: string, onClick: () => void, options: { icon?: string; primary?: boolean; className?: string } = {}): HTMLButtonElement {
    const button = this.doc.createElement('button')
    button.type = 'button'
    button.className = ['editor-bubble-button', options.primary && 'editor-bubble-primary', options.className].filter(Boolean).join(' ')
    if (options.icon) {
      button.innerHTML = options.icon
      button.title = text
      button.setAttribute('aria-label', text)
    } else {
      button.textContent = text
    }
    button.addEventListener('click', onClick)
    return button
  }

  /** A block of parts laid out in a row or column. */
  group(className: string, ...parts: (HTMLElement | false | null | undefined)[]): HTMLElement {
    const box = this.doc.createElement('div')
    box.className = className
    box.append(...parts.filter((p): p is HTMLElement => !!p))
    return box
  }

  /** Plain text in a small element (a title, a message). */
  text(className: string, content: string): HTMLElement {
    const el = this.doc.createElement('div')
    el.className = className
    el.textContent = content
    return el
  }
}

/** Opens a feature's popup form (see `formPlugin`). */
export const openForm =
  (key: PluginKey<boolean>, canRun: Command = () => true): Command =>
  (state, dispatch) => {
    if (!canRun(state)) return false
    if (dispatch) dispatch(state.tr.setMeta(key, true))
    return true
  }

/**
 * A popup form under the cursor (e.g. Insert image). `openForm(key)` opens it; it closes when the text or the selection
 * changes, on Escape or on a click outside. `build` makes its parts once per opening and says which one gets the focus.
 */
export function formPlugin(
  key: PluginKey<boolean>,
  label: string,
  build: (bubble: Bubble, view: EditorView) => { parts: HTMLElement[]; focus: HTMLElement },
): Plugin<boolean> {
  return new Plugin<boolean>({
    key,
    state: {
      init: () => false,
      apply: (tr, open) => tr.getMeta(key) ?? (open && !tr.docChanged && !tr.selectionSet),
    },
    view(view) {
      const bubble = new Bubble(view, () => view.dispatch(view.state.tr.setMeta(key, false)))
      const update = () => {
        if (!key.getState(view.state)) return bubble.hide()
        if (bubble.open) return
        const { parts, focus } = build(bubble, view)
        const { from, to } = view.state.selection
        bubble.show(parts, from, to, label, 'dialog')
        focus.focus()
      }
      return { update, destroy: () => bubble.destroy() }
    },
  })
}
