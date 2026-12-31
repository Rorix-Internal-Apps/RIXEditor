import type { Feature } from './feature.js'
import { underline } from '../features/underline.js'
import { strikethrough } from '../features/strikethrough.js'
import { superscript } from '../features/superscript.js'
import { subscript } from '../features/subscript.js'
import { code } from '../features/code.js'
import { fontFamily } from '../features/fontFamily.js'
import { fontSize } from '../features/fontSize.js'
import { textColor, highlight } from '../features/colors.js'
import { removeFormat } from '../features/removeFormat.js'
import { blockquote } from '../features/blockquote.js'
import { callout } from '../features/callout.js'
import { codeBlock } from '../features/codeBlock.js'
import { submit } from '../features/submit.js'
import { horizontalLine } from '../features/horizontalLine.js'
import { markdownShortcuts } from '../features/markdownShortcuts.js'
import { smartTyping } from '../features/smartTyping.js'
import { markdown } from '../features/markdown.js'
import { slashMenu } from '../features/slashMenu.js'
import { mentions } from '../features/mentions.js'
import { ai } from '../features/ai.js'
import { dragHandle } from '../features/dragHandle.js'
import { checklist } from '../features/checklist.js'
import { listStyles } from '../features/listStyles.js'
import { table } from '../features/table.js'
import { columns } from '../features/columns.js'
import { image } from '../features/image.js'
import { video } from '../features/video.js'
import { file } from '../features/file.js'
import { link } from '../features/link.js'
import { autoLink } from '../features/autoLink.js'
import { linkPreview } from '../features/linkPreview.js'
import { bookmark } from '../features/bookmark.js'
import { specialCharacters } from '../features/specialCharacters.js'
import { emoji } from '../features/emoji.js'
import { alignment } from '../features/alignment.js'
import { lineHeight } from '../features/lineHeight.js'
import { indent } from '../features/indent.js'
import { placeholder } from '../features/placeholder.js'
import { wordCount } from '../features/wordCount.js'
import { limit } from '../features/limit.js'
import { readRules } from '../features/readRules.js'
import { fullscreen } from '../features/fullscreen.js'
import { print } from '../features/print.js'
import { shortcutHelp } from '../features/shortcutHelp.js'
import { menuBar } from '../features/menuBar.js'
import { spellCheck } from '../features/spellCheck.js'
import { styles } from '../features/styles.js'
import { templates } from '../features/templates.js'
import { findReplace } from '../features/findReplace.js'
import { formatPainter } from '../features/formatPainter.js'
import { sourceView } from '../features/sourceView.js'
import { pasteFromDocuments } from '../features/pasteFromDocuments.js'
import { coreFeatures } from './coreFeatures.js'
import { inOrder } from './featureOrder.js'

/**
 * Every feature the editor knows, in `FEATURE_ORDER` (./featureOrder.ts). To add one: create its file, add it here, to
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
