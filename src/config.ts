import type { ActiveFeature, Feature } from './registry/feature.js'
import { FEATURE_ORDER, inOrder } from './registry/featureOrder.js'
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
  /** The name in the Styles menu, e.g. 'Note box'. */
  label: string
  /** The CSS class put on the paragraph or heading, e.g. 'note'. You write its CSS. */
  className: string
}

/** One entry of the Insert template menu. `content` is HTML or saved JSON (`getContent()`); it's cleaned through the schema. */
export interface TemplateOption {
  /** The name in the menu, e.g. 'Meeting notes'. */
  title: string
  /** A short line under the title in the menu. */
  description?: string
  /** A short text icon before the title, e.g. an emoji: '📝'. */
  icon?: string
  /** What is inserted: HTML, e.g. '<h2>Agenda</h2><p></p>', or saved JSON from `getContent()`. */
  content: string | Content
}

/** Settings for `textColor` and `highlight`, e.g. `{ colors: [{ label: 'Brand', color: '#0057b8' }], custom: true }`. */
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
  /** Bold (Ctrl/Cmd+B). On by default; `false` turns it off. */
  bold?: boolean
  /** Italic (Ctrl/Cmd+I). On by default; `false` turns it off. */
  italic?: boolean
  /**
   * Headings: `true` (default) = Heading 1–3, or `{ levels }` to choose. Shortcuts: Ctrl/Cmd+Alt+1…6, Ctrl/Cmd+Alt+0 = paragraph.
   * @example heading: { levels: [1, 2] }
   */
  heading?: boolean | {
    /** The headings to offer, 1–6. Default `[1, 2, 3]`. */
    levels: HeadingLevel[]
  }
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
  /**
   * Font size dropdown: `true` = 12, 14, 16, 18, 24, 32 px, or `{ sizes }` for your own list. Opt-in.
   * @example fontSize: { sizes: [12, 16, 20] }
   */
  fontSize?: boolean | {
    /** The sizes to offer, in whole px. */
    sizes: number[]
  }
  /**
   * Font family dropdown: `true` = common web-safe fonts, or `{ fonts }` for your own list. Opt-in.
   * @example fontFamily: { fonts: ['Inter, sans-serif', 'Georgia, serif'] }
   */
  fontFamily?: boolean | {
    /** The fonts to offer, each a CSS font-family value: a font name, then a fallback. */
    fonts: string[]
  }
  /**
   * Text colour palette: `true` = built-in palette, or `{ colors, custom }`. Opt-in.
   * @example textColor: { colors: [{ label: 'Brand', color: '#0057b8' }], custom: true }
   */
  textColor?: boolean | ColorConfig
  /**
   * Highlight (background colour) palette: `true` = built-in palette, or `{ colors, custom }`. Opt-in.
   * @example highlight: { colors: [{ label: 'Yellow', color: '#fff3a3' }] }
   */
  highlight?: boolean | ColorConfig
  /** Align left / center / right / justify. Opt-in. */
  alignment?: boolean
  /**
   * Line height dropdown: `true` = 1, 1.15, 1.5, 2, or `{ heights }` for your own list. Opt-in.
   * @example lineHeight: { heights: [1, 1.5, 2] }
   */
  lineHeight?: boolean | {
    /** The line heights to offer, as numbers: 1.5 = one and a half lines. */
    heights: number[]
  }
  /** Indent / outdent paragraphs and headings (Ctrl/Cmd+] / [). In lists they nest items. Opt-in. */
  indent?: boolean
  /** Block quote (Ctrl/Cmd+Shift+9). Opt-in. */
  blockquote?: boolean
  /** Callout box with an icon: Info, Tip, Warning, Error (a dropdown picks or switches the kind). Opt-in. */
  callout?: boolean
  /**
   * Code block with a language dropdown: `true` = common languages, or `{ languages }` for your own list. Opt-in.
   * @example codeBlock: { languages: [{ label: 'Go', value: 'go' }, { label: 'SQL', value: 'sql' }] }
   */
  codeBlock?: boolean | {
    /** The languages to offer: `label` in the menu, `value` saved with the code (letters, digits, _ + -). */
    languages: CodeLanguage[]
  }
  /**
   * Enter sends: `{ onSubmit: () => send() }` (chat style; Shift+Enter is a new line), or `key: 'Mod-Enter'` for Ctrl/Cmd+Enter.
   * Open lists (mentions, slash menu), code blocks and IME typing keep their Enter. Return `false` from `onSubmit` for a normal Enter. Opt-in.
   * @example submit: { onSubmit: () => send() }
   */
  submit?: boolean | SubmitOptions
  /** Horizontal line (`<hr>`). Opt-in. */
  horizontalLine?: boolean
  /** To-do checklist with clickable checkboxes (Ctrl/Cmd+Enter ticks). Opt-in. */
  checklist?: boolean
  /**
   * List style pickers (1 / a / i, ● / ○ / ■) next to the list buttons; the numbered one also has "Start at" and
   * "Reverse order". `true` = all of them, or an object to limit. Needs `lists`. Opt-in.
   * @example listStyles: { numbered: ['decimal', 'lower-alpha'], bullet: ['disc', 'square'], startAt: false }
   */
  listStyles?: boolean | {
    /** The numbered styles to offer. Default: all ('decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman'). */
    numbered?: NumberedListStyle[]
    /** The bullet styles to offer. Default: all ('disc', 'circle', 'square'). */
    bullet?: BulletListStyle[]
    /** The "Start at" number box in the numbered menu. Default `true`. */
    startAt?: boolean
    /** "Reverse order" in the numbered menu. Default `true`. */
    reversed?: boolean
  }
  /**
   * Links (Ctrl/Cmd+K). Allowed: http:, https:, mailto:, tel:, #bookmark. `{ openInNewTab: 'ask' }` (default) shows an
   * "Open in new tab" checkbox (off); 'always' / 'never' hide it. Opt-in.
   * @example link: { openInNewTab: 'always' }
   */
  link?: boolean | {
    /** 'ask' (default): an "Open in new tab" checkbox, off. 'always' / 'never': no checkbox, always / never a new tab. */
    openInNewTab?: NewTabMode
  }
  /** Turn typed or pasted web / email addresses into links. Needs `link`. Opt-in. */
  autoLink?: boolean
  /**
   * Link preview cards: pasted and new links get a card (title, description, picture, site, icon).
   * `fetch(url)` asks your server for the page's details (browsers can't read other sites). `place`: 'bottom' (default:
   * together at the end, side by side, like a chat) or 'inline' (under their line). `timeout`: ms to wait (8000). Opt-in.
   * @example linkPreview: { fetch: (url) => fetch('/api/preview?url=' + encodeURIComponent(url)).then((r) => r.json()) }
   */
  linkPreview?: boolean | {
    /** Asks your server for a page's details: `{ title, description?, image?, siteName?, icon? }`, or `null` for no card. */
    fetch: (url: string) => Promise<LinkPreviewData | null>
    /** 'bottom' (default): the cards together after the text. 'inline': each card under its line. */
    place?: LinkPreviewPlace
    /** How long to wait for `fetch`, in ms (up to 60000). Default 8000. */
    timeout?: number
  }
  /**
   * AI hook: connect your own AI (any service, any server). `{ endpoint: '/api/ai' }` POSTs an `AIRequest` to your server
   * and reads its answer (streamed or not); or `{ run(request, { signal }) }` for full control. Options: `actions`, `custom`
   * (Ask box), `context`, `format`, `shortcut` ('Mod-j'), `timeout`, `headers`, `credentials`, `beforeSend`, `onResult`,
   * `messages`. No AI code or keys in the package: see docs/AI.md. Opt-in.
   * @example ai: { endpoint: '/api/ai' }
   */
  ai?: boolean | AIConfig
  /** Bookmarks: named places that links can point to (#name). Opt-in. */
  bookmark?: boolean
  /**
   * Special characters picker (Ω): `true` = built-in groups, or `{ groups }` for your own. Opt-in.
   * @example specialCharacters: { groups: [{ label: 'Currency', characters: ['€', '£', { char: '¥', name: 'Yen' }] }] }
   */
  specialCharacters?: boolean | {
    /** The groups to offer, each `{ label, characters }`. */
    groups: CharacterGroup[]
  }
  /**
   * Emoji picker: `true` = about 200 built-in emoji in 6 groups, or `{ groups }` for your own. Opt-in.
   * @example emoji: { groups: [{ label: 'Team', emoji: ['👍', '🎉', '✅'] }] }
   */
  emoji?: boolean | {
    /** The groups to offer, each `{ label, emoji }`. */
    groups: EmojiGroup[]
  }
  /**
   * Tables: Insert table picker, table tools under the table, Tab between cells, column resizing. Opt-in.
   * @example table: { resize: false }
   */
  table?: boolean | Partial<TableSettings>
  /**
   * Images: Insert image (address), image toolbar (alt text, caption, left / centre / right, size), drag to resize.
   * `upload` = your upload function (enables Upload from computer, paste and drop). Opt-in.
   * @example image: { upload: async (file) => ({ url: await saveOnServer(file) }) }
   */
  image?: boolean | Partial<ImageSettings>
  /** Layout columns: 2 or 3 side by side (equal, narrow + wide, wide + narrow), any content in each; they stack on narrow screens. Opt-in. */
  columns?: boolean
  /**
   * Video embeds from YouTube and Vimeo (privacy mode): `true` = both, or `{ providers }` for only some. Opt-in.
   * @example video: { providers: ['youtube'] }
   */
  video?: boolean | {
    /** The sites to allow: 'youtube', 'vimeo'. */
    providers: VideoProvider[]
  }
  /**
   * File attachments: Attach file (paperclip), paste and drop through your `upload` function (as for images; pictures
   * still go to images). `accept: ['.pdf', '.docx']` and `maxSize` (MB) are checked first. A card shows icon, name,
   * size and download; a click opens the file in a new tab, or calls `onClick(file)`. `true` = only show files. Opt-in.
   * @example file: { upload: async (file) => ({ url: await saveOnServer(file) }), accept: ['.pdf', '.docx'], maxSize: 10 }
   */
  file?: boolean | FileOptions
  /**
   * Grey hint text while the editor is empty: your text, or `true` = "Start writing…". Opt-in.
   * @example placeholder: 'Write a comment…'
   */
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
   * formatting. Opt-in.
   * @example readRules: [{ match: 'span.big', style: { 'font-size': '22px' } }]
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
  /**
   * The browser's spell check (red underline, right-click suggestions); code is skipped. Opt-in.
   * @example spellCheck: { lang: 'en-GB' }
   */
  spellCheck?: boolean | {
    /** The language to check in, as a language tag: 'en-GB', 'de', 'fr-CA'. With `true`: the page's language. */
    lang: string
  }
  /**
   * A Styles dropdown with your own CSS classes for paragraphs and headings. You supply the CSS. Opt-in.
   * @example styles: [{ label: 'Note box', className: 'note' }]
   */
  styles?: boolean | StyleOption[]
  /**
   * An Insert template menu with your ready-made content, inserted at the cursor. A search box appears from 9 templates. Opt-in.
   * @example templates: [{ title: 'Meeting notes', icon: '📝', content: '<h2>Meeting notes</h2><p></p>' }]
   */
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
   * @example dragHandle: { moveUp: 'Ctrl-Alt-ArrowUp', moveDown: 'Ctrl-Alt-ArrowDown' }
   */
  dragHandle?: boolean | {
    /** The key that moves the cursor's block up, e.g. 'Ctrl-Alt-ArrowUp', or `false` for none. */
    moveUp?: string | false
    /** The key that moves the cursor's block down, e.g. 'Ctrl-Alt-ArrowDown', or `false` for none. */
    moveDown?: string | false
  }
  /**
   * Mentions. Simplest: a list `[{ id, label }]` (type @, filtered for you). One trigger with options:
   * `{ items | search, trigger?, color?, getColor?, minChars?, maxItems?, onClick? }`. Several: `{ triggers: [{ trigger: '$', items }, { trigger: '%', search }], onClick? }`.
   * Picking a suggestion inserts a chip saved as `{ trigger, id, label }`. List them with `mentionsOf(content)`. Trust `id`, never `label`.
   * `true` = only show mentions (any trigger, no suggestions), e.g. for a read-only page. Opt-in.
   * @example mentions: [{ id: 'u1', label: 'Ada Lovelace' }]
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

/**
 * `use` + `features` → the feature code loaded and the config, the same in both imports. `use` lists features from
 * @rorix/rixeditor/features (a preset is a list of them): each is loaded next to `base` (the import's own: every
 * feature, or the core ones) and on unless `features` sets it. In the full import they are loaded already: there `use`
 * only turns them on.
 */
export function useFeatures(base: Feature<any>[], use: unknown = [], features?: Features): { available: Feature<any>[]; values?: Features } {
  const bad = () => new TypeError('use must be a list of features from @rorix/rixeditor/features, e.g. use: [table, image]')
  if (!Array.isArray(use)) throw bad()
  const added = use.flat() as Feature<any>[] // a preset is a list of features
  for (const f of added) if (!f || typeof f !== 'object' || !FEATURE_ORDER.includes(f.name)) throw bad()
  if (!added.length) return { available: base, values: features }
  const available = [...new Map([...base, ...added].map((f) => [f.name, f])).values()]
  return { available, values: { ...Object.fromEntries(added.map((f) => [f.name, true])), ...features } }
}

/** Every loaded feature on, to read any saved content: each with its `readAll` settings unless `features` sets it. */
export const allFeaturesOn = (available: Feature<any>[], features?: Features): ActiveFeature[] =>
  resolveFeatures({ ...Object.fromEntries(available.map((f) => [f.name, true])), ...features }, available).map((on) =>
    on.feature.readAll !== undefined && features?.[on.feature.name as keyof Features] === undefined ? { ...on, settings: on.feature.readAll } : on,
  )
