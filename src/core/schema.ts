import { Schema, type MarkSpec, type NodeSpec, type DOMOutputSpec, type TagParseRule } from 'prosemirror-model'
import type { ActiveFeature, BlockStyle } from '../features/feature.js'

/**
 * Builds the document rules: the base (doc, paragraph, text) plus what each enabled feature adds.
 * A feature that is off is not in the schema, so it can't come in through typing, pasting, HTML or JSON.
 */
export function createSchema(active: ActiveFeature[]): Schema {
  const nodes: Record<string, NodeSpec> = {
    doc: { content: 'block+' }, // at least one block, so a document is never completely empty
    // First block type = the default one (new lines, empty documents). `textStyles`: gets block styles (alignment…).
    paragraph: { group: 'block', content: 'inline*', textStyles: true, parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
  }
  const marks: Record<string, MarkSpec> = {}
  const styles: Record<string, BlockStyle> = {}
  for (const { feature, settings } of active) {
    Object.assign(nodes, feature.nodes?.(settings))
    Object.assign(marks, feature.marks?.(settings))
    Object.assign(styles, feature.blockStyles?.(settings))
  }
  nodes.text = { group: 'inline' } // last: never the default block; 'inline' = text and inline nodes (bookmarks)
  // Group 'top': blocks allowed only at the top level, not inside other blocks (e.g. columns: never inside columns,
  // tables, lists or quotes, whose content is 'block').
  if (Object.values(nodes).some((spec) => spec.group?.split(' ').includes('top'))) nodes.doc = { ...nodes.doc, content: '(block | top)+' }
  for (const name in nodes) {
    const own = Object.entries(styles).filter(([, style]) => (style.nodes ? style.nodes.includes(name) : nodes[name].textStyles))
    if (own.length) nodes[name] = addBlockStyles(nodes[name], Object.fromEntries(own))
  }
  let built: Schema | undefined
  for (const { feature, settings } of active) {
    const change = feature.everySpec?.(settings, () => built!)
    if (change?.node) for (const name in nodes) nodes[name] = change.node(name, nodes[name])
    if (change?.mark) for (const name in marks) marks[name] = change.mark(name, marks[name])
  }
  const schema = (built = new Schema({ nodes, marks }))
  schema.cached.readHTML = active.flatMap(({ feature, settings }) => (feature.readHTML ? [feature.readHTML(settings)] : [])) // run by readStyles
  return schema
}

/**
 * Adds block styles (e.g. `align`) to a block type: as attributes (checked by `validate`),
 * read from HTML (`parse`) and written as one inline `style` attribute (`css`).
 * The names are kept in `spec.styleAttrs`, so "remove formatting" can reset them.
 */
function addBlockStyles(spec: NodeSpec, styles: Record<string, BlockStyle>): NodeSpec {
  const names = Object.keys(styles)
  const attrs = { ...spec.attrs }
  for (const name of names) attrs[name] = { default: styles[name].default, validate: styles[name].validate }
  return {
    ...spec,
    attrs,
    styleAttrs: names,
    parseDOM: spec.parseDOM?.map((rule) => {
      const { getAttrs, attrs: fixed } = rule as TagParseRule
      return {
        ...rule,
        getAttrs: (dom: HTMLElement) => {
          const base = getAttrs ? getAttrs(dom) : fixed
          if (base === false) return false
          const result: Record<string, unknown> = { ...base }
          for (const name of names) result[name] = styles[name].parse(dom)
          return result
        },
      }
    }),
    toDOM: (node) => {
      const [tag, ...rest] = spec.toDOM!(node) as [string, ...unknown[]]
      const changed = names.filter((name) => node.attrs[name] !== styles[name].default)
      const css = changed.flatMap((name) => styles[name].css?.(node.attrs[name]) ?? []).join('; ')
      const added: Record<string, string> = Object.assign({}, ...changed.map((name) => styles[name].attrs?.(node.attrs[name])), css && { style: css })
      if (!Object.keys(added).length) return [tag, ...rest] as DOMOutputSpec
      const first = rest[0]
      const hasAttrs = first !== null && typeof first === 'object' && !Array.isArray(first)
      // A class or style the block already has (a kept box's own) stays, with the block styles' added to it.
      const own = (hasAttrs ? first : {}) as Record<string, string | undefined>
      if (own.style && added.style) added.style = `${own.style}; ${added.style}`
      if (own.class && added.class) added.class = [...new Set(`${added.class} ${own.class}`.split(" "))].join(" ") // the block style's class first
      return (hasAttrs ? [tag, { ...first, ...added }, ...rest.slice(1)] : [tag, added, ...rest]) as DOMOutputSpec
    },
  }
}
