import { tooltips } from './core/tooltip.js'
import { EditorState, type Command, type Plugin } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, chainCommands } from 'prosemirror-commands'
import type { Schema } from 'prosemirror-model'
import { createSchema } from './core/schema.js'
import { toolbar, toolbarControls } from './core/toolbar.js'
import { plainTextPaste, textStats, trailingLine } from './core/helpers.js'
import { fileDrop, type FilesListener } from './core/upload.js'
import type { Limit } from './features/limit.js'
import { allFeaturesOn, resolveFeatures, type Features, type ToolbarItem } from './config.js'
import type { ActiveFeature, Feature, TextFormat } from './features/feature.js'
import { type Content, clipboardParser, contentToDoc, docToContent, docToFragment, docToHTML } from './content.js'

// The editor itself, shared by both entries: index.ts (every feature) and core-entry.ts (basics + `use`).
// `available` = the feature code that entry loaded.

export interface EditorOptions {
  /** Starting content: saved JSON ({ version, doc }) or an HTML string. */
  content?: Content | string
  /** Which editing features are on. Every feature is on by default; set one to `false` to remove it. */
  features?: Features
  /**
   * The toolbar. `true` (default) = standard layout. `false` = no toolbar (keyboard shortcuts still work).
   * A list = your own buttons in your own order, '|' for a separator: `['bold', 'italic', '|', 'undo', 'redo']`.
   * An object = `{ items?, wrap? }`: buttons that don't fit on one row go into a "More" (⋮) menu; `wrap: true` wraps them
   * onto more rows instead while the toolbar is at least 600px wide (narrower, e.g. on phones, it stays one row).
   */
  toolbar?: boolean | ToolbarItem[] | { items?: ToolbarItem[]; wrap?: boolean }
  /**
   * Colours: 'light', 'dark' or 'auto' (follows the system setting). Without it the editor follows the page's CSS
   * color-scheme (light on most pages). Sets `data-theme` on the element, which the app may also change later.
   */
  theme?: 'light' | 'dark' | 'auto'
  /**
   * Paste. Ctrl/Cmd+Shift+V always pastes plain text (Safari: Cmd+Option+Shift+V). `{ plainText: true }` = every paste
   * is plain text: only the words, each line a paragraph (e.g. for a comment box).
   */
  paste?: { plainText?: boolean }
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
   * `{ format: 'markdown' }`: the string is Markdown (needs the `markdown` feature), cleaned the same way.
   * Throws on JSON that doesn't fit the schema or has an unknown version. Clears undo history.
   */
  setContent(content: Content | string, options?: { format?: 'html' | 'markdown' }): void
  /**
   * Called after every edit (typing, toolbar, undo/redo) with the new JSON (not when content is loaded). Returns a function
   * that removes the listener. `{ wait: 1000 }` = once the edits pause for that many milliseconds, with the latest
   * content (for auto-save). A waiting call is never lost: it is made before `setContent` loads other content and on
   * `destroy()`; removing the listener cancels it.
   */
  onChange(listener: (content: Content) => void, options?: { wait?: number }): () => void
  /**
   * `false` = read-only: the text can be read, selected and copied, but not changed; editing buttons are disabled and
   * links open. `true` = editable again.
   */
  setEditable(editable: boolean): void
  /** Words and characters (spaces included) in the document, e.g. for a counter or a limit. */
  getStats(): { words: number; characters: number }
  /** Called when the focus comes into the editor (text, toolbar or its popups). Returns a function that removes the listener. */
  onFocus(listener: () => void): () => void
  /** Called when the focus leaves the whole editor (not when it moves to the toolbar or a popup). Returns a remover. */
  onBlur(listener: () => void): () => void
  /**
   * Pasted or dropped files that no feature takes (image / file uploads take theirs first) go to `listener` instead of
   * the editor, e.g. to the app's own attachment tray: `how` is 'paste' or 'drop'. Without a listener a dropped file
   * shows "this file type isn't allowed". A paste with text (Word adds a picture of the copied text) pastes the text.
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
  destroy(): void
}

/** Saved JSON → clean HTML with a schema of every loaded feature (so it reads anything those features saved). */
export const contentToHTMLWith = (content: Content, available: Feature<any>[]): string =>
  docToHTML(contentToDoc(content, createSchema(allFeaturesOn(available))))

/** Saved JSON → its HTML elements, built with DOM calls (no HTML string, no innerHTML), so strict-CSP pages can show it. */
export const contentToDOMWith = (content: Content, available: Feature<any>[]): DocumentFragment =>
  docToFragment(contentToDoc(content, createSchema(allFeaturesOn(available))))

/** Plugins from the enabled features (e.g. history), their shortcuts, normal typing keys, and the toolbar. */
function createPlugins(schema: Schema, active: ActiveFeature[], toolbarOption: NonNullable<EditorOptions['toolbar']>, plainText: boolean, files: Set<FilesListener>): Plugin[] {
  const bar = toolbarOption === true ? {} : Array.isArray(toolbarOption) ? { items: toolbarOption } : toolbarOption
  const controls = toolbarControls(schema, active)
  // A key used by several features (e.g. Enter in lists and checklists): each is tried in feature order until one acts.
  const keys: Record<string, Command> = {}
  for (const { feature, settings } of active) {
    for (const [name, command] of Object.entries(feature.keys?.(schema, settings) ?? {})) keys[name] = keys[name] ? chainCommands(keys[name], command) : command
  }
  return [
    trailingLine(), // first: before table keys
    plainTextPaste(plainText), // before the features' paste handling (Word cleanup, uploads)
    fileDrop(files), // pasted / dropped files: to the feature that takes them, else the app (onFiles); the browser never opens them
    ...active.flatMap(({ feature, settings }) => feature.plugins?.(schema, settings, controls) ?? []),
    keymap(keys),
    keymap(baseKeymap),
    ...(bar === false ? [] : [toolbar(controls, bar.items, bar.wrap)]),
  ]
}

export function createEditorWith(element: HTMLElement, options: EditorOptions, available: Feature<any>[]): Editor {
  const { theme } = options
  if (theme !== undefined && theme !== 'light' && theme !== 'dark' && theme !== 'auto') throw new Error(`theme must be 'light', 'dark' or 'auto', got ${String(theme)}`)
  // The top-level limit option is the limit feature's setting (a feature, so /core can leave its code out)
  const active = resolveFeatures(options.limit === undefined ? options.features : { ...options.features, limit: options.limit } as Features, available)
  const editorSchema = createSchema(active)
  const { paste = {} } = options
  if (typeof paste !== 'object' || paste === null || (paste.plainText !== undefined && typeof paste.plainText !== 'boolean'))
    throw new Error('paste must be an object like { plainText: true }')
  const fileListeners = new Set<FilesListener>()
  const plugins = createPlugins(editorSchema, active, options.toolbar ?? true, paste.plainText ?? false, fileListeners)
  // Text formats besides JSON and HTML come from features (markdown), so /core without them doesn't ship their code
  const formats: Record<string, TextFormat> = Object.assign({}, ...active.map(({ feature, settings }) => feature.formats?.(editorSchema, settings)))
  const textFormat = (name: string) => {
    if (!formats[name]) throw new Error(`${name} needs the ${name} feature: features: { ${name}: true } (with /core: use: [${name}])`)
    return formats[name]
  }
  const toDoc = (content: Content | string, format = 'html') => {
    if (format === 'html') return contentToDoc(content, editorSchema)
    if (format !== 'markdown') throw new Error(`format must be 'html' or 'markdown', got ${String(format)}`)
    if (typeof content !== 'string') throw new TypeError(`${format} content must be a text`)
    const doc = textFormat(format).parse(content)
    doc.check() // text from outside: never skip the schema check
    return doc
  }
  const createState = (content?: Content | string, format?: string) =>
    EditorState.create({ schema: editorSchema, doc: content === undefined ? undefined : toDoc(content, format), plugins })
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

  return {
    getContent: () => docToContent(view.state.doc),
    getHTML: () => docToHTML(view.state.doc),
    getText: () => view.state.doc.textBetween(0, view.state.doc.content.size, '\n', (leaf) => leaf.type.spec.leafText?.(leaf) ?? ''),
    // Replaces the document and clears undo history. Does not call onChange listeners (a waiting one first gets the old content).
    getMarkdown: () => textFormat('markdown').serialize(view.state.doc),
    setContent(content, { format } = {}) {
      const state = createState(content, format) // first: bad content throws before anything changes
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
      if (theme) appTheme === null ? element.removeAttribute('data-theme') : element.setAttribute('data-theme', appTheme)
    },
  }
}
