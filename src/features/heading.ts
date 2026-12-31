import { chainCommands } from 'prosemirror-commands'
import type { NodeSpec, NodeType } from 'prosemirror-model'
import type { Command, EditorState } from 'prosemirror-state'
import { andThen, isBlock, liftFromList, setTextBlock } from '../engine/helpers.js'
import type { Feature, ToolbarControl } from '../registry/feature.js'

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

const ALL_LEVELS = [1, 2, 3, 4, 5, 6]

/** Set a heading. Inside a list item, take the line out of the list first (headings can't be list items). */
function setHeading(heading: NodeType, level: number): Command {
  const set = setTextBlock(heading, { level })
  return chainCommands(set, andThen(liftFromList, set))
}

/**
 * Headings and the "Paragraph / Heading" dropdown. On by default.
 * Settings: `true` = H1–H3, `{ levels: [1, 2, 4] }` = only those (1–6; an empty list = no headings).
 * Shortcuts: Ctrl/Cmd+Alt+1…6 = heading level, Ctrl/Cmd+Alt+0 = paragraph.
 */
export const heading: Feature<HeadingLevel[]> = {
  name: 'heading',
  defaultOn: true,
  settings: (value) => {
    const levels = value === true ? [1, 2, 3] : (value as { levels?: unknown })?.levels
    if (!Array.isArray(levels)) throw new RangeError('heading must be true, false or { levels: [1, 2, 3] } (levels 1–6)')
    for (const level of levels) {
      if (!ALL_LEVELS.includes(level)) throw new RangeError(`Invalid heading level in config: ${level} (use 1–6, e.g. { levels: [1, 2, 3] })`)
    }
    return [...new Set(levels as HeadingLevel[])].sort()
  },
  readAll: ALL_LEVELS as HeadingLevel[],
  nodes: (levels): Record<string, NodeSpec> =>
    levels.length
      ? {
          heading: {
            group: 'block',
            content: 'inline*',
            defining: true, // pasting over a whole heading keeps it a heading
            textStyles: true, // gets block styles (alignment, line height, indent) when those features are on
            attrs: {
              level: {
                default: levels[0],
                validate: (level: unknown) => {
                  if (!levels.includes(level as HeadingLevel)) throw new RangeError(`Invalid heading level: ${level}`)
                },
              },
            },
            parseDOM: levels.map((level) => ({ tag: `h${level}`, attrs: { level } })),
            toDOM: (node) => [`h${node.attrs.level}`, 0],
          },
        }
      : {},
  // Ctrl+Alt is also AltGr on many keyboards: ProseMirror only matches these when the key typed is the digit itself.
  keys: (schema, levels) => {
    const { paragraph, heading } = schema.nodes
    if (!heading) return {}
    return Object.fromEntries([['Mod-Alt-0', setTextBlock(paragraph)], ...levels.map((level) => [`Mod-Alt-${level}`, setHeading(heading, level)])])
  },
  toolbar: (schema, levels): Record<string, ToolbarControl> => {
    const { paragraph, heading } = schema.nodes
    if (!heading) return {}
    return {
      heading: {
        type: 'dropdown',
        title: 'Heading',
        className: 'editor-dropdown-heading',
        options: [
          { label: 'Paragraph', className: 'editor-option-p', run: setTextBlock(paragraph), active: (s) => isBlock(s, paragraph) },
          ...levels.map((level) => ({
            label: `Heading ${level}`,
            className: `editor-option-h${level}`,
            run: setHeading(heading, level),
            active: (s: EditorState) => isBlock(s, heading, level),
          })),
        ],
      },
    }
  },
}
