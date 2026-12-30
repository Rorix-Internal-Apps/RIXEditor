import { allFeatures } from './features/index.js'
import { allFeaturesOn, type Features } from './config.js'
import { createSchema } from './core/schema.js'
import { createEditorWith, htmlToContentWith, readContent, repairContentWith, type Editor, type EditorOptions, type Repaired, type ShowOptions } from './editor.js'
import { type Content, browserDocument, docToFragment, docToHTML } from './content.js'

// @rorix/rixeditor: every feature included; `features` turns them on and off.
// For a smaller bundle with only the features you use, see core-entry.ts (@rorix/rixeditor/core).

/** The schema with every feature on: it can read any content any editor saved. */
const active = allFeaturesOn(allFeatures)
export const schema = createSchema(active)
export { CONTENT_VERSION, type Content, type DocJSON } from './content.js'
export type { Features, HeadingLevel, ToolbarItem, StyleOption, TemplateOption, ColorOption, ColorConfig, CodeLanguage, BulletListStyle, NumberedListStyle, NewTabMode, CharacterGroup, EmojiGroup, UploadAdapter, VideoProvider, MentionItem, Mention, MentionTrigger, MentionsConfig, FileInfo, FileOptions } from './config.js'
export type { Limit } from './features/limit.js'
export type { SubmitOptions } from './features/submit.js'
export type { LinkPreviewData, LinkPreviewPlace } from './features/linkPreview.js'
export type { AIConfig, AIAction, AIRequest, AIAnswer, AIRun, AIEvent, AIMessages, AIFormat } from './features/ai.js'
export type { CustomButton, Editor, EditorOptions, LoadOptions, Repaired, ShowOptions } from './editor.js'

/** The schema and features to read with: every feature, or without those `features` turns off. */
const reading = (features?: Features) => {
  if (!features) return { schema, active }
  const on = allFeaturesOn(allFeatures, features)
  return { schema: createSchema(on), active: on }
}
export { mentionsOf } from './features/mentions.js'
export type { ReadRule, ReadStep } from './features/readRules.js'

/**
 * Saved JSON â†’ clean HTML, without creating an editor (e.g. for a read-only page or a list of notes).
 * Gives the same HTML as `editor.getHTML()`. Throws on invalid JSON, like `setContent`. An HTML string is cleaned
 * like `setContent(html)`; `{ format: 'markdown' }` reads Markdown the same way (`mentions` too, as `setContent`).
 * `features` leaves out what the editor has off (`{ heading: false }`: `# Title` stays text). Browser only (needs `document`).
 */
export function contentToHTML(content: Content | string, { features, document: page = browserDocument(), ...options }: ShowOptions = {}): string {
  const read = reading(features)
  return docToHTML(readContent(content, options, read.schema, read.active, page), page)
}

/**
 * Saved JSON â†’ its HTML elements, built with DOM calls (no HTML string, no innerHTML), e.g. for a chat message on a
 * page with a strict CSP: `messageBox.replaceChildren(contentToDOM(saved))`. Put `editor-content` on that box for the
 * editor's look. Same elements as `contentToHTML`. Throws on invalid JSON; an HTML string is cleaned like
 * `setContent(html)`; `{ format: 'markdown' }` reads a Markdown message, cleaned the same way (`mentions` too).
 * `features` leaves out what the editor has off (`{ heading: false }`). Browser only.
 */
export function contentToDOM(content: Content | string, { features, document: page = browserDocument(), ...options }: ShowOptions = {}): DocumentFragment {
  const read = reading(features)
  return docToFragment(readContent(content, options, read.schema, read.active, page), page)
}

/**
 * HTML â†’ saved JSON without an editor, cleaned like `setContent(html)` (e.g. to move old HTML posts to JSON). Pass
 * your editor's `features`: only what they support is kept, so the JSON loads in that editor. Browser only.
 */
export const htmlToContent = (html: string, { features }: { features?: EditorOptions['features'] } = {}): Content =>
  htmlToContentWith(html, features, allFeatures)

/**
 * Saved JSON that doesn't load any more (e.g. a feature you turned off, a bad link) â†’ what can be kept, as content
 * that loads in an editor with these `features`, plus the names of what was dropped. Loading still fails by default
 * (`setContent` throws): call this when it does, e.g. `const { content, dropped } = repairContent(saved, { features })`.
 * Unknown parts are removed, their text kept; the rest is cleaned like `setContent(html)`. Browser only.
 */
export const repairContent = (content: Content, { features }: { features?: EditorOptions['features'] } = {}): Repaired =>
  repairContentWith(content, features, allFeatures)


/** Creates an editor in `element` (its box sets the editor's size). */
export function createEditor(element: HTMLElement, options: EditorOptions = {}): Editor {
  return createEditorWith(element, options, allFeatures)
}
