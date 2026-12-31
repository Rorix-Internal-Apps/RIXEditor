import { Slice } from 'prosemirror-model'
import type { Command } from 'prosemirror-state'
import { contentToDoc } from '../content.js'
import type { TemplateOption } from '../config.js'
import * as icons from '../icons.js'
import type { Feature, ToolbarControl } from '../registry/feature.js'

/** More templates than this get a search box in the menu. */
const SEARCH_FROM = 9

const MESSAGE = "templates must be a list like [{ title: 'Meeting notes', description?: '…', icon?: '📝', content: '<h2>…</h2>' }] (content: HTML or saved JSON)"

/**
 * Insert template: a menu of the app's ready-made content (title, optional description and emoji icon). Picking one
 * inserts it at the cursor, replacing the selection, as one Undo step. Each template is cleaned through the schema
 * when the editor is created, like `setContent`: HTML keeps only what the enabled features know; JSON that doesn't
 * fit throws then. `true` (as in `contentToHTML`) = no menu. Opt-in.
 */
export const templates: Feature<TemplateOption[]> = {
  name: 'templates',
  defaultOn: false,
  settings: (value) => {
    if (value === true) return []
    const list = value as TemplateOption[]
    const text = (s: unknown, max: number) => typeof s === 'string' && s.trim().length > 0 && s.length <= max
    const valid =
      Array.isArray(list) &&
      list.length > 0 &&
      list.every(
        (t) =>
          text(t?.title, 200) &&
          (t.description === undefined || text(t.description, 500)) &&
          (t.icon === undefined || text(t.icon, 16)) &&
          (typeof t.content === 'string' || (typeof t.content === 'object' && t.content !== null)),
      )
    if (!valid) throw new RangeError(MESSAGE)
    return list.map(({ title, description, icon, content }) => ({ title: title.trim(), description: description?.trim(), icon, content }))
  },
  toolbar: (schema, list): Record<string, ToolbarControl> => {
    if (!list.length) return {}
    const options = list.map((template) => {
      let doc
      try {
        doc = contentToDoc(template.content, schema)
      } catch (error) {
        throw new RangeError(`Template "${template.title}": ${(error as Error).message}`)
      }
      // Open ends, like a paste: a one-line template joins the line at the cursor; blocks keep their type in an empty line.
      const slice = Slice.maxOpen(doc.content)
      const run: Command = (state, dispatch) => {
        const tr = state.tr.replaceSelection(slice)
        if (!tr.docChanged) return false
        dispatch?.(tr.scrollIntoView())
        return true
      }
      return { label: template.title, description: template.description, symbol: template.icon, run }
    })
    return {
      insertTemplate: {
        type: 'dropdown',
        title: 'Insert template',
        icon: icons.template,
        className: 'editor-dropdown-templates',
        search: list.length >= SEARCH_FROM ? 'Search templates' : undefined,
        options,
      },
    }
  },
}
