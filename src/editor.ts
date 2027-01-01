import { tooltips } from './engine/tooltip.js'
import { EditorState, type Command, type Plugin } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, chainCommands } from 'prosemirror-commands'
import type { Node as ProseMirrorNode, Schema } from 'prosemirror-model'
import { createSchema } from './engine/schema.js'
import { toolbar, toolbarControls } from './engine/toolbar.js'
import { plainTextPaste, steadyCaret, textStats, trailingLine } from './engine/helpers.js'
import { fileDrop, type FilesListener } from './engine/upload.js'
import type { Limit } from './features/limit.js'
import { allFeaturesOn, resolveFeatures, useFeatures, type Features, type Mention, type ToolbarItem } from './config.js'
import { FEATURE_ORDER } from './registry/featureOrder.js'
import type { ActiveFeature, Feature, TextFormat, ToolbarControl } from './registry/feature.js'
import { type Content, CONTENT_VERSION, browserDocument, clipboardParser, contentToDoc, docToContent, docToFragment, docToHTML, repairDoc } from './content.js'

// The editor itself, shared by both entries: index.ts (every feature) and core-entry.ts (core features + `use`).
// `available` = the feature code that entry loaded.

/** The app's own toolbar button (e.g. Send in a chat box), in the `toolbar` list. Works like ours: keyboard, tooltip, read-only. */
export interface CustomButton {
  /** A unique name (letters, digits, - or _), e.g. 'send'; also the button's `data-command`. */
  name: string
  /** Tooltip and the name screen readers say, e.g. 'Send (Enter)'. */
  title: string
  /** An element (copied, e.g. an `<svg>`) or a short text such as '➤' (shown as text, never read as HTML). Without it the title shows. */
  icon?: string | Element
  /** Runs on click, with this editor. */
  run: (editor: Editor) => void
  /** Greyed out while this returns false, e.g. `(editor) => !editor.isEmpty()`. Checked after every change. */
  enabled?: (editor: Editor) => boolean
  /** `true` = at the right end of the toolbar, never moved into the ⋮ menu (e.g. Send). */
  end?: boolean
}

export interface EditorOptions {
  /** Starting content: saved JSON ({ version, doc }) or an HTML string. Saved JSON that no longer fits your editor (a feature turned off, a size taken out of its list) still opens: what doesn't fit is left out, its text kept. */
  content?: Content | string
  /**
   * Which features are on. The core features (paragraphs, headings, bold, italic, lists, line break, undo/redo) are on by
   * default; every other feature is opt-in: `true` or its settings turn it on, `false` removes it.
   */
  features?: Features
  /**
   * Features to turn on, from @rorix/rixeditor/features: `use: [table, image]`; a preset is one item: `use: [standard, image]`.
   * Each is on unless `features` sets it to `false`; `features` gives their settings. Works the same in both imports.
   * It decides the download only with @rorix/rixeditor/core (only what you import and list); the full import
   * downloads every feature anyway, so there `use` only turns them on.
   * @example use: [standard, image], features: { heading: { levels: [2, 3] } }
   */
  use?: (Feature<any> | readonly Feature<any>[])[]
  /**
   * The toolbar. `true` (default) = standard layout. `false` = no toolbar (keyboard shortcuts still work).
   * A list = your own buttons in your own order, '|' for a separator: `['bold', 'italic', '|', 'undo', 'redo']`;
   * buttons of features that are off are skipped; a button listed twice shows once, at its first place. To change a few
   * places, start from `defaultToolbar`: `['undo', 'redo', '|', ...defaultToolbar]` = those first, then all the others.
   * An object = `{ items?, remove?, wrap?, position? }`: `remove: ['print']` leaves those buttons out of the default
   * toolbar (or of `items`). Buttons that don't fit on one row go into a "More" (⋮) menu; `wrap: true`
   * wraps them onto more rows instead while the toolbar is at least 600px wide (narrower, e.g. on phones, it stays one
   * row). `position: 'bottom'` puts the toolbar under the text (e.g. a chat box); its menus then open upward.
   * The app's own buttons go in the list as objects (`CustomButton`), e.g. a Send button with `end: true`.
   * @example toolbar: { remove: ['print', 'fullscreen'] }
   */
  toolbar?: boolean | readonly (ToolbarItem | CustomButton)[] | {
    /** Your buttons in your order, `'|'` = separator. Default: the default toolbar (`defaultToolbar`). */
    items?: readonly (ToolbarItem | CustomButton)[]
    /** Buttons to leave out of the default toolbar (or of `items`), e.g. `['print', 'fullscreen']`. */
    remove?: readonly ToolbarItem[]
    /** `true`: buttons that don't fit wrap onto more rows (from 600px wide) instead of going into the ⋮ menu. */
    wrap?: boolean
    /** 'top' (default) or 'bottom': the toolbar under the text, e.g. in a chat box. */
    position?: 'top' | 'bottom'
  }
  /**
   * `false` = no frame: the editor draws no border, corners, background or focus ring of its own, so it sits inside
   * the app's own box (e.g. a chat box with the app's buttons under the text). The app's box shows focus
   * (`:focus-within`). Default `true`.
   */
  frame?: boolean
  /**
   * Colours: 'light', 'dark' or 'auto' (follows the system setting). Without it the editor follows the page's CSS
   * color-scheme (light on most pages). Sets `data-theme` on the element, which the app may also change later.
   */
  theme?: 'light' | 'dark' | 'auto'
  /**
   * Paste. Ctrl/Cmd+Shift+V always pastes plain text (Safari: Cmd+Option+Shift+V). `{ plainText: true }` = every paste
   * is plain text: only the words, each line a paragraph (e.g. for a comment box).
   */
  paste?: {
    /** `true`: every paste is plain text (no formatting), not only Ctrl/Cmd+Shift+V. */
    plainText?: boolean
  }
  /**
   * At most this many characters (spaces included) and / or words: `{ characters: 500 }`. Typing stops at the limit and
   * a paste is cut to fit; deleting always works (also when loaded content is over). Shows "120 / 500 characters" in the
   * footer (`counter: false` hides it). `onLimit(stats)` is called when an edit is stopped or cut. With /core, add
   * `use: [limit]` (from /features).
   */
  limit?: Limit
}

export interface Editor {
  /** The document as versioned JSON: { version: 1, doc: {...} }. Save this. */
  getContent(): Content
  /** The document as clean HTML (no editor-only classes or attributes). */
  getHTML(): string
  /**
   * The document as plain text: one line per paragraph, heading or list item; line breaks and mentions as text; images
   * and other non-text items left out. For search indexes, previews, notifications, SMS. Not for saving (use getContent).
   */
  getText(): string
  /**
   * The document as Markdown (needs the `markdown` feature): bold, italic, strike, code, links, headings, lists,
   * task lists, quotes, code blocks, lines, pictures; mentions as their text; other formatting is left out.
   */
  getMarkdown(): string
  /**
   * Replace the document with saved JSON or an HTML string. HTML is cleaned: anything the editor
   * doesn't support (scripts, links, images, styles, event attributes, turned-off features) is removed.
   * `{ format: 'markdown' }`: the string is Markdown (needs the `markdown` feature), cleaned the same way; add
   * `mentions` (e.g. the `mentionsOf` kept with the message) to make its `@names` mentions again.
   * Saved JSON that no longer fits your editor (a feature turned off, a size taken out of its list) still opens: what doesn't fit is left out, its text kept. Saving then writes it so.
   * Throws only on JSON that isn't saved content (unknown version, no doc). Clears undo history.
   */
  setContent(content: Content | string, options?: LoadOptions): void
  /**
   * Called after every edit (typing, toolbar, undo/redo) with the new JSON (not when content is loaded). Returns a function
   * that removes the listener. `{ wait: 1000 }` = once the edits pause for that many milliseconds, with the latest
   * content (for auto-save). A waiting call is never lost: it is made before `setContent` loads other content and on
   * `destroy()`; removing the listener cancels it.
   */
  onChange(listener: (content: Content) => void, options?: {
    /** Call once edits pause for this many ms, with the latest content (e.g. 1000 for autosave). */
    wait?: number
  }): () => void
  /**
   * `false` = read-only: the text can be read, selected and copied, but not changed; editing buttons are disabled and
   * links open. `true` = editable again.
   */
  setEditable(editable: boolean): void
  /** Words and characters (spaces included) in the document, e.g. for a counter or a limit. */
  getStats(): {
    /** Words in the text. */
    words: number
    /** Characters, spaces included (an emoji is one). */
    characters: number
  }
  /** Called when the focus comes into the editor (text, toolbar or its popups). Returns a function that removes the listener. */
  onFocus(listener: () => void): () => void
  /** Called when the focus leaves the whole editor (not when it moves to the toolbar or a popup). Returns a remover. */
  onBlur(listener: () => void): () => void
  /**
   * Pasted or dropped files that no feature takes (image / file uploads take theirs first) go to `listener` instead of
   * the editor, e.g. to the app's own attachment tray: `how` is 'paste' or 'drop'. Without a listener a dropped file
   * shows "this file type isn't allowed". A paste with text (word processors add a picture of the copied text) pastes the text.
   * Not in read-only. Returns a function that removes the listener.
   */
  onFiles(listener: (files: File[], how: 'paste' | 'drop') => void): () => void
  /** Puts the focus in the text, with the cursor where it was (e.g. after a click on the app's emoji or Send button). */
  focus(): void
  /**
   * Types `text` at the cursor, replacing the selection, as one Undo step (e.g. an emoji from the app's picker). Keeps
   * the text style at the cursor; a new line becomes a line break (a new line in a code block; a space with `lineBreak: false`).
   * Clear the editor with `setContent('')`.
   */
  insertText(text: string): void
  /** True when the document is a single empty paragraph (e.g. to disable a Send button). */
  isEmpty(): boolean
  /** True when the content differs from what was last loaded (`content`, `setContent`) or marked saved (`markClean`). */
  isDirty(): boolean
  /** Marks the current content as saved: `isDirty()` is false until the next change. */
  markClean(): void
  /** Removes the editor: its toolbar, listeners and classes. A waiting `onChange({ wait })` call is made first. */
  destroy(): void
}

/** How `setContent` / `contentToDOM` read a string: its format and, for Markdown, the mentions to make again. */
export interface LoadOptions {
  /** 'html' (default; JSON is always read as JSON) or 'markdown' (needs the `markdown` feature). */
  format?: 'html' | 'markdown'
  /**
   * Markdown only (needs `mentions`): each `@label` of these, as a whole word, becomes that mention again (longest
   * first, not in code), e.g. the `mentionsOf(content)` the app kept next to a Markdown message.
   */
  mentions?: Mention[]
}

/**
 * Saved JSON, HTML or a text format → a checked document of `schema` (`active` = its features: formats, load options).
 * Saved JSON that no longer fits (a value or feature removed since, a broken value) opens anyway: what doesn't fit is
 * dropped, its text kept (read with `known`, every loaded feature). Only JSON that isn't ours (wrong version, no doc) throws.
 */
export function readContent(content: Content | string, options: LoadOptions | null | undefined, schema: Schema, active: ActiveFeature[], page: Document | undefined, known: () => Schema): ProseMirrorNode {
  const { format = 'html', ...extra } = options ?? {}
  const names = Object.keys(extra).filter((name) => (extra as Record<string, unknown>)[name] !== undefined)
  if (format !== 'html' && format !== 'markdown') throw new Error(`format must be 'html' or 'markdown', got ${JSON.stringify(format)}`)
  if (format === 'html') {
    if (names.length) throw new Error(`${names[0]} works with format: 'markdown'`)
    try {
      return contentToDoc(content, schema, page)
    } catch (error) {
      if (typeof content === 'string' || content?.version !== CONTENT_VERSION || content.doc?.type !== 'doc') throw error
      return repairDoc(content, schema, known(), page).doc
    }
  }
  if (typeof content !== 'string') throw new TypeError(`${format} content must be a text`)
  const needs = (name: string) => new Error(`${name} needs the ${name} feature: features: { ${name}: true } (with /core: use: [${name}])`)
  const parts = <K extends 'formats' | 'loadOptions'>(key: K) =>
    Object.assign({}, ...active.map(({ feature, settings }) => feature[key]?.(schema, settings))) as ReturnType<NonNullable<Feature[K]>>
  const read = parts('formats')[format]
  if (!read) throw needs(format)
  let doc = read.parse(content, page ?? document)
  const loaders = parts('loadOptions')
  for (const name of names) {
    if (!loaders[name]) throw needs(name)
    doc = loaders[name](doc, (extra as Record<string, unknown>)[name])
  }
  doc.check() // text from outside: never skip the schema check
  return doc
}

/** `contentToDOM` / `contentToHTML` options: how to read the content, and `features` (e.g. `{ heading: false }`: left out, as in the editor). */
export interface ShowOptions extends LoadOptions {
  /** Your editor's `features`, so what it has off is left out (`{ heading: false }`: `# Title` stays text). */
  features?: Features
  /** Your editor's `use`: with /core, so its features are read too (the full import reads every feature anyway). */
  use?: EditorOptions['use']
  /**
   * Without a browser (on a server): a document from a server DOM library, e.g. `new JSDOM().window.document`, to
   * read and build the HTML in. In a browser leave it out.
   */
  document?: Document
}

/** Saved JSON, HTML (cleaned) or Markdown → clean HTML with every loaded feature on (so it reads anything they saved), except those `features` turns off. */
export function contentToHTMLWith(content: Content | string, base: Feature<any>[], { use, features, document: page = browserDocument(), ...options }: ShowOptions = {}): string {
  const { available } = useFeatures(base, use)
  const active = allFeaturesOn(available, features)
  return docToHTML(readContent(content, options, createSchema(active), active, page, () => createSchema(allFeaturesOn(available))), page)
}

/** Saved JSON (HTML, Markdown) → its HTML elements, built with DOM calls (no HTML string, no innerHTML), so strict-CSP pages can show it. */
export function contentToDOMWith(content: Content | string, base: Feature<any>[], { use, features, document: page = browserDocument(), ...options }: ShowOptions = {}): DocumentFragment {
  const { available } = useFeatures(base, use)
  const active = allFeaturesOn(available, features)
  return docToFragment(readContent(content, options, createSchema(active), active, page, () => createSchema(allFeaturesOn(available))), page)
}

/** HTML → saved JSON, cleaned like `setContent(html)`, with the schema of these features (the editor's: so it loads there). */
export function htmlToContentWith(html: string, { use, features }: Pick<EditorOptions, 'use' | 'features'>, base: Feature<any>[]): Content {
  if (typeof html !== 'string') throw new TypeError(`htmlToContent needs an HTML text, got ${typeof html}`)
  const { available, values } = useFeatures(base, use, features)
  return docToContent(contentToDoc(html, createSchema(resolveFeatures(values, available))))
}

/** What `repairContent` gives: content that loads in the editor, and the node / mark names that were dropped. */
export interface Repaired {
  /** The content that loads now: save it in place of the old one. */
  content: Content
  /** The names of what was removed (e.g. 'table', 'link'); empty when nothing was. */
  dropped: string[]
}

/** Saved JSON → content that loads with these features (unchanged, `dropped: []`, when it already does). */
export function repairContentWith(content: Content, { use, features }: Pick<EditorOptions, 'use' | 'features'>, base: Feature<any>[]): Repaired {
  const { available, values } = useFeatures(base, use, features)
  const schema = createSchema(resolveFeatures(values, available))
  try {
    return { content: docToContent(contentToDoc(content, schema)), dropped: [] }
  } catch {
    const { doc, dropped } = repairDoc(content, schema, createSchema(allFeaturesOn(available)))
    return { content: docToContent(doc), dropped }
  }
}

/** Array.isArray that also narrows read-only lists (`toolbar: defaultToolbar`). */
const isList = Array.isArray as (value: unknown) => value is readonly unknown[]

/** Plugins from the enabled features (e.g. history), their shortcuts, normal typing keys, and the toolbar. */
function createPlugins(schema: Schema, active: ActiveFeature[], toolbarOption: NonNullable<EditorOptions['toolbar']>, plainText: boolean, files: Set<FilesListener>, doc: Document, editor: () => Editor | undefined): Plugin[] {
  const bar = toolbarOption === true ? {} : isList(toolbarOption) ? { items: toolbarOption } : toolbarOption
  if (bar && bar.position !== undefined && bar.position !== 'top' && bar.position !== 'bottom')
    throw new Error(`toolbar position must be 'top' or 'bottom', got ${String(bar.position)}`)
  const controls = toolbarControls(schema, active)
  // The app's own buttons become toolbar controls like ours (before the features' plugins: the menu bar can list them too)
  const items = bar === false ? undefined : bar.items?.map((item) => (typeof item === 'string' ? item : customButton(item, controls, doc, editor)))
  // A key used by several features (e.g. Enter in lists and checklists): each is tried in feature order until one acts.
  const keys: Record<string, Command> = {}
  for (const { feature, settings } of active) {
    for (const [name, command] of Object.entries(feature.keys?.(schema, settings) ?? {})) keys[name] = keys[name] ? chainCommands(keys[name], command) : command
  }
  return [
    trailingLine(), // first: before table keys
    plainTextPaste(plainText), // before the features' paste handling (document cleanup, uploads)
    fileDrop(files), // pasted / dropped files: to the feature that takes them, else the app (onFiles); the browser never opens them
    steadyCaret(), // the caret stays in the text after a double click; Bold picked before typing stays when the text is clicked again
    ...active.flatMap(({ feature, settings }) => feature.plugins?.(schema, settings, controls) ?? []),
    keymap(keys),
    keymap(baseKeymap),
    ...(bar === false ? [] : [toolbar(controls, items, bar.wrap, bar.position === 'bottom', bar.remove)]),
  ]
}

/** Checks an app's button and adds it to `controls` as a toolbar button; returns its name for the layout. */
function customButton(item: CustomButton, controls: Record<string, ToolbarControl>, doc: Document, editor: () => Editor | undefined): string {
  const { name, title, icon, run, enabled, end } = item ?? ({} as CustomButton)
  if (typeof name !== 'string' || !/^[\w-]+$/.test(name)) throw new TypeError(`A toolbar button needs a name (letters, digits, - or _), got ${JSON.stringify(name)}`)
  if (name in controls) throw new Error(`Toolbar button name "${name}" is already used`)
  if (typeof title !== 'string' || !title) throw new TypeError(`Toolbar button "${name}" needs a title`)
  if (typeof run !== 'function') throw new TypeError(`Toolbar button "${name}" needs a run function`)
  if (enabled !== undefined && typeof enabled !== 'function') throw new TypeError(`Toolbar button "${name}": enabled must be a function`)
  if (end !== undefined && typeof end !== 'boolean') throw new TypeError(`Toolbar button "${name}": end must be true or false`)
  if (icon !== undefined && typeof icon !== 'string' && (icon as Node)?.nodeType !== 1) throw new TypeError(`Toolbar button "${name}": icon must be a text or an element`)
  controls[name] = {
    type: 'button',
    title,
    end,
    // A text icon is set as text, never as HTML; an element is copied into each place it's drawn
    icon: icon === undefined ? '' : typeof icon === 'string' ? doc.createTextNode(icon) : icon,
    label: icon === undefined ? title : undefined,
    run(_state, dispatch) {
      const api = editor() // not yet while the editor is being made: the toolbar checks again once it is
      if (!api || (enabled && !enabled(api))) return false
      if (dispatch) run(api)
      return true
    },
  }
  return name
}

/** The options `createEditor` reads: any other name is a mistake (a typo, or an option that doesn't exist). */
const OPTIONS = ['content', 'use', 'features', 'toolbar', 'frame', 'theme', 'paste', 'limit']

function checkOptions(options: object) {
  for (const [name, value] of Object.entries(options)) {
    if (OPTIONS.includes(name) || value === undefined) continue
    const hint = FEATURE_ORDER.includes(name)
      ? `; a feature goes in features: { ${name}: ... }`
      : /^(min|max)?(height|width|size)$/i.test(name)
        ? "; the size comes from the element's CSS"
        : ''
    throw new Error(`Unknown option "${name}" (options: ${OPTIONS.join(', ')})${hint}`)
  }
}

/** The editor both imports make: `base` = the import's features (every one, or the core ones), `use` adds to them. */
export function createEditorWith(element: HTMLElement, options: EditorOptions, base: Feature<any>[]): Editor {
  checkOptions(options)
  const { available, values } = useFeatures(base, options.use, options.features)
  const { theme, frame = true } = options
  if (theme !== undefined && theme !== 'light' && theme !== 'dark' && theme !== 'auto') throw new Error(`theme must be 'light', 'dark' or 'auto', got ${String(theme)}`)
  if (typeof frame !== 'boolean') throw new Error(`frame must be true or false, got ${String(frame)}`)
  // The top-level limit option is the limit feature's setting (a feature, so /core can leave its code out)
  const active = resolveFeatures(options.limit === undefined ? values : ({ ...values, limit: options.limit } as Features), available)
  const editorSchema = createSchema(active)
  const { paste = {} } = options
  if (typeof paste !== 'object' || paste === null || (paste.plainText !== undefined && typeof paste.plainText !== 'boolean'))
    throw new Error('paste must be an object like { plainText: true }')
  const fileListeners = new Set<FilesListener>()
  const plugins = createPlugins(editorSchema, active, options.toolbar ?? true, paste.plainText ?? false, fileListeners, element.ownerDocument, () => api)
  let api: Editor | undefined // set once made: the app's buttons get it
  // Text formats besides JSON and HTML come from features (markdown), so /core without them doesn't ship their code
  const formats: Record<string, TextFormat> = Object.assign({}, ...active.map(({ feature, settings }) => feature.formats?.(editorSchema, settings)))
  const textFormat = (name: string) => {
    if (!formats[name]) throw new Error(`${name} needs the ${name} feature: features: { ${name}: true } (with /core: use: [${name}])`)
    return formats[name]
  }
  const createState = (content?: Content | string, options?: LoadOptions | null) =>
    EditorState.create({ schema: editorSchema, doc: content === undefined ? undefined : readContent(content, options, editorSchema, active, undefined, () => createSchema(allFeaturesOn(available))), plugins })
  const listeners = new Set<(content: Content) => void>()
  const restarts = new Set<() => void>() // onChange({ wait }) listeners: restart their wait on every edit (no JSON needed)
  const waiting = new Set<() => void>() // onChange({ wait }) calls not made yet: made now (before loading, on destroy)
  const callWaiting = () => [...waiting].forEach((call) => call())
  const focusListeners = new Set<() => void>()
  const blurListeners = new Set<() => void>()
  // The container is the editor's box: its size (height, max-height…) sets the editor's; the text scrolls inside.
  const ownsRoot = !element.classList.contains('editor-root')
  element.classList.add('editor-root')
  const appTheme = element.getAttribute('data-theme')
  if (theme) element.setAttribute('data-theme', theme)
  if (!frame) element.classList.add('editor-no-frame')

  // Screen readers: a multi-line text box, named like the app's box (its aria-labelledby or aria-label), else a default.
  const labelledBy = element.getAttribute('aria-labelledby')
  const name: Record<string, string> = labelledBy ? { 'aria-labelledby': labelledBy } : { 'aria-label': element.getAttribute('aria-label') || 'Rich text editor' }
  let readOnly = false
  const view = new EditorView(element, {
    state: createState(options.content),
    clipboardParser: clipboardParser(editorSchema), // pasted HTML keeps its styles under a strict CSP too
    attributes: (): Record<string, string> => ({
      class: 'editor-content', // our styles hook onto this, with or without the toolbar
      role: 'textbox',
      'aria-multiline': 'true',
      ...name,
      ...(readOnly ? { 'aria-readonly': 'true' } : {}),
    }),
    dispatchTransaction(tr) {
      const state = view.state.apply(tr)
      view.updateState(state)
      if (tr.docChanged) {
        restarts.forEach((restart) => restart())
        if (listeners.size) {
          const content = docToContent(state.doc)
          listeners.forEach((fn) => fn(content))
        }
      }
    },
  })

  let clean = view.state.doc // what was loaded or marked saved (isDirty)

  // Focus in the whole editor box: moving between the text, the toolbar and its popups is not a blur. Checked a moment
  // later, because a popup that closes drops the focus for an instant before giving it back to the text.
  let focused = false
  let checking = 0
  const checkFocus = () => {
    const now = element.contains(element.ownerDocument.activeElement) && element.ownerDocument.hasFocus()
    if (now === focused) return
    focused = now
    ;(now ? focusListeners : blurListeners).forEach((fn) => fn())
  }
  const onFocusChange = () => {
    clearTimeout(checking)
    checking = window.setTimeout(checkFocus)
  }
  element.addEventListener('focusin', onFocusChange)
  element.addEventListener('focusout', onFocusChange)
  const removeTooltips = tooltips(element)
  const listen = <T,>(set: Set<T>, listener: T) => (set.add(listener), () => set.delete(listener))

  api = {
    getContent: () => docToContent(view.state.doc),
    getHTML: () => docToHTML(view.state.doc),
    getText: () => view.state.doc.textBetween(0, view.state.doc.content.size, '\n', (leaf) => leaf.type.spec.leafText?.(leaf) ?? ''),
    // Replaces the document and clears undo history. Does not call onChange listeners (a waiting one first gets the old content).
    getMarkdown: () => textFormat('markdown').serialize(view.state.doc),
    setContent(content, options) {
      const state = createState(content, options) // first (null options = none): bad content throws before anything changes
      callWaiting()
      view.updateState(state)
      clean = view.state.doc
    },
    onChange(listener, { wait = 0 } = {}) {
      if (typeof wait !== 'number' || !(wait >= 0) || wait === Infinity) throw new Error(`onChange wait must be a number of milliseconds (0 or more), got ${String(wait)}`)
      if (!wait) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
      let timer = 0
      const call = () => {
        clearTimeout(timer)
        waiting.delete(call)
        listener(docToContent(view.state.doc))
      }
      const restart = () => {
        clearTimeout(timer)
        timer = window.setTimeout(call, wait)
        waiting.add(call)
      }
      restarts.add(restart)
      return () => {
        clearTimeout(timer)
        waiting.delete(call)
        restarts.delete(restart)
      }
    },
    setEditable(editable) {
      readOnly = !editable
      view.setProps({ editable: () => editable }) // also redraws the attributes (aria-readonly)
    },
    getStats: () => textStats(view.state.doc),
    onFocus: (listener) => listen(focusListeners, listener),
    onBlur: (listener) => listen(blurListeners, listener),
    onFiles: (listener) => listen(fileListeners, listener),
    focus: () => view.focus(),
    insertText(text) {
      if (typeof text !== 'string') throw new TypeError(`insertText needs a text, got ${typeof text}`)
      const { tr } = view.state
      const lineBreak = editorSchema.nodes.hard_break
      if (tr.selection.$from.parent.type.spec.code) tr.insertText(text)
      else
        text.split(/\r\n?|\n/).forEach((line, i) => {
          if (i) lineBreak ? tr.replaceSelectionWith(lineBreak.create()) : tr.insertText(' ') // `lineBreak: false`: a space
          if (line) tr.insertText(line)
        })
      if (tr.docChanged) view.dispatch(tr.scrollIntoView())
    },
    isEmpty() {
      const { doc } = view.state
      return doc.childCount === 1 && doc.firstChild!.type === editorSchema.nodes.paragraph && doc.firstChild!.content.size === 0
    },
    isDirty: () => !view.state.doc.eq(clean),
    markClean() {
      clean = view.state.doc
    },
    destroy() {
      callWaiting() // a pending auto-save still happens
      listeners.clear()
      restarts.clear()
      focusListeners.clear()
      blurListeners.clear()
      fileListeners.clear()
      clearTimeout(checking)
      element.removeEventListener('focusin', onFocusChange)
      element.removeEventListener('focusout', onFocusChange)
      removeTooltips()
      view.destroy()
      if (ownsRoot) element.classList.remove('editor-root')
      if (!frame) element.classList.remove('editor-no-frame')
      if (theme) appTheme === null ? element.removeAttribute('data-theme') : element.setAttribute('data-theme', appTheme)
    },
  }
  // The app's own toolbar buttons: checked again now that they can get the editor (only then: a big document counts again)
  const bar = options.toolbar
  const items = isList(bar) ? bar : bar && typeof bar === 'object' ? bar.items : undefined
  if (items?.some((item) => typeof item !== 'string')) view.updateState(view.state)
  return api
}
