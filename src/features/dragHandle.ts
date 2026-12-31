import { Fragment, type Node, type ResolvedPos } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { isMac, textHidden } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature, Shortcut } from '../registry/feature.js'

/** The keys that move the cursor's block (ProseMirror key names), or false for none. */
interface Settings {
  moveUp: string | false
  moveDown: string | false
}


/** 'Mod-Shift-ArrowUp' → '⌘⇧↑' on a Mac, 'Ctrl+Shift+↑' elsewhere (for the grip's tooltip). */
function keyLabel(key: string): string {
  const names: Record<string, [string, string]> = { Mod: ['⌘', 'Ctrl'], Ctrl: ['⌃', 'Ctrl'], Alt: ['⌥', 'Alt'], Shift: ['⇧', 'Shift'], Meta: ['⌘', 'Meta'], ArrowUp: ['↑', '↑'], ArrowDown: ['↓', '↓'] }
  return key
    .split('-')
    .map((part) => names[part]?.[isMac() ? 0 : 1] ?? part)
    .join(isMac() ? '' : '+')
}

/** A block only allowed at the top level (group 'top', e.g. columns): each of its parts (each column) is a list of blocks you can drag within. */
const isTop = (node: Node) => !!node.type.spec.group?.split(' ').includes('top')

/** The position of the block you'd move at `$pos`: a block in a part of a top-level-only block (a column), else the top-level block. */
export function blockPos($pos: ResolvedPos): number {
  const depth = $pos.depth >= 2 && isTop($pos.node(1)) ? 2 : 0
  return $pos.posAtIndex(Math.min($pos.index(depth), $pos.node(depth).childCount - 1), depth)
}

/**
 * Moves the block at `from` to position `at` (between two blocks of the document or of a column, in today's document).
 * One transaction (one Undo step). A selection inside the block moves with it. A column the block leaves empty keeps
 * an empty line. null when it wouldn't move or the block isn't allowed there (columns inside a column).
 */
export function moveNode(state: EditorState, from: number, at: number): Transaction | null {
  const { doc, selection } = state
  const node = doc.nodeAt(from)
  if (!node || (at >= from && at <= from + node.nodeSize)) return null
  const $at = doc.resolve(at)
  if (!$at.parent.canReplace($at.index(), $at.index(), Fragment.from(node))) return null
  const parent = doc.resolve(from).parent
  const filler = parent.childCount === 1 ? parent.type.contentMatch.defaultType?.createAndFill() : null
  const tr = filler ? state.tr.replaceWith(from, from + node.nodeSize, filler) : state.tr.delete(from, from + node.nodeSize)
  const $to = tr.doc.resolve(tr.mapping.map(at))
  // Into a column holding only an empty line ("Type or drop here"): the block takes that line's place.
  const only = $to.depth > 0 && $to.parent.childCount === 1 ? $to.parent.firstChild! : null
  const fill = !!only?.isTextblock && !only.content.size
  const to = fill ? $to.start() : $to.pos
  if (fill) tr.replaceWith(to, to + only!.nodeSize, node)
  else tr.insert(to, node)
  const shift = to - from
  const inside = selection.from >= from && selection.to <= from + node.nodeSize
  if (inside && selection instanceof TextSelection) tr.setSelection(TextSelection.create(tr.doc, selection.anchor + shift, selection.head + shift))
  else if (inside && selection instanceof NodeSelection) tr.setSelection(NodeSelection.create(tr.doc, selection.from + shift))
  else tr.setSelection(Selection.near(tr.doc.resolve(to)))
  return tr.scrollIntoView()
}

/** The move-up / move-down shortcut: moves the block with the cursor one place (inside a column it stays in the column). */
const moveBy =
  (dir: -1 | 1): Command =>
  (state, dispatch) => {
    if (textHidden(state)) return false
    const $block = state.doc.resolve(blockPos(state.selection.$from))
    const to = $block.index() + (dir < 0 ? -1 : 2)
    if (to < 0 || to > $block.parent.childCount) return false
    const tr = moveNode(state, $block.pos, $block.posAtIndex(to))
    if (!tr) return false
    dispatch?.(tr)
    return true
  }

/** Dragging closer than this to the top / bottom edge of the text area scrolls it. */
const EDGE = 40
/** The ghost of a taller block is cut here (and fades out), so it never covers the whole editor. */
const GHOST_MAX = 120
/** The ghost card's padding + border (style.css), so its text sits exactly over the block's text. */
const CARD_X = 8
const CARD_Y = 5

/** While dragging: the sliding blocks (decorations). Set by a meta from the plugin view; null clears it. */
const key = new PluginKey<DecorationSet>('dragHandle')

/** A list of blocks you can drop into: the document or one column. Page coordinates at the drag start (stay right while scrolling). */
interface Lane {
  /** Where its content starts (0 for the document). */
  base: number
  tops: number[]
  bottoms: number[]
  /** Its box (a column's; unused for the document) and where the drop line goes (inside its padding). */
  box: { top: number; bottom: number; left: number; right: number }
  lineLeft: number
  lineRight: number
}

interface Drag {
  /** The dragged block's position, its list and its place in it. */
  from: number
  source: Lane
  index: number
  lanes: Lane[]
  /** Where it would land: a list (the document or a column) and the place in it. */
  lane: Lane
  target: number
  pointer: number
  /** Pointer x and y now, and where the drag started. */
  x: number
  y: number
  startX: number
  startY: number
  /** The pointer went further than a click: else releasing it selects the block. */
  moved: boolean
  /** The block's screen top when the drag started (the ghost keeps the same distance to the pointer). */
  top: number
  frame: number
  ghost: HTMLElement
  /** Shows where the block lands in another list (inside its own list, the blocks slide apart instead). */
  line: HTMLElement
}

/** A pointer that moves less than this (px) between press and release clicked the grip. */
const CLICK = 4
/** Pointer this close to a column (the gap between columns) still drops into it. */
const NEAR = 8
/** Over columns, a block's grip shows only with the pointer this close to its column's left edge (its padding + a bit of text); elsewhere the whole columns block's. */
const EDGE_ZONE = 48

/** The grip beside a block (on mouse hover, or the cursor's block after a tap); dragging shows a ghost and opens a gap where the block lands. */
class DragHandle {
  private readonly root: HTMLElement
  private readonly grip: HTMLElement
  /** The position of the block the grip belongs to, or null (hidden). */
  private spot: number | null = null
  /** The last pointer had no hover (finger, pen): the grip follows the cursor's block instead of the mouse. */
  private touch = false
  private drag: Drag | null = null

  constructor(
    private readonly view: EditorView,
    settings: Settings,
  ) {
    const doc = view.dom.ownerDocument
    this.root = view.dom.parentElement!
    this.grip = doc.createElement('div')
    this.grip.className = 'editor-drag-handle'
    // Mouse / touch only: the shortcut does the same from the keyboard (and screen readers), so the grip stays out of the Tab order.
    this.grip.setAttribute('aria-hidden', 'true')
    const keys = [settings.moveUp, settings.moveDown].filter((k): k is string => !!k).map(keyLabel)
    this.grip.title = keys.length ? `Drag to move (${keys.join(' / ')})` : 'Drag to move'
    this.grip.innerHTML = icons.grip // our own constant SVG
    this.grip.hidden = true
    view.dom.after(this.grip)
    this.root.classList.add('editor-has-drag-handle')
    this.root.addEventListener('pointermove', this.hover)
    this.root.addEventListener('pointerleave', this.leave)
    view.dom.addEventListener('pointerdown', this.notePointer)
    view.dom.addEventListener('scroll', this.follow)
    this.grip.addEventListener('pointerdown', this.start)
  }

  update() {
    if (this.drag) return
    if (!this.view.editable || textHidden(this.view.state)) return this.show(null)
    if (this.touch) return this.show(blockPos(this.view.state.selection.$from))
    this.show(this.spot) // the document changed: same place, new layout
  }

  destroy() {
    this.end(false, false)
    this.grip.remove()
    this.root.classList.remove('editor-has-drag-handle')
    this.root.removeEventListener('pointermove', this.hover)
    this.root.removeEventListener('pointerleave', this.leave)
    this.view.dom.removeEventListener('pointerdown', this.notePointer)
    this.view.dom.removeEventListener('scroll', this.follow)
  }

  private dom(pos: number) {
    return this.view.nodeDOM(pos) as HTMLElement
  }

  /** The screen box of each child of the node whose content starts at `base`. ponytail: a scan of every block, fine for long documents; binary search if one ever lags. */
  private rects(base: number): DOMRect[] {
    const rects: DOMRect[] = []
    this.view.state.doc.resolve(base).parent.forEach((_, offset) => rects.push(this.dom(base + offset).getBoundingClientRect()))
    return rects
  }

  /** How far the page and the text area are scrolled (page coordinates = screen + this). */
  private scrolled() {
    return this.view.dom.scrollTop + (this.view.dom.ownerDocument.defaultView?.scrollY ?? 0)
  }

  private show(pos: number | null) {
    const { doc } = this.view.state
    this.spot = pos === null ? null : blockPos(doc.resolve(Math.min(pos, doc.content.size)))
    this.grip.hidden = this.spot === null
    if (this.spot === null) return
    const rect = this.dom(this.spot).getBoundingClientRect()
    const box = this.view.dom.getBoundingClientRect()
    const root = this.root.getBoundingClientRect()
    // Centred on the first line (about 24 px high); hidden while the block is scrolled out of the text area.
    // A top-level block's grip is in the text area's left padding, a block in a column's in the column's left padding.
    const $spot = doc.resolve(this.spot)
    const left = $spot.depth > 0 ? this.dom($spot.before()).getBoundingClientRect().left : box.left
    this.grip.style.top = `${rect.top - root.top + Math.min(rect.height, 24) / 2}px`
    this.grip.style.left = `${left + 2 - root.left}px`
    this.grip.style.visibility = rect.bottom < box.top || rect.top > box.bottom ? 'hidden' : ''
  }

  private readonly hover = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || this.drag) return
    this.touch = false
    if (!this.view.editable || textHidden(this.view.state) || this.grip.contains(e.target as Element)) return // on the grip: keep it
    const box = this.view.dom.getBoundingClientRect()
    if (e.clientY < box.top || e.clientY > box.bottom) return this.show(null)
    const under = (rects: DOMRect[]) => {
      const i = rects.findIndex((r) => e.clientY < r.bottom)
      return i < 0 ? rects.length - 1 : i
    }
    const top = this.view.state.doc.resolve(0)
    let pos = top.posAtIndex(under(this.rects(0)))
    const node = this.view.state.doc.nodeAt(pos)!
    if (isTop(node)) {
      // Over columns: near a column's left edge, the block under the pointer in that column; elsewhere the whole columns block.
      // Its row too: on a narrow screen the columns wrap, and a column below starts at the same left edge.
      const near = this.rects(pos + 1).findIndex((r) => e.clientY >= r.top && e.clientY < r.bottom && e.clientX >= r.left && e.clientX < r.left + EDGE_ZONE)
      if (near >= 0) {
        const base = this.view.state.doc.resolve(pos + 1).posAtIndex(near) + 1
        pos = this.view.state.doc.resolve(base).posAtIndex(under(this.rects(base)))
      }
    }
    this.show(pos)
  }

  private readonly leave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && !this.drag) this.show(null)
  }

  private readonly notePointer = (e: PointerEvent) => {
    this.touch = e.pointerType !== 'mouse'
  }

  private readonly follow = () => {
    if (!this.drag) this.show(this.spot)
  }

  /** A faded copy of the block that follows the pointer: a DOM clone (never HTML text), without ids or embedded players. */
  private makeGhost(from: number, rect: DOMRect): HTMLElement {
    const doc = this.view.dom.ownerDocument
    const ghost = doc.createElement('div')
    ghost.className = 'editor-drag-ghost editor-content' // same text styles as the editor
    ghost.setAttribute('aria-hidden', 'true')
    const copy = this.dom(from).cloneNode(true) as HTMLElement
    copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
    copy.removeAttribute('id')
    copy.querySelectorAll('iframe').forEach((frame) => {
      const box = doc.createElement('div')
      box.className = 'editor-drag-ghost-media'
      box.style.height = `${frame.getBoundingClientRect().height || 150}px`
      frame.replaceWith(box)
    })
    ghost.append(copy)
    ghost.classList.toggle('editor-drag-ghost-tall', rect.height > GHOST_MAX)
    const root = this.root.getBoundingClientRect()
    ghost.style.left = `${rect.left - root.left - CARD_X}px`
    ghost.style.width = `${rect.width + 2 * CARD_X}px`
    this.root.append(ghost)
    return ghost
  }

  /** The list whose content starts at `base` (`el`: the document's text area or the column), in page coordinates. */
  private lane(base: number, el: HTMLElement, scrolled: number): Lane {
    const rects = this.rects(base)
    const r = el.getBoundingClientRect()
    const style = el.ownerDocument.defaultView!.getComputedStyle(el)
    return {
      base,
      tops: rects.map((b) => b.top + scrolled),
      bottoms: rects.map((b) => b.bottom + scrolled),
      box: { top: r.top + scrolled, bottom: r.bottom + scrolled, left: r.left, right: r.right },
      lineLeft: r.left + (parseFloat(style.paddingLeft) || 0),
      lineRight: r.right - (parseFloat(style.paddingRight) || 0),
    }
  }

  /** Every list the block at `from` may land in: the document, and each column (not for blocks a column can't hold, nor inside the block itself). */
  private lanes(from: number, scrolled: number): Lane[] {
    const { doc } = this.view.state
    const node = doc.nodeAt(from)!
    const lanes = [this.lane(0, this.view.dom, scrolled)]
    doc.forEach((top, offset) => {
      if (!isTop(top) || offset === from) return
      top.forEach((part, o) => {
        const base = offset + 1 + o + 1
        if (part.canReplace(0, 0, Fragment.from(node))) lanes.push(this.lane(base, this.dom(base - 1), scrolled))
      })
    })
    return lanes
  }

  private readonly start = (e: PointerEvent) => {
    if (this.drag) this.end(false) // never two drags at once
    if (this.spot === null || !this.view.editable || e.button > 0) return
    e.preventDefault() // no text selection, no scrolling (touch-action: none in CSS too)
    this.grip.setPointerCapture?.(e.pointerId)
    const from = this.spot
    const scrolled = this.scrolled()
    const lanes = this.lanes(from, scrolled)
    const $from = this.view.state.doc.resolve(from)
    const source = lanes.find((l) => l.base === $from.start())!
    const rect = this.dom(from).getBoundingClientRect()
    const line = this.view.dom.ownerDocument.createElement('div')
    line.className = 'editor-drop-line'
    line.hidden = true
    this.root.append(line)
    this.drag = {
      from,
      source,
      index: $from.index(),
      lanes,
      lane: source,
      target: $from.index(),
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      top: rect.top,
      frame: 0,
      ghost: this.makeGhost(from, rect),
      line,
    }
    this.root.classList.add('editor-dragging')
    // On the window, not the grip: the release ends the drag wherever it happens (even if the browser drops the pointer capture).
    const win = this.view.dom.ownerDocument.defaultView!
    win.addEventListener('pointermove', this.move, true)
    win.addEventListener('pointerup', this.drop, true)
    win.addEventListener('pointercancel', this.cancel, true)
    win.addEventListener('blur', this.cancel) // switched tab / window mid-drag
    win.addEventListener('keydown', this.escape, true)
    this.slide()
    this.placeGhost()
    this.autoScroll()
  }

  private readonly move = (e: PointerEvent) => {
    if (!this.drag || e.pointerId !== this.drag.pointer) return
    this.drag.x = e.clientX
    this.drag.y = e.clientY
    if (Math.abs(e.clientX - this.drag.startX) + Math.abs(e.clientY - this.drag.startY) > CLICK) this.drag.moved = true
    this.placeGhost()
    this.findTarget()
  }

  /** The ghost follows the pointer, inside the visible text area. */
  private placeGhost() {
    const drag = this.drag!
    const root = this.root.getBoundingClientRect()
    const box = this.view.dom.getBoundingClientRect()
    const height = Math.min(drag.source.bottoms[drag.index] - drag.source.tops[drag.index] + 2 * CARD_Y, GHOST_MAX)
    const top = drag.top - CARD_Y + drag.y - drag.startY
    const fitted = Math.max(box.top, Math.min(top, box.bottom - height))
    drag.ghost.style.top = `${fitted - root.top}px`
  }

  /**
   * Where the block would land: in the column under (or next to) the pointer, else in the document; there, before the
   * first block whose middle (where it was at the start) is below the pointer.
   */
  private findTarget() {
    const drag = this.drag!
    const y = drag.y + this.scrolled()
    const lane =
      drag.lanes.find((l, i) => i > 0 && y >= l.box.top && y <= l.box.bottom && drag.x >= l.box.left - NEAR && drag.x <= l.box.right + NEAR) ?? drag.lanes[0]
    let target = lane.tops.findIndex((top, i) => y < (top + lane.bottoms[i]) / 2)
    if (target < 0) target = lane.tops.length
    if (lane === drag.source && target === drag.index + 1) target = drag.index // just below itself: stays put
    if (lane !== drag.lane || target !== drag.target) {
      drag.lane = lane
      drag.target = target
      this.slide()
    }
    this.placeLine()
  }

  /** In another list: a line where the block lands (placed again while scrolling). */
  private placeLine() {
    const { lane, target, source, line } = this.drag!
    line.hidden = lane === source
    if (line.hidden) return
    const { tops, bottoms } = lane
    const y = target === 0 ? tops[0] - 2 : target === tops.length ? bottoms[target - 1] + 2 : (bottoms[target - 1] + tops[target]) / 2
    const root = this.root.getBoundingClientRect()
    line.style.top = `${y - this.scrolled() - root.top}px`
    line.style.left = `${lane.lineLeft - root.left}px`
    line.style.width = `${lane.lineRight - lane.lineLeft}px`
  }

  /**
   * In its own list, opens a gap where the block will land: the blocks it passes slide by its height (plus the space
   * between blocks) and the block itself, faded, moves into the gap. In another list it stays put, faded (the line shows
   * where it lands). CSS transforms through decorations, so ProseMirror owns the DOM.
   */
  private slide() {
    const { from, source, index, lane, target } = this.drag!
    const { tops, bottoms } = source
    const count = tops.length
    const height = bottoms[index] - tops[index]
    const gap = index + 1 < count ? tops[index + 1] - bottoms[index] : index > 0 ? tops[index] - bottoms[index - 1] : 0
    const step = height + gap
    const shifts = new Map<number, number>()
    if (lane !== source) shifts.set(index, 0)
    else if (target > index) {
      for (let i = index + 1; i < target; i++) shifts.set(i, -step)
      shifts.set(index, bottoms[target - 1] - bottoms[index])
    } else if (target < index) {
      for (let i = target; i < index; i++) shifts.set(i, step)
      shifts.set(index, tops[target] - tops[index])
    }
    const { doc } = this.view.state
    const list = doc.resolve(from)
    const decorations = [...new Set([index, ...shifts.keys()])].map((i) => {
      const at = list.posAtIndex(i)
      return Decoration.node(at, at + list.parent.child(i).nodeSize, {
        class: i === index ? 'editor-drag-source' : 'editor-drag-shift',
        style: `transform: translateY(${shifts.get(i) ?? 0}px)`,
      })
    })
    this.view.dispatch(this.view.state.tr.setMeta(key, DecorationSet.create(doc, decorations)))
  }

  /** While dragging near the top / bottom of the text area (or of the window when the editor grows with its text), scroll. */
  private autoScroll() {
    const drag = this.drag
    if (!drag) return
    const win = this.view.dom.ownerDocument.defaultView!
    const scroller = this.view.dom.scrollHeight > this.view.dom.clientHeight ? this.view.dom : null
    const box = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: win.innerHeight }
    const step = drag.y < box.top + EDGE ? -Math.ceil((box.top + EDGE - drag.y) / 4) : drag.y > box.bottom - EDGE ? Math.ceil((drag.y - box.bottom + EDGE) / 4) : 0
    if (step) {
      if (scroller) scroller.scrollTop += step
      else win.scrollBy?.(0, step)
      this.placeGhost()
      this.findTarget()
    }
    drag.frame = win.requestAnimationFrame?.(() => this.autoScroll()) ?? 0
  }

  private readonly drop = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.pointer) this.end(true)
  }

  private readonly cancel = () => this.end(false)

  private readonly escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.drag) return
    e.preventDefault()
    e.stopPropagation() // not fullscreen's Escape
    this.end(false)
  }

  /** Ends the drag: moves the block (drop) or puts everything back. `dispatch` false: the view is being destroyed. */
  private end(drop: boolean, dispatch = true) {
    const drag = this.drag
    if (!drag) return
    this.drag = null
    this.view.dom.ownerDocument.defaultView?.cancelAnimationFrame?.(drag.frame)
    const win = this.view.dom.ownerDocument.defaultView!
    win.removeEventListener('pointermove', this.move, true)
    win.removeEventListener('pointerup', this.drop, true)
    win.removeEventListener('pointercancel', this.cancel, true)
    win.removeEventListener('blur', this.cancel)
    win.removeEventListener('keydown', this.escape, true)
    // First: no more slide animation, so the blocks don't glide back after the move.
    this.root.classList.remove('editor-dragging')
    drag.ghost.remove()
    drag.line.remove()
    if (!dispatch) return
    const { state } = this.view
    const node = state.doc.nodeAt(drag.from)
    if (drop && !drag.moved && node && NodeSelection.isSelectable(node) && this.view.editable) {
      // A click on the grip selects the whole block: Backspace / Delete removes it, its toolbar (columns) shows.
      this.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, drag.from)).setMeta(key, null))
      this.view.focus()
      return
    }
    const moved = drop && this.view.editable ? moveNode(state, drag.from, state.doc.resolve(drag.lane.base).posAtIndex(drag.target)) : null
    if (moved) this.spot = blockPos(moved.selection.$from) // the grip stays with the moved block
    this.view.dispatch((moved ?? state.tr).setMeta(key, null))
    if (moved) this.view.focus()
  }
}

/** A grip beside each block to move it with the mouse, a finger or a pen; a shortcut moves it from the keyboard. Opt-in. */
export const dragHandle: Feature<Settings> = {
  name: 'dragHandle',
  defaultOn: false,
  settings: (value) => {
    const defaults: Settings = isMac() ? { moveUp: 'Mod-Shift-ArrowUp', moveDown: 'Mod-Shift-ArrowDown' } : { moveUp: 'Alt-Shift-ArrowUp', moveDown: 'Alt-Shift-ArrowDown' }
    if (value === true) return defaults
    const bad = () => new RangeError("dragHandle must be true, false or { moveUp?, moveDown? } with a key like 'Alt-Shift-ArrowUp', or false for no shortcut")
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad()
    const given = value as Record<string, unknown>
    if (Object.keys(given).some((k) => k !== 'moveUp' && k !== 'moveDown')) throw bad()
    const pick = (k: keyof Settings) => {
      const v = given[k]
      if (v === undefined) return defaults[k]
      if (v === false || (typeof v === 'string' && v.trim() !== '')) return v
      throw bad()
    }
    return { moveUp: pick('moveUp'), moveDown: pick('moveDown') }
  },
  keys: (_schema, settings) => ({
    ...(settings.moveUp ? { [settings.moveUp]: moveBy(-1) } : {}),
    ...(settings.moveDown ? { [settings.moveDown]: moveBy(1) } : {}),
  }),
  plugins: (_schema, settings) => [
    new Plugin<DecorationSet>({
      key,
      shortcuts: [settings.moveUp && ['Moving around', 'Move the block up', keyLabel(settings.moveUp)], settings.moveDown && ['Moving around', 'Move the block down', keyLabel(settings.moveDown)]].filter(Boolean) as Shortcut[],
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, set) => {
          const meta = tr.getMeta(key) as DecorationSet | null | undefined
          return meta === undefined ? set.map(tr.mapping, tr.doc) : (meta ?? DecorationSet.empty)
        },
      },
      props: { decorations: (state) => key.getState(state) },
      view: (view) => new DragHandle(view, settings),
    }),
  ],
}
