import { createEditorWith, contentToDOMWith, contentToHTMLWith, htmlToContentWith, repairContentWith, type Editor, type EditorOptions, type Repaired, type ShowOptions } from './editor.js'
import type { Content } from './content.js'
import { coreFeatures } from './registry/coreFeatures.js'

// @rorix/rixeditor/core: the same editor with only the core features (paragraph, headings, bold, italic, lists,
// line break, undo/redo). Add other features with `use`, imported from @rorix/rixeditor/features:
// only those end up in your bundle.

export { CONTENT_VERSION, type Content, type DocJSON } from './content.js'
export { DEFAULT_TOOLBAR as defaultToolbar } from './config.js'
export type { Features, HeadingLevel, ToolbarItem, StyleOption, TemplateOption, ColorOption, ColorConfig, CodeLanguage, BulletListStyle, NumberedListStyle, NewTabMode, CharacterGroup, EmojiGroup, UploadAdapter, VideoProvider, MentionItem, Mention, MentionTrigger, MentionsConfig, FileInfo, FileOptions } from './config.js'
export type { Limit } from './features/limit.js'
export type { SubmitOptions } from './features/submit.js'
export type { LinkPreviewData, LinkPreviewPlace } from './features/linkPreview.js'
export type { AIConfig, AIAction, AIRequest, AIAnswer, AIRun, AIEvent, AIMessages, AIFormat } from './features/ai.js'
export type { CustomButton, Editor, EditorOptions, LoadOptions, Repaired, ShowOptions } from './editor.js'
/** A feature from @rorix/rixeditor/features, for `use`. */
export type { Feature } from './registry/feature.js'

/**
 * Creates an editor in `element`; the element's box sets its size.
 * `/core` import: the core features, plus the ones you list in `use` (smaller download).
 * @example
 * const editor = createEditor(el, { use: [standard, image] })
 */
export function createEditor(element: HTMLElement, options: EditorOptions = {}): Editor {
  return createEditorWith(element, options, coreFeatures)
}

/**
 * Saved content → an HTML string, without an editor (a read-only page, a list of notes).
 * `/core` import: reads the core features plus `use`. Pass the same `use` as your editor.
 *
 * Same HTML as `editor.getHTML()`. Reads saved JSON (what no longer fits is left out, like `setContent`), an HTML string (cleaned
 * like `setContent(html)`) or Markdown (`{ format: 'markdown' }` with `use: [markdown]`, `mentions` too).
 * `features` leaves out what your editor has off (`{ heading: false }`). On a server, pass `{ document }`.
 * @example
 * const html = contentToHTML(saved, { use })
 */
export function contentToHTML(content: Content | string, options: ShowOptions = {}): string {
  return contentToHTMLWith(content, coreFeatures, options)
}

/**
 * Saved content → DOM elements, without an editor (a chat message, a read-only page). No HTML string and no
 * innerHTML, so it works with a strict CSP.
 * `/core` import: reads the core features plus `use`. Pass the same `use` as your editor.
 *
 * Same elements and inputs as `contentToHTML`. Add the class `editor-content` to the box for the editor's look.
 * @example
 * messageBox.replaceChildren(contentToDOM(saved, { use }))
 */
export function contentToDOM(content: Content | string, options: ShowOptions = {}): DocumentFragment {
  return contentToDOMWith(content, coreFeatures, options)
}

/**
 * HTML → saved JSON, without an editor (e.g. to move old HTML posts to JSON).
 * `/core` import: pass the same `use` and `features` as your editor.
 *
 * Cleaned like `setContent(html)`. Only what your editor supports is kept, so the JSON loads in it. Browser only.
 * @example
 * const saved = htmlToContent(oldHTML, { use, features })
 */
export function htmlToContent(html: string, options: Pick<EditorOptions, 'use' | 'features'> = {}): Content {
  return htmlToContentWith(html, options, coreFeatures)
}

/**
 * Saved JSON that no longer fits → content that does, plus the names of what was dropped.
 * `/core` import: pass the same `use` and `features` as your editor.
 *
 * `setContent` already opens such JSON the same way; this also tells you what was left out (e.g. a feature you
 * turned off, a bad link), to log it or tell the user. Unknown parts are removed, their text
 * kept. Browser only.
 * @example
 * const { content, dropped } = repairContent(saved, { use, features })
 */
export function repairContent(content: Content, options: Pick<EditorOptions, 'use' | 'features'> = {}): Repaired {
  return repairContentWith(content, options, coreFeatures)
}
