import { allFeatures } from './features/index.js'
import { allFeaturesOn } from './config.js'
import { createSchema } from './core/schema.js'
import { createEditorWith, htmlToContentWith, repairContentWith, type Editor, type EditorOptions, type Repaired } from './editor.js'
import { type Content, contentToDoc, docToFragment, docToHTML } from './content.js'

// @rorix/rixeditor: every feature included; `features` turns them on and off.
// For a smaller bundle with only the features you use, see core-entry.ts (@rorix/rixeditor/core).

/** The schema with every feature on: it can read any content any editor saved. */
export const schema = createSchema(allFeaturesOn(allFeatures))
export { CONTENT_VERSION, type Content, type DocJSON } from './content.js'
export type { Features, HeadingLevel, ToolbarItem, StyleOption, TemplateOption, ColorOption, ColorConfig, CodeLanguage, BulletListStyle, NumberedListStyle, NewTabMode, CharacterGroup, EmojiGroup, UploadAdapter, VideoProvider, MentionItem, Mention, MentionTrigger, MentionsConfig, FileInfo, FileOptions } from './config.js'
export type { Limit } from './features/limit.js'
export type { SubmitOptions } from './features/submit.js'
export type { LinkPreviewData, LinkPreviewPlace } from './features/linkPreview.js'
export type { AIConfig, AIAction, AIRequest, AIAnswer, AIRun, AIEvent, AIMessages, AIFormat } from './features/ai.js'
export type { CustomButton, Editor, EditorOptions, Repaired } from './editor.js'
export { mentionsOf } from './features/mentions.js'

/**
 * Saved JSON → clean HTML, without creating an editor (e.g. for a read-only page or a list of notes).
 * Gives the same HTML as `editor.getHTML()`. Throws on invalid JSON, like `setContent`. An HTML string is cleaned
 * like `setContent(html)`. Browser only (needs `document`).
 */
export const contentToHTML = (content: Content | string): string => docToHTML(contentToDoc(content, schema))

/**
 * Saved JSON → its HTML elements, built with DOM calls (no HTML string, no innerHTML), e.g. for a chat message on a
 * page with a strict CSP: `messageBox.replaceChildren(contentToDOM(saved))`. Put `editor-content` on that box for the
 * editor's look. Same elements as `contentToHTML`. Throws on invalid JSON; an HTML string is cleaned like
 * `setContent(html)`. Browser only.
 */
export const contentToDOM = (content: Content | string): DocumentFragment => docToFragment(contentToDoc(content, schema))

/**
 * HTML → saved JSON without an editor, cleaned like `setContent(html)` (e.g. to move old HTML posts to JSON). Pass
 * your editor's `features`: only what they support is kept, so the JSON loads in that editor. Browser only.
 */
export const htmlToContent = (html: string, { features }: { features?: EditorOptions['features'] } = {}): Content =>
  htmlToContentWith(html, features, allFeatures)

/**
 * Saved JSON that doesn't load any more (e.g. a feature you turned off, a bad link) → what can be kept, as content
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
