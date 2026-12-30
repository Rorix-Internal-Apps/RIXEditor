/**
 * The order features are applied in, by name: the same whatever order an app lists them in (`use` in /core).
 * Kept as names only, so /core can sort without loading every feature.
 * Order matters: marks are nested in this order in HTML, first = outermost. Font, size and colour must wrap
 * <u>/<s>: browsers draw those lines with the font, size and colour of the <u>/<s> element itself.
 * Link comes before text colour, so a coloured link keeps its colour (the <a> has its own CSS colour).
 * A key several features bind (Enter, Tab, Escape…) is tried in this order until one acts.
 */
export const FEATURE_ORDER = [
  'limit', // first: its paste (cut to fit) before the other features' paste handling
  'readRules', // its readHTML first: other features' readHTML (colours) then see the HTML its rules made
  'keepUnknown', // its inline mark first, so a kept <span class> wraps the formatting inside it, as in the HTML it came from
  'fontFamily',
  'fontSize',
  'link',
  'autoLink',
  'linkPreview',
  'textColor',
  'highlight',
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'superscript',
  'subscript',
  'code',
  'removeFormat',
  'heading',
  'markdownShortcuts', // before image, code block and lists: Enter after ``` makes a code block; Backspace undoes a shortcut
  'smartTyping',
  'markdown', // no keys: getMarkdown() / setContent(text, { format: 'markdown' })
  'slashMenu', // its keys (↑ ↓ Enter Escape while open) come before every keymap: plugins run first
  'mentions', // the same while its list is open
  'ai', // Escape closes its panel
  'image', // before code block and lists: Enter in a caption leaves it
  'codeBlock', // before lists: Enter in a code block inside a list item adds a line
  'submit', // after code block (Enter adds a line there), before lists (Enter sends from a list item too)
  'lists',
  'listStyles',
  'checklist',
  'table', // after lists: Tab in a list inside a cell nests the item first
  'columns',
  'blockquote',
  'callout',
  'horizontalLine',
  'lineBreak',
  'video',
  'file', // after image: pasted / dropped pictures go to image first, other files here
  'bookmark',
  'specialCharacters',
  'emoji',
  'alignment',
  'lineHeight',
  'indent',
  'history',
  'placeholder',
  'wordCount',
  'findReplace', // Escape: closes the panel (before fullscreen)
  'formatPainter', // Escape: cancels the painter (before fullscreen)
  'print',
  'sourceView',
  'pasteFromDocuments',
  'menuBar',
  'spellCheck',
  'styles',
  'templates',
  'dragHandle',
  'shortcutHelp',
  'fullscreen', // last: Escape closes popups first
]

/** Sorts features into `FEATURE_ORDER`. */
export const inOrder = <T extends { name: string }>(features: T[]): T[] =>
  [...features].sort((a, b) => FEATURE_ORDER.indexOf(a.name) - FEATURE_ORDER.indexOf(b.name))
