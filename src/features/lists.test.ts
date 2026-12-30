import { describe, it, expect } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { typingView, viewHTML } from '../testing.js'
import { lists } from './lists.js'

globalThis.ClipboardEvent ??= class extends Event {} as typeof ClipboardEvent // jsdom has none (view.pasteHTML makes one)

const nested = '<ul><li><p>Project <em>(8 hrs)</em></p><ul><li><p>Requests</p><ul><li><p>Done</p></li></ul></li></ul></li></ul>'

describe('lists: copy', () => {
  it('copies items as most apps write them (<li>text<ul>), so other apps keep the nesting; a paragraph with its own attributes stays', () => {
    const view = typingView(nested + '<ol><li><p style="text-align: center">Centred</p></li></ol>', [lists])
    const { dom } = view.serializeForClipboard(view.state.doc.slice(0, view.state.doc.content.size))
    expect(dom.innerHTML).toMatch(/^<ul data-pm-slice="[^"]*"><li>Project <em>\(8 hrs\)<\/em><ul><li>Requests<ul><li>Done<\/li><\/ul><\/li><\/ul><\/li><\/ul>/)
    expect(dom.innerHTML).toMatch(/<ol><li><p style="text-align: center;?">Centred<\/p><\/li><\/ol>/)
  })

  it('pasting it back in the editor gives what the plain copy gave: whole lists, and part of a nested item', () => {
    const ours = typingView(nested, [lists])
    const plain = typingView(nested, []) // ProseMirror's own copy: <li><p>…
    const { doc } = ours.state
    for (const [from, to] of [[1, doc.content.size - 1], [5, doc.content.size - 4], [20, 35]]) {
      const pasted = (copier: typeof ours) => {
        const target = typingView('<p>x</p>', [lists])
        target.dispatch(target.state.tr.setSelection(TextSelection.atEnd(target.state.doc)))
        target.pasteHTML(copier.serializeForClipboard(doc.slice(from, to)).dom.innerHTML)
        return viewHTML(target)
      }
      expect(pasted(ours)).toBe(pasted(plain))
    }
  })
})
