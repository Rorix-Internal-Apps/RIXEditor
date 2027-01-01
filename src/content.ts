import { DOMParser as SchemaParser, DOMSerializer, Fragment, Node, type Schema } from 'prosemirror-model'
import { toHex } from './engine/helpers.js'

export const CONTENT_VERSION = 1

/** A ProseMirror document as JSON, as produced by Node.toJSON(). */
export type DocJSON = { type: string; [key: string]: unknown }

/** What we save and load. `version` lets us change the format later and still read old saves. */
export interface Content {
  version: typeof CONTENT_VERSION
  doc: DocJSON
}

export function docToContent(doc: Node): Content {
  return { version: CONTENT_VERSION, doc: quiet(doc.toJSON(), doc.type.schema) }
}

type Part = { type: string; attrs?: Record<string, unknown>; content?: Part[]; marks?: Part[] }

/**
 * Leaves out attributes whose spec has `quiet: true` while they have their default (one a feature adds to every node and
 * mark, e.g. keepUnknown's `keep`), so content without them saves exactly as before. Loading fills the default back in.
 */
function quiet(json: Part, schema: Schema): Part {
  const strip = (part: Part, specs: Record<string, { default?: unknown; quiet?: boolean }> | undefined) => {
    if (!part.attrs || !specs) return
    part.attrs = { ...part.attrs } // toJSON shares the node's own attrs object: never change that
    for (const name in part.attrs) if (specs[name]?.quiet && part.attrs[name] === specs[name].default) delete part.attrs[name]
    if (!Object.keys(part.attrs).length) delete part.attrs
  }
  strip(json, schema.nodes[json.type]?.spec.attrs as never)
  json.marks?.forEach((mark) => strip(mark, schema.marks[mark.type]?.spec.attrs as never))
  json.content?.forEach((child) => quiet(child, schema))
  return json
}

/**
 * Turns saved JSON or an HTML string into a document. Throws if the JSON doesn't fit the schema. `page`: the document
 * to parse HTML with when there is no browser (a server DOM such as jsdom); default the browser's.
 */
export function contentToDoc(content: Content | string, schema: Schema, page?: Document): Node {
  const doc = typeof content === 'string' ? htmlToDoc(content, schema, page) : jsonToDoc(content, schema)
  doc.check() // throws if the structure or attributes break the schema
  return doc
}

function jsonToDoc(content: Content, schema: Schema): Node {
  if (content?.version !== CONTENT_VERSION) throw new RangeError(`Unsupported content version: ${content?.version}`)
  if (content.doc?.type !== 'doc') throw new RangeError('Saved content needs its doc: { version: 1, doc: { type: \'doc\', content: [...] } }')
  return Node.fromJSON(schema, content.doc) // throws on unknown node/mark types
}

/**
 * HTML → document. Safe for untrusted HTML:
 * - The browser's DOMParser builds an inert document: scripts don't run, images don't load, event handlers never fire.
 * - The schema parser keeps only what the schema knows (p, plus the enabled features: h1-h3, ul, ol, li, strong/b, em/i).
 *   Everything else (script, style, links, images, attributes like onclick) is dropped; its text is kept.
 */
function htmlToDoc(html: string, schema: Schema, page?: Document): Node {
  return SchemaParser.fromSchema(schema).parse(htmlBody(html, schema, page))
}

/** HTML → the inert `<body>` the schema reads: features' `readHTML` done, styles read (`readStyles`). */
export const htmlBody = (html: string, schema: Schema, page?: Document): HTMLElement => readStyles(parseHTML(html, page), schema)

/**
 * HTML → the `<body>` of an inert document: the browser's DOMParser, or with `page` (a server DOM) its window's
 * DOMParser, else a new document of its own (`createHTMLDocument`: no window, so nothing runs or loads).
 */
function parseHTML(html: string, page?: Document): HTMLElement {
  const Parser = page ? page.defaultView?.DOMParser : DOMParser
  if (Parser) return new Parser().parseFromString(html, 'text/html').body
  const inert = page!.implementation.createHTMLDocument('')
  inert.body.innerHTML = html // a separate inert document, never the live page
  return inert.body
}

/**
 * Under a strict CSP (`style-src` without 'unsafe-inline') Chrome and Safari leave `el.style` empty in parsed HTML, so
 * colours, sizes and alignment would be lost. Setting it from the attribute (CSSOM) is allowed. The elements are inert
 * (a parsed or detached document); the schema still keeps only the styles it knows, with their values checked.
 */
export function readStyles<T extends ParentNode>(root: T, schema?: Schema): T {
  for (const read of (schema?.cached.readHTML ?? []) as ((root: ParentNode) => void)[]) read(root) // features' readHTML
  for (const el of root.querySelectorAll<HTMLElement>('[style]')) el.style.cssText = el.getAttribute('style')!
  if (schema && !Object.values(schema.nodes).some((type) => type.spec.tableRole)) tableLines(root) // no feature reads tables
  // Line breaks at the very end (copied text often ends with some) would add an empty line after it
  for (let last = root.lastChild; last && (last.nodeName === 'BR' || (last.nodeType === 3 && !last.textContent!.trim())); last = root.lastChild) last.remove()
  return root
}

/** Elements that make a block: a table cell holding one of these (besides one paragraph) keeps its lines. */
const BLOCKS = 'address,article,aside,blockquote,details,div,dl,fieldset,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,ol,p,pre,section,table,ul'

/** A cell's inline content: the cell itself, or its one paragraph; null when it holds more (paragraphs, a list, a heading). */
function inlineOf(cell: Element): Element | null {
  const blocks = cell.querySelectorAll(BLOCKS)
  if (!blocks.length) return cell
  const [one] = blocks
  const alone = blocks.length === 1 && one.parentElement === cell && [...cell.childNodes].every((n) => n === one || !n.textContent!.trim())
  return alone && (one.localName === 'p' || one.localName === 'div') ? one : null
}

/**
 * Tables when no feature reads them (tables off): the browser would read a row's cells as one run of text
 * ("NameRoleAshaHR"). Each row becomes a line of its cells with " · " between them ("Name · Role"), their bold, links…
 * kept; a row with a cell of several blocks (a page laid out with a table) gives each cell its own lines instead.
 * Empty cells and rows are skipped; inner tables go first. Inert elements only (never the page).
 */
function tableLines(root: ParentNode) {
  for (const table of [...root.querySelectorAll('table')].reverse()) {
    const doc = table.ownerDocument
    const line = (tag: string, ...groups: globalThis.Node[][]) => {
      const el = doc.createElement(tag)
      groups.forEach((nodes, i) => el.append(...(i ? [' · '] : []), ...nodes))
      return el
    }
    const lines: Element[] = []
    if (table.caption?.textContent!.trim()) lines.push(line('p', [...table.caption.childNodes]))
    for (const row of table.rows) {
      const cells = [...row.cells].filter((cell) => cell.textContent!.trim() || cell.querySelector('img'))
      const parts = cells.map(inlineOf)
      if (!cells.length) continue
      if (parts.every(Boolean)) lines.push(line('p', ...parts.map((part) => [...part!.childNodes])))
      else for (const cell of cells) lines.push(line('div', [...cell.childNodes]))
    }
    table.replaceWith(...lines)
  }
}

/** The schema's parser for pasted and dropped HTML: styles read under a strict CSP too (`readStyles`), the copied page's own colours left out (`pageColors`). */
export function clipboardParser(schema: Schema): SchemaParser {
  const parser = SchemaParser.fromSchema(schema)
  return Object.assign(Object.create(parser) as SchemaParser, {
    parseSlice: (dom: HTMLElement, options?: Parameters<SchemaParser['parseSlice']>[1]) => parser.parseSlice(pageColors(readStyles(dom, schema)), options),
  })
}

/** A CSS colour → its [r, g, b], [] when it is see-through, null when it can't be read (left to the features). */
function rgb(value: string): number[] | null {
  const v = value.trim().toLowerCase()
  if (v === 'transparent' || /^rgba\(.*,\s*0(\.0*)?\s*\)$/.test(v)) return []
  const hex = toHex(v === 'black' ? '#000' : v === 'white' ? '#fff' : v)
  return hex ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : null
}

/**
 * Text copied from a web page carries that page's own colours: Chrome and Edge write its normal text colour on every
 * line, and often a white background. They go, so pasted text follows the editor's theme (readable in dark mode); real
 * colours and highlights stay. Left out: near-black text, white or see-through backgrounds, and the colour or
 * background most of the pasted text has when it is a grey (the page's normal one: light grey text from a dark page).
 * Only on paste and drop: loaded HTML and saved JSON keep every colour. Inert elements (never the page), styles via CSSOM.
 */
function pageColors(root: HTMLElement): HTMLElement {
  for (const prop of ['color', 'background-color']) {
    const amount = new Map<string, number>() // value → how much text it colours ('' = none)
    const walk = root.ownerDocument.createTreeWalker(root, 4) // text nodes
    for (let text = walk.nextNode(); text; text = walk.nextNode()) {
      let el = text.parentElement
      while (el && el !== root && !el.style.getPropertyValue(prop)) el = el.parentElement
      const value = el?.style.getPropertyValue(prop) ?? ''
      amount.set(value, (amount.get(value) ?? 0) + text.textContent!.trim().length)
    }
    const main = [...amount].sort((a, b) => b[1] - a[1])[0]?.[0]
    for (const el of root.querySelectorAll<HTMLElement>('[style]')) {
      const value = el.style.getPropertyValue(prop)
      const c = value ? rgb(value) : null
      if (!c) continue
      // Fixed limits (near-black: every channel ≤ 64; white: every channel ≥ 248; grey: channels within 40 of each other), tuned on real copies
      const grey = c.length > 0 && Math.max(...c) - Math.min(...c) <= 40
      const plain = prop === 'color' ? !c.length || Math.max(...c) <= 64 : !c.length || Math.min(...c) >= 248
      if (!plain && !(grey && value === main)) continue
      el.style.removeProperty(prop)
      if (prop !== 'color') el.style.removeProperty('background') // `background: white` sets it too
    }
  }
  return root
}

/** Document → clean HTML, built from the document (not the editor's screen), so no editor classes or attributes. */
export function docToHTML(doc: Node, page?: Document): string {
  return docToDOM(doc, page).innerHTML
}

/** Document → a detached `<div>` holding its HTML elements (built by the serializer, never parsed from a string). */
export function docToDOM(doc: Node, page: Document = document): HTMLElement {
  const div = page.createElement('div')
  div.append(docToFragment(doc, page))
  return div
}

/** Document → its HTML elements in a fragment (serializer DOM: no HTML string, no innerHTML; styles set through CSSOM). */
export function docToFragment(doc: Node, page: Document = document): DocumentFragment {
  serializing.page = page
  try {
    return DOMSerializer.fromSchema(doc.type.schema).serializeFragment(doc.content, { document: page }) as DocumentFragment
  } finally {
    serializing.page = undefined
  }
}

/** The page's document; on a server (no browser) a clear error: there the app passes one. */
export function browserDocument(): Document {
  if (typeof document === 'undefined') throw new Error('No browser here: pass a document from a server DOM, e.g. contentToHTML(content, { document: new JSDOM().window.document })')
  return document
}

/** The document `docToFragment` is building in, for a `toDOM` that makes elements itself (image): a server DOM too. */
export const serializing: { page?: Document } = {}

/**
 * Saved JSON that no longer loads (a feature turned off since, a bad link, a broken value) → what can be kept.
 * Each part that loads with `known` (every loaded feature) is drawn as HTML as it is; a part that doesn't is unwrapped
 * (its text kept; a text's marks kept one by one when valid). Then `schema` (the editor's) parses that HTML like
 * `setContent(html)`: what it doesn't know is dropped, its text kept, values checked. All in an inert document.
 * `dropped`: node and mark names found less often after (nodes by count, marks by the length of text they cover).
 */
export function repairDoc(content: Content, schema: Schema, known: Schema, from: Document = document): { doc: Node; dropped: string[] } {
  if (content?.version !== CONTENT_VERSION) throw new RangeError(`Unsupported content version: ${content?.version}`)
  const page = from.implementation.createHTMLDocument('')
  const serializer = DOMSerializer.fromSchema(known)
  const fromJSON = (json: DocJSON) => {
    const node = known.nodeFromJSON(json)
    node.check()
    return node
  }
  const draw = (json: unknown): globalThis.Node[] => {
    if (!json || typeof json !== 'object') return []
    const j = json as DocJSON
    try {
      return [serializer.serializeFragment(Fragment.from(fromJSON(j)), { document: page })]
    } catch {
      if (typeof j.text === 'string') {
        const marks = (Array.isArray(j.marks) ? j.marks : []).filter((mark) => {
          try {
            return !!fromJSON({ type: 'text', text: 'x', marks: [mark] })
          } catch {
            return false
          }
        })
        return marks.length ? draw({ ...j, marks }) : [page.createTextNode(j.text)]
      }
      const inside = Array.isArray(j.content) ? j.content.flatMap(draw) : []
      try {
        // A known node with a broken child: keep the node (e.g. a paragraph's alignment), its children drawn one by one
        const node = known.nodes[j.type].create(j.attrs as never) // unknown type: throws, so a plain box (its values: checked by the parse)
        const { dom, contentDOM } = DOMSerializer.renderSpec(page, node.type.spec.toDOM!(node))
        if (!contentDOM) throw new Error('leaf')
        contentDOM.append(...inside)
        return [dom]
      } catch {
        const box = page.createElement('div')
        box.append(...inside)
        return [box]
      }
    }
  }
  const holder = page.createElement('div')
  holder.append(...(Array.isArray(content.doc?.content) ? content.doc.content.flatMap(draw) : []))
  const doc = SchemaParser.fromSchema(schema).parse(readStyles(holder, schema))
  doc.check()
  const tally = (json: unknown, counts: Record<string, number>) => {
    if (!json || typeof json !== 'object') return counts
    const j = json as DocJSON
    if (typeof j.text === 'string') {
      for (const mark of Array.isArray(j.marks) ? j.marks : []) counts[mark?.type] = (counts[mark?.type] ?? 0) + j.text.length
    } else if (j.type !== 'doc') counts[j.type] = (counts[j.type] ?? 0) + 1
    if (Array.isArray(j.content)) j.content.forEach((child) => tally(child, counts))
    return counts
  }
  const before = tally(content.doc, {})
  const after = tally(doc.toJSON(), {})
  return { doc, dropped: Object.keys(before).filter((name) => (after[name] ?? 0) < before[name]) }
}
