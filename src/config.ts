import type { ActiveFeature, Feature } from './features/feature.js'
import { FEATURE_ORDER, inOrder } from './features/order.js'
import type { Content } from './content.js'
import type { HeadingLevel } from './features/heading.js'
import type { ColorOption } from './features/colors.js'
import type { CodeLanguage } from './features/codeBlock.js'
import type { SubmitOptions } from './features/submit.js'
import type { BulletListStyle, NumberedListStyle } from './features/listStyles.js'
import type { NewTabMode } from './features/link.js'
import type { CharacterGroup } from './features/specialCharacters.js'
import type { EmojiGroup } from './features/emoji.js'
import type { TableSettings } from './features/table.js'
import type { MentionsConfig } from './features/mentions.js'
import type { ImageSettings, UploadAdapter } from './features/image.js'
import type { VideoProvider } from './features/video.js'
import type { FileOptions } from './features/file.js'
import type { LinkPreviewData, LinkPreviewPlace } from './features/linkPreview.js'
import type { AIConfig } from './features/ai.js'
import type { ReadStep } from './features/readRules.js'

export type { MentionItem, Mention, MentionTrigger, MentionsConfig } from './features/mentions.js'
export type { FileInfo, FileOptions } from './features/file.js'
export type { HeadingLevel, ColorOption, CodeLanguage, BulletListStyle, NumberedListStyle, NewTabMode, CharacterGroup, EmojiGroup, UploadAdapter, VideoProvider }

/** One entry of the Styles dropdown: its name in the menu and the CSS class it puts on the paragraph or heading. */
export interface StyleOption {
  label: string
  className: string
}

/** One entry of the Insert template menu. `content` is HTML or saved JSON (`getContent()`); it's cleaned through the schema. */
export interface TemplateOption {
  title: string
  /** A short line under the title in the menu. */
  description?: string
  /** A short text icon before the title, e.g. an emoji: '📝'. */
  icon?: string
  content: string | Content
}

/** Settings for `textColor` and `highlight`. */
export interface ColorConfig {
  /** The palette. Default: a built-in set of 15 text colours / 8 highlight colours. */
  colors?: ColorOption[]
  /** Adds 'Custom…' (the browser's colour picker). Default `false`. */
  custom?: boolean
}

/**
 * Which editing features the editor has. Every key is optional.
 * Core features (bold, italic, heading, lists, history) are ON unless set to `false`.
 * Optional features (everything else) are OFF unless set to `true` or given settings.
 * `false` removes the feature completely: its button, its shortcuts, and from the schema
 * (so pasted or loaded content can't contain it either).
 * A feature with settings takes an object instead of `true`, e.g. `heading: { levels: [1, 2] }`.
 */
export interface Features {
  bold?: boolean
  italic?: boolean
  /** `true` = Heading 1–3. `{ levels: [1, 2, 4] }` = only those levels (1–6). Shortcuts: Ctrl/Cmd+Alt+1…6, Ctrl/Cmd+Alt+0 = paragraph. */
  heading?: boolean | { levels: HeadingLevel[] }
  /** Bullet and numbered lists. */
  lists?: boolean
  /** Undo / redo. */
  history?: boolean
  /** Underline (Ctrl/Cmd+U). Opt-in. */
  underline?: boolean
  /** Strikethrough (Ctrl/Cmd+Shift+X). Opt-in. */
  strikethrough?: boolean
  /** Superscript, x² (Ctrl/Cmd+.). Opt-in. */
  superscript?: boolean
  /** Subscript, H₂O (Ctrl/Cmd+,). Opt-in. */
  subscript?: boolean
  /** Inline code (Ctrl/Cmd+E). Opt-in. */
  code?: boolean
  /** "Remove formatting" button (Ctrl/Cmd+\): clears text styles and alignment/line height/indent. Opt-in. */
  removeFormat?: boolean
  /** Font size dropdown. `true` = 12, 14, 16, 18, 24, 32 px. `{ sizes: [14, 20] }` = your own list. Opt-in. */
  fontSize?: boolean | { sizes: number[] }
  /** Font family dropdown. `true` = common web-safe fonts. `{ fonts: ['Inter, sans-serif'] }` = your own list. Opt-in. */
  fontFamily?: boolean | { fonts: string[] }
  /** Text colour palette. `true` = built-in palette. Opt-in. */
  textColor?: boolean | ColorConfig
  /** Highlight (background colour) palette. `true` = built-in palette. Opt-in. */
  highlight?: boolean | ColorConfig
  /** Align left / center / right / justify. Opt-in. */
  alignment?: boolean
  /** Line height dropdown. `true` = 1, 1.15, 1.5, 2. `{ heights: [1.2, 1.8] }` = your own list. Opt-in. */
  lineHeight?: boolean | { heights: number[] }
  /** Indent / outdent paragraphs and headings (Ctrl/Cmd+] / [). In lists they nest items. Opt-in. */
  indent?: boolean
  /** Block quote (Ctrl/Cmd+Shift+9). Opt-in. */
  blockquote?: boolean
  /** Callout box with an icon: Info, Tip, Warning, Error (a dropdown picks or switches the kind). Opt-in. */
  callout?: boolean
  /** Code block with a language dropdown. `true` = common languages. `{ languages: [{ label: 'Go', value: 'go' }] }` = your own list. Opt-in. */
  codeBlock?: boolean | { languages: CodeLanguage[] }
  /**
   * Enter sends: `{ onSubmit: () => send() }` (chat style; Shift+Enter is a new line), or `key: 'Mod-Enter'` for Ctrl/Cmd+Enter.
   * Open lists (mentions, slash menu), code blocks and IME typing keep their Enter. Return `false` from `onSubmit` for a normal Enter. Opt-in.
   */
  submit?: boolean | SubmitOptions
  /** Horizontal line (`<hr>`). Opt-in. */
  horizontalLine?: boolean
  /** To-do checklist with clickable checkboxes (Ctrl/Cmd+Enter ticks). Opt-in. */
  checklist?: boolean
  /**
   * List style pickers (1 / a / i, ● / ○ / ■) next to the list buttons; the numbered one also has "Start at" and
   * "Reverse order". `{ numbered: [...], bullet: [...], startAt: false, reversed: false }` to limit. Needs `lists`. Opt-in.
   */
  listStyles?: boolean | { numbered?: NumberedListStyle[]; bullet?: BulletListStyle[]; startAt?: boolean; reversed?: boolean }
  /**
   * Links (Ctrl/Cmd+K). Allowed: http:, https:, mailto:, tel:, #bookmark. `{ openInNewTab: 'ask' }` (default) shows an
   * "Open in new tab" checkbox (off); 'always' / 'never' hide it. Opt-in.
   */
  link?: boolean | { openInNewTab?: NewTabMode }
  /** Turn typed or pasted web / email addresses into links. Needs `link`. Opt-in. */
  autoLink?: boolean
  /**
   * Link preview cards: pasted and new links get a card (title, description, picture, site, icon).
   * `fetch(url)` asks your server for the page's details (browsers can't read other sites). `place`: 'bottom' (default:
   * together at the end, side by side, like a chat) or 'inline' (under their line). `timeout`: ms to wait (8000). Opt-in.
   */
  linkPreview?: boolean | { fetch: (url: string) => Promise<LinkPreviewData | null>; place?: LinkPreviewPlace; timeout?: number }
  /**
   * AI hook: connect your own AI (any service, any server). `{ endpoint: '/api/ai' }` POSTs an `AIRequest` to your server
   * and reads its answer (streamed or not); or `{ run(request, { signal }) }` for full control. Options: `actions`, `custom`
   * (Ask box), `context`, `format`, `shortcut` ('Mod-j'), `timeout`, `headers`, `credentials`, `beforeSend`, `onResult`,
   * `messages`. No AI code or keys in the package: see docs/AI.md. Opt-in.
   */
  ai?: boolean | AIConfig
  /** Bookmarks: named places that links can point to (#name). Opt-in. */
  bookmark?: boolean
  /** Special characters picker (Ω). `true` = built-in groups. `{ groups: [{ label, characters }] }` = your own. Opt-in. */
  specialCharacters?: boolean | { groups: CharacterGroup[] }
  /** Emoji picker. `true` = about 200 built-in emoji in 6 groups. `{ groups: [{ label, emoji }] }` = your own. Opt-in. */
  emoji?: boolean | { groups: EmojiGroup[] }
  /** Tables: Insert table picker, table tools under the table, Tab between cells, column resizing. `{ resize: false }` = fixed columns. Opt-in. */
  table?: boolean | Partial<TableSettings>
  /** Images: Insert image (address), image toolbar (alt text, caption, left / centre / right, size), drag to resize. `upload` = your upload function (enables Upload from computer, paste and drop). Opt-in. */
  image?: boolean | Partial<ImageSettings>
  /** Layout columns: 2 or 3 side by side (equal, narrow + wide, wide + narrow), any content in each; they stack on narrow screens. Opt-in. */
  columns?: boolean
  /** Video embeds from YouTube and Vimeo (privacy mode). `{ providers: ['youtube'] }` = only these sites. Opt-in. */
  video?: boolean | { providers: VideoProvider[] }
  /**
   * File attachments: Attach file (paperclip), paste and drop through your `upload` function (as for images; pictures
   * still go to images). `accept: ['.pdf', '.docx']` and `maxSize` (MB) are checked first. A card shows icon, name,
   * size and download; a click opens the file in a new tab, or calls `onClick(file)`. `true` = only show files. Opt-in.
   */
  file?: boolean | FileOptions
  /** Grey hint text while the editor is empty: `'Write a comment…'` (`true` = "Start writing…"). Opt-in. */
  placeholder?: boolean | string
  /** A footer with the number of words and characters. Opt-in. */
  wordCount?: boolean
  /** A Fullscreen button: the editor fills the window (Escape exits). Opt-in. */
  fullscreen?: boolean
  /** Print / Save as PDF: a button and Ctrl/Cmd+P in the editor print the document only (the browser's print dialog). Opt-in. */
  print?: boolean
  /** Keyboard shortcuts help: Ctrl/Cmd+/ or its button lists every shortcut of the features that are on. Opt-in. */
  shortcutHelp?: boolean
  /** Find and replace panel (Ctrl/Cmd+F): match case, whole words, replace, replace all. Opt-in. */
  findReplace?: boolean
  /** Format painter: copy the text styles of one place and apply them to the next selection. Opt-in. */
  formatPainter?: boolean
  /** Source button: edit the HTML in a text box; it's cleaned through the schema when you switch back. Opt-in. */
  sourceView?: boolean
  /** Paste from word processors and online documents keeps headings, lists, bold / italic, links and tables. Opt-in. */
  pasteFromDocuments?: boolean
  /**
   * Read rules: turn another editor's markup into ours as HTML is loaded, shown or pasted, so old posts keep their
   * formatting: `[{ match: 'span.big', style: { 'font-size': '22px' } }]`. Opt-in.
   */
  readRules?: boolean | ReadStep[]
  /**
   * Keep HTML no feature understands instead of dropping it (on by default): other editors' classes, styles and
   * attributes, boxes like <section> or <details>, <abbr> and the like, <audio> / <video>. Everything kept is cleaned
   * (fixed lists of tags, attributes and styles) and stays editable. `false`: drop it, keeping only its text.
   */
  keepUnknown?: boolean
  /** A menu bar above the toolbar (Edit, View, Insert, Format) with the commands of the features that are on. Opt-in. */
  menuBar?: boolean
  /** The browser's spell check (red underline, right-click suggestions); code is skipped. `{ lang: 'en-GB' }` = check in this language. Opt-in. */
  spellCheck?: boolean | { lang: string }
  /** A Styles dropdown with your own CSS classes for paragraphs and headings: `[{ label: 'Note box', className: 'note' }]`. You supply the CSS. Opt-in. */
  styles?: boolean | StyleOption[]
  /** An Insert template menu with your ready-made content: `[{ title, description?, icon?, content }]`, inserted at the cursor. A search box appears from 9 templates. Opt-in. */
  templates?: boolean | TemplateOption[]
  /** Shift+Enter inserts a line break (`<br>`) in paragraphs and headings; `<br>` in loaded / pasted HTML is kept. On by default (a core feature); `false` turns it off. */
  lineBreak?: boolean
  /** Markdown while typing: `# ` heading, `- ` bullets, `1. ` numbers, `[ ] ` checklist, `> ` quote, ``` code block, `---` line, `**bold**`, `*italic*`, `` `code` ``, `~~strike~~` (only for features that are on). Backspace right after undoes it. Opt-in. */
  markdownShortcuts?: boolean
  /** Markdown in and out: `editor.getMarkdown()` and `editor.setContent(text, { format: 'markdown' })`. JSON stays the format to save. Opt-in. */
  markdown?: boolean
  /** Smart typing: `--` → —, `...` → …, curly quotes and apostrophes, `->` → →, `<-` → ←, `(c)` ©, `(r)` ®, `(tm)` ™. Never in code; Backspace right after undoes it. Opt-in. */
  smartTyping?: boolean
  /** Slash menu: `/` at the start of a line or after a space opens a list of blocks to insert (headings, lists, quote, code, line, table, image, video, templates), filtered as you type. Opt-in. */
  slashMenu?: boolean
  /**
   * A grip beside each block (on mouse hover, or beside the cursor's block after a tap) to drag it elsewhere with the mouse, a finger or a pen:
   * a faded copy follows the pointer and the other blocks slide apart where it will land. A shortcut moves the cursor's block:
   * Cmd+Shift+↑/↓ on a Mac, Alt+Shift+↑/↓ elsewhere; your own with `{ moveUp: 'Ctrl-Alt-ArrowUp', moveDown: 'Ctrl-Alt-ArrowDown' }`
   * (ProseMirror key names), or `false` for none. Opt-in.
   */
  dragHandle?: boolean | { moveUp?: string | false; moveDown?: string | false }
  /**
   * Mentions. Simplest: a list `[{ id, label }]` (type @, filtered for you). One trigger with options:
   * `{ items | search, trigger?, color?, getColor?, minChars?, maxItems?, onClick? }`. Several: `{ triggers: [{ trigger: '$', items }, { trigger: '%', search }], onClick? }`.
   * Picking a suggestion inserts a chip saved as `{ trigger, id, label }`. List them with `mentionsOf(content)`. Trust `id`, never `label`.
   * `true` = only show mentions (any trigger, no suggestions), e.g. for a read-only page. Opt-in.
   */
  mentions?: boolean | MentionsConfig
}

/** Toolbar button names for `options.toolbar`. '|' draws a separator line. */
export type ToolbarItem =
  | 'ai'
  | 'styles'
  | 'heading'
  | 'fontFamily'
  | 'fontSize'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'superscript'
  | 'subscript'
  | 'code'
  | 'link'
  | 'bookmark'
  | 'textColor'
  | 'highlight'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'alignJustify'
  | 'lineHeight'
  | 'bulletList'
  | 'bulletListStyle'
  | 'numberedList'
  | 'numberedListStyle'
  | 'checklist'
  | 'outdent'
  | 'indent'
  | 'blockquote'
  | 'callout'
  | 'codeBlock'
  | 'horizontalLine'
  | 'insertTable'
  | 'columns'
  | 'insertImage'
  | 'insertVideo'
  | 'insertFile'
  | 'insertTemplate'
  | 'specialCharacters'
  | 'emoji'
  | 'removeFormat'
  | 'undo'
  | 'redo'
  | 'fullscreen'
  | 'print'
  | 'shortcutHelp'
  | 'findReplace'
  | 'formatPainter'
  | 'sourceView'
  | '|'

/**
 * The default toolbar, in order (`'|'` = separator); every toolbar button name is in it. Buttons of features that are
 * off are left out automatically, so a changed copy works with any setup. Read-only: change a copy.
 * - Leave a few out: `toolbar: { remove: ['print'] }` (no copy needed).
 * - Your buttons first, then all the others: `toolbar: ['undo', 'redo', '|', ...defaultToolbar]` (a button listed twice
 *   shows once, at its first place).
 * - Move buttons anywhere else: a copy without them, then put them where you want (next to a button still in the list).
 * - Exactly your buttons: `toolbar: ['bold', 'italic', 'link']`.
 * @example
 * const items = defaultToolbar.filter((name) => name !== 'link')
 * items.splice(items.indexOf('bold'), 0, 'link') // link just before bold
 * createEditor(el, { toolbar: items })
 */
export const DEFAULT_TOOLBAR: readonly ToolbarItem[] = /*#__PURE__*/ Object.freeze<ToolbarItem[]>([
  'ai',
  '|',
  'heading',
  'styles',
  '|',
  'fontFamily',
  'fontSize',
  '|',
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'superscript',
  'subscript',
  'code',
  '|',
  'link',
  'bookmark',
  '|',
  'textColor',
  'highlight',
  '|',
  'alignLeft',
  'alignCenter',
  'alignRight',
  'alignJustify',
  'lineHeight',
  '|',
  'bulletList',
  'bulletListStyle',
  'numberedList',
  'numberedListStyle',
  'checklist',
  'outdent',
  'indent',
  '|',
  'blockquote',
  'callout',
  'codeBlock',
  'insertTable',
  'columns',
  'insertImage',
  'insertVideo',
  'insertFile',
  'horizontalLine',
  'insertTemplate',
  'specialCharacters',
  'emoji',
  '|',
  'removeFormat',
  'formatPainter',
  '|',
  'findReplace',
  '|',
  'undo',
  'redo',
  '|',
  'print',
  'sourceView',
  'fullscreen',
  'shortcutHelp',
])

/**
 * The features that are on, with their settings, in `FEATURE_ORDER`. `available` = the feature code loaded (every feature, or
 * /core's core features + `use`). Throws on an unknown feature name, a feature that isn't loaded, or a bad value.
 */
export function resolveFeatures(features: Features = {}, available: Feature<any>[]): ActiveFeature[] {
  const values = features as Record<string, unknown>
  for (const name of Object.keys(values)) {
    if (available.some((feature) => feature.name === name)) continue
    if (FEATURE_ORDER.includes(name)) {
      throw new RangeError(`"${name}" is not loaded: import { ${name} } from '@rorix/rixeditor/features' and add it to use`)
    }
    throw new RangeError(`Unknown feature "${name}"`)
  }
  return inOrder(available).flatMap((feature) => {
    const value = values[feature.name] ?? feature.defaultOn
    if (value === false) return []
    return [{ feature, settings: feature.settings ? feature.settings(value) : true }]
  })
}

/** Every loaded feature on, to read any saved content: each with its `readAll` settings unless `features` sets it. */
export const allFeaturesOn = (available: Feature<any>[], features?: Features): ActiveFeature[] =>
  resolveFeatures({ ...Object.fromEntries(available.map((f) => [f.name, true])), ...features }, available).map((on) =>
    on.feature.readAll !== undefined && features?.[on.feature.name as keyof Features] === undefined ? { ...on, settings: on.feature.readAll } : on,
  )
