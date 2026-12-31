import type { EditorState } from 'prosemirror-state'
import { blockAttr, setBlockAttr } from '../engine/helpers.js'
import type { StyleOption } from '../config.js'
import type { Feature, ToolbarControl } from '../registry/feature.js'

const CLASS_NAME = /^[a-z_][\w-]*$/i

/**
 * Styles: a dropdown of the app's own CSS classes for paragraphs and headings (e.g. 'Note box' → class "note").
 * One style per block; "Normal" removes it. Only classes in the list are kept (HTML: others dropped, JSON: rejected).
 * The app supplies the CSS; an option shows its look in the menu when the CSS selector is just `.note`. Opt-in.
 * `true` = no menu, but any safe class name is kept: used by `contentToHTML` (all features on) so any saved style reads.
 */
export const styles: Feature<StyleOption[]> = {
  name: 'styles',
  defaultOn: false,
  settings: (value) => {
    if (value === true) return []
    const list = value as StyleOption[]
    const valid =
      Array.isArray(list) &&
      list.length > 0 &&
      list.every((s) => typeof s?.label === 'string' && s.label.trim() && typeof s.className === 'string' && CLASS_NAME.test(s.className) && !s.className.startsWith('editor-')) &&
      new Set(list.map((s) => s.className)).size === list.length
    if (!valid) throw new RangeError("styles must be a list like [{ label: 'Note box', className: 'note' }] (class names: letters, digits, - and _; not starting with editor-; no repeats)")
    return list.map(({ label, className }) => ({ label: label.trim(), className }))
  },
  blockStyles: (list) => {
    const classes = list.map((s) => s.className)
    const allowed = (name: string) => (classes.length ? classes.includes(name) : CLASS_NAME.test(name) && !name.startsWith('editor-'))
    return {
      className: {
        default: null,
        validate: (value) => {
          if (value !== null && !(typeof value === 'string' && allowed(value))) throw new RangeError(`Invalid style: ${value}`)
        },
        parse: (dom) => [...dom.classList].find(allowed) ?? null,
        attrs: (value) => ({ class: value as string }),
      },
    }
  },
  toolbar: (_schema, list): Record<string, ToolbarControl> => {
    if (!list.length) return {}
    const current = (state: EditorState) => blockAttr(state, 'className')
    return {
      styles: {
        type: 'dropdown',
        title: 'Styles',
        className: 'editor-dropdown-styles',
        unset: 'Style', // "Style" until one is picked (then its label)
        options: [
          { label: 'Normal', run: setBlockAttr('className', null), active: (s) => current(s) === null },
          ...list.map(({ label, className }) => ({
            label,
            previewClass: className, // the label is drawn with the style's own class: a preview of its look
            run: setBlockAttr('className', className),
            active: (s: EditorState) => current(s) === className,
          })),
        ],
      },
    }
  },
}
