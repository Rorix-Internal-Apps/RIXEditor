import { Plugin } from 'prosemirror-state'
import type { Feature } from '../registry/feature.js'

/** HTML copied from word processors or online documents (they mark their clipboard HTML in these ways). */
const DOCUMENT = /mso-|class="?Mso|docs-internal-guid/i

/**
 * Desktop word processors write list items as paragraphs (`<p style="mso-list:l0 level2 lfo1">` with a fake "·" or "1." in a
 * `mso-list:Ignore` span). Turns each run of them back into real, nested `<ul>` / `<ol>` lists.
 */
function listParagraphs(body: HTMLElement) {
  const doc = body.ownerDocument
  let stack: { level: number; list: HTMLElement }[] = []
  let expected: Element | null = null // the paragraph that would continue the current list
  for (const p of [...body.querySelectorAll<HTMLElement>('p[style*="mso-list"]')]) {
    const style = p.getAttribute('style') ?? ''
    const level = Number(/level(\d+)/i.exec(style)?.[1] ?? 1)
    const markers = [...p.querySelectorAll('[style*="mso-list:Ignore" i]')]
    const marker = markers.map((m) => m.textContent).join('').replace(/ /g, ' ')
    const ordered = /^\s*(\d+|[a-z]{1,2}|[ivxlcdm]+)[.)]/i.test(marker)
    markers.forEach((m) => m.remove())
    if (p !== expected) stack = [] // not right after the previous item: a new list
    expected = p.nextElementSibling
    while (stack.length && stack[stack.length - 1].level > level) stack.pop()
    let top = stack[stack.length - 1]
    if (!top || top.level < level) {
      const list = doc.createElement(ordered ? 'ol' : 'ul')
      if (top) (top.list.lastElementChild ?? top.list).append(list) // inside the item above it
      else p.before(list)
      top = { level, list }
      stack.push(top)
    }
    const item = doc.createElement('li')
    top.list.append(item)
    item.append(p) // the paragraph (and its bold, links…) becomes the item's text
  }
}

/** Text styles our features read (colour, highlight, font, size, bold…, alignment, line height): kept. */
const TEXT_STYLE = /^(color|background(-color)?|font-(size|family|weight|style)|text-decoration(-line)?|vertical-align|text-align|line-height|list-style-type)$/

/**
 * The documents' own layout, which keepUnknown would otherwise keep: classes (MsoNormal…), list indents and margins, mso-*
 * styles, lang, ids, dir="ltr" on every line. Only the text styles above stay, for the features to read.
 */
function documentLayout(body: HTMLElement) {
  for (const el of body.querySelectorAll('*')) {
    for (const name of ['class', 'lang', 'id']) el.removeAttribute(name)
    if (el.getAttribute('dir')?.toLowerCase() === 'ltr') el.removeAttribute('dir')
    const style = el.getAttribute('style')
    if (style === null) continue
    const kept = style.split(';').filter((d) => TEXT_STYLE.test(d.split(':')[0].trim().toLowerCase()))
    if (kept.length) el.setAttribute('style', kept.join(';')) // an inert document: never the page
    else el.removeAttribute('style')
  }
}

/**
 * Cleans HTML pasted from office documents before the schema reads it: list paragraphs → real lists;
 * the online editors' bold-looking wrapper and its lists nested directly in lists → normal HTML. Everything else (fonts,
 * sizes, colours, document tags) is dropped by the schema as usual; headings, lists, bold / italic / underline, links
 * and tables are kept. Opt-in.
 */
export const pasteFromDocuments: Feature = {
  name: 'pasteFromDocuments',
  defaultOn: false,
  plugins: () => [
    new Plugin({
      props: {
        transformPastedHTML(html) {
          if (!DOCUMENT.test(html)) return html
          // An inert document: nothing in the pasted HTML runs or loads.
          const body = new DOMParser().parseFromString(html, 'text/html').body
          listParagraphs(body)
          // Online documents wrap the whole paste in <b style="font-weight:normal" id="docs-internal-guid-…">.
          for (const wrapper of body.querySelectorAll('b[id^="docs-internal-guid"]')) wrapper.replaceWith(...wrapper.childNodes)
          // Online documents nest a sub-list directly in a list (<ul><li/><ul>…): move it into the item before it.
          for (const inner of body.querySelectorAll(':is(ul, ol) > :is(ul, ol)')) {
            const item = inner.previousElementSibling
            if (item?.tagName === 'LI') item.append(inner)
          }
          documentLayout(body)
          return body.innerHTML
        },
      },
    }),
  ],
}
