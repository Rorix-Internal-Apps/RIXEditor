// Keeps popups (menus, panels, bubbles) inside the editor box, or the browser window when the box is too small:
// capped height with their own scrollbar, opened upward when there is more room above. Knows no feature.

/** Where a popup belongs, in window coordinates (e.g. the text a bubble is under). */
export type Rect = { top: number; bottom: number; left: number; right: number }

/** A popup is never taller than this part of the window (then it scrolls). */
const MAX_SHARE = 0.7
/** Gap kept to the window's edges. */
const EDGE = 8
/** The editor box is used when it gives a popup at least this much height (about 2 items), or all it needs. */
const MIN_ROOM = 80

/**
 * Fits an open popup next to `anchor` (its button, or a rectangle): below it, or `side` = to its right; opened upward
 * when it doesn't fit and there's more room above. It stays inside the editor box (the visible part of
 * `.editor-root`) when that leaves it enough room (`MIN_ROOM` or all it needs), else inside the window, so menus in
 * a small editor stay usable. Its height is capped at that room (and at 70% of the window, and at its own CSS
 * max-height), so a long list scrolls inside it.
 * `fixed`: placed in window coordinates, for popups inside a scrolling panel (the panel's scrollbar would cut them off).
 * `whole`: a card that shouldn't scroll (file details, the AI panel): inside the text area (off the toolbar) only when it
 * fits there whole, else the window.
 * Returns whether it opened upward.
 */
export function fitPopup(popup: HTMLElement, anchor: HTMLElement | Rect, { side = false, fixed = false, whole = false } = {}): boolean {
  const win = popup.ownerDocument.defaultView
  if (!win) return false
  popup.style.maxHeight = ''
  popup.classList.remove('editor-popup-up')
  if (fixed) Object.assign(popup.style, { position: 'fixed', top: '0px', left: '0px', right: 'auto', bottom: 'auto', margin: '0' })
  const css = win.getComputedStyle(popup)
  const cssMax = parseFloat(css.maxHeight) // NaN for 'none'
  // max-height doesn't count padding and border (content-box), so the popup is that much taller.
  const extra = css.boxSizing === 'border-box' ? 0 : [css.paddingTop, css.paddingBottom, css.borderTopWidth, css.borderBottomWidth].reduce((sum, v) => sum + (parseFloat(v) || 0), 0)
  const a = 'getBoundingClientRect' in anchor ? anchor.getBoundingClientRect() : anchor
  const need = popup.scrollHeight
  const room = (box: Rect) => ({ below: box.bottom - (side ? a.top : a.bottom), above: (side ? a.bottom : a.top) - box.top })
  // The window, or the editor box (its part inside the window) when that's big enough for this popup.
  let area: Rect = { top: EDGE, bottom: win.innerHeight - EDGE, left: EDGE, right: win.innerWidth - EDGE }
  // A whole card (under the text) keeps off the toolbar: its box is the text area.
  const editor = popup.closest('.editor-root')
  const root = ((whole && editor?.querySelector(':scope > .ProseMirror')) || editor)?.getBoundingClientRect()
  if (root && root.height > 0) { // (not when the box isn't laid out, e.g. hidden)
    const box = { top: Math.max(root.top, 0) + 4, bottom: Math.min(root.bottom, win.innerHeight) - 4, left: Math.max(root.left, 0) + 4, right: Math.min(root.right, win.innerWidth) - 4 }
    const { below, above } = room(box)
    if (Math.max(below, above) >= (whole ? need : Math.min(MIN_ROOM, need))) area = box
  }
  const { below, above } = room(area)
  const up = need > below && above > below
  const height = Math.max(40, Math.min(up ? above : below, win.innerHeight * MAX_SHARE, Number.isNaN(cssMax) ? Infinity : cssMax))
  popup.style.maxHeight = `${height - extra}px`
  popup.classList.toggle('editor-popup-up', up)
  if (fixed) {
    const h = popup.offsetHeight
    const w = popup.offsetWidth
    const left = side ? (a.right + 4 + w <= area.right ? a.right + 4 : a.left - 4 - w) : a.left
    const top = side ? (up ? a.bottom - h : a.top - 6) : up ? a.top - 4 - h : a.bottom + 4
    popup.style.left = `${Math.max(area.left, Math.min(left, area.right - w))}px`
    popup.style.top = `${Math.max(area.top, top)}px`
  } else {
    // CSS opens it at its button's left edge: moved left when that would stick out on the right (never past the left).
    const r = popup.getBoundingClientRect()
    const shift = Math.min(r.right - area.right, r.left - area.left)
    if (shift > 0) popup.style.left = `${popup.offsetLeft - shift}px`
  }
  return up
}

/** Clears what `fitPopup` set, so the popup's CSS placement applies again next time. */
export function unfitPopup(popup: HTMLElement) {
  for (const prop of ['position', 'top', 'left', 'right', 'bottom', 'margin', 'maxHeight'] as const) popup.style[prop] = ''
  popup.classList.remove('editor-popup-up')
}

/**
 * Calls `close` when the page (or a scrolling box around the popup) scrolls, as native menus do, so an open popup never
 * floats away from its button. Scrolling inside the popup itself is fine. Returns the cleanup. (Not on window resize:
 * browsers fire it without a size change, and a phone's on-screen keyboard resizes the window when a search box is tapped.)
 */
export function closeOnScroll(popup: HTMLElement, close: () => void): () => void {
  const doc = popup.ownerDocument
  // Only a scroll that moves the popup's button: the page, or a box around the popup (not the text area next to it).
  const onScroll = (e: Event) => {
    const target = e.target as Node
    if (!popup.hidden && (target === doc || (target !== popup && target.contains?.(popup)))) close()
  }
  doc.addEventListener('scroll', onScroll, true)
  return () => doc.removeEventListener('scroll', onScroll, true)
}
