import { DOMSerializer, type DOMOutputSpec, type MarkSpec, type Node as ProseMirrorNode, type NodeSpec, type ParseRule, type Schema, type TagParseRule } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
import type { EditorView, NodeView } from 'prosemirror-view'
import { cleanHref, cleanSrc } from '../engine/helpers.js'
import type { Feature } from '../registry/feature.js'

/**
 * keepUnknown (on by default): HTML no feature understands is kept instead of dropped, so old posts from another editor
 * lose nothing when they are edited and saved, and stay editable:
 * - extra attributes (class, style, data-*, lang, id…) on what a feature reads → kept on that node or mark (`keep`);
 * - an element inside a line no feature reads (span.marker, abbr, kbd) → the mark `keep_inline` around its text;
 * - a box no feature reads (div.info-box, section, details) → `keep_textblock` (only text inside) or `keep_block`;
 *   their text is edited like any other;
 * - `<audio>` / `<video>` → `keep_object`, with an "Edit HTML" button.
 * Features always come first, and what one of our features handles is never kept by keepUnknown, whether that feature
 * is on or off: its tags (b, h1, table, a…), its marker attributes (data-mention…) and its text styles (colour, size,
 * font, alignment…). So a feature that is off stays off, and a value a feature doesn't allow stays out. Everything kept goes through the allowlist below (never an HTML string): tags,
 * attributes and style properties from fixed lists, addresses through cleanHref / cleanSrc, never on* handlers.
 */

/** Kept HTML attributes by name (`style` as `prop: value; …`). Set by ProseMirror with setAttribute / cssText. */
type KeptAttrs = Record<string, string>

type Clean = (value: string) => string | null
const upTo = (max: number): Clean => (v) => (v.length <= max ? v : null)
const like = (re: RegExp): Clean => (v) => (re.test(v) ? v : null)
const flag: Clean = () => ''
const LANG = like(/^[a-z]{2,3}(-[a-z0-9]{1,8}){0,4}$/i)
const NUMBER = like(/^\d{1,4}(%|px)?$/)
const url: Clean = (v) => cleanHref(v)
const src: Clean = (v) => cleanSrc(v)

/** An id that names a property of `document` or `window` could change how the page's scripts work (DOM clobbering). */
const clobbers = (name: string) => typeof document !== 'undefined' && (name in document || name in globalThis)
const cleanId: Clean = (v) => (/^[a-z][\w:.-]{0,99}$/i.test(v) && !clobbers(v) ? v : null)
/** Class names only (no editor-own ones, which would pick up the editor's CSS). */
const cleanClass: Clean = (v) => {
  const kept = [...new Set(v.split(/\s+/).filter((c) => /^-?[_a-z][\w-]{0,79}$/i.test(c) && !/^(ProseMirror|editor-)/.test(c)))].slice(0, 30)
  return kept.length ? kept.join(' ') : null
}

/** Style properties kept: how text and boxes look. Never position, display, url(), behaviour or the like. */
const STYLE = /^(color|background(-color)?|font-(size|family|weight|style|variant)|text-(align|decoration(-line|-color|-style|-thickness)?|indent|transform|shadow)|letter-spacing|word-spacing|line-height|vertical-align|direction|unicode-bidi|border(-(top|right|bottom|left))?(-(width|style|color))?|border-(collapse|spacing)|border(-(top|bottom)-(left|right))?-radius|(margin|padding)(-(top|right|bottom|left))?|(min-|max-)?(width|height)|float|clear|list-style-type|caption-side|table-layout|box-shadow)$/
const BAD_VALUE = /url\s*\(|image-set|expression|javascript:|[\\<>@{}]|\/\*/i
/**
 * Style properties our features handle (colour, highlight, font, size, bold, italic, underline / strike, sub / sup,
 * alignment, line height, indent, list style): left to them. A block's background is kept (no feature sets one on a
 * paragraph or box); a table cell's own is read by the table first.
 */
const OWNED = /^(color|font-(size|family|weight|style)|text-decoration(-line)?|vertical-align|text-align|line-height|margin-left|list-style-type)$/
const owned = (inline: boolean): Skip => (prop) => OWNED.test(prop) || (inline && /^background(-color)?$/.test(prop))
/** Our features' marker attributes and classes: an element carrying one is a feature's (kept by it, or not at all). */
const OURS = /^data-(callout|card-|checked|checklist|columns?$|file|language|link-cards?|mention|trigger|video|pm-slice|colwidth)/
const OUR_CLASS = /^(language|lang)-/

/** Values that only restate the default: what text pasted from word processors is full of. */
const JUNK = /^(normal|initial|inherit|unset|revert|transparent|baseline|auto|none|0(px|pt|em|cm|in)?)$/i

/** `a: b; c: d` → [['a', 'b'], ['c', 'd']], with `;` inside quotes or brackets left alone. */
function declarations(css: string): [string, string][] {
  const out: [string, string][] = []
  let depth = 0
  let quote = ''
  let start = 0
  for (let i = 0; i <= css.length; i++) {
    const c = css[i]
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')') depth--
    else if ((c === ';' || c === undefined) && depth <= 0) {
      const part = css.slice(start, i)
      start = i + 1
      const colon = part.indexOf(':')
      if (colon > 0) out.push([part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).replace(/!\s*important/i, '').trim()])
    }
  }
  return out
}

type Skip = (prop: string, value: string) => boolean
function cleanStyle(css: string, skip?: Skip): string | null {
  const kept = declarations(css).filter(
    ([p, v]) => STYLE.test(p) && v && v.length <= 200 && !BAD_VALUE.test(v) && !JUNK.test(v) && !(p === 'font-weight' && v === '400') && !skip?.(p, v),
  )
  return kept.length ? kept.map(([p, v]) => `${p}: ${v}`).join('; ') : null
}

/** Attributes kept on any element (a Map: names like `constructor` must not find Object's own properties). */
const ATTRS = new Map<string, Clean>([
  ['class', cleanClass],
  ['id', cleanId],
  ['title', upTo(500)],
  ['lang', LANG],
  ['dir', like(/^(ltr|rtl|auto)$/i)],
  ['translate', like(/^(yes|no)$/)],
  ['cite', url],
  ['datetime', like(/^[\w:+.\- ]{1,40}$/)],
  ['value', upTo(200)],
  ['rel', like(/^[a-z]+( [a-z]+){0,5}$/)],
  ['width', NUMBER],
  ['height', NUMBER],
  ['align', like(/^(left|right|center|justify|top|middle|bottom)$/i)],
  ['valign', like(/^(top|middle|bottom|baseline)$/i)],
  ['border', like(/^\d{1,2}$/)],
  ['cellpadding', like(/^\d{1,2}$/)],
  ['cellspacing', like(/^\d{1,2}$/)],
])
/** And on <audio> / <video> and their <source> / <track>. No autoplay. */
const MEDIA = new Map<string, Clean>([
  ['src', src],
  ['poster', src],
  ['controls', flag],
  ['loop', flag],
  ['muted', flag],
  ['playsinline', flag],
  ['preload', like(/^(none|metadata|auto)$/)],
  ['type', like(/^[\w.+-]+\/[\w.+-]+$/)],
  ['kind', like(/^(subtitles|captions|descriptions|chapters|metadata)$/)],
  ['srclang', LANG],
  ['label', upTo(100)],
  ['default', flag],
])
const DATA = /^data-[a-z][a-z0-9_.-]{0,40}$/
const cleanerFor = (name: string, media: boolean): Clean | undefined => (DATA.test(name) ? upTo(1000) : (media && MEDIA.get(name)) || ATTRS.get(name))

interface Filter {
  /** Attribute names a feature already writes (left out). */
  names?: Set<string>
  /** Class names a feature already writes. */
  classes?: Set<string>
  /** Style declarations to leave out (a feature writes or reads them). */
  skip?: Skip
  media?: boolean
  /** Only general attributes (the feature writes another element than the one it read: <iframe> → <figure>). */
  general?: boolean
}
const GENERAL = /^(class|style|id|lang|dir|title|data-.*)$/
function cleanAttrs(el: Element, filter: Filter = {}): KeptAttrs | null {
  const out: KeptAttrs = {}
  for (const { name } of [...el.attributes]) {
    const value = el.getAttribute(name) ?? ''
    if ((filter.names?.has(name) && name !== 'class' && name !== 'style') || OURS.test(name) || (filter.general && !GENERAL.test(name))) continue
    let clean: string | null | undefined
    if (name === 'style') clean = cleanStyle(value, filter.skip)
    else if (name === 'class') clean = cleanClass(value.split(/\s+/).filter((c) => !filter.classes?.has(c) && !OUR_CLASS.test(c)).join(' '))
    else clean = cleanerFor(name, !!filter.media)?.(value.trim())
    if (clean != null) out[name] = clean
  }
  return Object.keys(out).length ? out : null
}

/** Checks saved attributes (JSON): only what the cleaner itself would have kept. */
function checkAttrs(value: unknown, media = false) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new RangeError("Kept attributes must be an object")
  for (const [name, v] of Object.entries(value)) {
    const clean = typeof v !== 'string' ? null : name === 'style' ? cleanStyle(v) : cleanerFor(name, media)?.(v)
    if (clean !== v) throw new RangeError(`Kept attribute not allowed: ${name}`)
  }
}
const checkKeep = (value: unknown) => value === null || checkAttrs(value)

/** Inline elements kept as themselves; any other inline element no feature reads becomes a <span>. */
const INLINE = new Set(['span', 'abbr', 'acronym', 'bdi', 'bdo', 'big', 'cite', 'data', 'dfn', 'ins', 'kbd', 'q', 'samp', 'small', 'time', 'tt', 'var'])
/** Boxes kept as themselves; any other box no feature reads becomes a <div>. */
const BLOCK = new Set(['div', 'section', 'article', 'aside', 'header', 'footer', 'nav', 'main', 'address', 'center', 'figure', 'figcaption', 'details', 'summary', 'dl', 'dt', 'dd', 'hgroup'])
/** Boxes that only group content: kept only with attributes (a class, a style…); plain ones are just opened up. */
const WRAPPERS = new Set(['div', 'section', 'article', 'aside', 'header', 'footer', 'nav', 'main', 'hgroup', 'figure'])
/** Elements that start a block (HTML's own, a feature's or ours), so a box holding one is a box of blocks. */
const BLOCKISH = /^(address|article|aside|blockquote|center|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hgroup|hr|li|main|nav|ol|p|pre|section|summary|table|ul|img|video|audio|iframe)$/
/** Parts of a feature's structure: never kept on their own (a table's rows, a list's items). */
const PARTS = new Set(['html', 'head', 'body', 'table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'source', 'track', 'audio', 'video'])

interface Generic {
  tag: string
  attrs: KeptAttrs
  block: boolean
  /** A box with only text and inline elements inside. */
  text: boolean
}
/** What keepUnknown keeps of an element no feature took: its tag (or span / div) and cleaned attributes. */
function generic(el: HTMLElement): Generic | null {
  const name = el.localName
  if (PARTS.has(name) || !el.firstChild || [...el.attributes].some((a) => OURS.test(a.name))) return null // nothing inside to keep it around, or a feature's
  const blockChild = [...el.children].some((c) => BLOCKISH.test(c.localName))
  const block = BLOCK.has(name) || BLOCKISH.test(name) || blockChild
  const tag = block ? (BLOCK.has(name) ? name : 'div') : INLINE.has(name) ? name : 'span'
  const attrs = cleanAttrs(el, { skip: owned(!block) })
  if (!attrs && (tag === 'span' || WRAPPERS.has(tag) || tag !== name)) return null // a plain wrapper: its content is enough
  return { tag, attrs: attrs ?? {}, block, text: block && !blockChild }
}

/** A <audio> / <video> element → its kept form, or null when it has no safe address. Controls are always shown. */
function readObject(el: Element): { tag: string; attrs: KeptAttrs; children: { tag: string; attrs: KeptAttrs }[] } | null {
  const tag = el.localName
  if (tag !== 'audio' && tag !== 'video') return null
  const children = [...el.children]
    .filter((c) => c.localName === 'source' || c.localName === 'track')
    .map((c) => ({ tag: c.localName, attrs: cleanAttrs(c, { media: true }) ?? {} }))
    .filter((c) => c.attrs.src)
  const attrs: KeptAttrs = { ...cleanAttrs(el, { media: true }), controls: '' }
  if (!attrs.src && !children.some((c) => c.tag === 'source')) return null
  return { tag, attrs, children }
}
const objectSpec = (attrs: ProseMirrorNode['attrs']): DOMOutputSpec =>
  [attrs.tag, attrs.attrs, ...(attrs.children as { tag: string; attrs: KeptAttrs }[]).map((c) => [c.tag, c.attrs])] as DOMOutputSpec
function checkChildren(value: unknown) {
  if (!Array.isArray(value)) throw new RangeError('Kept children must be a list')
  for (const c of value) {
    if (c?.tag !== 'source' && c?.tag !== 'track') throw new RangeError(`Kept child not allowed: ${c?.tag}`)
    checkAttrs(c.attrs, true)
  }
}

/** `a` covers `b` when they are the same property or one is part of the other (background / background-color). */
const covers = (props: string[], prop: string) => props.some((p) => p === prop || prop.startsWith(p + '-') || p.startsWith(prop + '-'))

/** What a feature writes for these attrs: its own toDOM, drawn in the inert document the HTML came from. */
function written(dom: HTMLElement, draw: () => DOMOutputSpec): Element | null {
  try {
    const out = DOMSerializer.renderSpec(dom.ownerDocument, draw()).dom
    return out.nodeType === 1 ? (out as Element) : null
  } catch {
    return null // a toDOM that needs content (or anything else): keep nothing rather than write something twice
  }
}

/** The attributes of `dom` that the feature's own output (`out`) leaves out: what keepUnknown adds back. */
function leftOver(dom: HTMLElement, out: Element, inline: boolean, read: string[]): KeptAttrs | null {
  if ([...dom.attributes].some((a) => OURS.test(a.name))) return null // one of our features' own elements: all of it is that feature's
  const names = new Set<string>(read)
  const classes = new Set<string>()
  const props: string[] = []
  for (const el of [out, ...out.querySelectorAll('*')]) {
    for (const { name, value } of [...el.attributes]) {
      names.add(name)
      if (name === 'class') value.split(/\s+/).forEach((c) => classes.add(c))
      if (name === 'style') props.push(...declarations(value).map(([p]) => p))
    }
  }
  const mine = owned(inline)
  // Spacing around our own blocks and lists is our CSS's: a copied page's margin / padding would shift them (pasted
  // lists). Kept only on one that draws its own box (a border or background: a note's padding)
  const boxed = /(^|;)\s*(border|background)/i.test(dom.getAttribute('style') ?? '')
  const spacing = (p: string) => !boxed && /^(margin|padding)(-|$)/.test(p)
  return cleanAttrs(dom, { names, classes, skip: (p, v) => covers(props, p) || mine(p, v) || spacing(p), general: dom.localName !== out.localName })
}

/** Adds kept attributes to a feature's output: its own values win, kept classes and styles are added after its own. */
function withKept(spec: DOMOutputSpec, kept: KeptAttrs | null): DOMOutputSpec {
  if (!kept || !Array.isArray(spec)) return spec
  const [tag, ...rest] = spec as [string, ...unknown[]]
  const first = rest[0]
  const hasAttrs = first !== null && typeof first === 'object' && !Array.isArray(first) && !(first as Node).nodeType
  const own = (hasAttrs ? first : {}) as Record<string, string | null | undefined>
  const merged: Record<string, string | null | undefined> = { ...own }
  for (const [name, value] of Object.entries(kept)) {
    if (name === 'class') merged.class = [...new Set([...(own.class ?? '').split(/\s+/), ...value.split(/\s+/)].filter(Boolean))].join(' ')
    else if (name === 'style') {
      const mine = declarations(own.style ?? '').map(([p]) => p)
      const added = declarations(value).filter(([p]) => !covers(mine, p))
      merged.style = [own.style, ...added.map(([p, v]) => `${p}: ${v}`)].filter(Boolean).join('; ')
    } else if (own[name] == null) merged[name] = value
  }
  return [tag, merged, ...(hasAttrs ? rest.slice(1) : rest)] as DOMOutputSpec
}

/** A node or mark spec that keeps what its parse rules read but don't write (attribute `keep`). */
function keeping<T extends NodeSpec | MarkSpec>(spec: T, draw: (attrs: Record<string, unknown>) => DOMOutputSpec, inline: boolean, textblock: boolean): T {
  if (!spec.toDOM) return spec
  const toDOM = spec.toDOM as (...args: unknown[]) => DOMOutputSpec
  return {
    ...spec,
    attrs: { ...spec.attrs, keep: { default: null, validate: checkKeep, quiet: true } },
    ...(textblock && { styleAttrs: [...((spec.styleAttrs as string[] | undefined) ?? []), 'keep'] }), // kept by paragraph ↔ heading, cleared by Remove format
    parseDOM: (spec.parseDOM as ParseRule[] | undefined)?.map((rule) => {
      if (!('tag' in rule) || !rule.tag || rule.ignore || rule.skip) return rule
      const { getAttrs, attrs: fixed } = rule as TagParseRule
      return {
        ...rule,
        getAttrs: (dom: HTMLElement) => {
          const base = getAttrs ? getAttrs(dom) : fixed
          const read = [...(rule as TagParseRule).tag!.matchAll(/\[([\w-]+)/g)].map((m) => m[1]) // ul[data-type="taskList"]: the feature's
          if (base === false) return false
          const attrs = { ...base }
          const out = written(dom, () => draw(attrs))
          const keep = out && leftOver(dom, out, inline, read)
          return keep ? { ...attrs, keep } : base
        },
      }
    }),
    toDOM: (...args: unknown[]) => withKept(toDOM(...args), (args[0] as ProseMirrorNode).attrs.keep),
  }
}

const tagAttr = (kinds: Set<string>) => ({ validate: (v: unknown) => { if (typeof v !== 'string' || !kinds.has(v)) throw new RangeError(`Kept tag not allowed: ${v}`) } })
const attrsAttr = { default: {}, validate: (v: unknown) => checkAttrs(v) }
const OWN = new Set(['keep_block', 'keep_textblock', 'keep_object', 'keep_inline'])

/** Last-resort parse rule (any tag, lowest priority): only elements no feature's rule took get here. */
const anyTag = (priority: number, pick: (g: Generic) => boolean) => ({
  tag: '*',
  priority,
  getAttrs: (dom: HTMLElement) => {
    const g = generic(dom)
    return g && pick(g) ? { tag: g.tag, attrs: g.attrs } : false
  },
})

/** <audio> / <video>: drawn as they are, with an "Edit HTML" button that opens their HTML in a text box. */
class ObjectView implements NodeView {
  dom: HTMLElement
  constructor(
    private node: ProseMirrorNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.dom = view.dom.ownerDocument.createElement('div')
    this.dom.className = 'editor-kept-object'
    this.dom.contentEditable = 'false'
    this.draw()
  }
  private button(label: string, run: () => void) {
    const button = this.dom.ownerDocument.createElement('button')
    button.type = 'button'
    button.className = 'editor-kept-edit'
    button.textContent = label
    button.addEventListener('click', run)
    return button
  }
  private draw() {
    this.dom.replaceChildren(DOMSerializer.renderSpec(this.dom.ownerDocument, objectSpec(this.node.attrs)).dom, this.button('Edit HTML', () => this.edit()))
  }
  private edit() {
    if (!this.view.editable) return
    const page = this.dom.ownerDocument
    const area = page.createElement('textarea')
    area.value = (DOMSerializer.renderSpec(page, objectSpec(this.node.attrs)).dom as Element).outerHTML
    area.spellcheck = false
    area.setAttribute('aria-label', 'HTML')
    const error = page.createElement('p')
    error.className = 'editor-bubble-error'
    error.textContent = 'Only an <audio> or <video> element with a safe address can be kept here.'
    error.hidden = true
    const cancel = () => (this.draw(), this.view.focus())
    const save = () => {
      const Parser = page.defaultView!.DOMParser
      const el = new Parser().parseFromString(area.value, 'text/html').body.firstElementChild // inert: nothing runs or loads
      const attrs = el && readObject(el)
      const pos = this.getPos()
      if (!attrs || pos === undefined) {
        error.hidden = false
        area.setAttribute('aria-invalid', 'true')
        return
      }
      this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, null, attrs))
      this.view.focus()
    }
    area.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') (e.preventDefault(), cancel())
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.preventDefault(), save())
    })
    this.dom.replaceChildren(area, this.button('Save', save), this.button('Cancel', cancel), error)
    area.focus()
  }
  update(node: ProseMirrorNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.draw()
    return true
  }
  stopEvent(event: Event) {
    return !!(event.target as Element).closest?.('textarea, button')
  }
  ignoreMutation() {
    return true
  }
}

/**
 * A kept text box gets alignment, Styles… like a paragraph (block styles read from the same element): what they write
 * (a Styles class) is theirs, so it's taken out of the box's kept attributes.
 */
function withoutBlockStyles(spec: NodeSpec, schema: () => Schema): NodeSpec {
  return {
    ...spec,
    parseDOM: (spec.parseDOM as TagParseRule[]).map((rule) => ({
      ...rule,
      getAttrs: (dom: HTMLElement) => {
        const attrs = rule.getAttrs!(dom)
        if (!attrs) return attrs
        const out = written(dom, () => (spec.toDOM as (n: ProseMirrorNode) => DOMOutputSpec)(schema().nodes.keep_textblock.create({ ...attrs, attrs: {} })))
        const kept = { ...(attrs.attrs as KeptAttrs) }
        for (const name of out?.getAttributeNames() ?? []) {
          if (name === 'class' && kept.class) kept.class = kept.class.split(' ').filter((c) => !out!.classList.contains(c)).join(' ')
          else if (name !== 'style') delete kept[name]
          if (kept[name] === '') delete kept[name]
        }
        return { ...attrs, attrs: kept }
      },
    })),
  }
}

/** Keeps HTML no feature understands (cleaned, editable) instead of dropping it. A core feature: on by default, `keepUnknown: false` turns it off. */
export const keepUnknown: Feature = {
  name: 'keepUnknown',
  defaultOn: true,
  nodes: () => ({
    keep_block: { group: 'block', content: 'block+', defining: true, attrs: { tag: tagAttr(BLOCK), attrs: attrsAttr }, parseDOM: [anyTag(1, (g) => g.block && !g.text)], toDOM: (n) => [n.attrs.tag, n.attrs.attrs, 0] },
    // textStyles: alignment, line height, indent and Styles work in it as in a paragraph
    keep_textblock: { group: 'block', content: 'inline*', defining: true, textStyles: true, attrs: { tag: tagAttr(BLOCK), attrs: attrsAttr }, parseDOM: [anyTag(2, (g) => g.text)], toDOM: (n) => [n.attrs.tag, n.attrs.attrs, 0] },
    keep_object: {
      group: 'block',
      atom: true,
      draggable: true,
      attrs: { tag: tagAttr(new Set(['audio', 'video'])), attrs: { default: {}, validate: (v: unknown) => checkAttrs(v, true) }, children: { default: [], validate: checkChildren } },
      parseDOM: [{ tag: 'audio, video', getAttrs: (dom) => readObject(dom) ?? false }],
      toDOM: (n) => objectSpec(n.attrs),
    },
  }),
  marks: () => ({
    // excludes '': several can wrap the same text (<abbr> inside a <span class>); formatting: false: the painter skips it
    keep_inline: { attrs: { tag: tagAttr(INLINE), attrs: attrsAttr }, excludes: '', formatting: false, parseDOM: [anyTag(0, (g) => !g.block)], toDOM: (m) => [m.attrs.tag, m.attrs.attrs, 0] },
  }),
  everySpec: (_settings, schema) => {
    return {
      node: (name, spec) => {
        if (name === 'keep_textblock') return withoutBlockStyles(spec, schema)
        if (OWN.has(name) || name === 'doc' || name === 'text') return spec
        return keeping(spec, (attrs) => (spec.toDOM as (n: ProseMirrorNode) => DOMOutputSpec)(schema().nodes[name].create(attrs)), spec.group?.split(' ').includes('inline') ?? false, !!spec.content?.startsWith('inline'))
      },
      mark: (name, spec) => {
        if (OWN.has(name)) return spec
        return keeping(spec, (attrs) => (spec.toDOM as (m: unknown, inline: boolean) => DOMOutputSpec)(schema().marks[name].create(attrs), true), true, false)
      },
    }
  },
  plugins: () => [new Plugin({ props: { nodeViews: { keep_object: (node, view, getPos) => new ObjectView(node, view, getPos) } } })],
}
