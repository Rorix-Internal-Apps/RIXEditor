import type { Features } from './config.js'
import { createEditorWith, contentToDOMWith, contentToHTMLWith, htmlToContentWith, repairContentWith, type Editor, type EditorOptions, type Repaired, type ShowOptions } from './editor.js'
import type { Content } from './content.js'
import { coreFeatures } from './features/coreFeatures.js'
import type { Feature } from './features/feature.js'
import { FEATURE_ORDER } from './features/order.js'

// @rorix/rixeditor/core: the same editor with only the core features (paragraph, headings, bold, italic, lists,
// line break, undo/redo). Add other features with `use`, imported from @rorix/rixeditor/features:
// only those end up in your bundle.

export { CONTENT_VERSION, type Content, type DocJSON } from './content.js'
export type { Features, HeadingLevel, ToolbarItem, StyleOption, TemplateOption, ColorOption, ColorConfig, CodeLanguage, BulletListStyle, NumberedListStyle, NewTabMode, CharacterGroup, EmojiGroup, UploadAdapter, VideoProvider, MentionItem, Mention, MentionTrigger, MentionsConfig, FileInfo, FileOptions } from './config.js'
export type { Limit } from './features/limit.js'
export type { SubmitOptions } from './features/submit.js'
export type { LinkPreviewData, LinkPreviewPlace } from './features/linkPreview.js'
export type { AIConfig, AIAction, AIRequest, AIAnswer, AIRun, AIEvent, AIMessages, AIFormat } from './features/ai.js'
export type { CustomButton, Editor, LoadOptions, Repaired, ShowOptions } from './editor.js'
/** A feature from @rorix/rixeditor/features, for `use`. */
export type { Feature } from './features/feature.js'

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

/** Creates an editor in `element` (its box sets the editor's size): the core features, plus the features in `use`. */
export function createEditor(element: HTMLElement, options: CoreEditorOptions = {}): Editor {
  const { available, values } = load(options.use, options.features)
  return createEditorWith(element, { ...options, features: values }, available)
}

/**
 * Saved JSON → clean HTML, without creating an editor. Pass the same `use` as the editor that saved it, so its
 * blocks and styles are read (`contentToHTML(content, { use: [table] })`). An HTML string is cleaned like
 * `setContent(html)`; `{ format: 'markdown' }` reads Markdown (with `use: [markdown]`; `mentions` too, as `setContent`).
 * `features` leaves out what the editor has off (`{ heading: false }`: `# Title` stays text). Browser only (needs `document`).
 */
export function contentToHTML(content: Content | string, { use, features, ...options }: ShowOptions & { use?: CoreEditorOptions['use'] } = {}): string {
  const loaded = load(use, features)
  return contentToHTMLWith(content, loaded.available, { ...options, features: features && loaded.values })
}

/**
 * Saved JSON → its HTML elements, built with DOM calls (no HTML string, no innerHTML), e.g. for a chat message on a
 * page with a strict CSP: `messageBox.replaceChildren(contentToDOM(saved, { use }))`. Put `editor-content` on that box
 * for the editor's look. Same elements as `contentToHTML`, same `use`. Throws on invalid JSON; an HTML string is
 * cleaned like `setContent(html)`; `{ format: 'markdown', use: [markdown] }` reads a Markdown message (`mentions` too).
 * `features` leaves out what the editor has off (`{ heading: false }`). Browser only.
 */
export function contentToDOM(content: Content | string, { use, features, ...options }: ShowOptions & { use?: CoreEditorOptions['use'] } = {}): DocumentFragment {
  const loaded = load(use, features)
  return contentToDOMWith(content, loaded.available, { ...options, features: features && loaded.values })
}

/**
 * HTML → saved JSON without an editor, cleaned like `setContent(html)`. Pass your editor's `use` and `features`:
 * only what they support is kept, so the JSON loads in that editor. Browser only.
 */
export function htmlToContent(html: string, { use, features }: Pick<CoreEditorOptions, 'use' | 'features'> = {}): Content {
  const { available, values } = load(use, features)
  return htmlToContentWith(html, values, available)
}

/** Saved JSON that doesn't load any more → what can be kept, for an editor with this `use` and `features`, plus what was dropped. */
export function repairContent(content: Content, { use, features }: Pick<CoreEditorOptions, 'use' | 'features'> = {}): Repaired {
  const { available, values } = load(use, features)
  return repairContentWith(content, values, available)
}
