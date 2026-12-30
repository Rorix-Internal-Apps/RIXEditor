import type { Feature } from './feature.js'
import { underline } from './underline.js'
import { strikethrough } from './strikethrough.js'
import { superscript } from './superscript.js'
import { subscript } from './subscript.js'
import { code } from './code.js'
import { fontFamily } from './fontFamily.js'
import { fontSize } from './fontSize.js'
import { textColor, highlight } from './colors.js'
import { removeFormat } from './removeFormat.js'
import { blockquote } from './blockquote.js'
import { callout } from './callout.js'
import { codeBlock } from './codeBlock.js'
import { submit } from './submit.js'
import { horizontalLine } from './horizontalLine.js'
import { markdownShortcuts } from './markdownShortcuts.js'
import { smartTyping } from './smartTyping.js'
import { markdown } from './markdown.js'
import { slashMenu } from './slashMenu.js'
import { mentions } from './mentions.js'
import { ai } from './ai.js'
import { dragHandle } from './dragHandle.js'
import { checklist } from './checklist.js'
import { listStyles } from './listStyles.js'
import { table } from './table.js'
import { columns } from './columns.js'
import { image } from './image.js'
import { video } from './video.js'
import { file } from './file.js'
import { link } from './link.js'
import { autoLink } from './autoLink.js'
import { linkPreview } from './linkPreview.js'
import { bookmark } from './bookmark.js'
import { specialCharacters } from './specialCharacters.js'
import { emoji } from './emoji.js'
import { alignment } from './alignment.js'
import { lineHeight } from './lineHeight.js'
import { indent } from './indent.js'
import { placeholder } from './placeholder.js'
import { wordCount } from './wordCount.js'
import { limit } from './limit.js'
import { readRules } from './readRules.js'
import { fullscreen } from './fullscreen.js'
import { print } from './print.js'
import { shortcutHelp } from './shortcutHelp.js'
import { menuBar } from './menuBar.js'
import { spellCheck } from './spellCheck.js'
import { styles } from './styles.js'
import { templates } from './templates.js'
import { findReplace } from './findReplace.js'
import { formatPainter } from './formatPainter.js'
import { sourceView } from './sourceView.js'
import { pasteFromDocuments } from './pasteFromDocuments.js'
import { coreFeatures } from './coreFeatures.js'
import { inOrder } from './order.js'

/**
 * Every feature the editor knows, in `FEATURE_ORDER` (./order.ts). To add one: create its file, add it here, to
 * `FEATURE_ORDER` and to features-entry.ts (opt-in), add its config key to `Features` and its button names to `ToolbarItem` (config.ts).
 */
export const featureList: Feature<any>[] = inOrder([
  ...coreFeatures,
  fontFamily,
  fontSize,
  link,
  autoLink,
  linkPreview,
  textColor,
  highlight,
  underline,
  strikethrough,
  superscript,
  subscript,
  code,
  removeFormat,
  markdownShortcuts,
  smartTyping,
  markdown,
  slashMenu,
  mentions,
  ai,
  image,
  codeBlock,
  submit,
  listStyles,
  checklist,
  table,
  columns,
  blockquote,
  callout,
  horizontalLine,
  video,
  file,
  bookmark,
  specialCharacters,
  emoji,
  alignment,
  lineHeight,
  indent,
  placeholder,
  wordCount,
  limit,
  readRules,
  findReplace,
  formatPainter,
  sourceView,
  pasteFromDocuments,
  menuBar,
  spellCheck,
  styles,
  templates,
  dragHandle,
  fullscreen,
  print,
  shortcutHelp,
])
