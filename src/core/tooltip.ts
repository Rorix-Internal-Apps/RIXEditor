import { isMac } from './helpers.js'

/** Focused from the keyboard (not a click or tap). Older engines without :focus-visible: no tooltip. */
const focusVisible = (el: Element) => {
  try {
    return el.matches(':focus-visible')
  } catch {
    return false
  }
}

/**
 * Tooltips for every control with a `title` in the editor box (toolbar, menus, bubbles): our own small dark box
 * instead of the browser's, the same in every browser. Shown on mouse hover after a short pause (at once when moving
 * from one control to the next) and on keyboard focus; never for touch. Hidden on leaving, pressing, any key, or
 * scrolling. While it shows, the control's `title` is moved aside so the browser's own tooltip doesn't show too.
 * Screen readers ignore it (controls have their aria-label). A shortcut "(Ctrl/Cmd+B)" is shown apart, as this
 * system writes it. Returns the cleanup.
 */
export function tooltips(root: HTMLElement): () => void {
  const doc = root.ownerDocument
  const tip = doc.createElement('div')
  tip.className = 'editor-tooltip'
  tip.setAttribute('aria-hidden', 'true')
  tip.hidden = true
  let target: HTMLElement | null = null
  let text = ''
  let timer = 0
  let lastHidden = 0

  const show = () => {
    if (!target?.isConnected) return
    const [, name, keys] = /^(.*?)(?: \(((?:Ctrl|Cmd|Alt|Shift|Tab|Esc|F\d)[^()]*)\))?$/.exec(text) ?? []
    const key = doc.createElement('span')
    key.className = 'editor-tooltip-key'
    key.textContent = keys ? keys.replace(/Ctrl\/Cmd/g, isMac() ? 'Cmd' : 'Ctrl') : ''
    tip.replaceChildren(name || text, ...(keys ? [key] : []))
    if (!tip.isConnected) root.append(tip)
    tip.hidden = false
    // Below the control, centred; above it when there's no room below; always inside the window.
    const a = target.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: h } = tip
    const win = doc.defaultView!
    const top = a.bottom + 6 + h > win.innerHeight - 4 ? a.top - 6 - h : a.bottom + 6
    tip.style.left = `${Math.max(4, Math.min(a.left + a.width / 2 - w / 2, win.innerWidth - w - 4))}px`
    tip.style.top = `${Math.max(4, top)}px`
  }
  const hide = () => {
    clearTimeout(timer)
    if (!tip.hidden) lastHidden = Date.now()
    tip.hidden = true
    if (target && text && !target.hasAttribute('title')) target.setAttribute('title', text) // give it back
    target = null
  }
  const start = (el: HTMLElement, wait: number) => {
    hide()
    target = el
    text = el.getAttribute('title') ?? ''
    el.removeAttribute('title')
    timer = window.setTimeout(show, Date.now() - lastHidden < 300 ? 0 : wait)
  }
  const titled = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>('[title]')
  const onOver = (e: PointerEvent) => {
    const el = titled(e)
    if (e.pointerType === 'mouse' && el && el !== target && root.contains(el) && !el.closest('.ProseMirror')) start(el, 500)
  }
  const onOut = (e: PointerEvent) => {
    if (target && !target.contains(e.relatedTarget as Node)) hide()
  }
  const onFocus = (e: FocusEvent) => {
    const el = titled(e)
    if (el && el === e.target && focusVisible(el) && !el.closest('.ProseMirror')) start(el, 0)
  }
  const onBlur = () => hide()
  root.addEventListener('pointerover', onOver)
  root.addEventListener('pointerout', onOut)
  doc.addEventListener('pointerdown', hide, true)
  doc.addEventListener('keydown', hide, true)
  root.addEventListener('focusin', onFocus)
  root.addEventListener('focusout', onBlur)
  doc.addEventListener('scroll', hide, true)
  return () => {
    hide()
    tip.remove()
    root.removeEventListener('pointerover', onOver)
    root.removeEventListener('pointerout', onOut)
    doc.removeEventListener('pointerdown', hide, true)
    doc.removeEventListener('keydown', hide, true)
    root.removeEventListener('focusin', onFocus)
    root.removeEventListener('focusout', onBlur)
    doc.removeEventListener('scroll', hide, true)
  }
}
