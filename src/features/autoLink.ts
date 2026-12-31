import type { MarkType, Node } from 'prosemirror-model'
import { Plugin, type EditorState, type Transaction } from 'prosemirror-state'
import { ReplaceStep } from 'prosemirror-transform'
import { canLink, cleanHref } from './link.js'
import { pastingPlain } from '../engine/helpers.js'
import type { Feature } from '../registry/feature.js'

/** Web addresses (with https:// or www.) and email addresses. Trailing punctuation is not part of the link. */
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?'")\]}]|[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi

/** Links every address in this text block between `from` and `to` (positions in the document) that isn't linked yet. */
function linkAddresses(tr: Transaction, block: Node, blockStart: number, type: MarkType, from = blockStart, to = blockStart + block.content.size) {
  if (block.type.spec.code || !block.type.allowsMarkType(type)) return
  // Positions of the block's text, char by char (inline nodes such as line breaks and bookmarks count as a space).
  let text = ''
  block.forEach((child) => (text += child.isText ? child.text : ' ')) // a line break or other inline item ends an address
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = blockStart + match.index!
    if (start + match[0].length <= from || start >= to) continue
    // Only up to `to`: an address pasted right before a word ("…/xMeeting") doesn't take the word.
    const address = match[0].slice(0, to - start).replace(/[.,;:!?'")\]}]+$/, '')
    const end = start + address.length
    const href = cleanHref(address)
    if (!href || tr.doc.rangeHasMark(start, end, type)) continue
    // Not inside code (code excludes links).
    let blocked = false
    tr.doc.nodesBetween(start, end, (node) => {
      if (node.isText && node.marks.some((m) => m.type !== type && m.type.excludes(type))) blocked = true
    })
    if (!blocked) tr.addMark(start, end, type.create({ href, target: null }))
  }
}

/**
 * Typing a space or Enter right after an address links it; pasted text has its addresses linked.
 * Only finished addresses are linked, so half-typed ones aren't. Needs `link`. Opt-in.
 */
function autoLinkPlugin(type: MarkType) {
  return new Plugin({
    props: {
      // Pasting an address over selected text links that text (instead of replacing it).
      handlePaste(view, event) {
        const text = event.clipboardData?.getData('text/plain').trim()
        const href = text && !/\s/.test(text) && /^(https?:\/\/|www\.|mailto:)/i.test(text) ? cleanHref(text) : null
        const { state } = view
        if (!href || state.selection.empty || !canLink(state, type)) return false
        const { from, to } = state.selection
        view.dispatch(state.tr.removeMark(from, to, type).addMark(from, to, type.create({ href, target: null })).scrollIntoView())
        return true
      },
    },
    appendTransaction(transactions, oldState: EditorState, state) {
      if (!transactions.some((t) => t.docChanged) || transactions.some((t) => t.getMeta('autoLink') || t.getMeta('history$'))) return null
      const tr = state.tr.setMeta('autoLink', true)
      if (transactions.some((t) => t.getMeta('uiEvent') === 'paste' || t.getMeta('uiEvent') === 'drop')) {
        if (pastingPlain()) return null // pasted as plain text: no links
        // Pasted: link addresses anywhere in the changed part.
        const start = oldState.doc.content.findDiffStart(state.doc.content)
        const end = oldState.doc.content.findDiffEnd(state.doc.content)
        if (start == null || !end) return null
        state.doc.nodesBetween(start, Math.max(start, end.b), (node, pos) => {
          if (!node.isTextblock) return true
          linkAddresses(tr, node, pos + 1, type, start, Math.max(start, end.b))
          return false
        })
      } else {
        // Typed: a space or line break after an address (the document grew by 1), or Enter (grew by 2: a new block).
        // Only plain text changes count, so e.g. removing a link with the toolbar never links it again.
        const { $cursor } = state.selection as { $cursor?: ReturnType<EditorState['doc']['resolve']> }
        const grew = state.doc.content.size - oldState.doc.content.size
        if (!$cursor || !transactions.every((t) => t.steps.every((step) => step instanceof ReplaceStep))) return null
        const before = $cursor.parent.textBetween(0, $cursor.parentOffset, undefined, ' ') // a line break (Shift+Enter) ends an address too
        const word = /\S+\s$/.exec(before)?.[0]
        if (grew === 1 && word) {
          linkAddresses(tr, $cursor.parent, $cursor.start(), type, $cursor.pos - word.length, $cursor.pos - 1)
        } else if (grew === 2 && $cursor.parentOffset === 0 && $cursor.index(-1) > 0) {
          const previous = $cursor.node(-1).child($cursor.index(-1) - 1)
          const previousStart = $cursor.before() - previous.nodeSize + 1
          if (previous.isTextblock) linkAddresses(tr, previous, previousStart, type, previousStart + previous.content.size - 1)
        }
      }
      return tr.docChanged ? tr : null
    },
  })
}

/** Turns typed or pasted web and email addresses into links (Backspace right after undoes it). Needs `link`. Opt-in. */
export const autoLink: Feature = {
  name: 'autoLink',
  defaultOn: false,
  plugins: (schema) => (schema.marks.link ? [autoLinkPlugin(schema.marks.link)] : []),
}
