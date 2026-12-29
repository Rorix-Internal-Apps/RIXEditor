import type { Node, NodeSpec } from 'prosemirror-model'
import { NodeSelection, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { ToolbarControl } from '../features/feature.js'
import * as icons from '../icons.js'

// Boxed blocks (images, videos): a width in % of the text, and left / right (text wraps) or centred.

export type Align = 'left' | 'right' | null

export const isWidth = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100

/** `width` and `align` attrs, checked. `what` names the node in errors ("Image width must be…"). */
export const boxAttrs = (what: string): NodeSpec['attrs'] => ({
  width: { default: null, validate: (v) => { if (v !== null && !isWidth(v)) throw new RangeError(`${what} width must be 1–100 (%)`) } },
  align: { default: null, validate: (v) => { if (v !== null && v !== 'left' && v !== 'right') throw new RangeError(`${what} align must be left, right or null`) } },
})

/** The box's inline style. */
export function boxStyle(width: number | null, align: Align): string {
  const parts: string[] = []
  if (width) parts.push(`width: ${width}%`)
  if (align === 'left') parts.push('float: left', 'margin: 0 1em 1em 0')
  else if (align === 'right') parts.push('float: right', 'margin: 0 0 1em 1em')
  else if (width) parts.push('margin-left: auto', 'margin-right: auto')
  return parts.join('; ')
}

/** Width and align read back from an element's inline style (as `boxStyle` writes them). */
export function readBox(box: HTMLElement): { width: number | null; align: Align } {
  const width = Math.round(parseFloat(box.style.width))
  const float = box.style.float
  return {
    width: box.style.width.endsWith('%') && isWidth(width) ? width : null,
    align: float === 'left' || float === 'right' ? float : null,
  }
}

/** The `name` node the selection is on (selected, or the cursor inside it). */
export function boxAt(state: EditorState, name: string): { pos: number; node: Node } | null {
  const { selection } = state
  if (selection instanceof NodeSelection && selection.node.type.name === name) return { pos: selection.from, node: selection.node }
  const { $from } = selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === name) return { pos: $from.before(depth), node: $from.node(depth) }
  }
  return null
}

/** Change attrs of the `name` node at the selection; it stays selected. */
export const setBox =
  (name: string, attrs: Record<string, unknown>): Command =>
  (state, dispatch) => {
    const at = boxAt(state, name)
    if (!at) return false
    if (dispatch) {
      const tr = state.tr.setNodeMarkup(at.pos, null, { ...at.node.attrs, ...attrs })
      if (state.selection instanceof NodeSelection) tr.setSelection(NodeSelection.create(tr.doc, at.pos))
      dispatch(tr)
    }
    return true
  }

/** Toolbar controls: Left / Centered / Right, and a size menu (`none` = no width set). */
export function boxControls(name: string, word: string, sizes: number[], none: string): ToolbarControl[] {
  const alignIs = (align: Align) => (state: EditorState) => boxAt(state, name)?.node.attrs.align === align
  const widthIs = (width: number | null) => (state: EditorState) => boxAt(state, name)?.node.attrs.width === width
  return [
    { type: 'button', title: `${word} left, text wraps`, icon: icons.imageLeft, run: setBox(name, { align: 'left' }), active: alignIs('left') },
    { type: 'button', title: `${word} centered`, icon: icons.imageCenter, run: setBox(name, { align: null }), active: alignIs(null) },
    { type: 'button', title: `${word} right, text wraps`, icon: icons.imageRight, run: setBox(name, { align: 'right' }), active: alignIs('right') },
    {
      type: 'dropdown',
      title: `${word} size`,
      icon: icons.imageSize,
      options: [
        { label: none, run: setBox(name, { width: null }), active: widthIs(null) },
        ...sizes.map((size) => ({ label: `${size}%`, run: setBox(name, { width: size }), active: widthIs(size) })),
      ],
    },
  ]
}

/**
 * The node view's box: `figure.editor-media` > `div.editor-media-frame` (the picture / player, plus a corner handle
 * that resizes it while selected). `render(width)` restyles it; the caller fills the frame.
 */
export class MediaBox {
  readonly dom: HTMLElement
  readonly frame: HTMLElement
  readonly handle: HTMLElement

  constructor(
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
    private readonly getNode: () => Node,
    className: string,
  ) {
    const doc = view.dom.ownerDocument
    this.dom = doc.createElement('figure')
    this.dom.className = `editor-media ${className}`
    this.frame = doc.createElement('div')
    this.frame.className = 'editor-media-frame'
    this.frame.contentEditable = 'false'
    this.handle = doc.createElement('span')
    this.handle.className = 'editor-media-handle'
    this.handle.setAttribute('aria-hidden', 'true') // keyboard users use the size menu
    this.handle.addEventListener('pointerdown', this.startResize)
    this.frame.append(this.handle)
    this.dom.append(this.frame)
  }

  render(width: number | null) {
    const { align } = this.getNode().attrs
    this.dom.style.cssText = boxStyle(width, align) // CSSOM, not a style attribute: works under a strict CSP
    this.dom.dataset.align = align ?? 'center'
    this.dom.classList.toggle('editor-media-sized', !!width)
  }

  /** Drag the corner: the width follows the pointer (in % of the text width), saved when released. */
  private readonly startResize = (event: PointerEvent) => {
    event.preventDefault()
    if (!this.view.editable) return
    const parent = this.dom.parentElement
    if (!parent) return
    const style = getComputedStyle(parent)
    const full = parent.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0')
    const start = this.frame.getBoundingClientRect().width
    const node = this.getNode()
    const factor = node.attrs.align === 'right' ? -1 : node.attrs.align === 'left' ? 1 : 2 // a centred box grows on both sides
    const x = event.clientX
    let width: number | null = node.attrs.width
    this.handle.setPointerCapture?.(event.pointerId)
    this.dom.classList.add('editor-media-resizing')
    const move = (e: PointerEvent) => {
      const px = Math.min(full, Math.max(full * 0.05, start + (e.clientX - x) * factor))
      width = Math.max(1, Math.min(100, Math.round((px / full) * 100)))
      this.render(width)
    }
    const end = () => {
      this.handle.removeEventListener('pointermove', move)
      this.handle.removeEventListener('pointerup', end)
      this.handle.removeEventListener('pointercancel', end)
      this.dom.classList.remove('editor-media-resizing')
      const pos = this.getPos()
      const current = this.getNode()
      if (pos === undefined || width === current.attrs.width) return
      const tr = this.view.state.tr.setNodeMarkup(pos, null, { ...current.attrs, width })
      this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
    }
    this.handle.addEventListener('pointermove', move)
    this.handle.addEventListener('pointerup', end)
    this.handle.addEventListener('pointercancel', end)
  }
}
