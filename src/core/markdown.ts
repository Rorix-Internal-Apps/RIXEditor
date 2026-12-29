// Markdown → DOM, for Markdown content (the markdown feature) and AI answers. Our own short reader of the common subset:
// headings, paragraphs, line breaks, bullet / numbered lists (nested), task lists (- [ ] / - [x]), quotes, code blocks,
// lines, **bold**, *italic*, ~~strike~~, `code`, [links](url), ![pictures](src), backslash escapes (any punctuation).
// Elements are made with createElement / textContent (never parsed as HTML), and the result still goes through the
// schema parser, which keeps only what the schema knows and checks link and picture addresses. Knows no feature.

const LIST = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/
const TASK = /^\[([ xX])\]\s+/
const FENCE = /^ *(```|~~~)\s*([\w+-]*)/
const RULE = /^ *([-*_])( *\1){2,} *$/
/** A line that ends a paragraph (a new block starts). */
const STARTS = /^ *(#{1,6}\s|>|```|~~~|[-*+]\s|\d{1,9}[.)]\s)/
const ESCAPED = /\\([!-/:-@[-`{-~])/g // any ASCII punctuation, as in CommonMark
const TEXT = String.raw`((?:\\.|[^\\\]])*)` // a link's text or a picture's alt: up to an unescaped ]
// An address may hold brackets in pairs, one deep (Wikipedia's …/Pi_(constant)), as CommonMark allows
const ADDRESS = String.raw`\(\s*<?((?:[^\s()<>]|\([^\s()<>]*\))+)>?(?:\s+"[^"]*")?\s*\)`
const INLINE = new RegExp(
  String.raw`\\([!-/:-@[-` + '`' + String.raw`{-~])|!\[` + TEXT + String.raw`\]` + ADDRESS +
    String.raw`|` + '`([^`]+)`' + String.raw`|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*([^*\s](?:.*?[^*\s])?)\*|(?<!\w)_([^_\s](?:.*?[^_\s])?)_(?!\w)|\[` +
    TEXT + String.raw`\]` + ADDRESS,
  'g',
)

/** Markdown text → a detached `<div>` holding the elements. */
export function markdownToDOM(markdown: string, doc: Document): HTMLElement {
  const root = doc.createElement('div')
  // Tabs → 4 spaces for indentation, but not inside code blocks (code keeps its tabs)
  let fence = ''
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n').map((line) => {
    if (fence) {
      if (line.trimStart().startsWith(fence)) fence = ''
      return line
    }
    fence = FENCE.exec(line)?.[1] ?? ''
    return line.replace(/\t/g, '    ')
  })
  blocks(lines, root)
  return root
}

function blocks(lines: string[], parent: HTMLElement) {
  const doc = parent.ownerDocument
  const el = (tag: string) => doc.createElement(tag)
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    let m: RegExpExecArray | null
    if (!line.trim()) i++
    else if ((m = FENCE.exec(line))) {
      const close = m[1]
      const body: string[] = []
      for (i++; i < lines.length && !lines[i].trimStart().startsWith(close); i++) body.push(lines[i])
      i++
      const pre = el('pre')
      const code = pre.appendChild(el('code'))
      if (m[2]) code.className = `language-${m[2]}`
      code.textContent = body.join('\n')
      parent.append(pre)
    } else if ((m = /^ *(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(line))) {
      inline(m[2], parent.appendChild(el(`h${m[1].length}`)))
      i++
    } else if (RULE.test(line)) {
      parent.append(el('hr'))
      i++
    } else if (/^ *>/.test(line)) {
      const body: string[] = []
      for (; i < lines.length && /^ *>/.test(lines[i]); i++) body.push(lines[i].replace(/^ *> ?/, ''))
      blocks(body, parent.appendChild(el('blockquote')))
    } else if ((m = LIST.exec(line))) {
      i = list(lines, i, m[1].length, parent)
    } else {
      const body = [line.trim()]
      for (i++; i < lines.length && lines[i].trim() && !STARTS.test(lines[i]) && !RULE.test(lines[i]); i++) body.push(lines[i].trim())
      inline(body.join('\n'), parent.appendChild(el('p')))
    }
  }
}

/** One list (and the lists nested in its items) from line `i`; returns the line after it. */
function list(lines: string[], i: number, indent: number, parent: HTMLElement): number {
  const doc = parent.ownerDocument
  const numbered = (marker: string) => /\d/.test(marker)
  const first = LIST.exec(lines[i])!
  const box = parent.appendChild(doc.createElement(numbered(first[2]) ? 'ol' : 'ul'))
  const start = parseInt(first[2], 10)
  if (start > 1) box.setAttribute('start', String(start))
  const tasks = !numbered(first[2]) && TASK.test(first[3]) // - [ ] / - [x]: a checklist (read by its feature's rules)
  if (tasks) box.setAttribute('data-checklist', '')
  let m: RegExpExecArray | null
  while (i < lines.length && (m = LIST.exec(lines[i])) && m[1].length === indent && numbered(m[2]) === numbered(first[2])) {
    const inner = indent + m[2].length + 1 // where the item's text starts
    const task = tasks ? TASK.exec(m[3]) : null
    const body = [task ? m[3].slice(task[0].length) : m[3]]
    for (i++; i < lines.length; i++) {
      const next = lines[i]
      const indented = next.length - next.trimStart().length > indent
      // A blank line stays in the item only when the item goes on (indented) after it.
      if (next.trim() ? !indented : !(lines[i + 1] && lines[i + 1].length - lines[i + 1].trimStart().length > indent)) break
      body.push(next.replace(new RegExp(`^ {0,${inner}}`), ''))
    }
    const item = box.appendChild(doc.createElement('li'))
    if (tasks) item.setAttribute('data-checked', String(!!task && task[1] !== ' '))
    blocks(body, item)
  }
  return i
}

/** Inline Markdown → text, `<strong>`, `<em>`, `<s>`, `<code>`, `<a>` and `<br>` (a single line break inside a paragraph). */
function inline(text: string, parent: HTMLElement) {
  const doc = parent.ownerDocument
  const add = (tag: string, inner: string, nested = true) => {
    const el = parent.appendChild(doc.createElement(tag))
    if (nested) inline(inner, el)
    else el.textContent = inner
    return el
  }
  const plain = (part: string) =>
    part.split('\n').forEach((piece, n) => {
      if (n) parent.append(doc.createElement('br'))
      parent.append(piece.replace(/ {2,}$|\\$/, ''))
    })
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(last, m.index))
    last = m.index! + m[0].length
    if (m[1]) parent.append(m[1])
    else if (m[3]) {
      const img = add('img', '', false)
      img.setAttribute('src', m[3])
      img.setAttribute('alt', m[2].replace(ESCAPED, '$1'))
    } else if (m[4]) add('code', m[4], false)
    else if (m[5] || m[6]) add('strong', m[5] || m[6])
    else if (m[7]) add('s', m[7])
    else if (m[8] || m[9]) add('em', m[8] || m[9])
    else add('a', m[10]).setAttribute('href', m[11])
  }
  plain(text.slice(last))
}
