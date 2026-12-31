import { DOMParser as SchemaParser, type Mark, type Node, type Schema } from 'prosemirror-model'
import { markdownToDOM } from '../engine/markdown.js'
import type { Feature, TextFormat } from '../registry/feature.js'

/**
 * Markdown in and out: `editor.getMarkdown()` and `editor.setContent(text, { format: 'markdown' })`, e.g. for a chat
 * app that stores messages as Markdown. Opt-in. JSON stays the exact format to save: Markdown keeps what it can write.
 *
 * Written: paragraphs, line breaks (a new line), headings (#), **bold**, _italic_, ~~strike~~, `code`, [links](url),
 * bullet (-), numbered (1.) and task lists (- [ ] / - [x]), nested, > quotes, ``` code blocks (with the language),
 * --- lines, ![pictures](src). A mention is written as its text (`@Ada`): the app keeps the ids (`mentionsOf`).
 * Everything else keeps only its text (tables, callouts, columns: their paragraphs; underline, colours, fonts: dropped).
 * Read back through the same cleaning as HTML (engine/markdown.ts, then the schema): what this writes loads back the same.
 */

const WORD = /[\p{L}\p{N}]/u // a letter or digit (\w would count _ too)
const JOINS = /[\p{L}\p{N}_]/u // next to these, _ doesn't start or end italic
// Text that would be read as Markdown is escaped (\*). `_` only where it could start or end italic (not in snake_case).
const escapeText = (text: string) =>
  text.replace(/[\\`*~[\]]|_/g, (c, i: number) => (c === '_' && WORD.test(text[i - 1] ?? '') && WORD.test(text[i + 1] ?? '') ? c : '\\' + c))
// A line that would start a block (# heading, > quote, - list, 1. list, ---): escape its marker.
const BLOCK_START = /^( *)(#{1,6}(?=\s)|>|[-+](?=\s)|(\d{1,9})([.)])(?=\s))/
const RULE = /^ *([-*_])( *\1){2,} *$/
function escapeLine(line: string): string {
  if (RULE.test(line)) return line.replace(/^( *)/, '$1\\')
  return line.replace(BLOCK_START, (_all, space: string, marker: string, digits?: string, dot?: string) =>
    digits ? `${space}${digits}\\${dot}` : `${space}\\${marker}`,
  )
}
// Spaces and brackets in an address would end it early
const address = (href: string) => href.replace(/[\s()<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))

/** The inline content of a text block: text with its marks, line breaks (`\n`, or `breaks` in headings), mentions. */
function inline(block: Node, breaks = '\n'): string {
  type Open = { mark: Mark; close: string }
  let out = ''
  let open: Open[] = []
  const children: Node[] = []
  block.forEach((child) => children.push(child))
  const markdownMarks = (node: Node) =>
    node.marks.filter((m) => (['link', 'bold', 'italic', 'strike'].includes(m.type.name) || (m.type.name === 'code' && !node.text?.includes('`'))))
  /** The last child (from `from`) the mark runs over without a break (a line break ends every delimiter). */
  const runEnd = (mark: Mark, from: number) => {
    let end = from
    while (end + 1 < children.length && children[end + 1].type.name !== 'hard_break' && children[end + 1].marks.some((m) => m.eq(mark))) end++
    return end
  }
  const closeFrom = (index: number) => {
    const trailing = /\s*$/.exec(out)![0] // `**bold **` → `**bold** `: a delimiter can't follow a space
    out = out.slice(0, out.length - trailing.length)
    for (const { close } of open.slice(index).reverse()) out += close
    out += trailing
    open = open.slice(0, index)
  }
  children.forEach((child, index) => {
    // Whitespace only: no new delimiters around it (keep what's open)
    // A line break closes everything (a delimiter can't span lines) and the next text opens it again
    const wanted = child.type.name === 'hard_break' ? [] : child.isText && !child.text!.trim() ? open.map((o) => o.mark).filter((m) => child.marks.some((c) => c.eq(m))) : markdownMarks(child)
    // Open marks first, in their order (they stay open); new ones by how far they reach, the longest outermost; code
    // innermost (nothing is read inside it)
    const reach = (mark: Mark) => (mark.type.name === 'code' ? -1 : runEnd(mark, index))
    const marks = [
      ...open.map((o) => o.mark).filter((m) => wanted.some((w) => w.eq(m))),
      ...wanted.filter((w) => !open.some((o) => o.mark.eq(w))).sort((a, b) => reach(b) - reach(a)),
    ]
    let keep = 0
    while (keep < open.length && keep < marks.length && open[keep].mark.eq(marks[keep])) keep++
    if (keep < open.length) closeFrom(keep)
    let text = child.isText ? child.text! : ''
    const lead = marks.length > keep ? /^\s*/.exec(text)![0] : ''
    if (lead) {
      out += lead.replace(/\n/g, ' ')
      text = text.slice(lead.length)
    }
    for (const mark of marks.slice(keep)) {
      const name = mark.type.name
      if (name === 'link') open.push({ mark, close: `](${address(mark.attrs.href)})` }), (out += '[')
      else if (name === 'bold') open.push({ mark, close: '**' }), (out += '**')
      else if (name === 'strike') open.push({ mark, close: '~~' }), (out += '~~')
      else if (name === 'code') open.push({ mark, close: '`' }), (out += '`')
      else {
        // _italic_, but *italic* right next to a letter or digit (`_` there is part of a word). On the right that's the
        // next text, unless a mark opened before this one ends there too (then its delimiter is in between).
        const next = children[runEnd(mark, index) + 1]
        const outerEnds = open.some((o) => !next?.marks.some((m) => m.eq(o.mark)))
        const delimiter = JOINS.test(out.slice(-1)) || (!outerEnds && JOINS.test(next?.textContent[0] ?? '')) ? '*' : '_'
        open.push({ mark, close: delimiter })
        out += delimiter
      }
    }
    if (child.isText) out += open.some((o) => o.mark.type.name === 'code') ? text : escapeText(text)
    else if (child.type.name === 'hard_break') out += breaks
    else out += escapeText(child.type.spec.leafText?.(child) ?? '') // mention → @Ada, file → its name
  })
  closeFrom(0)
  return out
}

/** Text lines of a paragraph, each escaped where it would start a block. */
const paragraph = (node: Node) =>
  inline(node)
    .split('\n')
    .map(escapeLine)
    .join('\n')

/** List items: marker on the first line, the rest indented under it. */
function items(list: Node, marker: (index: number, item: Node) => string): string {
  const out: string[] = []
  list.forEach((item, _offset, index) => {
    const head = marker(index, item)
    const pad = ' '.repeat(head.length)
    const body = blocks(item, true) ?? ''
    out.push(body.split('\n').map((line, n) => (n ? (line ? pad + line : '') : head + line)).join('\n'))
  })
  return out.join('\n')
}

/** The blocks of a document or container, separated by an empty line (`tight`: a list right after its line, in items). */
function blocks(parent: Node, tight = false): string | null {
  const parts: { text: string; list: boolean }[] = []
  parent.forEach((child) => {
    const text = block(child)
    if (text !== null) parts.push({ text, list: !!child.type.spec.group?.split(' ').includes('list') })
  })
  if (!parts.length) return tight ? '' : null
  return parts.map((p, i) => (i ? (tight && p.list ? '\n' : '\n\n') : '') + p.text).join('')
}

function block(node: Node): string | null {
  const { name } = node.type
  if (name === 'paragraph') return node.content.size ? paragraph(node) : null
  if (name === 'heading') return '#'.repeat(node.attrs.level) + ' ' + inline(node, ' ')
  if (name === 'bullet_list') return items(node, () => '- ')
  if (name === 'ordered_list') return items(node, (i) => `${node.attrs.order + i}. `)
  if (name === 'checklist') return items(node, (_i, item) => (item.attrs.checked ? '- [x] ' : '- [ ] '))
  if (name === 'blockquote') return (blocks(node) ?? '').split('\n').map((line) => (line ? '> ' + line : '>')).join('\n')
  if (name === 'horizontal_rule') return '---'
  if (name === 'image') return `![${escapeText(node.attrs.alt)}](${address(node.attrs.src)})`
  if (name === 'code_block') {
    const text = node.textContent
    const fence = /^ *```/m.test(text) ? '~~~' : '```'
    return `${fence}${node.attrs.language ?? ''}\n${text}\n${fence}`
  }
  if (node.isTextblock) return node.content.size ? paragraph(node) : null // e.g. a caption
  if (node.isLeaf) return null // video, link cards: nothing to write
  return blocks(node) // tables, callouts, columns: their content
}

function markdownFormat(schema: Schema): TextFormat {
  const parser = SchemaParser.fromSchema(schema)
  return {
    parse: (text, page) => parser.parse(markdownToDOM(text, page)),
    serialize: (doc) => blocks(doc) ?? '',
  }
}

/** Markdown: `getMarkdown()` and `setContent(text, { format: 'markdown' })`. Opt-in. */
export const markdown: Feature = {
  name: 'markdown',
  defaultOn: false,
  formats: (schema) => ({ markdown: markdownFormat(schema) }),
}
