import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state'
import { createSchema } from '../engine/schema.js'
import { resolveFeatures } from '../config.js'
import { featureList } from '../registry/featureList.js'
import { contentToDoc } from '../content.js'
import { createEditor } from '../index.js'
import { ctrl, key, selectText } from '../testing.js'
import { moveNode } from './dragHandle.js'

/** Moves top-level block number `index` before block number `to`. */
const moveBlock = (state: EditorState, index: number, to: number) => moveNode(state, state.doc.resolve(0).posAtIndex(index), state.doc.resolve(0).posAtIndex(to))

const THREE = '<p>one</p><p>two</p><p>three</p>'
const text = (el: HTMLElement) => [...el.querySelector('.ProseMirror')!.children].map((b) => b.textContent)

// jsdom has no layout: the text area is 0..300 px, top-level block i is 30 px high starting at 10 + 30·i.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const r = (top: number, bottom: number) => ({ top, bottom, height: bottom - top, left: 0, right: 400, width: 400, x: 0, y: top }) as DOMRect
    if (this.classList.contains('ProseMirror')) return r(0, 300)
    if (this.parentElement?.classList.contains('ProseMirror')) {
      const i = [...this.parentElement.children].indexOf(this)
      return r(10 + 30 * i, 40 + 30 * i)
    }
    return r(0, 0)
  })
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {}) // jsdom doesn't scroll
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const setup = (html = THREE, features = {}) => {
  const el = document.createElement('div')
  document.body.append(el)
  const editor = createEditor(el, { features: { dragHandle: true, ...features } })
  editor.setContent(html)
  return { el, editor, grip: el.querySelector<HTMLElement>('.editor-drag-handle')! }
}
/** Each top-level block's slide (CSS transform) while dragging. */
const slides = (el: HTMLElement) => [...el.querySelector('.ProseMirror')!.children].map((b) => (b as HTMLElement).style.transform)
const ghost = (el: HTMLElement) => el.querySelector<HTMLElement>('.editor-drag-ghost')

/** A pointer event (jsdom: a MouseEvent with the pointer fields). */
const pointer = (target: Element, type: string, clientY: number, pointerType = 'mouse', clientX = 5) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button: 0 })
  Object.defineProperties(e, { pointerType: { value: pointerType }, pointerId: { value: 1 } })
  target.dispatchEvent(e)
}

describe('dragHandle (opt-in)', () => {
  it('is off by default: no grip, no keys', () => {
    const el = document.createElement('div')
    const editor = createEditor(el)
    editor.setContent(THREE)
    expect(el.querySelector('.editor-drag-handle')).toBeNull()
    expect(el.classList.contains('editor-has-drag-handle')).toBe(false)
  })

  it('moveBlock moves a top-level block up, down or to the end; null when it would stay put', () => {
    const schema = createSchema(resolveFeatures({ dragHandle: true }, featureList))
    const state = EditorState.create({ doc: contentToDoc(THREE, schema) })
    const order = (to: number, from = 0) => {
      const tr = moveBlock(state, from, to)
      return tr && tr.doc.content.content.map((n) => n.textContent)
    }
    expect(order(2)).toEqual(['two', 'one', 'three'])
    expect(order(3)).toEqual(['two', 'three', 'one'])
    expect(order(0, 2)).toEqual(['three', 'one', 'two'])
    expect(order(0)).toBeNull()
    expect(order(1)).toBeNull()
  })

  it('moveBlock keeps the cursor (text or a selected image) in the moved block', () => {
    const schema = createSchema(resolveFeatures({ dragHandle: true, image: true }, featureList))
    const doc = contentToDoc('<p>one</p><p>two</p><img src="/a.png">', schema)
    const cursor = EditorState.create({ doc, selection: TextSelection.create(doc, 7) }) // "t|wo"
    const moved = moveBlock(cursor, 1, 0)!
    expect(moved.doc.textBetween(0, moved.selection.from)).toBe('t')
    const image = doc.resolve(0).posAtIndex(2)
    const picked = EditorState.create({ doc, selection: NodeSelection.create(doc, image) })
    const up = moveBlock(picked, 2, 0)!
    expect(up.doc.firstChild!.type.name).toBe('image')
    expect((up.selection as NodeSelection).node.type.name).toBe('image')
  })

  it('shortcut setting: Alt+Shift+↑/↓ by default (Cmd+Shift on a Mac), your own keys, or false; bad values throw', () => {
    const custom = setup(THREE, { dragHandle: { moveUp: 'Ctrl-Alt-ArrowUp', moveDown: false } })
    expect(custom.grip.title).toBe('Drag to move (Ctrl+Alt+↑)')
    selectText(custom.el, 'two')
    key(custom.el, { key: 'ArrowUp', altKey: true, shiftKey: true }) // the default is replaced
    expect(text(custom.el)).toEqual(['one', 'two', 'three'])
    key(custom.el, { key: 'ArrowUp', ctrlKey: true, altKey: true })
    expect(text(custom.el)).toEqual(['two', 'one', 'three'])
    key(custom.el, { key: 'ArrowDown', altKey: true, shiftKey: true }) // moveDown: false
    expect(text(custom.el)).toEqual(['two', 'one', 'three'])
    expect(setup(THREE, { dragHandle: { moveUp: false, moveDown: false } }).grip.title).toBe('Drag to move')
    expect(setup().grip.title).toBe('Drag to move (Alt+Shift+↑ / Alt+Shift+↓)')
    for (const bad of [{ moveUp: 1 }, { moveUp: '' }, { up: 'Alt-ArrowUp' }, 'yes', []]) {
      expect(() => createEditor(document.createElement('div'), { features: { dragHandle: bad as never } })).toThrow(/dragHandle must be/)
    }
  })

  it('Alt+Shift+↓ / ↑ move the block with the cursor; each move is one Undo step', () => {
    const { el } = setup()
    selectText(el, 'one')
    key(el, { key: 'ArrowDown', altKey: true, shiftKey: true })
    expect(text(el)).toEqual(['two', 'one', 'three'])
    key(el, { key: 'ArrowDown', altKey: true, shiftKey: true })
    expect(text(el)).toEqual(['two', 'three', 'one'])
    key(el, { key: 'ArrowDown', altKey: true, shiftKey: true }) // already last: nothing
    expect(text(el)).toEqual(['two', 'three', 'one'])
    key(el, { key: 'ArrowUp', altKey: true, shiftKey: true })
    expect(text(el)).toEqual(['two', 'one', 'three'])
    const fresh = setup().el // (history merges edits less than 500 ms apart)
    selectText(fresh, 'two')
    key(fresh, { key: 'ArrowUp', altKey: true, shiftKey: true })
    expect(text(fresh)).toEqual(['two', 'one', 'three'])
    ctrl(fresh, 'z')
    expect(text(fresh)).toEqual(['one', 'two', 'three'])
  })

  it('in a list, a table or a quote the whole block moves (top-level blocks)', () => {
    const { el } = setup('<p>top</p><ul><li><p>a</p></li><li><p>b</p></li></ul>', {})
    selectText(el, 'b')
    key(el, { key: 'ArrowUp', altKey: true, shiftKey: true })
    expect(text(el)).toEqual(['ab', 'top'])
  })

  it('mouse: the grip shows beside the hovered block; dragging it shows a ghost, the blocks slide apart, release moves it', () => {
    const { el, grip } = setup()
    expect(el.classList.contains('editor-has-drag-handle')).toBe(true)
    expect(grip.hidden).toBe(true)
    expect(grip.getAttribute('aria-hidden')).toBe('true')
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15) // over "one"
    expect(grip.hidden).toBe(false)
    expect(grip.style.top).toBe('22px') // centred on the first line: 10 + 24 / 2
    pointer(grip, 'pointerdown', 15)
    expect(el.classList.contains('editor-dragging')).toBe(true)
    expect(ghost(el)!.textContent).toBe('one')
    expect(ghost(el)!.getAttribute('aria-hidden')).toBe('true')
    expect(el.querySelector('.ProseMirror > .editor-drag-source')!.textContent).toBe('one') // faded
    pointer(grip, 'pointermove', 30) // above the middle of "two": it would stay put
    expect(slides(el)).toEqual(['translateY(0px)', '', ''])
    expect(ghost(el)!.style.top).toBe('20px') // follows the pointer: 10 + (30 − 15) − 5 (card padding)
    pointer(grip, 'pointermove', 95) // past the middle of "three": "two" and "three" slide up, "one" goes into the gap
    expect(slides(el)).toEqual(['translateY(60px)', 'translateY(-30px)', 'translateY(-30px)'])
    pointer(grip, 'pointermove', 400) // below the editor: the ghost stays inside it
    expect(ghost(el)!.style.top).toBe('260px') // 300 − (30 + 10)
    pointer(grip, 'pointerup', 400)
    expect(text(el)).toEqual(['two', 'three', 'one'])
    expect(slides(el)).toEqual(['', '', ''])
    expect(ghost(el)).toBeNull()
    expect(el.classList.contains('editor-dragging')).toBe(false)
    ctrl(el, 'z') // one Undo step
    expect(text(el)).toEqual(['one', 'two', 'three'])
  })

  it('dragging up: the blocks it passes slide down', () => {
    const { el, grip } = setup()
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 75) // over "three"
    pointer(grip, 'pointerdown', 75)
    expect(ghost(el)!.classList.contains('editor-drag-ghost-tall')).toBe(false)
    pointer(grip, 'pointermove', 20) // above the middle of "one"
    expect(slides(el)).toEqual(['translateY(30px)', 'translateY(30px)', 'translateY(-60px)'])
    pointer(grip, 'pointerup', 20)
    expect(text(el)).toEqual(['three', 'one', 'two'])
  })

  it('the ghost of a tall block (over 120 px, e.g. a big table) is cut and fades', () => {
    const { el, grip } = setup()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const bottom = this.classList.contains('ProseMirror') ? 600 : 200
      return { top: 0, bottom, height: bottom, left: 0, right: 400, width: 400 } as DOMRect
    })
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    expect(ghost(el)!.classList.contains('editor-drag-ghost-tall')).toBe(true)
    pointer(grip, 'pointerup', 15)
  })

  it('the ghost is a clean copy: no ids, no embedded players', () => {
    const { el, grip } = setup('<p id="x">one <a id="y">two</a></p><p>three</p>', { video: true })
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    expect(ghost(el)!.querySelector('[id]')).toBeNull()
    pointer(grip, 'pointerup', 15)
  })

  it('the mouse leaving the editor hides the grip', () => {
    const { el, grip } = setup()
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 45)
    expect(grip.hidden).toBe(false)
    el.dispatchEvent(Object.defineProperty(new MouseEvent('pointerleave'), 'pointerType', { value: 'mouse' }))
    expect(grip.hidden).toBe(true)
  })

  it('touch / pen (no hover): the grip shows beside the block with the cursor, and a finger drags it the same way', () => {
    const { el, grip } = setup()
    const pm = el.querySelector('.ProseMirror')!
    pointer(pm, 'pointerdown', 75, 'touch')
    selectText(el, 'three')
    expect(grip.hidden).toBe(false)
    expect(grip.style.top).toBe('82px') // beside "three": 70 + 12
    pointer(grip, 'pointerdown', 75, 'touch')
    pointer(grip, 'pointermove', 12, 'touch') // above the middle of "one"
    pointer(grip, 'pointerup', 12, 'touch')
    expect(text(el)).toEqual(['three', 'one', 'two'])
  })

  it('dragging near the bottom of a scrolling text area scrolls it', async () => {
    const { el, grip } = setup()
    const pm = el.querySelector<HTMLElement>('.ProseMirror')!
    let top = 0
    Object.defineProperties(pm, { scrollHeight: { value: 1000 }, clientHeight: { value: 300 }, scrollTop: { get: () => top, set: (v) => (top = v) } })
    pointer(pm, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    pointer(grip, 'pointermove', 290)
    await new Promise((r) => setTimeout(r, 100))
    expect(top).toBeGreaterThan(0)
    pointer(grip, 'pointerup', 290)
  })

  it('releasing anywhere ends the drag (not only on the grip); leaving the window cancels it: it never stays stuck', () => {
    const { el, grip } = setup()
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    pointer(document.body, 'pointermove', 95)
    pointer(document.body, 'pointerup', 95)
    expect(text(el)).toEqual(['two', 'three', 'one'])
    expect(ghost(el)).toBeNull()
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    pointer(document.body, 'pointermove', 95)
    window.dispatchEvent(new Event('blur'))
    expect(ghost(el)).toBeNull()
    expect(slides(el)).toEqual(['', '', ''])
    expect(el.classList.contains('editor-dragging')).toBe(false)
  })

  it('Escape or a cancelled pointer (e.g. the browser took over the gesture) cancels the drag', () => {
    const { el, grip } = setup()
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    pointer(grip, 'pointermove', 95)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(slides(el)).toEqual(['', '', ''])
    expect(ghost(el)).toBeNull()
    pointer(grip, 'pointerup', 95)
    expect(text(el)).toEqual(['one', 'two', 'three'])
    pointer(grip, 'pointerdown', 15)
    pointer(grip, 'pointermove', 95)
    pointer(grip, 'pointercancel', 95)
    pointer(grip, 'pointerup', 95)
    expect(text(el)).toEqual(['one', 'two', 'three'])
  })

  it('read-only: no grip and no dragging', () => {
    const { el, editor, grip } = setup()
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    editor.setEditable(false)
    expect(grip.hidden).toBe(true)
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    pointer(grip, 'pointermove', 95)
    pointer(grip, 'pointerup', 95)
    expect(text(el)).toEqual(['one', 'two', 'three'])
  })

  it('destroy (even mid-drag) removes the grip, the ghost and the class', () => {
    const { el, editor, grip } = setup()
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 15)
    pointer(grip, 'pointerdown', 15)
    editor.destroy()
    expect(el.querySelector('.editor-drag-handle, .editor-drag-ghost')).toBeNull()
    expect(el.classList.contains('editor-has-drag-handle')).toBe(false)
  })
})

describe('dragHandle and columns', () => {
  const COLS = '<p>one</p><div data-columns><div data-column><p>a</p><p>b</p></div><div data-column><p>c</p></div></div><p>two</p>'
  const SECOND = '<div data-columns><div data-column><p>x</p></div><div data-column><p>y</p></div></div>'
  type J = { type: string; text?: string; content?: J[] }
  const words = (n: J) => (n.content ?? []).map((t) => t.text ?? '').join('')
  /** The document as text: a columns block is a list of columns, each a list of its blocks' text. */
  const shape = (doc: J) => doc.content!.map((n) => (n.type === 'columns' ? n.content!.map((c) => c.content!.map(words)) : words(n)))
  const posOf = (state: EditorState, text: string) => {
    let found = -1
    state.doc.descendants((n, pos) => {
      if (n.isTextblock && n.textContent === text) found = pos
    })
    return found
  }

  it('moveNode: into a column, out of one, between columns; an emptied column keeps an empty line; never columns in a column', () => {
    const schema = createSchema(resolveFeatures({ dragHandle: true, columns: true }, featureList))
    const state = EditorState.create({ doc: contentToDoc(COLS + SECOND, schema) })
    const move = (from: number, at: number) => moveNode(state, from, at)?.doc.toJSON() as J | undefined
    const second: J[] = [[['x'], ['y']]] as never
    expect(shape(move(posOf(state, 'one'), posOf(state, 'c'))!)).toEqual([[['a', 'b'], ['one', 'c']], 'two', ...second])
    expect(shape(move(posOf(state, 'c'), posOf(state, 'two'))!)).toEqual(['one', [['a', 'b'], ['']], 'c', 'two', ...second])
    expect(shape(move(posOf(state, 'b'), posOf(state, 'c') + 3)!)).toEqual(['one', [['a'], ['c', 'b']], 'two', ...second])
    const empty = EditorState.create({ doc: contentToDoc('<p>one</p><div data-columns><div data-column><p></p></div><div data-column><p>c</p></div></div>', schema) })
    const into = moveNode(empty, 0, posOf(empty, '') + 2)! // after the empty line: it takes its place, no blank line above
    expect(shape(into.doc.toJSON() as J)).toEqual([[['one'], ['c']]])
    expect(shape(moveNode(empty, 0, posOf(empty, ''))!.doc.toJSON() as J)).toEqual([[['one'], ['c']]]) // before it: the same
    const columns = state.doc.resolve(0).posAtIndex(3)
    expect(move(columns, posOf(state, 'a'))).toBeUndefined() // columns can't go into a column
    expect(move(columns, posOf(state, 'x'))).toBeUndefined() // nor into itself
    expect(shape(move(columns, 0)!)).toEqual([...second, 'one', [['a', 'b'], ['c']], 'two']) // but move on the page
  })

  it('Alt+Shift+↑ / ↓ in a column move the block inside the column and stop at its edges', () => {
    const { el, editor } = setup(COLS, { columns: true })
    selectText(el, 'b')
    key(el, { key: 'ArrowUp', altKey: true, shiftKey: true })
    expect(shape(editor.getContent().doc as J)).toEqual(['one', [['b', 'a'], ['c']], 'two'])
    key(el, { key: 'ArrowUp', altKey: true, shiftKey: true }) // first in its column: stays
    key(el, { key: 'ArrowDown', altKey: true, shiftKey: true })
    key(el, { key: 'ArrowDown', altKey: true, shiftKey: true }) // last in its column: stays
    expect(shape(editor.getContent().doc as J)).toEqual(['one', [['a', 'b'], ['c']], 'two'])
  })

  // Layout: "one" 10–40, the columns 40–120 (column 1: x 40–210, column 2: x 230–400; their blocks 46–76, 76–106), "two" 120–150.
  const layout = () =>
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const r = (top: number, bottom: number, left = 0, right = 400) => ({ top, bottom, height: bottom - top, left, right, width: right - left, x: left, y: top }) as DOMRect
      const parent = this.parentElement
      const at = () => [...parent!.children].indexOf(this)
      if (this.classList.contains('ProseMirror')) return r(0, 300)
      if (this.hasAttribute('data-column')) return at() ? r(40, 120, 230, 400) : r(40, 120, 40, 210)
      if (parent?.hasAttribute('data-column')) {
        const column = parent.getBoundingClientRect()
        return r(46 + 30 * at(), 76 + 30 * at(), column.left + 10, column.right - 10)
      }
      if (parent?.classList.contains('ProseMirror')) return [r(10, 40), r(40, 120, 40, 400), r(120, 150)][at()]
      return r(0, 0)
    })

  it('mouse: near a column\'s left edge, the block there has its own grip (in the column\'s padding); elsewhere over columns, the whole columns block\'s', () => {
    layout()
    const { el, grip } = setup(COLS, { columns: true })
    const text = el.querySelector('.ProseMirror')!
    pointer(text, 'pointermove', 80, 'mouse', 60) // over "b"
    expect([grip.style.top, grip.style.left]).toEqual(['88px', '42px']) // 76 + 24 / 2; in the column's padding: 40 + 2
    pointer(text, 'pointermove', 80, 'mouse', 150) // middle of the column: the whole columns block
    expect([grip.style.top, grip.style.left]).toEqual(['52px', '2px'])
    pointer(text, 'pointermove', 80, 'mouse', 5) // the text area's left padding: the same
    expect([grip.style.top, grip.style.left]).toEqual(['52px', '2px'])
  })

  it('a click on the grip (no drag) selects the whole block; Backspace then deletes it', () => {
    const { el, editor, grip } = setup(COLS, { columns: true })
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 50, 'mouse', 5) // the columns (40–70 in the default layout)
    pointer(grip, 'pointerdown', 50, 'mouse', 5)
    pointer(grip, 'pointerup', 52, 'mouse', 6) // moved 3 px: still a click
    expect(el.querySelector('.ProseMirror-selectednode')?.hasAttribute('data-columns')).toBe(true)
    expect(shape(editor.getContent().doc as J)).toEqual(['one', [['a', 'b'], ['c']], 'two']) // nothing moved
    key(el, { key: 'Backspace' })
    expect(shape(editor.getContent().doc as J)).toEqual(['one', 'two'])
  })

  it('mouse: on a narrow screen the 3rd column wraps under the first two: its block gets the grip, not the 1st column\'s', () => {
    // "one" 10–40, the columns 40–160: columns 1 and 2 side by side (40–120), column 3 below them (120–160), "two" 160–190.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const r = (top: number, bottom: number, left = 0, right = 400) => ({ top, bottom, height: bottom - top, left, right, width: right - left, x: left, y: top }) as DOMRect
      const parent = this.parentElement
      const at = () => [...parent!.children].indexOf(this)
      if (this.classList.contains('ProseMirror')) return r(0, 300)
      if (this.hasAttribute('data-column')) return [r(40, 120, 40, 210), r(40, 120, 230, 400), r(120, 160, 40, 400)][at()]
      if (parent?.hasAttribute('data-column')) {
        const column = parent.getBoundingClientRect()
        return r(column.top + 6 + 30 * at(), column.top + 36 + 30 * at(), column.left + 10, column.right - 10)
      }
      if (parent?.classList.contains('ProseMirror')) return [r(10, 40), r(40, 160, 40, 400), r(160, 190)][at()]
      return r(0, 0)
    })
    const { el, grip } = setup('<p>one</p><div data-columns><div data-column><p>a</p><p>b</p></div><div data-column><p>c</p></div><div data-column><p>d</p></div></div><p>two</p>', { columns: true })
    pointer(el.querySelector('.ProseMirror')!, 'pointermove', 130, 'mouse', 60) // over "d"
    expect([grip.style.top, grip.style.left]).toEqual(['138px', '42px']) // 126 + 24 / 2
  })

  it('mouse: drag a block into a column (a line shows where it lands), and inside a column (the blocks slide apart)', () => {
    layout()
    const { el, editor, grip } = setup(COLS, { columns: true })
    const text = el.querySelector('.ProseMirror')!
    pointer(text, 'pointermove', 15, 'mouse', 60) // over "one"
    pointer(grip, 'pointerdown', 15, 'mouse', 60)
    const line = el.querySelector<HTMLElement>('.editor-drop-line')!
    expect(line.hidden).toBe(true)
    pointer(grip, 'pointermove', 50, 'mouse', 300) // over "c" in column 2, above its middle
    expect(line.hidden).toBe(false)
    expect([line.style.top, line.style.left, line.style.width]).toEqual(['44px', '230px', '170px'])
    expect(slides(el)).toEqual(['translateY(0px)', '', '']) // stays put, faded
    pointer(grip, 'pointerup', 50, 'mouse', 300)
    expect(shape(editor.getContent().doc as J)).toEqual([[['a', 'b'], ['one', 'c']], 'two'])
    expect(el.querySelector('.editor-drop-line')).toBeNull()
    ctrl(el, 'z') // one Undo step
    expect(shape(editor.getContent().doc as J)).toEqual(['one', [['a', 'b'], ['c']], 'two'])

    pointer(text, 'pointermove', 50, 'mouse', 60) // over "a"
    pointer(grip, 'pointerdown', 50, 'mouse', 60)
    pointer(grip, 'pointermove', 100, 'mouse', 60) // past the middle of "b"
    const inColumn = [...el.querySelectorAll<HTMLElement>('[data-column] > *')].map((b) => b.style.transform)
    expect(inColumn).toEqual(['translateY(30px)', 'translateY(-30px)', ''])
    expect(el.querySelector<HTMLElement>('.editor-drop-line')!.hidden).toBe(true) // its own column: no line
    pointer(grip, 'pointerup', 100, 'mouse', 60)
    expect(shape(editor.getContent().doc as J)).toEqual(['one', [['b', 'a'], ['c']], 'two'])
  })
})
