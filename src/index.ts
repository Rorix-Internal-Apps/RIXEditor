import { featureList } from './registry/featureList.js'
import { allFeaturesOn, useFeatures, type Features } from './config.js'
import { createSchema } from './engine/schema.js'
import { createEditorWith, htmlToContentWith, readContent, repairContentWith, type Editor, type EditorOptions, type Repaired, type ShowOptions } from './editor.js'
import { type Content, browserDocument, docToFragment, docToHTML } from './content.js'

// @rorix/rixeditor: every feature included; `features` (or `use`, as with /core) turns them on and off.
// For a smaller bundle with only the features you use, see core-entry.ts (@rorix/rixeditor/core).

/** The schema with every feature on: it can read any content any editor saved. */
const active = allFeaturesOn(featureList)
export const schema = createSchema(active)
export { CONTENT_VERSION, type Content, type DocJSON } from './content.js'
export { DEFAULT_TOOLBAR as defaultToolbar } from './config.js'
export type { Features, HeadingLevel, ToolbarItem, StyleOption, TemplateOption, ColorOption, ColorConfig, CodeLanguage, BulletListStyle, NumberedListStyle, NewTabMode, CharacterGroup, EmojiGroup, UploadAdapter, VideoProvider, MentionItem, Mention, MentionTrigger, MentionsConfig, FileInfo, FileOptions } from './config.js'
export type { Limit } from './features/limit.js'
export type { SubmitOptions } from './features/submit.js'
export type { LinkPreviewData, LinkPreviewPlace } from './features/linkPreview.js'
export type { AIConfig, AIAction, AIRequest, AIAnswer, AIRun, AIEvent, AIMessages, AIFormat } from './features/ai.js'
export type { CustomButton, Editor, EditorOptions, LoadOptions, Repaired, ShowOptions } from './editor.js'

/** The schema and features to read with: every feature, or without those `features` turns off (`use` is only checked: every feature is read anyway). */
const reading = (use: unknown, features?: Features) => {
  useFeatures(featureList, use)
  if (!features) return { schema, active }
  const on = allFeaturesOn(featureList, features)
  return { schema: createSchema(on), active: on }
}
export { mentionsOf } from './features/mentions.js'
export type { ReadRule, ReadStep } from './features/readRules.js'

/**
 * Saved content → an HTML string, without an editor (a read-only page, a list of notes).
 * Full import: reads every feature. If your editor comes from `@rorix/rixeditor/core`, import this from there too.
 *
 * Same HTML as `editor.getHTML()`. Reads saved JSON (what no longer fits is left out, like `setContent`), an HTML string (cleaned
 * like `setContent(html)`) or Markdown (`{ format: 'markdown' }`, `mentions` too). `features` leaves out what your
 * editor has off (`{ heading: false }`). On a server, pass `{ document }`.
 * @example
 * const html = contentToHTML(saved)
 */
export function contentToHTML(content: Content | string, { use, features, document: page = browserDocument(), ...options }: ShowOptions = {}): string {
  const read = reading(use, features)
  return docToHTML(readContent(content, options, read.schema, read.active, page, () => schema), page)
}

/**
 * Saved content → DOM elements, without an editor (a chat message, a read-only page). No HTML string and no
 * innerHTML, so it works with a strict CSP.
 * Full import: reads every feature. If your editor comes from `@rorix/rixeditor/core`, import this from there too.
 *
 * Same elements and inputs as `contentToHTML`. Add the class `editor-content` to the box for the editor's look.
 * @example
 * messageBox.replaceChildren(contentToDOM(saved))
 */
export function contentToDOM(content: Content | string, { use, features, document: page = browserDocument(), ...options }: ShowOptions = {}): DocumentFragment {
  const read = reading(use, features)
  return docToFragment(readContent(content, options, read.schema, read.active, page, () => schema), page)
}

/**
 * HTML → saved JSON, without an editor (e.g. to move old HTML posts to JSON).
 * Full import. If your editor comes from `@rorix/rixeditor/core`, import this from there too.
 *
 * Cleaned like `setContent(html)`. Pass your editor's `features`: only what they support is kept, so the JSON
 * loads in that editor. Browser only.
 * @example
 * const saved = htmlToContent(oldHTML, { features })
 */
export const htmlToContent = (html: string, options: Pick<EditorOptions, 'use' | 'features'> = {}): Content =>
  htmlToContentWith(html, options, featureList)

/**
 * Saved JSON that no longer fits → content that does, plus the names of what was dropped.
 * Full import. If your editor comes from `@rorix/rixeditor/core`, import this from there too.
 *
 * `setContent` already opens such JSON the same way; this also tells you what was left out (e.g. a feature you
 * turned off, a bad link), to log it or tell the user. Unknown parts are removed, their text
 * kept; the rest is cleaned like `setContent(html)`. Browser only.
 * @example
 * const { content, dropped } = repairContent(saved, { features })
 */
export const repairContent = (content: Content, options: Pick<EditorOptions, 'use' | 'features'> = {}): Repaired =>
  repairContentWith(content, options, featureList)


/**
 * Creates an editor in `element`; the element's box sets its size.
 * Full import: includes every feature, turned on with `features` or `use` (as with /core) and off with `features`.
 * `use` doesn't make this import smaller: for a smaller download, `@rorix/rixeditor/core`.
 * @example
 * const editor = createEditor(el, { features: { table: true } })
 */
export function createEditor(element: HTMLElement, options: EditorOptions = {}): Editor {
  return createEditorWith(element, options, featureList)
}
