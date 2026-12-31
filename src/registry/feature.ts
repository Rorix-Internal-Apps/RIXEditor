import type { MarkSpec, Node as ProseMirrorNode, NodeSpec, Schema } from 'prosemirror-model'
import type { Command, EditorState, Plugin } from 'prosemirror-state'

/** An icon button, e.g. Bold. */
export interface ToolbarButton {
  type: 'button'
  /** Our own SVG (an HTML string, constants only), or an app's node (a custom button: copied, never parsed). */
  icon: string | Node
  /** Tooltip and aria-label, e.g. 'Bold (Ctrl/Cmd+B)'. */
  title: string
  /** A short word shown next to the icon, e.g. 'AI' (set as text). Without it the button is icon-only. */
  label?: string
  run: Command
  /** Shown as "on" (aria-pressed) when this returns true. */
  active?: (state: EditorState) => boolean
  /** Stays usable in read-only mode (it doesn't change the document, e.g. fullscreen). */
  readOnly?: boolean
  /** Stays usable while the text is hidden by another view (e.g. source view): the Source and Fullscreen buttons. */
  whileTextHidden?: boolean
  /** Drawn at the right end of the toolbar and never moved into the ⋮ menu (an app's Send button). */
  end?: boolean
}

export interface DropdownOption {
  label: string
  className?: string
  /** Show the label inside a `<span>` with this (app's) CSS class, as a preview of its look, e.g. a Styles option. */
  previewClass?: string
  /** Inline preview style for the option, e.g. { fontSize: '18px' }. Set via element.style, never as HTML. */
  style?: Partial<CSSStyleDeclaration>
  /** Draw the option as a colour swatch (label becomes its tooltip/aria-label). */
  color?: string
  /** Draw the option as a small tile showing this text, e.g. a character or emoji to insert (set as text, never HTML). */
  text?: string
  /** Options with a group are shown under a heading per group, with a row of group tabs that jump to it. */
  group?: string
  /** Draw the option as a picture tile, e.g. a list style preview (label becomes its tooltip/aria-label). Our own constant SVG only. */
  icon?: string
  /** Draw a line above this option, to start a new group in the menu. */
  divider?: boolean
  /** A second, smaller line under the label, e.g. what a template contains. Set as text, never HTML. */
  description?: string
  /** A short text before the label, e.g. an emoji icon from the config. Set as text, never HTML. */
  symbol?: string
  run: Command
  /** Shown as the current option (aria-checked). Without it the option is an action (role menuitem), e.g. a template to insert. */
  active?: (state: EditorState) => boolean
}

/**
 * A dropdown menu, e.g. Paragraph / Heading 1–3. Its button shows the active option's label,
 * or `icon` when given (then `indicator` can show the current colour under the icon).
 */
export interface ToolbarDropdown {
  type: 'dropdown'
  /** aria-label of the dropdown button, e.g. 'Heading'. */
  title: string
  options: DropdownOption[]
  /** Extra CSS class on the dropdown, e.g. to set its width. */
  className?: string
  /**
   * What the button says while the first option ("Default", "Normal": no value) is current, e.g. 'Font', so the button
   * tells what it is before anything is picked; a picked option shows its own label ("Georgia").
   */
  unset?: string
  icon?: string
  /** The current colour, drawn as a bar under the icon. */
  indicator?: (state: EditorState) => string | null
  /** Inputs under the options (number boxes, on/off switches), with an optional small heading. */
  fields?: DropdownField[]
  fieldsTitle?: string
  /** Joined to the button before it (e.g. the list style ▾ right after its list button), as one split button. */
  split?: boolean
  /** Adds a 'Custom…' option that opens the browser's colour picker and runs this with the chosen #rrggbb. */
  custom?: (color: string) => Command
  /** A size picker instead of options (e.g. a table's rows × columns): hovering or arrow keys choose, a click or Enter runs `run(rows, cols)`. */
  grid?: { rows: number; cols: number; run: (rows: number, cols: number) => Command }
  /** A search box at the top of the menu (this is its placeholder): typing hides options whose label and description don't contain the text. */
  search?: string
}

/**
 * A small toolbar above part of the document while the cursor is in it (e.g. table tools). Alt+F10 moves focus into it.
 * A feature adds it to its `plugins` with `contextToolbar(spec)` (engine/toolbar.ts), so apps without such a feature don't ship it.
 */
export interface ContextToolbar {
  /** aria-label of the bar, e.g. 'Table'. */
  label: string
  /** The part of the document it belongs to (it's drawn under it), or null to hide the bar. */
  range: (state: EditorState) => { from: number; to: number } | null
  controls: ToolbarControl[]
}

/**
 * A setting stored on blocks (e.g. alignment on paragraphs and headings), written as inline CSS in HTML.
 * The core adds it to the blocks in `nodes`, or else to every block whose spec has `textStyles: true`.
 */
export interface BlockStyle {
  /** The block types that get it, e.g. ['bullet_list']. Default: every block with `textStyles: true` (paragraph, heading). */
  nodes?: string[]
  /** The value meaning "not set" (nothing in the HTML). */
  default: unknown
  /** Throws on a value that isn't allowed (checked when loading JSON). */
  validate: (value: unknown) => void
  /** Reads the value from a loaded/pasted HTML element; returns `default` for anything not allowed. */
  parse: (dom: HTMLElement) => unknown
  /** The CSS for the HTML output, e.g. 'text-align: center'. */
  css?: (value: unknown) => string
  /** Or HTML attributes for the output, e.g. { reversed: '' } (when it isn't CSS). */
  attrs?: (value: unknown) => Record<string, string>
}

/**
 * An input shown under a dropdown's options, e.g. a list's "Start at" number. Hidden while `value` returns null
 * (e.g. the cursor isn't in a numbered list). Changing it runs `run(newValue)` and keeps the menu open.
 */
export type DropdownField =
  | { type: 'number'; label: string; min?: number; value: (state: EditorState) => number | null; run: (value: number) => Command }
  | { type: 'switch'; label: string; value: (state: EditorState) => boolean | null; run: (on: boolean) => Command }
  | { type: 'text'; label: string; placeholder?: string; value: (state: EditorState) => string | null; run: (value: string) => Command }

export type ToolbarControl = ToolbarButton | ToolbarDropdown

/**
 * A key with no button, for the keyboard shortcuts help: [group, what it does, keys], e.g.
 * ['While typing', 'Insert menu', '/']. A feature lists them in one of its plugins' spec: `new Plugin({ shortcuts: [...] })`.
 * Keys are written like tooltips: 'Ctrl/Cmd+Shift+Z' (shown as ⌘⇧Z on a Mac).
 */
export type Shortcut = [group: 'Text' | 'Blocks & lists' | 'Editing' | 'While typing' | 'Moving around', label: string, keys: string]

/**
 * One editor feature, all in one file. The core only reads this shape, so adding a feature
 * never means editing the core. Fill in only the parts the feature needs.
 * `S` = the feature's settings, made from the user's config value by `settings`.
 */
export interface Feature<S = true> {
  /** The config key: 'underline' → `features: { underline: true }`. */
  name: string
  /** true = on unless the user sets `false` (core features). false = opt-in (new features). */
  defaultOn: boolean
  /** Turns the user's value (`true` or an options object) into settings. Throw on a bad value. Without it: `true`. */
  settings?: (value: unknown) => S
  /** Document parts (blocks) this feature adds to the schema. */
  nodes?: (settings: S) => Record<string, NodeSpec>
  /** Text styles this feature adds to the schema. */
  marks?: (settings: S) => Record<string, MarkSpec>
  /** Settings this feature adds to paragraphs and headings (e.g. `align`). */
  blockStyles?: (settings: S) => Record<string, BlockStyle>
  /** Keyboard shortcuts, e.g. { 'Mod-u': ... }. A key several features use is tried in feature order (`featureList`) until one acts. */
  keys?: (schema: Schema, settings: S) => Record<string, Command>
  /** Extra ProseMirror plugins, e.g. undo history. `controls` = every enabled feature's toolbar controls (for the menu bar). */
  plugins?: (schema: Schema, settings: S, controls: Record<string, ToolbarControl>) => Plugin[]
  /** Toolbar controls by toolbar name (the names in `ToolbarItem`). */
  toolbar?: (schema: Schema, settings: S) => Record<string, ToolbarControl>
  /**
   * Text formats this feature reads and writes, by name (e.g. 'markdown': `setContent(text, { format })`, `getMarkdown()`).
   * `parse` gets text from outside: the editor checks the result (`doc.check()`).
   */
  formats?: (schema: Schema, settings: S) => Record<string, TextFormat>
  /**
   * Options for loading a text format, by option name (e.g. `mentions`: `setContent(text, { format, mentions })`,
   * `contentToDOM`): each gets the parsed document and the app's value, and returns the document to load (checked after).
   */
  loadOptions?: (schema: Schema, settings: S) => Record<string, (doc: ProseMirrorNode, value: unknown) => ProseMirrorNode>
  /**
   * Settings that accept every safe value any editor of this feature could have saved (any colour, size, font…), for
   * reading content that is only shown or rescued (`contentToHTML`, `contentToDOM`, `repairContent`), never for an
   * editor. Without it: the settings of `true`.
   */
  readAll?: S
  /**
   * Changes HTML from outside before the schema reads it, on every load, show and paste (e.g. another editor's
   * colours or classes → ours). `root` is in an inert document (never the page); the schema still checks the result.
   */
  readHTML?: (settings: S) => (root: ParentNode) => void
  /**
   * Changes every node and mark spec once all features have added theirs (e.g. keepUnknown adds an attribute to each).
   * `schema()` is the finished schema: call it only inside parse / render callbacks, which run after it is built.
   */
  everySpec?: (settings: S, schema: () => Schema) => { node?: (name: string, spec: NodeSpec) => NodeSpec; mark?: (name: string, spec: MarkSpec) => MarkSpec }
}

/** A text format besides JSON and HTML (see `Feature.formats`). */
export interface TextFormat {
  /** `page`: the document to build elements in (the browser's, or a server DOM's). */
  parse: (text: string, page: Document) => ProseMirrorNode
  serialize: (doc: ProseMirrorNode) => string
}

/** A feature that is on in one editor, with its settings. (`any`: each feature has its own settings type.) */
export type ActiveFeature = { feature: Feature<any>; settings: any }
