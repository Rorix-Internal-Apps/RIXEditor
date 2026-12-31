import type { Feature } from '../registry/feature.js'
import { underline } from '../features/underline.js'
import { strikethrough } from '../features/strikethrough.js'
import { link } from '../features/link.js'
import { autoLink } from '../features/autoLink.js'
import { blockquote } from '../features/blockquote.js'
import { horizontalLine } from '../features/horizontalLine.js'
import { removeFormat } from '../features/removeFormat.js'
import { pasteFromDocuments } from '../features/pasteFromDocuments.js'
import { placeholder } from '../features/placeholder.js'

// Ready-made groups of features for `use` in /core: `use: [standard, image]` (or `[...standard, image]`).
// Turn one off with `features: { table: false }` (its code is still downloaded: list features one by one for the
// smallest bundle). Features that need app data (image, file, mentions, templates, styles) are never in a preset.
// One file per preset, so importing one never pulls in the code of another (bundlers keep a file's top-level data).

/** Simple writing (comments, notes): underline, strikethrough, link, auto-link, quote, line, clear formatting, paste from documents, placeholder. */
export const essentials: readonly Feature<any>[] = /*#__PURE__*/ Object.freeze([
  underline, strikethrough, link, autoLink, blockquote, horizontalLine, removeFormat, pasteFromDocuments, placeholder,
])
