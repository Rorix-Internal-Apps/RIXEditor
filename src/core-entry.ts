import type { Features } from './config.js'
import { createEditorWith, contentToDOMWith, contentToHTMLWith, htmlToContentWith, repairContentWith, type Editor, type EditorOptions, type Repaired, type ShowOptions } from './editor.js'
import type { Content } from './content.js'
import { coreFeatures } from './registry/coreFeatures.js'
import type { Feature } from './registry/feature.js'
import { FEATURE_ORDER } from './registry/featureOrder.js'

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
export type { CustomButton, Editor, LoadOptions, Repaired, ShowOptions } from './editor.js'
/** A feature from @rorix/rixeditor/features, for `use`. */
export type { Feature } from './registry/feature.js'

export interface CoreEditorOptions extends EditorOptions {
  /**
   * The features to add to the core features, from @rorix/rixeditor/features: `use: [table, image, link]`.
   * A preset (`essentials`, `standard`) can be listed as one item: `use: [standard, image]`.
   * Each is on (unless `features` sets it to `false`); `features` gives their settings, as with the full import.
   */
  use?: (Feature<any> | readonly Feature<any>[])[]
}

/** The core features + `use` (presets spread out, each feature once), and the config with every `use` feature on unless set otherwise. */
function load(use: unknown = [], features: Features = {}): { available: Feature<any>[]; values: Features } {
  const bad = () => new TypeError('use must be a list of features from @rorix/rixeditor/features, e.g. use: [table, image]')
  if (!Array.isArray(use)) throw bad()
  const added = use.flat() as Feature<any>[] // a preset is a list of features
  for (const f of added) if (!f || typeof f !== 'object' || !FEATURE_ORDER.includes(f.name)) throw bad()
  const available = [...new Map([...coreFeatures, ...added].map((f) => [f.name, f])).values()]
  return { available, values: { ...Object.fromEntries(added.map((f) => [f.name, true])), ...features } }
}

/**
 * Creates an editor in `element`; the element's box sets its size.
 * `/core` import: the core features, plus the ones you list in `use` (smaller download).
 * @example
 * const editor = createEditor(el, { use: [standard, image] })
 */
export function createEditor(element: HTMLElement, options: CoreEditorOptions = {}): Editor {
  const { available, values } = load(options.use, options.features)
  return createEditorWith(element, { ...options, features: values }, available)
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
export function contentToHTML(content: Content | string, { use, features, ...options }: ShowOptions & { use?: CoreEditorOptions['use'] } = {}): string {
  const loaded = load(use, features)
  return contentToHTMLWith(content, loaded.available, { ...options, features: features && loaded.values })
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
export function contentToDOM(content: Content | string, { use, features, ...options }: ShowOptions & { use?: CoreEditorOptions['use'] } = {}): DocumentFragment {
  const loaded = load(use, features)
  return contentToDOMWith(content, loaded.available, { ...options, features: features && loaded.values })
}

/**
 * HTML → saved JSON, without an editor (e.g. to move old HTML posts to JSON).
 * `/core` import: pass the same `use` and `features` as your editor.
 *
 * Cleaned like `setContent(html)`. Only what your editor supports is kept, so the JSON loads in it. Browser only.
 * @example
 * const saved = htmlToContent(oldHTML, { use, features })
 */
export function htmlToContent(html: string, { use, features }: Pick<CoreEditorOptions, 'use' | 'features'> = {}): Content {
  const { available, values } = load(use, features)
  return htmlToContentWith(html, values, available)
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
export function repairContent(content: Content, { use, features }: Pick<CoreEditorOptions, 'use' | 'features'> = {}): Repaired {
  const { available, values } = load(use, features)
  return repairContentWith(content, values, available)
}
