import { blockAttr, setBlockAttr } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature, ToolbarControl } from '../registry/feature.js'

const ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const
type Align = (typeof ALIGNMENTS)[number]

const names: Record<Align, { item: string; title: string; icon: string }> = {
  left: { item: 'alignLeft', title: 'Align left', icon: icons.alignLeft },
  center: { item: 'alignCenter', title: 'Align center', icon: icons.alignCenter },
  right: { item: 'alignRight', title: 'Align right', icon: icons.alignRight },
  justify: { item: 'alignJustify', title: 'Justify', icon: icons.alignJustify },
}

/**
 * Text alignment of paragraphs and headings: left (the default, saved as nothing), center, right, justify.
 * Saved as `attrs: { align: 'center' }`, written as `style="text-align: center"`. Opt-in.
 * No keyboard shortcuts: the common ones (Ctrl+Shift+R / J) are the browser's reload and DevTools keys.
 */
export const alignment: Feature = {
  name: 'alignment',
  defaultOn: false,
  blockStyles: () => ({
    align: {
      default: null, // left
      validate: (value) => {
        if (value !== null && !ALIGNMENTS.includes(value as Align)) throw new RangeError(`Invalid alignment: ${value}`)
      },
      parse: (dom) => {
        const value = dom.style.textAlign
        return value === 'center' || value === 'right' || value === 'justify' ? value : null
      },
      css: (value) => `text-align: ${value}`,
    },
  }),
  toolbar: () => {
    const controls: Record<string, ToolbarControl> = {}
    for (const align of ALIGNMENTS) {
      const value = align === 'left' ? null : align
      controls[names[align].item] = {
        type: 'button',
        icon: names[align].icon,
        title: names[align].title,
        run: setBlockAttr('align', value),
        active: (state) => blockAttr(state, 'align') === value,
      }
    }
    return controls
  },
}
