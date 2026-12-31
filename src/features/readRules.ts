import type { Feature } from '../registry/feature.js'

/**
 * One read rule: for every element that `match`es (a CSS selector) in HTML being loaded, shown or pasted, change it
 * into markup the editor reads (its features then check the values as always). Steps run in this order.
 */
export interface ReadRule {
  /** A CSS selector, e.g. 'span.big' or 'p.align-center'. */
  match: string
  /** CSS to add, by property name: `{ 'font-size': '22px' }`. */
  style?: Record<string, string>
  /** Attributes to set (a function gets the element); null removes one: `{ 'data-id': (el) => el.getAttribute('data-user-id') }`. */
  attrs?: Record<string, string | null | ((el: Element) => string | null)>
  /** Another tag for it (its attributes and content kept): `'span'`. */
  tag?: string
  /** Keep its content but not the element itself. */
  unwrap?: boolean
  /** Remove it with its content. */
  remove?: boolean
}
/** A rule, or a function that changes the HTML itself (for what rules can't say, e.g. regrouping list items). */
export type ReadStep = ReadRule | ((root: ParentNode) => void)

const TAG = /^[a-z][a-z0-9-]*$/
const RULE_KEYS = new Set(['match', 'style', 'attrs', 'tag', 'unwrap', 'remove'])
const MESSAGE = 'readRules must be a list of rules { match, style?, attrs?, tag?, unwrap?, remove? } or functions (root) => void'

function check(step: unknown): ReadStep {
  if (typeof step === 'function') return step as ReadStep
  const rule = step as ReadRule
  const ok =
    !!rule && typeof rule === 'object' && typeof rule.match === 'string' && !!rule.match &&
    Object.keys(rule).every((k) => RULE_KEYS.has(k)) &&
    (rule.style === undefined || (typeof rule.style === 'object' && Object.values(rule.style).every((v) => typeof v === 'string'))) &&
    (rule.attrs === undefined || (typeof rule.attrs === 'object' && Object.values(rule.attrs).every((v) => v === null || typeof v === 'string' || typeof v === 'function'))) &&
    (rule.tag === undefined || (typeof rule.tag === 'string' && TAG.test(rule.tag)))
  if (!ok) throw new RangeError(`${MESSAGE}; got ${JSON.stringify(step)}`)
  if (typeof document !== 'undefined') document.createDocumentFragment().querySelector(rule.match) // a bad selector throws now, not on load
  return rule
}

/** Runs the steps on HTML in an inert document (never the page), before the schema reads it. */
function apply(steps: ReadStep[], root: ParentNode) {
  for (const step of steps) {
    if (typeof step === 'function') {
      step(root)
      continue
    }
    for (let el of root.querySelectorAll(step.match)) {
      if (step.remove) {
        el.remove()
        continue
      }
      if (step.style) {
        const box = (el as HTMLElement).style
        box.cssText = el.getAttribute('style') ?? '' // from the attribute: under a strict CSP parsed styles are empty
        for (const [name, value] of Object.entries(step.style)) box.setProperty(name, value)
      }
      for (const [name, value] of Object.entries(step.attrs ?? {})) {
        const v = typeof value === 'function' ? value(el) : value
        if (v === null) el.removeAttribute(name)
        else el.setAttribute(name, v)
      }
      if (step.tag && el.localName !== step.tag) {
        const renamed = el.ownerDocument.createElement(step.tag)
        for (const a of el.attributes) renamed.setAttribute(a.name, a.value)
        renamed.append(...el.childNodes)
        el.replaceWith(renamed)
        el = renamed
      }
      if (step.unwrap) el.replaceWith(...el.childNodes)
    }
  }
}

/**
 * Read rules: change HTML from another editor (or an old version of your app) into ours as it is loaded, shown or
 * pasted, so old posts keep their formatting: `readRules: [{ match: '.big', style: { 'font-size': '22px' } }]`.
 * Opt-in; `true` = no rules.
 */
export const readRules: Feature<ReadStep[]> = {
  name: 'readRules',
  defaultOn: false,
  settings: (value) => {
    if (value === true) return []
    if (!Array.isArray(value)) throw new RangeError(MESSAGE)
    return value.map(check)
  },
  readHTML: (steps) => (root) => apply(steps, root),
}
