// Markdown → DOM, for answers that come back as Markdown (AI). Our own short reader of the common subset:
// headings, paragraphs, line breaks, bullet / numbered lists (nested), quotes, code blocks, lines, **bold**, *italic*,
// ~~strike~~, `code`, [links](url). Elements are made with createElement / textContent (never parsed as HTML), and the
// result still goes through the schema parser, which keeps only what the schema knows and checks link addresses.
// Knows no feature.

const LIST = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/
const FENCE = /^ *(```|~~~)\s*([\w+-]*)/
const RULE = /^ *([-*_])( *\1){2,} *$/
/** A line that ends a paragraph (a new block starts). */
const STARTS = /^ *(#{1,6}\s|>|```|~~~|[-*+]\s|\d{1,9}[.)]\s)/
const INLINE =
  /\\([\\`*_~[\]()#>!-])|`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*([^*\s](?:.*?[^*\s])?)\*|(?<!\w)_([^_\s](?:.*?[^_\s])?)_(?!\w)|\[([^\]]+)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g

/** Markdown text → a detached `<div>` holding the elements. */
export function markdownToDOM(markdown: string, doc: Document): HTMLElement {
  const root = doc.createElement('div')
  blocks(markdown.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), root)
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
  let m: RegExpExecArray | null
  while (i < lines.length && (m = LIST.exec(lines[i])) && m[1].length === indent && numbered(m[2]) === numbered(first[2])) {
    const inner = indent + m[2].length + 1 // where the item's text starts
    const body = [m[3]]
    for (i++; i < lines.length; i++) {
      const next = lines[i]
      const indented = next.length - next.trimStart().length > indent
      // A blank line stays in the item only when the item goes on (indented) after it.
      if (next.trim() ? !indented : !(lines[i + 1] && lines[i + 1].length - lines[i + 1].trimStart().length > indent)) break
      body.push(next.replace(new RegExp(`^ {0,${inner}}`), ''))
    }
    blocks(body, box.appendChild(doc.createElement('li')))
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
    else if (m[2]) add('code', m[2], false)
    else if (m[3] || m[4]) add('strong', m[3] || m[4])
    else if (m[5]) add('s', m[5])
    else if (m[6] || m[7]) add('em', m[6] || m[7])
    else add('a', m[8]).setAttribute('href', m[9])
  }
  plain(text.slice(last))
}
