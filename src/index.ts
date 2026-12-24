import { allFeatures } from './features/index.js'
import { allFeaturesOn } from './config.js'
import { createSchema } from './core/schema.js'
import { createEditorWith, type Editor, type EditorOptions } from './editor.js'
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
export type { Editor, EditorOptions } from './editor.js'

/**
 * Saved JSON → clean HTML, without creating an editor (e.g. for a read-only page or a list of notes).
 * Gives the same HTML as `editor.getHTML()`. Throws on invalid JSON, like `setContent`. Browser only (needs `document`).
 */
export const contentToHTML = (content: Content): string => docToHTML(contentToDoc(content, schema))

/**
 * Saved JSON → its HTML elements, built with DOM calls (no HTML string, no innerHTML), e.g. for a chat message on a
 * page with a strict CSP: `messageBox.replaceChildren(contentToDOM(saved))`. Put `editor-content` on that box for the
 * editor's look. Same elements as `contentToHTML`. Throws on invalid JSON. Browser only.
 */
export const contentToDOM = (content: Content): DocumentFragment => docToFragment(contentToDoc(content, schema))

/** Creates an editor in `element` (its box sets the editor's size). */
export function createEditor(element: HTMLElement, options: EditorOptions = {}): Editor {
  return createEditorWith(element, options, allFeatures)
}
