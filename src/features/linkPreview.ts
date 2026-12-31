import { DOMSerializer, Fragment, type DOMOutputSpec, type Node, type NodeType } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { cleanSrc, pastingPlain } from '../engine/helpers.js'
import { contextToolbar } from '../engine/toolbar.js'
import * as icons from '../icons.js'
import { cleanHref } from './link.js'
import type { Feature } from '../registry/feature.js'

/** What the app's server found on a page. Only `title` is needed; anything else may be left out. */
export interface LinkPreviewData {
  /** The page's title (og:title or <title>). */
  title: string
  /** A short summary (og:description); the card shows 2 lines. */
  description?: string
  /** The page's picture (og:image): http(s) or a same-site path. */
  image?: string
  /** The site's name, e.g. 'Example News' (og:site_name); else its address is shown. */
  siteName?: string
  /** The site's small icon (favicon), shown before the site name. Checked like pictures. */
  icon?: string
}
/** Where cards go: 'bottom' = all together at the end, side by side, following their links (chat); 'inline' = under their line (documents). */
export type LinkPreviewPlace = 'bottom' | 'inline'
export interface LinkPreviewSettings {
  /** Asks the app's server about a pasted web address (browsers can't read other sites). null or an error: no card. */
  fetch?: (url: string) => Promise<LinkPreviewData | null>
  place: LinkPreviewPlace
  /** Milliseconds to wait for `fetch`; later answers are dropped (no card pops up much later). */
  timeout: number
}

/** A paste with more links than this is a document, not links to preview. */
const MAX_LINKS = 5
const WEB = /https?:\/\/[^\s<>"]*[^\s<>".,;:!?'")\]}]/gi
const webHref = (raw: unknown) => {
  const href = cleanHref(raw)
  return href && /^https?:/i.test(href) ? href : null
}
/** Server text: trimmed and cut to `max`, or null. Set as text only (never HTML). */
const clip = (value: unknown, max: number) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null)
/** Attr checks for saved JSON (a bad value is rejected). */
const must = (ok: boolean, what: string) => {
  if (!ok) throw new RangeError(`Invalid link preview ${what}`)
}
const checkText = (max: number, required = false) => (value: unknown) =>
  must((value === null && !required) || (typeof value === 'string' && !!value && value.length <= max), 'text')
const checkSrc = (what: string) => (value: unknown) => must(value === null || cleanSrc(value) === value, what)
const host = (href: string) => new URL(href).hostname.replace(/^www\./, '')

/** The links of one paste, each with the position after the line it is in (where an inline card goes). */
type Batch = { id: number; links: { href: string; pos: number }[] }
const key = new PluginKey<Batch[]>('linkPreview')
let nextId = 0

/** The bottom boxes of cards (normally one, the last block), with their positions. */
function bottomBoxes(doc: Node, box: NodeType) {
  const found: { node: Node; pos: number }[] = []
  doc.forEach((child, pos) => child.type === box && found.push({ node: child, pos }))
  return found
}
const cardsAtBottom = (doc: Node, box: NodeType) => new Set(bottomBoxes(doc, box).flatMap(({ node }) => node.children.map((card) => card.attrs.href as string)))

/** Web addresses in `doc` between `from` and `to`, each with the position after its line: links, and with `text` addresses in the text too. */
function linksIn(doc: Node, from: number, to: number, text: boolean) {
  const found = new Map<string, number>()
  const add = (href: string | null, at: number) => {
    const $at = doc.resolve(at)
    if (href && !found.has(href) && $at.parent.isTextblock && !$at.parent.type.spec.code) found.set(href, $at.after())
  }
  doc.nodesBetween(from, Math.max(from, to), (node, pos) => {
    if (!node.isTextblock) return true
    let chars = ''
    node.forEach((child) => (chars += child.isText ? child.text : ' ')) // a line break ends an address
    if (text)
      for (const match of chars.matchAll(WEB)) {
        const at = pos + 1 + match.index!
        // Cut at `to`: an address pasted right before a word ("…/xMeeting") doesn't take the word.
        if (at >= from && at <= to) add(webHref(match[0].slice(0, to - at).replace(/[.,;:!?'")\]}]+$/, '')), at)
      }
    node.forEach((child, offset) => {
      const at = pos + 1 + offset
      if (at >= from - child.nodeSize && at <= to) for (const mark of child.marks) if (mark.type.name === 'link') add(webHref(mark.attrs.href), at)
    })
    return false
  })
  return found
}

/**
 * The web addresses an edit added. A paste: every address in the pasted part (in the text or behind linked text).
 * Anything else (typed and auto-linked, Ctrl/Cmd+K, dropped): links that weren't in the changed part before.
 */
function newLinks(before: EditorState, after: EditorState, pasted: boolean): Batch['links'] {
  const start = before.doc.content.findDiffStart(after.doc.content)
  const end = before.doc.content.findDiffEnd(after.doc.content)
  if (start == null || !end) return []
  const found = linksIn(after.doc, start, end.b, pasted)
  if (!pasted) for (const href of linksIn(before.doc, start, end.a, false).keys()) found.delete(href)
  return [...found].map(([href, pos]) => ({ href, pos }))
}

/** A card for this page, or null when the server's answer isn't usable. */
function card(type: NodeType, href: string, data: LinkPreviewData | null): Node | null {
  const title = clip(data?.title, 300)
  if (!title) return null
  const src = (value: unknown) => (value ? cleanSrc(value) : null)
  return type.create({ href, title, description: clip(data?.description, 500), image: src(data?.image), site: clip(data?.siteName, 100), icon: src(data?.icon) })
}

/** Inserts the cards of a finished paste (one Undo step): at the bottom, or after their lines (skipping lines deleted meanwhile). */
function insertCards(view: EditorView, place: LinkPreviewPlace, batch: Batch, cards: (Node | null)[]) {
  const { link_card: type, link_cards: box } = view.state.schema.nodes
  const current = key.getState(view.state)?.find((b) => b.id === batch.id)
  const tr = view.state.tr.setMeta(key, { done: batch.id })
  if (current && view.editable) {
    const cardOf = (href: string) => cards[batch.links.findIndex((l) => l.href === href)]
    if (place === 'bottom') {
      const there = cardsAtBottom(tr.doc, box)
      const fresh = current.links.flatMap((l) => (cardOf(l.href) && !there.has(l.href) ? [cardOf(l.href)!] : []))
      const last = bottomBoxes(tr.doc, box).pop()
      if (fresh.length) tr.insert(last ? last.pos + last.node.nodeSize - 1 : tr.doc.content.size, last ? Fragment.from(fresh) : box.create(null, fresh))
    } else {
      // Grouped by place, last place first, so inserting doesn't move the places still to do; after the cards
      // already under that line, so cards keep the order the links were pasted in.
      const byPos = new Map<number, Node[]>()
      for (const link of current.links) if (cardOf(link.href)) byPos.set(link.pos, [...(byPos.get(link.pos) ?? []), cardOf(link.href)!])
      for (const [pos, nodes] of [...byPos].sort((a, b) => b[0] - a[0])) {
        let at = pos
        while (tr.doc.nodeAt(at)?.type === type) at += tr.doc.nodeAt(at)!.nodeSize
        const $at = tr.doc.resolve(at)
        if ($at.parent.canReplaceWith($at.index(), $at.index(), type)) tr.insert(at, Fragment.from(nodes))
      }
    }
  }
  view.dispatch(tr)
}

/** Grey chips with the site's name where cards are coming (decorations: never saved). */
function loadingChips(state: EditorState, place: LinkPreviewPlace, batches: Batch[]): DecorationSet | null {
  if (!batches.length) return null
  const last = bottomBoxes(state.doc, state.schema.nodes.link_cards).pop()
  const bottom = last ? last.pos + last.node.nodeSize - 1 : state.doc.content.size
  const groups = new Map<number, string[]>()
  for (const batch of batches) for (const link of batch.links) {
    const at = place === 'bottom' ? bottom : link.pos
    groups.set(at, [...(groups.get(at) ?? []), link.href])
  }
  const widgets = [...groups].map(([at, hrefs]) =>
    Decoration.widget(
      at,
      (view) => {
        const doc = view.dom.ownerDocument
        const row = doc.createElement('div')
        row.className = 'editor-link-loading'
        row.setAttribute('role', 'status')
        for (const href of hrefs) row.append(Object.assign(doc.createElement('span'), { textContent: `Loading preview… ${host(href)}` }))
        return row
      },
      { key: `loading-${hrefs.join(' ')}`, side: 1, ignoreSelection: true },
    ),
  )
  return DecorationSet.create(state.doc, widgets)
}

/** New links (pasted, typed, added) → ask the app (at most `timeout` ms) → cards. The links themselves stay in the text. */
function previewPlugin(box: NodeType, type: NodeType, { fetch, place, timeout }: Required<LinkPreviewSettings>) {
  return new Plugin<Batch[]>({
    key,
    state: {
      init: () => [],
      apply(tr, batches, before, after) {
        const done = tr.getMeta(key)?.done
        // Places follow edits; a deleted line drops its links.
        let next = batches
          .filter((b) => b.id !== done)
          .map((b) => ({ ...b, links: b.links.flatMap((l) => {
            const mapped = tr.mapping.mapResult(l.pos, -1)
            return mapped.deleted ? [] : [{ ...l, pos: mapped.pos }]
          }) }))
        if (tr.docChanged && !pastingPlain() && !tr.getMeta('history$') && done == null) {
          const waiting = new Set(next.flatMap((b) => b.links.map((l) => l.href))) // e.g. a paste's links that auto-link then links
          const there = place === 'bottom' ? cardsAtBottom(after.doc, box) : new Set<string>() // one card per link at the bottom
          const links = newLinks(before, after, tr.getMeta('uiEvent') === 'paste').filter((l) => !waiting.has(l.href) && !there.has(l.href))
          if (links.length && links.length <= MAX_LINKS) next = [...next, { id: ++nextId, links }]
        }
        return next
      },
    },
    props: {
      decorations: (state) => loadingChips(state, place, key.getState(state) ?? []),
    },
    view() {
      const started = new Set<number>()
      return {
        update(view) {
          for (const batch of key.getState(view.state) ?? []) {
            if (started.has(batch.id)) continue
            started.add(batch.id)
            const ask = (href: string) =>
              Promise.race([new Promise<LinkPreviewData | null>((done) => done(fetch(href))), new Promise<null>((done) => setTimeout(done, timeout, null))]).then(
                (data) => card(type, href, data),
                () => null,
              )
            void Promise.all(batch.links.map((l) => ask(l.href))).then((cards) => !view.isDestroyed && insertCards(view, place, batch, cards))
          }
        },
      }
    },
  })
}

/**
 * Keeps the bottom box of cards tidy after every edit: one box, last in the document, holding only cards whose link is
 * still in the text (a deleted link takes its card with it; Undo brings both back). Loaded content isn't touched.
 * ponytail: reads the whole text on each edit while a bottom box exists; fine for messages and normal documents.
 */
function tidyBottom(box: NodeType) {
  return new Plugin({
    appendTransaction(transactions, _before, state): Transaction | null {
      if (!transactions.some((tr) => tr.docChanged)) return null
      const boxes = bottomBoxes(state.doc, box)
      if (!boxes.length) return null
      const linked = new Set<string>()
      state.doc.descendants((node) => {
        if (node.type === box) return false
        if (node.isText) {
          for (const match of node.text!.matchAll(WEB)) linked.add(webHref(match[0]) ?? '')
          for (const mark of node.marks) if (mark.type.name === 'link') linked.add(webHref(mark.attrs.href) ?? '')
        }
        return true
      })
      const keep: Node[] = []
      for (const { node } of boxes) node.forEach((card) => linked.has(card.attrs.href) && !keep.some((k) => k.attrs.href === card.attrs.href) && keep.push(card))
      const only = boxes[0]
      if (boxes.length === 1 && keep.length && keep.length === only.node.childCount && only.pos + only.node.nodeSize === state.doc.content.size) return null
      const tr = state.tr
      for (const { node, pos } of boxes.reverse()) tr.delete(pos, pos + node.nodeSize)
      if (keep.length) tr.insert(tr.doc.content.size, box.create(null, keep))
      return tr
    },
  })
}

const selectedCard = (state: EditorState, type: NodeType) =>
  state.selection instanceof NodeSelection && state.selection.node.type === type ? state.selection : null

/** Opens the selected card's page in a new tab (only when run, so "can it run?" checks open nothing). */
const openCard =
  (type: NodeType): Command =>
  (state, dispatch, view) => {
    const selected = selectedCard(state, type)
    if (!selected) return false
    if (dispatch) (view?.dom.ownerDocument.defaultView ?? window).open(selected.node.attrs.href, '_blank', 'noopener,noreferrer')
    return true
  }
const removeCard =
  (type: NodeType): Command =>
  (state, dispatch) => {
    if (!selectedCard(state, type)) return false
    if (dispatch) dispatch(state.tr.deleteSelection().scrollIntoView())
    return true
  }

/** The card in the editor: no href (a focusable link would take the focus on a tap, so phones couldn't select it), a × and no broken pictures. */
function cardView(type: NodeType) {
  return (node: Node, view: EditorView, getPos: () => number | undefined) => {
    const doc = view.dom.ownerDocument
    const dom = DOMSerializer.renderSpec(doc, type.spec.toDOM!(node)).dom as HTMLElement
    dom.removeAttribute('href')
    dom.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => (img.hidden = true)))
    const remove = doc.createElement('button')
    remove.type = 'button'
    remove.className = 'editor-link-card-remove'
    remove.tabIndex = -1 // keyboard: select the card, then Delete or "Remove preview"
    remove.setAttribute('aria-label', `Remove preview: ${node.attrs.title}`)
    remove.innerHTML = icons.close // our own constant SVG (a drawn ×: centred in every font)
    remove.addEventListener('mousedown', (event) => event.preventDefault())
    remove.addEventListener('click', (event) => {
      event.preventDefault()
      const pos = getPos()
      if (!view.editable || pos == null) return
      view.dispatch(view.state.tr.delete(pos, pos + view.state.doc.nodeAt(pos)!.nodeSize))
      view.focus()
    })
    dom.append(remove)
    return { dom, stopEvent: (event: Event) => remove.contains(event.target as globalThis.Node), ignoreMutation: (m: { type: string }) => m.type !== 'selection' }
  }
}

const MESSAGE = "linkPreview must be true or { fetch: (url) => Promise<{ title, description?, image?, siteName?, icon? } | null>, place?: 'bottom' | 'inline', timeout?: ms }"

/**
 * Link preview cards: pasted links (anywhere in the line, several at once) and new links (typed + auto-linked, Ctrl/Cmd+K) get a card with the
 * page's title, description, picture, site name and icon. The app's `fetch(url)` asks its server (browsers can't read
 * other sites); no answer within `timeout` (8 s), no card, the link stays. `place: 'bottom'` (default): the cards sit
 * together at the end, side by side, and follow their links; `'inline'`: under their line. While editing a card is a
 * compact chip with ×; saved HTML and read-only show the big card. `true` = cards load and show but none are made
 * (e.g. `contentToHTML`). HTML: `<div data-link-cards>` holding `<a data-link-card href>` cards. Opt-in.
 */
export const linkPreview: Feature<LinkPreviewSettings> = {
  name: 'linkPreview',
  defaultOn: false,
  settings: (value) => {
    if (value === true) return { place: 'bottom', timeout: 8000 }
    const { fetch, place = 'bottom', timeout = 8000 } = (value ?? {}) as Partial<LinkPreviewSettings>
    if (typeof fetch !== 'function' || (place !== 'bottom' && place !== 'inline') || !(typeof timeout === 'number' && timeout > 0 && timeout <= 60000)) throw new RangeError(MESSAGE)
    return { fetch, place, timeout }
  },
  nodes: () => ({
    link_card: {
      group: 'block',
      atom: true,
      selectable: true,
      draggable: true,
      attrs: {
        href: { validate: (value) => must(webHref(value) === value, 'address') },
        title: { validate: checkText(300, true) },
        description: { default: null, validate: checkText(500) },
        image: { default: null, validate: checkSrc('image') },
        site: { default: null, validate: checkText(100) },
        icon: { default: null, validate: checkSrc('icon') },
      },
      parseDOM: [
        {
          tag: 'a[data-link-card]',
          priority: 60, // before the link mark's a[href]
          getAttrs: (dom) => {
            const href = webHref(dom.getAttribute('href'))
            const title = clip(dom.querySelector('strong')?.textContent, 300)
            if (!href || !title) return false
            const src = (img: Element | null) => (img?.getAttribute('src') ? cleanSrc(img.getAttribute('src')) : null)
            return {
              href,
              title,
              description: clip(dom.querySelector('[data-card-description]')?.textContent, 500),
              image: src(dom.querySelector(':scope > img')),
              site: clip(dom.querySelector('small')?.textContent, 100),
              icon: src(dom.querySelector('small img')),
            }
          },
        },
      ],
      toDOM: (node) => {
        const { href, title, description, image, site, icon } = node.attrs
        return [
          'a',
          { 'data-link-card': '', href, target: '_blank', rel: 'noopener noreferrer' },
          ...(image ? [['img', { src: image, alt: '', loading: 'lazy' }]] : []),
          [
            'span',
            { 'data-card-text': '' },
            ['strong', title],
            ...(description ? [['span', { 'data-card-description': '' }, description]] : []),
            ...(site || icon ? [['small', ...(icon ? [['img', { src: icon, alt: '' }]] : []), site ?? '']] : []),
          ],
        ] as DOMOutputSpec
      },
    },
    // The cards at the bottom: one box, always last (group `top`: only directly in the document).
    link_cards: {
      group: 'top',
      content: 'link_card*',
      isolating: true,
      selectable: false,
      parseDOM: [{ tag: 'div[data-link-cards]' }],
      toDOM: () => ['div', { 'data-link-cards': '' }, 0],
    },
  }),
  plugins: (schema, settings) => {
    const { link_card: type, link_cards: box } = schema.nodes
    return [
      ...(settings.fetch ? [previewPlugin(box, type, settings as Required<LinkPreviewSettings>)] : []),
      tidyBottom(box),
      new Plugin({
        props: {
          nodeViews: { link_card: cardView(type) },
          // Read-only: a click opens the page (the browser's click: ProseMirror's own skips a selected card).
          handleDOMEvents: {
            click: (view, event) => {
              const dom = (event.target as HTMLElement).closest?.('[data-link-card]')
              if (view.editable || !dom || !view.dom.contains(dom)) return false
              const node = view.state.doc.nodeAt(view.posAtDOM(dom, 0))
              if (node?.type === type) (view.dom.ownerDocument.defaultView ?? window).open(node.attrs.href, '_blank', 'noopener,noreferrer')
              return true
            },
          },
        },
      }),
      contextToolbar({
        label: 'Link preview',
        range: (state) => {
          const selected = selectedCard(state, type)
          return selected && { from: selected.from, to: selected.to }
        },
        controls: [
          { type: 'button', title: 'Open link', icon: icons.link, run: openCard(type) },
          { type: 'button', title: 'Remove preview', icon: icons.remove, run: removeCard(type) },
        ],
      }),
    ]
  },
}
