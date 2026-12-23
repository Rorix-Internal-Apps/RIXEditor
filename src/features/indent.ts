import { chainCommands } from 'prosemirror-commands'
import type { Command } from 'prosemirror-state'
import { liftListItem, sinkListItem } from 'prosemirror-schema-list'
import { inList, updateBlockAttr } from '../core/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

export const MAX_INDENT = 8
const STEP_PX = 40

/** Inside a list: nest / un-nest the item. Otherwise: change the indent level of the paragraphs/headings. */
function indentCommands(): { indent: Command; outdent: Command } {
  const more = updateBlockAttr('indent', (n) => Math.min((n as number) + 1, MAX_INDENT))
  const less = updateBlockAttr('indent', (n) => Math.max((n as number) - 1, 0))
  // In a list (any kind), the list commands run; outside one they can't, and the paragraph commands run instead.
  return { indent: chainCommands(inList(sinkListItem), more), outdent: chainCommands(inList(liftListItem), less) }
}

/**
 * Indent / outdent for paragraphs and headings (40px per level, up to 8), Ctrl/Cmd+] and Ctrl/Cmd+[ (as in Google Docs).
 * Saved as `attrs: { indent: 2 }`, written as `style="margin-left: 80px"`. Opt-in.
 * In a list, the buttons and keys nest / un-nest the item instead. Tab is NOT used outside lists, so keyboard
 * users can always Tab out of the editor.
 */
export const indent: Feature = {
  name: 'indent',
  defaultOn: false,
  blockStyles: () => ({
    indent: {
      default: 0,
      validate: (value) => {
        if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > MAX_INDENT) throw new RangeError(`Invalid indent: ${value}`)
      },
      parse: (dom) => {
        const match = /^([\d.]+)px$/.exec(dom.style.marginLeft) // other units are dropped
        return match ? Math.min(Math.round(Number(match[1]) / STEP_PX), MAX_INDENT) : 0
      },
      css: (value) => `margin-left: ${(value as number) * STEP_PX}px`,
    },
  }),
  keys: () => {
    const { indent, outdent } = indentCommands()
    return { 'Mod-]': indent, 'Mod-[': outdent }
  },
  toolbar: () => {
    const { indent, outdent } = indentCommands()
    return {
      outdent: { type: 'button', icon: icons.outdent, title: 'Decrease indent (Ctrl/Cmd+[)', run: outdent },
      indent: { type: 'button', icon: icons.indent, title: 'Increase indent (Ctrl/Cmd+])', run: indent },
    }
  },
}
