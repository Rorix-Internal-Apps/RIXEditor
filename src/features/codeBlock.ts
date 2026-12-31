import { chainCommands, exitCode, newlineInCode } from 'prosemirror-commands'
import type { Node as ProseNode, NodeType } from 'prosemirror-model'
import { TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import { andThen, isBlock, liftFromList, setTextBlock } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

export interface CodeLanguage {
  /** Shown in the dropdown, e.g. 'JavaScript'. */
  label: string
  /** Saved in the JSON and written as `class="language-javascript"` (the class Prism and highlight.js read). */
  value: string
}

export const DEFAULT_LANGUAGES: CodeLanguage[] = [
  { label: 'JavaScript', value: 'javascript' },
  { label: 'TypeScript', value: 'typescript' },
  { label: 'HTML', value: 'html' },
  { label: 'CSS', value: 'css' },
  { label: 'JSON', value: 'json' },
  { label: 'Python', value: 'python' },
  { label: 'Java', value: 'java' },
  { label: 'C#', value: 'csharp' },
  { label: 'SQL', value: 'sql' },
  { label: 'Shell', value: 'bash' },
]

/** After setting code blocks on several lines, merge neighbouring code blocks into one (lines joined with a newline). */
function joinCodeBlocks(tr: Transaction, type: NodeType): Transaction {
  const joins: number[] = []
  tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos, parent, index) => {
    if (node.type === type && index > 0 && parent!.child(index - 1).type === type) joins.push(pos)
    return !node.isTextblock
  })
  for (const pos of joins.reverse()) tr.insertText('\n', pos - 1).join(pos + 1)
  return tr
}

/** Make the selected lines one code block in this language (or change the language). In a list item: leave the list first. */
function setCode(type: NodeType, language: string | null): Command {
  const set = setTextBlock(type, { language })
  const setAndJoin: Command = (state, dispatch) => set(state, dispatch && ((tr) => dispatch(joinCodeBlocks(tr, type))))
  return chainCommands(setAndJoin, andThen(liftFromList, setAndJoin))
}

/** "Normal text": every code block in the selection becomes one paragraph per line (a cursor stays on its line). */
const toParagraphs =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const { from, to, empty, $from } = state.selection
    const blocks: { node: ProseNode; pos: number }[] = []
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type === type) blocks.push({ node, pos })
      return !node.isTextblock
    })
    if (!blocks.length) return false
    if (dispatch) {
      const { paragraph } = type.schema.nodes
      const paragraphs = (text: string) => text.split('\n').map((line) => paragraph.create(null, line ? type.schema.text(line) : null))
      const tr = state.tr
      for (const { node, pos } of blocks.reverse()) tr.replaceWith(pos, pos + node.nodeSize, paragraphs(node.textContent))
      if (empty) {
        // Each line before the cursor's is now a paragraph (+2 for its open/close); then the column on the cursor's line.
        const before = $from.parent.textContent.slice(0, $from.parentOffset).split('\n')
        const pos = $from.before() + 1 + before.slice(0, -1).reduce((sum, line) => sum + line.length + 2, 0) + before[before.length - 1].length
        tr.setSelection(TextSelection.create(tr.doc, pos))
      }
      dispatch(tr.scrollIntoView())
    }
    return true
  }

/** Enter at the end of a code block that already ends with two empty lines: remove them and continue below the block. */
const leaveAfterTwoEmptyLines: Command = (state, dispatch) => {
  const { $head, empty } = state.selection
  const block = $head.parent
  if (!empty || !block.type.spec.code || $head.parentOffset !== block.content.size || !block.textContent.endsWith('\n\n')) return false
  const removeLines: Command = (s, d) => {
    d?.(s.tr.delete($head.pos - 2, $head.pos))
    return true
  }
  return andThen(removeLines, exitCode)(state, dispatch)
}

const LANGUAGE = /^[a-z0-9_+-]{1,40}$/i
/** `readAll`: any safe language name (this exact list, compared by identity). */
const ANY_LANGUAGE: CodeLanguage[] = []

/**
 * Code block: `<pre><code class="language-…">`, with a language dropdown (configurable list). Opt-in.
 * No syntax highlighting (no extra dependency); the language class lets a page add Prism or highlight.js.
 * Enter adds a line; Enter on the second empty line at the end, or Ctrl/Cmd+Enter, continues below the block.
 */
export const codeBlock: Feature<CodeLanguage[]> = {
  name: 'codeBlock',
  defaultOn: false,
  settings: (value) => {
    const languages = value === true ? DEFAULT_LANGUAGES : (value as { languages?: unknown })?.languages
    if (!Array.isArray(languages)) throw new RangeError("codeBlock must be true, false or { languages: [{ label: 'Go', value: 'go' }] }")
    for (const lang of languages) {
      if (typeof lang?.label !== 'string' || !lang.label || !LANGUAGE.test(lang?.value)) {
        throw new RangeError(`Invalid codeBlock language: ${JSON.stringify(lang)} (value: letters, digits, _ + -)`)
      }
    }
    return languages
  },
  readAll: ANY_LANGUAGE,
  nodes: (languages) => {
    const known = (value: unknown) => (languages === ANY_LANGUAGE ? typeof value === 'string' && LANGUAGE.test(value) : languages.some((lang) => lang.value === value))
    return {
      code_block: {
        group: 'block',
        content: 'text*',
        marks: '', // no bold, colours… inside code
        code: true,
        defining: true,
        attrs: {
          language: {
            default: null,
            validate: (value: unknown) => {
              if (value !== null && !known(value)) throw new RangeError(`Invalid code block language: ${value}`)
            },
          },
        },
        parseDOM: [
          {
            tag: 'pre',
            preserveWhitespace: 'full',
            getAttrs: (dom: HTMLElement) => {
              // <pre data-language="x">, or class "language-x" / "lang-x" on <pre> or its <code>. Unknown languages: plain.
              const classes = `${dom.className} ${dom.querySelector('code')?.className ?? ''}`
              const language = dom.getAttribute('data-language') ?? /(?:^|\s)lang(?:uage)?-([\w+-]+)/.exec(classes)?.[1]
              return { language: known(language) ? language : null }
            },
          },
        ],
        toDOM: (node) => ['pre', ['code', node.attrs.language ? { class: `language-${node.attrs.language}` } : {}, 0]],
      },
    }
  },
  // Before the lists feature in `featureList`, so Enter in a code block inside a list item adds a line.
  keys: () => ({ Enter: chainCommands(leaveAfterTwoEmptyLines, newlineInCode) }),
  toolbar: (schema, languages) => {
    const { code_block } = schema.nodes
    const inLanguage = (state: EditorState, language: string | null) => isBlock(state, code_block) && state.selection.$from.parent.attrs.language === language
    return {
      codeBlock: {
        type: 'dropdown',
        title: 'Code block',
        icon: icons.codeBlock,
        options: [
          { label: 'Normal text', run: toParagraphs(code_block), active: () => false },
          { label: 'Plain text', run: setCode(code_block, null), active: (s) => inLanguage(s, null) },
          ...languages.map((lang) => ({ label: lang.label, run: setCode(code_block, lang.value), active: (s: EditorState) => inLanguage(s, lang.value) })),
        ],
      },
    }
  },
}
