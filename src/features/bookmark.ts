import type { Node, NodeType } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { Bubble } from '../engine/bubble.js'
import * as icons from '../icons.js'
import { ANCHOR_ID } from './link.js'
import type { Feature } from '../registry/feature.js'

/** Every bookmark name in the document, in order (for the link popup's list and to avoid duplicates). */
export function bookmarkNames(state: EditorState): string[] {
  const names: string[] = []
  state.doc.descendants((node) => {
    if (node.type.name === 'bookmark') names.push(node.attrs.id)
  })
  return names
}

/** The bookmark that is selected (clicked), if any. */
export const selectedBookmark = (state: EditorState, type: NodeType): { node: Node; pos: number } | null => {
  const sel = state.selection
  return sel instanceof NodeSelection && sel.node.type === type ? { node: sel.node, pos: sel.from } : null
}

/**
 * Adds a bookmark at the start of the selection (selected text stays), or renames the selected bookmark.
 * The name must be valid and not used by another bookmark. Not inside code.
 */
export const setBookmark =
  (type: NodeType, id: string): Command =>
  (state, dispatch) => {
    const selected = selectedBookmark(state, type)
    if (!ANCHOR_ID.test(id) || (bookmarkNames(state).includes(id) && selected?.node.attrs.id !== id)) return false
    const { $from } = state.selection
    if (!selected && !$from.parent.canReplaceWith($from.index(), $from.index(), type)) return false
    if (dispatch) dispatch((selected ? state.tr.setNodeAttribute(selected.pos, 'id', id) : state.tr.insert($from.pos, type.create({ id }))).scrollIntoView())
    return true
  }

/** Removes the selected bookmark. */
export const removeBookmark =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const selected = selectedBookmark(state, type)
    if (!selected) return false
    if (dispatch) dispatch(state.tr.delete(selected.pos, selected.pos + 1).scrollIntoView())
    return true
  }

/** Whether the bookmark form is open (Bookmark button; closed by moving the cursor, Escape, Insert). */
const bookmarkFormKey = new PluginKey<boolean>('bookmarkForm')

/** Bookmark button: open the form (a bookmark is selected: rename it). */
export const openBookmarkForm =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const { $from } = state.selection
    if (!selectedBookmark(state, type) && !$from.parent.canReplaceWith($from.index(), $from.index(), type)) return false
    if (dispatch) dispatch(state.tr.setMeta(bookmarkFormKey, true))
    return true
  }

/** Why a name can't be used, or null when it can. */
export function bookmarkNameProblem(state: EditorState, type: NodeType, id: string): string | null {
  if (!ANCHOR_ID.test(id)) return 'Start with a letter, then use letters, digits, - or _ (no spaces).'
  if (bookmarkNames(state).includes(id) && selectedBookmark(state, type)?.node.attrs.id !== id) return 'Another bookmark already has this name.'
  return null
}

/** The bookmark bubble: a selected bookmark shows its name, Edit, Remove; the form has Name + Insert/Save. */
class BookmarkBubble {
  private readonly bubble: Bubble
  private formShown = false

  constructor(
    private readonly view: EditorView,
    private readonly type: NodeType,
  ) {
    this.bubble = new Bubble(view, () => {
      if (bookmarkFormKey.getState(view.state)) view.dispatch(view.state.tr.setMeta(bookmarkFormKey, false))
      else this.bubble.hide()
    })
  }

  update(view: EditorView) {
    const { state } = view
    const selected = selectedBookmark(state, this.type)
    if (bookmarkFormKey.getState(state)) {
      if (!this.formShown) this.showForm()
      return
    }
    this.formShown = false
    if (selected) this.showActions(selected)
    else this.bubble.hide()
  }

  private showActions({ node, pos }: { node: Node; pos: number }) {
    const { bubble: b, view } = this
    const name = b.text('editor-bubble-name', `#${node.attrs.id}`)
    const edit = b.button('Edit bookmark', () => view.dispatch(view.state.tr.setMeta(bookmarkFormKey, true)), { icon: icons.edit })
    const remove = b.button('Remove bookmark', () => (removeBookmark(this.type)(view.state, view.dispatch), view.focus()), { icon: icons.remove })
    b.show([b.text('editor-bubble-label', 'Bookmark'), name, edit, remove], pos, pos + 1, 'Bookmark', 'toolbar')
  }

  private showForm() {
    this.formShown = true
    const { bubble: b, view, type } = this
    const { state } = view
    const selected = selectedBookmark(state, type)
    const name = b.field('Name', selected?.node.attrs.id ?? '', 'e.g. introduction')
    const error = b.text('editor-bubble-error', '')
    error.hidden = true
    error.setAttribute('role', 'alert')
    const submit = () => {
      const id = name.input.value.trim()
      const problem = bookmarkNameProblem(view.state, type, id)
      if (problem) {
        error.textContent = problem
        error.hidden = false
        name.input.setAttribute('aria-invalid', 'true')
        name.input.focus()
        return
      }
      setBookmark(type, id)(view.state, (tr) => view.dispatch(tr.setMeta(bookmarkFormKey, false)))
      view.focus()
    }
    name.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') (e.preventDefault(), submit())
    })
    const title = b.text('editor-bubble-title', selected ? 'Edit bookmark' : 'Bookmark')
    const save = b.button(selected ? 'Save' : 'Insert', submit, { primary: true })
    const hint = b.text('editor-bubble-hint', 'Links can point here with #name.')
    const { from, to } = state.selection
    b.show([title, name.row, hint, error, b.group('editor-bubble-buttons', save)], from, to, 'Bookmark', 'dialog')
    name.input.focus()
  }

  destroy() {
    this.bubble.destroy()
  }
}

/** In the editor a bookmark shows as a small flag (the HTML has only an empty <a id>). */
function bookmarkView(node: Node, view: { dom: HTMLElement }) {
  const dom = view.dom.ownerDocument.createElement('span')
  dom.className = 'editor-bookmark'
  dom.innerHTML = icons.bookmark // our own constant SVG
  const label = (n: Node) => {
    dom.title = `Bookmark: ${n.attrs.id}`
    dom.setAttribute('aria-label', dom.title)
  }
  label(node)
  return {
    dom,
    update(next: Node) {
      if (next.type !== node.type) return false
      label(next)
      return true
    },
  }
}

/**
 * Bookmarks: named places in the document that links can point to (`#name`). Saved as an inline `bookmark`
 * node with an `id`, written as an empty `<a id="name"></a>`. Names: a letter, then letters, digits, _ or -. Opt-in.
 */
export const bookmark: Feature = {
  name: 'bookmark',
  defaultOn: false,
  nodes: () => ({
    bookmark: {
      group: 'inline',
      inline: true,
      atom: true,
      selectable: true,
      draggable: false,
      attrs: {
        id: {
          validate: (value: unknown) => {
            if (typeof value !== 'string' || !ANCHOR_ID.test(value)) throw new RangeError(`Invalid bookmark name: ${value}`)
          },
        },
      },
      // An empty <a id> or older <a name>, without an href (a link isn't a bookmark). Bad names are dropped.
      // An anchor around text (some word processors' HTML) keeps its text and loses the bookmark: a bookmark holds no text.
      parseDOM: [
        {
          tag: 'a:not([href])',
          getAttrs: (dom: HTMLElement) => {
            const id = dom.getAttribute('id') ?? dom.getAttribute('name') ?? ''
            return ANCHOR_ID.test(id) && !dom.textContent ? { id } : false
          },
        },
      ],
      toDOM: (node) => ['a', { id: node.attrs.id }],
    },
  }),
  plugins: (schema) => [
    new Plugin({ props: { nodeViews: { bookmark: bookmarkView } } }),
    new Plugin<boolean>({
      key: bookmarkFormKey,
      state: { init: () => false, apply: (tr, open) => tr.getMeta(bookmarkFormKey) ?? (open && !tr.docChanged && !tr.selectionSet) },
      view: (view) => new BookmarkBubble(view, schema.nodes.bookmark),
    }),
  ],
  toolbar: (schema) => ({
    bookmark: {
      type: 'button',
      icon: icons.bookmark,
      title: 'Bookmark',
      run: openBookmarkForm(schema.nodes.bookmark),
      active: (state) => !!selectedBookmark(state, schema.nodes.bookmark),
    },
  }),
}
