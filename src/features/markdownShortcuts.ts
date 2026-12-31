import { InputRule, inputRules, undoInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import type { Attrs, MarkType, NodeType, Schema } from 'prosemirror-model'
import { Plugin, type Command, type EditorState, type TextSelection } from 'prosemirror-state'
import { canJoin, findWrapping } from 'prosemirror-transform'
import { keepStyles } from '../engine/helpers.js'
import type { Feature, Shortcut } from '../registry/feature.js'

// Rules never fire in code blocks (inputrules' default) nor in inline code.
const options = { inCodeMark: false }

/** True when `type` accepts these attrs (e.g. heading level 5 only when configured). */
const allows = (type: NodeType, attrs: Attrs) => {
  try {
    type.create(attrs).check()
    return true
  } catch {
    return false
  }
}

/** `# ` → heading, ``` → code block: the line becomes that block (keeping its alignment etc.). */
const textBlockRule = (pattern: RegExp, type: NodeType, getAttrs: (match: RegExpMatchArray) => Attrs | null) =>
  new InputRule(
    pattern,
    (state, match, start, end) => {
      const attrs = getAttrs(match)
      const $start = state.doc.resolve(start)
      if (!attrs || !$start.node(-1).canReplaceWith($start.index(-1), $start.indexAfter(-1), type)) return null
      return state.tr.delete(start, end).setBlockType(start, start, type, keepStyles($start.parent, type, attrs))
    },
    options,
  )

/** `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`: group 1 = what's before, group 2 = the text. */
const markRule = (pattern: RegExp, type: MarkType) =>
  new InputRule(
    pattern,
    (state, match, start, end) => {
      const [all, before, text] = match
      const marker = (all.length - before.length - text.length) / 2
      const from = start + before.length // the opening marker
      if (!state.doc.resolve(from).parent.type.allowsMarkType(type)) return null
      // `end` is before the last typed character (it isn't in the document yet).
      return state.tr
        .delete(from + marker + text.length, end)
        .delete(from, from + marker)
        .addMark(from, from + text.length, type.create())
        .removeStoredMark(type)
    },
    options,
  )

/** `---` in an empty line: a horizontal line before it (the line stays, empty, for typing on). */
const lineRule = (type: NodeType) =>
  new InputRule(
    /^(?:---|–-|—-)$/, // also after smart typing turned -- into a dash
    (state, _match, start, end) => {
      const $start = state.doc.resolve(start)
      const index = $start.index(-1)
      if ($start.parent.content.size !== end - start || !$start.node(-1).canReplaceWith(index, index, type)) return null
      return state.tr.delete(start, end).insert($start.before(), type.create())
    },
    options,
  )

/** `[ ] ` / `[x] `: a checklist item, ticked for [x]. */
const checklistRule = (list: NodeType) =>
  new InputRule(
    /^\[( |x|X)?\]\s$/,
    (state, match, start, end) => {
      const tr = state.tr.delete(start, end)
      const range = tr.doc.resolve(start).blockRange()
      const wrapping = range && findWrapping(range, list)
      if (!range || !wrapping) return null
      tr.wrap(range, wrapping)
      if (match[1]?.toLowerCase() === 'x') tr.setNodeAttribute(range.start + 1, 'checked', true)
      const before = tr.doc.resolve(range.start).nodeBefore
      if (before?.type === list && canJoin(tr.doc, range.start)) tr.join(range.start)
      return tr
    },
    options,
  )

/** Enter after ``` (or ```js) alone on a line: a code block, like the rule for ``` + space. */
const codeOnEnter =
  (type: NodeType): Command =>
  (state: EditorState, dispatch) => {
    const { $cursor } = state.selection as TextSelection
    const match = $cursor && $cursor.parent.type.name === 'paragraph' && /^```([\w+#-]*)$/.exec($cursor.parent.textContent)
    if (!$cursor || !match || $cursor.parentOffset !== $cursor.parent.content.size) return false
    const attrs = { language: match[1] ? match[1].toLowerCase() : null }
    if (!allows(type, attrs)) attrs.language = null
    if (!$cursor.node(-1).canReplaceWith($cursor.index(-1), $cursor.indexAfter(-1), type)) return false
    if (dispatch) {
      const start = $cursor.start()
      dispatch(state.tr.delete(start, $cursor.pos).setBlockType(start, start, type, keepStyles($cursor.parent, type, attrs)).scrollIntoView())
    }
    return true
  }

/** The rules for the features that are on (their nodes and marks are in the schema). */
function rules(schema: Schema): InputRule[] {
  const { heading, bullet_list, ordered_list, checklist, blockquote, code_block, horizontal_rule } = schema.nodes
  const { bold, italic, code, strike } = schema.marks
  const list: InputRule[] = []
  if (heading) list.push(textBlockRule(/^(#{1,6})\s$/, heading, (m) => (allows(heading, { level: m[1].length }) ? { level: m[1].length } : null)))
  if (code_block) {
    list.push(
      textBlockRule(/^```([\w+#-]*)\s$/, code_block, (m) => {
        const language = m[1] ? m[1].toLowerCase() : null
        return { language: allows(code_block, { language }) ? language : null }
      }),
    )
  }
  if (blockquote) list.push(wrappingInputRule(/^\s*>\s$/, blockquote))
  if (checklist) list.push(checklistRule(checklist))
  if (bullet_list) list.push(wrappingInputRule(/^\s*[-+*]\s$/, bullet_list))
  if (ordered_list) {
    list.push(
      wrappingInputRule(
        /^(\d{1,9})[.)]\s$/,
        ordered_list,
        (m) => ({ order: Number(m[1]) }),
        (m, node) => node.childCount + node.attrs.order === Number(m[1]), // "3. " after a list of 2 continues it
      ),
    )
  }
  if (horizontal_rule) list.push(lineRule(horizontal_rule))
  // Inline: the opening marker at the line start or after a space / bracket / quote, so 2*3*4 and snake_case stay.
  if (bold) list.push(markRule(/(^|[\s([{"'])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, bold))
  if (italic) list.push(markRule(/(^|[\s([{"'])\*([^*\s](?:[^*]*[^*\s])?)\*$/, italic))
  if (code) list.push(markRule(/(^|[^`])`([^`]+)`$/, code))
  if (strike) list.push(markRule(/(^|[\s([{"'])~~([^~\s](?:[^~]*[^~\s])?)~~$/, strike))
  return list
}

/** The rules that are on, for the keyboard shortcuts help. */
const typed = ({ nodes, marks }: Schema): Shortcut[] =>
  (
    [
      [nodes.heading, 'Heading (## for level 2…)', '# + Space'],
      [nodes.bullet_list, 'Bullet list', '- + Space'],
      [nodes.ordered_list, 'Numbered list', '1. + Space'],
      [nodes.checklist, 'Checklist', '[ ] + Space'],
      [nodes.blockquote, 'Quote', '> + Space'],
      [nodes.code_block, 'Code block', '``` + Space'],
      [nodes.horizontal_rule, 'Horizontal line', '---'],
      [marks.bold, 'Bold', '**text**'],
      [marks.italic, 'Italic', '*text*'],
      [marks.code, 'Inline code', '`text`'],
      [marks.strike, 'Strikethrough', '~~text~~'],
    ] as const
  )
    .filter(([type]) => type)
    .map(([, label, keys]) => ['While typing', label, keys])

/**
 * Markdown shortcuts while typing: `# ` heading, `- ` / `* ` / `+ ` bullets, `1. ` / `1) ` numbers, `[ ] ` / `[x] `
 * checklist, `> ` quote, ``` code block (``` + language), `---` line, `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`.
 * Only for the features that are on; never in code. Backspace right after a conversion puts the typed text back. Opt-in.
 */
export const markdownShortcuts: Feature = {
  name: 'markdownShortcuts',
  defaultOn: false,
  keys: (schema) => ({
    Backspace: undoInputRule,
    ...(schema.nodes.code_block && { Enter: codeOnEnter(schema.nodes.code_block) }),
  }),
  plugins: (schema) => [inputRules({ rules: rules(schema) }), new Plugin({ shortcuts: typed(schema) })],
}
