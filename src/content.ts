import { DOMParser as SchemaParser, DOMSerializer, Node, type Schema } from 'prosemirror-model'

export const CONTENT_VERSION = 1

/** A ProseMirror document as JSON, as produced by Node.toJSON(). */
export type DocJSON = { type: string; [key: string]: unknown }

/** What we save and load. `version` lets us change the format later and still read old saves. */
export interface Content {
  version: typeof CONTENT_VERSION
  doc: DocJSON
}

export function docToContent(doc: Node): Content {
  return { version: CONTENT_VERSION, doc: doc.toJSON() }
}

/** Turns saved JSON or an HTML string into a document. Throws if the JSON doesn't fit the schema. */
export function contentToDoc(content: Content | string, schema: Schema): Node {
  const doc = typeof content === 'string' ? htmlToDoc(content, schema) : jsonToDoc(content, schema)
  doc.check() // throws if the structure or attributes break the schema
  return doc
}

function jsonToDoc(content: Content, schema: Schema): Node {
  if (content?.version !== CONTENT_VERSION) throw new RangeError(`Unsupported content version: ${content?.version}`)
  return Node.fromJSON(schema, content.doc) // throws on unknown node/mark types
}

/**
 * HTML → document. Safe for untrusted HTML:
 * - The browser's DOMParser builds an inert document: scripts don't run, images don't load, event handlers never fire.
 * - The schema parser keeps only what the schema knows (p, plus the enabled features: h1-h3, ul, ol, li, strong/b, em/i).
 *   Everything else (script, style, links, images, attributes like onclick) is dropped; its text is kept.
 */
function htmlToDoc(html: string, schema: Schema): Node {
  const dom = new DOMParser().parseFromString(html, 'text/html')
  return SchemaParser.fromSchema(schema).parse(readStyles(dom.body))
}

/**
 * Under a strict CSP (`style-src` without 'unsafe-inline') Chrome and Safari leave `el.style` empty in parsed HTML, so
 * colours, sizes and alignment would be lost. Setting it from the attribute (CSSOM) is allowed. The elements are inert
 * (a parsed or detached document); the schema still keeps only the styles it knows, with their values checked.
 */
export function readStyles<T extends ParentNode>(root: T): T {
  for (const el of root.querySelectorAll<HTMLElement>('[style]')) el.style.cssText = el.getAttribute('style')!
  return root
}

/** The schema's parser for pasted and dropped HTML, reading styles under a strict CSP too (`readStyles`). */
export function clipboardParser(schema: Schema): SchemaParser {
  const parser = SchemaParser.fromSchema(schema)
  return Object.assign(Object.create(parser) as SchemaParser, {
    parseSlice: (dom: HTMLElement, options?: Parameters<SchemaParser['parseSlice']>[1]) => parser.parseSlice(readStyles(dom), options),
  })
}

/** Document → clean HTML, built from the document (not the editor's screen), so no editor classes or attributes. */
export function docToHTML(doc: Node): string {
  return docToDOM(doc).innerHTML
}

/** Document → a detached `<div>` holding its HTML elements (built by the serializer, never parsed from a string). */
export function docToDOM(doc: Node): HTMLElement {
  const div = document.createElement('div')
  div.append(docToFragment(doc))
  return div
}

/** Document → its HTML elements in a fragment (serializer DOM: no HTML string, no innerHTML; styles set through CSSOM). */
export const docToFragment = (doc: Node): DocumentFragment =>
  DOMSerializer.fromSchema(doc.type.schema).serializeFragment(doc.content, { document }) as DocumentFragment
