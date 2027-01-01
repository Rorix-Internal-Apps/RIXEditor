# RIXEditor: the full guide

Everything in detail. New here? Start with the [README](../README.md).

- [Install and methods](#install-and-methods)
- [Use it in your app](#use-it-in-your-app)
- [Two ways to import: everything, or only what you use](#two-ways-to-import-everything-or-only-what-you-use)
- [Without a build tool](#without-a-build-tool)
- [Strict security (Content Security Policy)](#strict-security-content-security-policy)
- [Size](#size)
- [Theme: light, dark and your own colours](#theme-light-dark-and-your-own-colours)
- [Configuration](#configuration)
- [Mentions](#mentions)
- [Image upload](#image-upload)
- [File attachments](#file-attachments)
- [Link preview](#link-preview)
- [AI assistant](#ai-assistant)
- [Character and word limit](#character-and-word-limit)
- [Paste from other sites](#paste-from-other-sites)
- [Paste as plain text](#paste-as-plain-text)
- [Enter sends (chat)](#enter-sends-chat)
- [Chat box layouts](#chat-box-layouts)
- [Markdown](#markdown)
- [Accessibility (keyboard and screen readers)](#accessibility-keyboard-and-screen-readers)
- [HTML without an editor](#html-without-an-editor)
- [Features](#features)

## Install and methods

```sh
npm install @rorix/rixeditor
```

```js
import '@rorix/rixeditor/style.css' // required, see below
import { createEditor } from '@rorix/rixeditor'

const editor = createEditor(document.getElementById('editor'), { content: savedJson }) // JSON or HTML string
const stop = editor.onChange((json) => save(json)) // after every edit (not when content is loaded)
editor.onChange((json) => save(json), { wait: 1000 }) // auto-save: once typing pauses 1 s, with the latest content
editor.getContent()            // { version: 1, doc: {...} }: save this
editor.getHTML()               // clean HTML, e.g. '<h1>Title</h1><p>Text</p>'
editor.getText()               // plain text, one line per block, e.g. 'Title\nText' (search, previews, SMS)
editor.setContent(otherJson)   // replaces the document, clears undo history (does not call onChange)
editor.setContent('<p>Hi</p>') // HTML is cleaned: scripts, images, styles, unknown tags are removed
editor.setContent('**Hi**', { format: 'markdown' }) // Markdown (markdown feature), cleaned the same way
editor.getMarkdown()           // the document as Markdown (markdown feature), e.g. for chat messages
editor.setEditable(false)      // read-only (true = editable again)
editor.getStats()              // { words: 12, characters: 64 }
editor.onFocus(() => {})       // the focus came into the editor (returns a remover, like onChange)
editor.onBlur(() => save())    // the focus left the whole editor (moving to its toolbar or popups doesn't count)
editor.focus()                 // focus the text, the cursor where it was (e.g. after a click on your Send button)
editor.insertText('😀')        // types at the cursor, replacing the selection; one Undo step (a new line = a line break)
editor.onFiles((files, how) => tray.add(files)) // pasted / dropped files no feature takes: to your own attachment tray
editor.setContent('')          // empty the editor (e.g. after sending a message)
editor.isEmpty()               // true when it's one empty paragraph, e.g. to disable a Send button
editor.isDirty()               // changed since loading or markClean()? (back to the same text = not dirty)
editor.markClean()             // after you saved: isDirty() is false until the next change
stop()                         // stop listening
editor.destroy()               // a waiting auto-save (wait) is made first
```

## Use it in your app

The editor is plain JavaScript and works the same with any framework, or none. These rules fit every app:

```js
import { createEditor } from '@rorix/rixeditor'

let editor = null                       // a plain variable, not reactive state

function open(element, saved) {         // when the element is on the page
  editor = createEditor(element, { content: saved })
}

function close() {                      // when the element is removed
  editor?.destroy()
  editor = null
}

// Leaving the page or view: ask first when there are unsaved changes
const mayLeave = () => !editor?.isDirty() || confirm('Leave without saving?')
```

- **Create once the element is on the page, destroy when it goes.** `destroy()` removes everything the editor added.
  Creating it again on the same element (some apps mount views twice in development) is fine after a `destroy()`.
- **The element belongs to the editor.** Give it an empty element and don't let your app render anything inside it.
- **Keep the editor object in a plain variable,** not in your app's reactive state or store: it changes on every key
  and doesn't need to be watched. Put what you show (word count, "unsaved" badge) in your state from `onChange`.
- **Saving:** `onChange(save, { wait: 1000 })` saves once typing pauses; `isDirty()` / `markClean()` drive "unsaved
  changes" warnings.
- **Styles:** add `@rorix/rixeditor/style.css` to your app's styles, before your own CSS (your classes then win).
- **Faster first page:** load the editor only on the pages that use it (a lazy-loaded route or a dynamic
  `import('@rorix/rixeditor')`). In one test app this cut the first page from 824 kB to 83 kB.
- **Server-side rendering:** importing the package on the server is safe (it touches no `document` until you call
  it). Create the editor in the browser only; `contentToHTML` also runs on the server (see [HTML on your server](#html-without-an-editor)).
- **Vite with lazy-loaded pages:** if the first load shows "504 (Outdated Optimize Dep)", list the package for Vite's
  pre-bundling: `optimizeDeps: { include: ['@rorix/rixeditor', '@rorix/rixeditor/features'] }` in `vite.config`
  (add `/core` if you use it).

## Two ways to import: everything, or only what you use

**1. Everything included** (simplest). Every feature is in the package; `features` turns them on and off:

```js
import { createEditor } from '@rorix/rixeditor'
createEditor(el, { features: { table: true, link: true } })
```

**2. Only what you use** (smallest bundle). `/core` has the core features (paragraphs, headings, bold, italic, lists,
line break, undo/redo); add other features with `use`, imported from `/features`. Only those end up in your app:

```js
import { createEditor } from '@rorix/rixeditor/core'
import { table, image, link } from '@rorix/rixeditor/features'

createEditor(el, {
  use: [table, image, link],                   // each one listed is on
  features: { image: { upload: myAdapter } },  // settings, or false to turn one off, same as with the full import
})
```

- The editor, its methods, the options and the saved JSON are the same both ways: **the same options object works
  with either import**, `use` included. With the full import, `use` turns those features on, but it doesn't make
  that import smaller: the import line decides the download, the options decide what's on.
- **One rule:** import everything from the path your `createEditor` comes from. `contentToHTML`, `contentToDOM`,
  `htmlToContent` and `repairContent` are in both; your code editor lists both, so pick the one that matches. With
  `/core`, pass them the same `use` as your editor (keep the list in one place: `const use = [table, image]`).
- The order of `use` doesn't matter. A feature named in `features` but not in `use` throws
  `"table" is not loaded: import { table } from '@rorix/rixeditor/features' and add it to use`.
- Feature names in `/features` are the same as the `features` keys (`textColor`, `codeBlock`, `dragHandle`…).
**Presets** (ready-made groups, in `use` with either import): `essentials`, `standard` and `allFeatures`, imported from `/features` like a feature.

```js
import { createEditor } from '@rorix/rixeditor/core'
import { standard, image } from '@rorix/rixeditor/features'

createEditor(el, {
  use: [standard, image],                      // or [...standard, image]: both work
  features: {
    table: false,                              // turn off one feature of the preset
    placeholder: 'Write your article…',        // settings, as usual
    image: { upload: myAdapter },
  },
})
```

- `essentials` (comments, notes): underline, strikethrough, link, autoLink, blockquote, horizontalLine, removeFormat,
  pasteFromDocuments, placeholder.
- `standard` (articles, documents): `essentials` + textColor, highlight, alignment, checklist, codeBlock, table,
  specialCharacters, findReplace, wordCount.
- `allFeatures`: every feature. "Everything except a few": `use: [allFeatures]` and `features: { emoji: false, columns: false }`.
  About the size of the full import (~85 kB).

```js
import { allFeatures } from '@rorix/rixeditor/features'

createEditor(el, {
  use: [allFeatures],
  features: { emoji: false, image: { upload: myAdapter } },   // a few off; the data ones get their data
})
```

- Features that need data from your app (image, file, mentions, templates, styles) are not in `essentials` or
  `standard`: add them yourself. In `allFeatures` they do nothing until you give them their data (image inserts by address,
  mentions shows no suggestions, templates and styles have no list).
- A feature turned off with `false` is still downloaded (it's part of the preset). For the smallest bundle, list
  features one by one instead.
- A feature in both a preset and `use` is loaded once.

- Size (our code, gzip; ProseMirror comes on top): `/core` alone about 22 kB, with a table about 27 kB,
  with `essentials` about 28 kB, with `standard` about 40 kB, with `allFeatures` about 85 kB, the full import about 85 kB. `npm run build` checks that `/core` stays under 22 kB.
  What an app really downloads (minified, gzip, ProseMirror included): about 92 kB for the core features, 122 kB with
  `standard`, 166 kB with everything (`npm run sizes:demo` measures these for the demo site).

## Without a build tool

For pages without Vite, webpack or another bundler, the package has a browser build in `dist/browser/`: plain ES
modules with ProseMirror inside and no bare imports (`import … from 'prosemirror-state'` needs a bundler or an import
map). Serve the files from your own site (copy `node_modules/@rorix/rixeditor/dist/browser/` and `dist/style.css`) or
use a CDN:

```html
<link rel="stylesheet" href="/vendor/rixeditor/style.css" />
<div id="editor" aria-label="Message"></div>
<script type="module" src="/js/app.js"></script>
```

```js
// /js/app.js
import { createEditor } from '/vendor/rixeditor/browser/core.js'
import { mentions, strikethrough } from '/vendor/rixeditor/browser/features.js'

const editor = createEditor(document.getElementById('editor'), { use: [mentions, strikethrough], features: { mentions: { /* … */ } } })
```

- Three entries, as with npm: `index.js` (every feature), `core.js` (the core features + `use`) and `features.js` (the
  opt-in features and presets). They share their chunks in `chunks/`, so ProseMirror is downloaded once; keep the
  folder together.
- `core.js` alone is about 90 kB (gzip, ProseMirror included); `features.js` brings every opt-in feature
  (about 64 kB more), whichever you `use`. With a bundler, `@rorix/rixeditor/core` stays the smaller choice.
- It runs under a strict Content Security Policy too: see the next section.

## Strict security (Content Security Policy)

Every feature works under a strict policy such as
`default-src 'self'; script-src 'self'; style-src 'self'`: no inline scripts, no `unsafe-eval`, no `'unsafe-inline'`
for styles, no import map, no nonce.

- **Styles are set through the browser's style API** (`element.style`), never as a `style="…"` attribute or a
  `<style>` element, which such a policy blocks. So text colour, highlight, font, font size, alignment, line
  height, indent, image and video size / position, columns, table column widths and print page numbers all work.
- **Loading and pasting HTML keep their styles.** Chrome and Safari don't read the styles of HTML parsed under such
  a policy, so the editor reads them from the `style` attribute itself. Only the styles the editor knows are kept,
  with their values checked, as always.
- **Console messages you may see:** while it reads styled HTML (`setContent(html)`, a paste from a web page or a word processor),
  Chrome and Safari log "Applying inline style violates…" / "Refused to apply a stylesheet…" for that HTML. That is
  the browser refusing the HTML's own styles in its throwaway copy; the editor still gets them, and nothing is lost.
  If your policy has `report-uri` / `report-to`, these show up there too.
- **Showing saved messages:** use `contentToDOM(saved)` (no HTML string, no `innerHTML`; see
  "HTML without an editor"). `element.innerHTML = contentToHTML(saved)` also works, but a strict policy then drops
  its styles (colours, sizes, alignment).
- The stylesheet is a file (`style.css`), so `style-src 'self'` allows it; serve it from your own site.

## Size

The editor takes the size of the element you give to `createEditor`. Set it with normal CSS in your app; the toolbar stays on top and the text scrolls inside.

```css
#editor { height: 400px; }                          /* always 400px, text scrolls inside */
#editor { min-height: 200px; max-height: 600px; }   /* grows with the text, scrolls after 600px */
/* nothing set: grows with the text (minimum 10rem) */
```

Any unit works (`%`, `vh`, a flex or grid cell), and the editor follows when the element changes size. The editor adds the class `editor-root` to the element (removed by `destroy()`); its defaults have zero specificity, so your own rules always win.

Let users drag the height (only when you haven't fixed it): `#editor { resize: vertical; overflow: hidden; }`. Note that `overflow: hidden` can cut off long toolbar menus in a very short editor.

## Theme: light, dark and your own colours

```js
createEditor(el, { theme: 'dark' }) // 'light', 'dark' or 'auto' (follows the phone / computer setting)
```

Without `theme` the editor follows your page's CSS `color-scheme` (light on most pages; `:root { color-scheme: light dark }` makes it follow the system). The option sets `data-theme` on the element: you can also change that attribute yourself later, e.g. from your app's theme switch.

### Your brand colour and rounded corners: two lines

```css
#editor {
  --re-color: #c23a57;   /* one brand colour: buttons, links, selected items, checkboxes */
  --re-radius: 12px;     /* the box's corners (default 4px) */
  height: 420px;         /* size: your own CSS (see Size) */
}
```

The editor works out every shade it needs from `--re-color` (hover, soft backgrounds, borders, links), lighter in the dark theme. Pick a colour that white text is readable on (contrast 4.5:1, e.g. checked with any contrast checker): then every shade meets WCAG AA in both themes. Set it on a parent (`body`) to colour every editor on the page.

### Every variable

For exact control, every colour, the fonts and the text area's padding are CSS variables too (they win over `--re-color`). Set any of them on the editor's element (or `.editor-root` for every editor); `light-dark(light, dark)` gives one value per theme:

```css
.my-editor {
  --re-accent: light-dark(#c2255c, #f06595);   /* focus rings, selection, handles */
  --re-accent-soft: light-dark(#ffe3ec, #4a1f30);
  --re-primary: #c2255c;                         /* main buttons (white text) */
}
```

| Variable | Used for |
| --- | --- |
| `--re-bg` | text area, menus, popups |
| `--re-surface` | toolbar, menu bar, footer, upload box |
| `--re-subtle-bg` | code, code blocks, table header cells |
| `--re-hover`, `--re-active` | hovered / pressed buttons and items |
| `--re-text`, `--re-text-muted`, `--re-text-faint` | text; hints and labels; placeholder and disabled |
| `--re-border`, `--re-border-soft`, `--re-border-strong` | editor frame; menu edges and dividers; table, quote and line borders |
| `--re-input-border` | text boxes and switches |
| `--re-accent`, `--re-accent-text`, `--re-accent-soft`, `--re-accent-border` | focus rings and handles; selected item text; selected / "on" background; its edge |
| `--re-focus-border`, `--re-focus-ring` | the text box while it has focus: its border, and the glow around it (`--re-focus-ring: none` = no glow; the border still shows focus) |
| `--re-primary`, `--re-primary-hover`, `--re-on-primary` | main buttons (Insert, Save) and their text |
| `--re-link` | links |
| `--re-danger`, `--re-danger-bg`, `--re-danger-border` | errors, Remove buttons, failed uploads |
| `--re-bookmark` | bookmark flags |
| `--re-callout-info`, `-tip`, `-warning`, `-error` (+ `-bg` each) | callout icon and border; callout background |
| `--re-highlight-text` | text on a highlight (#222 in both themes, so it stays readable on light highlights in dark mode) |
| `--re-match`, `--re-match-current` | find matches |
| `--re-shadow-color`, `--re-swatch-border` | popup shadows; colour swatch edges |
| `--re-mention-color` | mention chips (a trigger's `color` wins) |
| `--re-file-pdf`, `-doc`, `-sheet`, `-slides`, `-archive`, `-image`, `-other` | file chip tiles by type |
| `--re-font-ui`, `--re-font-mono` | popups, find panel and footer; code |
| `--re-color` | one brand colour: the accent, primary and link shades follow it (not set by default) |
| `--re-radius` | the editor box's corners |
| `--re-content-padding` | the text area's padding |

The defaults meet WCAG AA contrast in both themes (a test checks it). Colours people pick for their text (text colour, highlight) are content: they stay as chosen in both themes. Highlighted text without a text colour is dark (`--re-highlight-text`) in both themes, so it stays readable on the light highlight colours.

## Configuration
The core features are on by default: paragraphs, headings, bold, italic, lists, line break, undo/redo, and `keepUnknown`: HTML that no feature reads (a `class`, a `<span class="marker">`, an `<aside>` box, `<video>`) is kept on load and paste, cleaned and still editable; `keepUnknown: false` drops it. Turn off what a screen doesn't need with `false`. Every other feature is opt-in: turn it on with `true`, or give its settings with an object.

The options are `content`, `use`, `features`, `toolbar`, `frame`, `theme`, `paste` and `limit`. Any other name throws
at once (`Unknown option "featurs"`), so a typo or an option that doesn't exist never fails quietly; a feature's name
there says it goes in `features`, and a size (`height`) that the size comes from your CSS.

```js
createEditor(el, {
  content: savedJson,
  toolbar: true,                      // false = no toolbar (shortcuts still work), a list, or { items, wrap } (below)
  features: {
    bold: true,
    italic: true,
    heading: { levels: [1, 2] },      // true = H1–H3; any of 1–6; false = no headings
    lists: true,                      // bullet + numbered lists
    history: true,                    // undo / redo
    // Optional (off unless you turn them on):
    underline: true,                  // U, Ctrl/Cmd+U
    strikethrough: true,              // S, Ctrl/Cmd+Shift+X
    superscript: true,                // x², Ctrl/Cmd+.
    subscript: true,                  // x₂, Ctrl/Cmd+,
    code: true,                       // inline code, Ctrl/Cmd+E
    removeFormat: true,               // clear formatting, Ctrl/Cmd+\
    fontFamily: true,                 // or { fonts: ['Inter, sans-serif', 'Georgia, serif'] }
    fontSize: true,                   // or { sizes: [12, 14, 18, 24] } (px)
    textColor: true,                  // or { colors: [{ label: 'Brand', color: '#ff6600' }], custom: true }
    highlight: true,                  // same settings as textColor
    alignment: true,                  // left / center / right / justify
    lineHeight: true,                 // or { heights: [1, 1.5, 2] }
    indent: true,                     // Ctrl/Cmd+] / [ (in lists: nest items)
    blockquote: true,                 // quote, Ctrl/Cmd+Shift+9
    callout: true,                    // Info / Tip / Warning / Error box
    codeBlock: true,                  // or { languages: [{ label: 'Go', value: 'go' }] }
    horizontalLine: true,             // <hr>
    checklist: true,                  // to-do list with checkboxes
    listStyles: true,                 // 1 / a / i and ● / ○ / ■ pickers + Start at / Reverse order;
                                      // or { numbered: ['decimal', 'lower-alpha'], bullet: ['disc'], startAt: false, reversed: false }
    link: true,                       // Ctrl/Cmd+K; or { openInNewTab: 'ask' | 'always' | 'never' } ('ask' = a checkbox in the popup)
    autoLink: true,                   // typed or pasted web addresses become links (needs link)
    linkPreview: { fetch: getPreview }, // cards for pasted links (see "Link preview" below)
    ai: { endpoint: '/api/ai' },      // your own AI (see "AI assistant" below)
    bookmark: true,                   // named anchors (<a id="intro">) that links can target with #intro
    specialCharacters: true,          // or { groups: [{ label: 'Math', characters: [{ char: '±', name: 'Plus-minus' }] }] }
    emoji: true,                      // or { groups: [{ label: 'Team', emoji: ['✅', '🚀'] }] }
    table: true,                      // or { resize: false } (no column dragging)
    image: true,                      // or { upload: myUpload, sizes: [25, 50, 75] } (see "Image upload" below)
    video: true,                      // YouTube + Vimeo; or { providers: ['youtube'] }
    placeholder: 'Write a comment…',  // grey hint while empty (true = "Start writing…")
    wordCount: true,                  // footer: "12 words · 64 characters"
    fullscreen: true,                 // Fullscreen button (Escape exits)
    print: true,                      // Print / Save as PDF, Ctrl/Cmd+P in the editor
    shortcutHelp: true,               // Ctrl/Cmd+/ lists every keyboard shortcut
    findReplace: true,                // Ctrl/Cmd+F: find and replace panel
    formatPainter: true,              // copy text styles to the next selection
    sourceView: true,                 // Source button: edit the HTML (cleaned when you switch back)
    pasteFromDocuments: true,         // paste from documents keeps lists, headings, bold, links, tables
    menuBar: true,                    // Edit / View / Insert / Format menus above the toolbar
    spellCheck: { lang: 'en-GB' },    // the browser's spell check (true = browser's language); code is skipped
    styles: [{ label: 'Note box', className: 'note' }], // Styles dropdown: your CSS classes on paragraphs / headings
                                      //   (write the CSS for the class itself, e.g. .note { … }, not only inside .editor-content: the menu shows each style in its own look)
    templates: [{ title: 'Meeting notes', description: 'Agenda and actions', icon: '📝', content: '<h2>Meeting notes</h2>' }], // Insert template menu
    lineBreak: false,                 // on by default: Shift+Enter = line break (<br>); false turns it off
    markdownShortcuts: true,          // type # , - , 1. , > , **bold**… and they become formatting
    smartTyping: true,                // -- → —, ... → …, curly quotes, -> → →, (c) → ©
    slashMenu: true,                  // type / to insert a block (heading, list, table, image…)
    dragHandle: true,                 // a ⋮⋮ grip to drag blocks to another place (mouse, touch, pen)
  },
})
```

A feature set to `false` is removed completely: its button, its shortcut, and from the content.
Pasted or loaded HTML loses it (its text is kept); saved JSON that uses it is rejected.

**Your own toolbar:** three ways, from the smallest change to full control.

1. **Leave a few buttons out** of the default toolbar: `remove`. Every other button keeps its place.
   ```js
   toolbar: { remove: ['print', 'fullscreen'] }
   ```
2. **Move buttons**: use `defaultToolbar` (the default order, read-only). A button listed twice shows once, at its
   first place, so "my buttons first, then all the others" is one line:
   ```js
   import { createEditor, defaultToolbar } from '@rorix/rixeditor'   // also in /core

   createEditor(el, { toolbar: ['heading', '|', 'bold', 'italic', '|', 'undo', 'redo', '|', ...defaultToolbar] })
   ```
   Anywhere else (the middle, the end): change a copy with plain JavaScript.
   ```js
   const items = defaultToolbar.filter((name) => name !== 'link')
   items.splice(items.indexOf('bold'), 0, 'link')                    // link just before bold
   createEditor(el, { toolbar: items })

   createEditor(el, { toolbar: [...defaultToolbar.filter((name) => name !== 'heading'), '|', 'heading'] })   // heading last
   ```
3. **Exactly these buttons**, in this order: a list. `'|'` draws a separator.
   ```js
   toolbar: ['bold', 'italic', '|', 'heading', '|', 'undo', 'redo']
   ```

- Buttons of features that are off are skipped (so a copy of `defaultToolbar` works with any setup); a name that is
  no toolbar button at all, e.g. a typo, throws.
- Separators are cleaned up: never two in a row, never at the start or end.
- `remove` also works with your own list: `toolbar: { items: [...], remove: ['italic'] }`.
- Moving next to a button: that button must still be in the list. `indexOf` gives -1 for a name you filtered out,
  and `splice` then puts the new button near the end.
- With TypeScript, button names autocomplete and a typo is an error before the code runs (`ToolbarItem`).
- A button left out still works by its shortcut. To remove a feature completely, set it to `false` in `features`.
**Narrow screens:** the toolbar is one row; buttons that don't fit go into a **More** (⋮) menu at its end.
To wrap them onto more rows instead: `toolbar: { wrap: true }` (with your own list: `toolbar: { items: [...], wrap: true }`).
It wraps only while the toolbar is at least 600 px wide: on a phone, rows of buttons would push the text off the screen,
so it stays one row with ⋮ there. The menu bar is one row too, and scrolls sideways when it doesn't fit.

Names: `heading`, `styles`, `fontFamily`, `fontSize`, `bold`, `italic`, `underline`, `strikethrough`, `superscript`,
`subscript`, `code`, `textColor`, `highlight`, `alignLeft`, `alignCenter`, `alignRight`, `alignJustify`, `lineHeight`,
`bulletList`, `bulletListStyle`, `numberedList`, `numberedListStyle`, `checklist`, `outdent`, `indent`, `blockquote`, `callout`, `codeBlock`, `horizontalLine`, `insertTable`, `columns`, `insertImage`, `insertVideo`, `insertFile`, `insertTemplate`, `link`, `bookmark`, `specialCharacters`, `emoji`, `removeFormat`, `undo`, `redo`, `fullscreen`, `print`, `shortcutHelp`, `findReplace`, `formatPainter`, `sourceView`, `'|'`.
A button you leave out is hidden, but its feature still works by shortcut. Naming a button whose
feature is off (or an unknown name) throws, so typos show up right away.

**Your own buttons:** put an object in the list. It works like our buttons: tooltip, keyboard (one Tab stop, arrow
keys), greyed out in read-only, into ⋮ when it doesn't fit.
```js
toolbar: [
  'bold', 'italic', '|',
  { name: 'save', title: 'Save (Ctrl+S)', icon: '💾', run: (editor) => save(editor.getContent()) },
  { name: 'send', title: 'Send', icon: sendIcon, end: true, enabled: (editor) => !editor.isEmpty(), run: send },
]
```

| Key | What it does |
|---|---|
| `name` | Unique (letters, digits, `-`, `_`), not one of our names. Also the button's `data-command`. |
| `title` | Tooltip and the name screen readers say. |
| `icon` | An element (copied, e.g. an `<svg>`) or a short text (`'➤'`, `'Send'`; shown as text, never read as HTML). Without it the title shows. |
| `run(editor)` | Runs on click, with this editor. |
| `enabled(editor)` | Optional: the button is greyed out while it returns false. Checked after every change. |
| `end: true` | Optional: at the right end of the toolbar, never moved into ⋮ (e.g. Send). |

Every toolbar and menu bar control has a `data-command` attribute with its name (`[data-command="bold"]`), for your
tests and CSS.

## Mentions

Type `@` to pick a person, tag or anything else from your app. It becomes a chip. The simplest setup is just a list:

```js
createEditor(el, { features: { mentions: [{ id: 'u1', label: 'Ada Lovelace' }, { id: 'u2', label: 'Alan Turing' }] } })
```

Add options only when you need them. One trigger: `{ items | search, trigger?, color?, getColor?, minChars?, maxItems?, label?, allowSpaces?, onClick? }`
(`label` names the list for screen readers, e.g. `'People to mention'`; default "Suggestions". `allowSpaces: true`
searches on across single spaces, so `@Oliver B` still finds Oliver Bennett, as in chat apps; the list then closes
when nobody is found after a space, at two spaces in a row, or on Escape):

```js
mentions: { search: (q) => api.searchPeople(q), onClick: (m) => openProfile(m.id) } // your API instead of a list
mentions: { items: people, trigger: '+', color: '#2f9e44' }
```

Several triggers, each with its own list (`items`) or search, colour and limits:

```js
createEditor(el, {
  features: {
    mentions: {
      triggers: [
        { trigger: '@', search: (q) => api.searchPeople(q), getColor: ({ id }) => teamColor(id) },
        { trigger: '#', items: tags, color: '#7048e8', minChars: 1, maxItems: 5 },
      ],
      onClick: (mention) => openProfile(mention.id), // also in read-only
    },
  },
})
// items / search give [{ id, label, image?, subtitle? }]: image = avatar (else initials); search may return a Promise
```

- `items` is filtered for you (the label contains what was typed, case ignored); `search` is your own function. Each trigger takes one of the two.
- Any one character can be a trigger. Pick one people don't type at the start of words: `@`, `#`, `+` are good; `$` also opens on prices like `$100`; `/` is the slash menu's when that's on.

- Saved as `{ type: 'mention', attrs: { trigger, id, label } }` only; HTML `<span data-mention data-trigger="@" data-id="u1">@Ada</span>`.
- Colour: `getColor(mention)` (hex) or the trigger's `color`, else blue. Editor only: `getHTML()` has no colour; on your own pages style `[data-mention]` / `[data-trigger="#"]`.
- Send notifications from saved JSON: `import { mentionsOf } from '@rorix/rixeditor'` (or `/features`), then `mentionsOf(json)` gives `[{ trigger, id, label }]`, each once.
- **Clicks on a page without an editor** (`contentToDOM` / `contentToHTML` output): `onClick` works in the editor
  only, so listen on your own box. Use `data-id` (the id you gave); never trust the text, users can change it:
  ```js
  postBox.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-mention]')
    if (chip) openProfile(chip.dataset.id, chip.dataset.trigger) // e.g. '@' → a person, '#' → a channel
  })
  ```
- **Trust `id`, never `label`:** pasted HTML can show any name with any id. Look the person up by `id` before notifying.
- `mentions: true` only shows saved mentions (no suggestions), e.g. on a read-only page. With `/core`: `use: [mentions]`.

## Image upload
Give `image` your own upload function. The editor shows a placeholder with a progress bar, then the image.
```js
createEditor(el, {
  features: {
    image: {
      upload: async (file, progress) => {
        const body = new FormData()
        body.append('file', file)
        const res = await fetch('/api/uploads', { method: 'POST', body }) // your server
        if (!res.ok) throw new Error('upload failed') // shown in the placeholder
        progress(1)
        return { url: (await res.json()).url } // e.g. '/uploads/cat.png' or 'https://cdn…'
      },
    },
  },
})
```
Only PNG, JPEG, GIF and WebP files are sent. Without `upload`, images are added by address only.

**Without a server** (a demo, a prototype) `upload` may return a `data:` address (the file read with `FileReader`):
it works, but the picture is then stored inside the saved JSON, about 1.37× the file's size, and quickly fills
browser storage or database rows. Use a real upload in a live app.

## File attachments
Attach PDFs, documents, zips… with the paperclip button, paste or drag and drop. Same upload function as images:
```js
createEditor(el, {
  features: {
    file: {
      upload: myUpload, // (file, progress) => Promise<{ url }>, like image.upload
      accept: ['.pdf', '.docx', '.xlsx', '.zip'], // optional, like <input accept>: '.pdf', 'application/pdf', 'image/*'
      maxSize: 20, // optional, in MB
      onClick: (file) => showPreview(file), // optional: instead of opening the file in a new tab
    },
  },
})
```
- A file is a small chip in the text, like a word: a tile coloured by type (PDF red, documents blue, spreadsheets green…) and the name. Several fit on one line. Its × (always shown while editing) removes it; so do Backspace and Delete.
- Hovering its icon or name (mouse), a click, a tap or selecting it shows its details: name, type and size, **Download** and **Open**. In read-only a click opens it in a new tab (Enter too, chips can be reached with Tab), or `onClick(file)` runs instead.
- Files that aren't in `accept` or are over `maxSize` are never sent: a message shows in the text instead (× closes it).
- Pictures still go to `image` when it has an `upload`; otherwise they become file chips too.
- Saved as `{ type: 'file', attrs: { url, name, size, type } }` (size in bytes); HTML `<a href="…" data-file data-name data-size data-type>name</a>`. Addresses: `https:`, `http:` or a same-site path (`/files/a.pdf`). `blob:` and `data:` addresses are refused (they only live in one browser tab), so file attachments need a server, also in demos: an upload that returns one shows "the upload gave back an address that is not allowed".
- **Download button:** browsers download right away only for files on your own site. For files on another site (a CDN, cloud storage) they open the file instead, unless your server sends `Content-Disposition: attachment`.
- `file: true` only shows saved files (no button), e.g. on a read-only page. With `/core`: `use: [file]`.

### Your own attachment tray (onFiles)
Chat apps often keep files out of the text and send them next to the message. Give the editor a listener: pasted or
dropped files go to it instead of the text.
```js
const stop = editor.onFiles((files, how) => {   // how: 'paste' or 'drop'
  for (const file of files) tray.add(file)       // your own list / upload
})
```
- Features take their files first: with `image: { upload }` pictures still go into the text and the listener gets the
  rest. Leave `image` / `file` uploads off to get every file.
- Without a listener a dropped file shows "this file type isn't allowed" (× closes it). The browser never opens a
  file dropped on the editor either way.
- A paste with text and HTML is pasted as text: word processors and spreadsheets also put a picture of the copied text on
  the clipboard, and that picture is not sent to the listener.
- Nothing happens in read-only. `stop()` removes the listener. Works with `/core` (no feature needed).

## Link preview
Pasted and new links get a card with the page's title, text, picture and site. Browsers can't read other sites, so your server does it:
```js
createEditor(el, {
  features: {
    link: true,
    linkPreview: {
      fetch: (url) => fetch('/api/preview?url=' + encodeURIComponent(url)).then((r) => r.json()), // { title, description?, image?, siteName?, icon? } or null
      place: 'bottom', // optional: 'bottom' (default, all cards at the end, like a chat) or 'inline' (under their line, for documents)
      timeout: 8000, // optional: ms to wait; later answers are dropped
    },
  },
})
```
- Links anywhere in a paste (up to 5) get a card, and so do typed addresses once auto-link links them (space or Enter) and links added with Ctrl/Cmd+K; a grey "Loading preview…" chip shows while waiting. No answer, an error or no `title`: no card, the link stays. Plain-text paste (Ctrl/Cmd+Shift+V): no cards.
- **While editing** cards are small chips (site, title) with a × (on hover; always on phones). Select one (click / tap): **Open link**, **Remove preview**; Backspace works too. With `place: 'bottom'` a card goes when its link is deleted. Ctrl/Cmd+Z right after a card appears removes the card, not the link.
- **Saved HTML and read-only** show the big card: title, 2 lines of text, site icon and name, picture on the right. A click opens the page. HTML: `<div data-link-cards>` holding `<a data-link-card href>` cards; show it with `contentToHTML` and `style.css`.
- Everything the server sends is set as text only and cut to length; `image` and `icon` are checked like pictures; broken pictures are hidden.

**For your backend team** (one endpoint, e.g. `GET /api/preview?url=…`):
1. Accept only `http(s)` addresses, and **never fetch private or internal addresses** (localhost, 10.x, 172.16–31.x, 192.168.x, 169.254.x, your own services): resolve the host first and check the IP, again after each redirect. Otherwise anyone can use your server to reach your network (SSRF).
2. Fetch with a time limit (about 5 s), a few redirects at most, `text/html` only, and stop reading after ~1 MB.
3. Read `og:title` (else `<title>`), `og:description` (else `meta name=description`), `og:image`, `og:site_name` (else the host name) and the icon (`link rel=icon`, else `/favicon.ico`). Make relative addresses absolute.
4. Return `{ title, description, image, siteName, icon }`, or `null` when there's no title. Cache per address (a day is fine), `null` too, and limit requests per user.
5. Optional: copy the picture to your own storage, so cards still show when the site removes it and the site doesn't see your users' visits.

No need to write the page reading yourself: every server language has open-source libraries for steps 2–3 (search "Open Graph" for yours), or your server can call a paid link-preview service. Step 1 (no internal addresses) and the cache are still yours. A web page can't read other sites itself.

## AI assistant
Connect your own AI (any service, any server): `features: { ai: { endpoint: '/api/ai' } }`, or `{ run }` for full control. ✨ / Ctrl/Cmd+J / `/ai` open a panel: actions (Fix grammar, Make shorter, Make professional, Translate…, Summarise, Continue writing) or the user's own instruction; the answer streams in, then Replace, Insert below or Discard (one Undo step). On an empty line it writes new text. No AI code or keys in the package. What your server receives and may send back, every option, privacy and the texts: [docs/AI.md](./AI.md).

## Character and word limit

```js
createEditor(el, { limit: { characters: 500 } })                   // or { words: 100 }, or both
createEditor(el, { limit: { characters: 280, counter: false, onLimit: (stats) => showHint(stats) } })
```

- Typing stops at the limit; a paste is cut to what fits. Deleting always works.
- Content you load that is already over the limit is kept (never cut); the user can delete but not add until it's under.
- The footer shows "120 / 500 characters" (both: "… · 30 / 100 words"), in a warning colour from 90% and red at the limit; `counter: false` hides it. Screen readers hear "Character limit reached" when typing is stopped.
- Counted like `getStats()`: characters include spaces (an emoji is one; breaks between paragraphs aren't characters); a mention counts as its text ("@Ada").
- `onLimit(stats)`: called when typing is stopped or a paste is cut, with `{ words, characters }`.
- With `/core`: add `use: [limit]` (from `/features`), so apps without a limit don't download its code.

## Paste from other sites

- **Copy from other sites keeps styling in Chrome and Edge:** the browser copies the look the page shows (bold, italic, colours, headings, links), and the editor keeps what its turned-on features read. **Firefox copies only basic formatting** (the page's own tags: bold, italic, links, headings, lists, tables), not the look the site's CSS adds. That is a browser limit, the same in every editor.
- **The copied page's own colours stay out**, so pasted text follows the editor's theme and stays readable in dark mode: the page's normal text colour (near-black, or the light grey of a dark site) and its white, see-through or grey backgrounds. Real colours and highlights stay (with `textColor` / `highlight` on). Only on paste and drop: `setContent(html)` and saved JSON keep every colour.
- **Your own site's old posts:** a look that came from your site's CSS (for example italic quotes) was never in the posts. Add those rules once to your CSS, for `.editor-content`: `.editor-content blockquote { font-style: italic; }`.

## Paste as plain text

- **Ctrl/Cmd+Shift+V** always pastes plain text (Safari on a Mac: **Cmd+Option+Shift+V**, the system's own shortcut; Cmd+Shift+V does nothing there). Android's "Paste as plain text" works too.
- Only the words come in: each line becomes a paragraph (empty lines are dropped), in the style where you paste. No links, pictures, files or formatting. In a code block the text goes in as it is.
- `paste: { plainText: true }` makes **every** paste plain text, e.g. for a comment box:

```js
createEditor(el, { features: { heading: false, lists: false }, paste: { plainText: true } })
```

## Enter sends (chat)

```js
const editor = createEditor(el, {
  features: { submit: { onSubmit: send }, placeholder: 'Message…' },
})
function send() {
  if (editor.isEmpty()) return
  postMessage(editor.getContent())
  editor.setContent('') // empty the box (doesn't call onChange)
}
```

- **Enter** calls `onSubmit` instead of starting a new paragraph; **Shift+Enter** is a new line (a line break).
- **In a list, Shift+Enter starts the next item**, and on an empty item leaves the list (what Enter does there
  without `submit`), so a message can hold a list. Not with `key: 'Mod-Enter'`: Enter does that then.
- Enter still does its own job where it has one: picking from an open mention or slash list, a new line in a code
  block, confirming a word in an IME (Japanese, Chinese, Korean…).
- `onSubmit` returning `false` = a normal Enter this time (e.g. while a message is still sending).
- `key: 'Mod-Enter'` sends with **Ctrl/Cmd+Enter** instead and leaves Enter alone, e.g. for comment boxes. (With the
  checklist on, Ctrl/Cmd+Enter then sends instead of ticking.)
- Phones: Enter on the on-screen keyboard sends too. Many chat apps prefer a Send button there: create the editor
  with `submit` only on devices with a real keyboard if you want that.
- With `/core`: `use: [submit]` (from `/features`). `submit: true` (e.g. from `use: [allFeatures]`) does nothing.
- Your own emoji picker or quick replies: `editor.insertText('😀')` types at the cursor, then `editor.focus()`.

## Chat box layouts

A message box usually has the app's own buttons around the text: attach, emoji, Send. Two options make the editor
fit in one box with them:

- `frame: false`: the editor draws no border, corners, background or focus ring of its own. Your box draws them
  (show focus with `:focus-within`, so keyboard users still see where they are).
- `toolbar: { position: 'bottom' }`: the formatting toolbar sits under the text (also after it in Tab order); its
  menus open upward.

Everything else is already there: `submit` (Enter sends), `isEmpty()` (Send on / off), `insertText()` (emoji),
`onFiles()` (pasted and dropped files), `setContent('')` (clear after sending).

### 1. Buttons under the text

```
┌──────────────────────────────────────────┐
│ Write a message…                         │
│ 📎  😀                           [ Send ] │
└──────────────────────────────────────────┘
```
```html
<div class="composer">
  <div id="message" aria-label="Message"></div>
  <div class="composer-actions">
    <button type="button" id="attach" aria-label="Attach a file">📎</button>
    <button type="button" id="emoji" aria-label="Emoji">😀</button>
    <button type="button" id="send">Send</button>
  </div>
</div>
```
```css
.composer { border: 1px solid #c8ccd2; border-radius: 16px; padding: 6px 8px; }
.composer:focus-within { border-color: #2563eb; box-shadow: 0 0 0 2px #2563eb33; }
.composer #message { min-height: 0; max-height: 12rem; } /* grows with the text, then scrolls */
.composer-actions { display: flex; gap: 4px; }
.composer-actions #send { margin-left: auto; }
```
```js
import { createEditor } from '@rorix/rixeditor'

const sendButton = document.getElementById('send')
const editor = createEditor(document.getElementById('message'), {
  frame: false,
  toolbar: false,
  features: { submit: { onSubmit: send }, placeholder: 'Write a message…' },
})
const refresh = () => (sendButton.disabled = editor.isEmpty())
editor.onChange(refresh)
refresh()

function send() {
  if (editor.isEmpty()) return
  postMessage(editor.getContent())                 // your app: send it
  editor.setContent('')                            // clear (setContent doesn't call onChange…)
  refresh()                                        // …so update the button here
  editor.focus()
}
sendButton.addEventListener('click', send)
document.getElementById('emoji').addEventListener('click', () => (editor.insertText('😀'), editor.focus()))
editor.onFiles((files) => addAttachments(files))   // pasted / dropped files: your tray
```

### 2. Buttons beside the text (one row)

```
┌────────────────────────────────────────────┐
│ 😀 │ Write a message…               │ ➤  │
└────────────────────────────────────────────┘
```
Same code; only the HTML and CSS change: the text takes the room between the buttons.
```html
<div class="composer composer-row">
  <button type="button" id="emoji" aria-label="Emoji">😀</button>
  <div id="message" aria-label="Message"></div>
  <button type="button" id="send" aria-label="Send">➤</button>
</div>
```
```css
.composer-row { display: flex; align-items: flex-end; gap: 4px; }
.composer-row #message { flex: 1; min-width: 0; }
```

### 3. Formatting and Send in one row

```
┌──────────────────────────────────────────┐
│ Write a message…                         │
│ B  I  🔗 │ •≡ │ 😀                    ➤  │
└──────────────────────────────────────────┘
```
Your buttons go into the toolbar under the text ([your own buttons](#configuration)); no button HTML of your own:
```html
<div class="composer"><div id="message" aria-label="Message"></div></div>
```
```js
const editor = createEditor(document.getElementById('message'), {
  frame: false,
  toolbar: {
    position: 'bottom',
    items: [
      'bold', 'italic', 'link', '|', 'bulletList', '|',
      { name: 'smiley', title: 'Emoji', icon: '😀', run: (editor) => editor.insertText('😀') },
      { name: 'send', title: 'Send (Enter)', icon: '➤', end: true, enabled: (editor) => !editor.isEmpty(), run: send },
    ],
  },
  features: { link: true, submit: { onSubmit: send }, placeholder: 'Write a message…' },
})

function send() {
  if (editor.isEmpty()) return
  postMessage(editor.getContent())
  editor.setContent('') // Send turns grey by itself: `enabled` is checked after every change
  editor.focus()
}
```
Send stays at the right end; formatting buttons that don't fit go into the ⋮ menu, as usual. With `/core`, add
`use: [submit, placeholder, link]`.

## Markdown

For apps that store or send Markdown (chat messages, comments, notes). Opt-in: `features: { markdown: true }` (with `/core`: `use: [markdown]`).

```js
const editor = createEditor(el, { features: { markdown: true, strikethrough: true, code: true, link: true } })
editor.setContent(message.text, { format: 'markdown' }) // e.g. editing a sent message
send(editor.getMarkdown())                             // '**Hi** _there_, see [this](https://example.com)'
```

- **Written and read:** paragraphs, line breaks (a new line), `#` headings, `**bold**`, `_italic_`, `~~strike~~`,
  `` `code` ``, `[links](url)`, `-` bullet and `1.` numbered lists (nested; the start number is kept), task lists
  `- [ ]` / `- [x]`, `>` quotes, code blocks with three backticks and the language, `---` lines, `![pictures](src)`.
  Only for features that are on; the rest of the Markdown stays text.
- **Round trip:** Markdown this writes loads back to the same document, and `getMarkdown()` gives the same text back.
  Text that looks like Markdown is escaped (`2 \* 3`, `\# not a heading`, `1\. not a list`); `snake_case` stays as is.
- **What Markdown can't say is left out:** underline, colours, fonts, alignment, a space just inside bold or italic
  (`**bold **` is written `**bold** `). Tables, callouts and columns keep their text as paragraphs; videos and link cards
  are left out. A mention is written as its text (`@Ada Lovelace`): keep the ids with `mentionsOf(editor.getContent())`.
- **Editing a sent message keeps its mentions:** give the ids you kept back when loading, and each `@name` of them
  (a whole word, longest name first, not in code) is that mention again. The Markdown text doesn't change.

```js
send({ text: editor.getMarkdown(), mentions: mentionsOf(editor.getContent()) })
editor.setContent(message.text, { format: 'markdown', mentions: message.mentions }) // later: edit it
```

- **Show a message without an editor:** `contentToDOM(message.text, { format: 'markdown', mentions })` gives the
  same elements the editor shows, cleaned the same way (see [HTML without an editor](#html-without-an-editor)).
- **Safe:** Markdown is read into elements (never parsed as HTML) and cleaned like `setContent(html)`: unsafe links and
  pictures are dropped (their text stays), HTML tags in Markdown stay as text.
- JSON (`getContent()`) stays the exact format: save it when you can, and use Markdown where your app needs text.

## Accessibility (keyboard and screen readers)

- **Name the editor** like any form field: put `aria-label` (or `aria-labelledby`) on the element you give
  `createEditor`; the text box takes it over. Without one it is called "Rich text editor".

```html
<div id="editor" aria-label="Article body"></div>
```

- Screen readers hear a multi-line text box, "read only" after `setEditable(false)`, the placeholder, the slash and
  mention lists, upload progress, errors, the find count and the limit.
- **Keyboard:** the toolbar is one Tab stop: **← →** move between its buttons, **Home / End** to the first / last,
  **Escape** back to the text. **Alt+F10** in the text jumps to the toolbar (to the table or columns tools while they
  show). In a menu: **↓ ↑** move, **Enter** picks, **Escape** back to its button.
- Checked with axe (every feature on, every menu open, light and dark) and keyboard only; colours meet WCAG AA.

## HTML without an editor
For a read-only page or a list of saved notes, turn saved JSON into HTML without creating an editor:
```js
import { contentToHTML } from '@rorix/rixeditor'
const html = contentToHTML(savedJson) // same HTML as editor.getHTML()
```
With `/core`, pass the same `use` as the editor that saved it, so its tables, images… are read:
`contentToHTML(savedJson, { use: [table, image] })` (from `@rorix/rixeditor/core`).
In the browser as is; on a server with `{ document }` (below). To make it look exactly like in the editor, put it inside an
element with our class (from `style.css`): `<div class="editor-content">…html…</div>`.

To show it on the page, `contentToDOM` gives the same elements without an HTML string, so no `innerHTML` is needed
(and styles survive a strict Content Security Policy):
```js
import { contentToDOM } from '@rorix/rixeditor'      // /core: contentToDOM(saved, { use: [table, image] })
messageBox.classList.add('editor-content')
messageBox.replaceChildren(contentToDOM(savedJson))  // a DocumentFragment
```

**Markdown messages:** `contentToDOM(text, { format: 'markdown' })` (and `contentToHTML`) read Markdown, cleaned
like `setContent(text, { format: 'markdown' })`; add `mentions` to show `@names` as mentions. With `/core`:
`{ format: 'markdown', use: [markdown, mentions] }`.

**Show only what the editor writes:** pass the editor's `features` too. A feature set to `false` is left out, its text
kept: `contentToDOM(text, { format: 'markdown', use, features: { heading: false } })` shows `# Title` as text, never
as a heading, as in the message box.

**Saved HTML:** both also take an HTML string, cleaned like `setContent(html)` (scripts, events and unsafe links
removed): `contentToDOM(oldHtmlPost)`. To move old HTML posts to JSON for good, use `htmlToContent`, with the
same `features` as your editor (with `/core`: `use` and `features`), so the JSON loads in that editor; what the
editor doesn't support is dropped, its text kept:
```js
import { htmlToContent } from '@rorix/rixeditor'
const saved = htmlToContent(oldHtml, { features: myEditorFeatures }) // { version: 1, doc }
```

**Heading sizes:** `style.css` gives h1–h6 their size and weight inside `.editor-content`, so your app's global
`h2 { … }` rules don't change the editor's headings. Your own classes still win (a Styles option like `.subtitle`,
or `.editor-content h2 { … }` to restyle every heading): load `style.css` first, then your own CSS.

**HTML on your server** (search engines, emails, previews): give `contentToHTML` a document from a server DOM library
(tested with jsdom; any with `document.implementation` works). Same HTML and the same cleaning as in the browser,
JSON, HTML and Markdown alike; `use`, `features` and `mentions` work as above:
```js
import { JSDOM } from 'jsdom'                          // installed by your server, not by this package
import { contentToHTML } from '@rorix/rixeditor'

const page = new JSDOM('').window.document             // make it once, use it for every call
const html = contentToHTML(post.json, { document: page })
const text = contentToHTML(message.text, { document: page, format: 'markdown' })
```
Without `document` on a server it throws "No browser here". The editor itself, `repairContent` and `htmlToContent`
stay browser only. No DOM library on your server? Save the HTML next to the JSON when the user saves:
`save({ json: editor.getContent(), html: editor.getHTML() })`.

### Old posts after you change features (repairContent)

Old posts always open, even after you change your features: you turn one off (`table: false`, and old posts have
tables) or take a value out of a list (`fontSize: { sizes: [14, 18] }`, and old posts use 24). What no longer fits is
left out, its text kept: the table's text stays, size 24 shows at the normal size. A broken value (a bad link) is left
out the same way. The editor shows it so, and saving writes it so; until then the saved post is unchanged.

To know what was left out (to tell the user or log it), `repairContent` gives the same content plus `dropped`:
```js
import { repairContent } from '@rorix/rixeditor'      // /core: repairContent(saved, { use, features })
const { content, dropped } = repairContent(saved, { features: myEditorFeatures }) // e.g. dropped: ['table', 'link']
editor.setContent(content)
if (dropped.length) showNotice(`This post used: ${dropped.join(', ')}. Saving leaves it out.`)
```
Content that fits comes back unchanged with `dropped: []`. Browser only.

> **Saved format:** `{ version: 1, doc }`. `setContent` throws only on JSON that isn't saved content (an unknown
> version, no `doc`). What doesn't fit the editor is left out, its text kept (above). HTML never throws; unsupported parts are dropped.

> **Required CSS:** import `@rorix/rixeditor/style.css`. It contains ProseMirror's base CSS (without
> it, spaces and line breaks are not kept correctly) plus the toolbar styles. ProseMirror prints a
> console warning ("ProseMirror expects the CSS white-space property to be set…") when it is missing.

## Features
Toolbar buttons show when they are active, and are disabled when they can't be used.

| Button | Shortcut |
|---|---|
| **B** bold | Ctrl/Cmd+B |
| *I* italic | Ctrl/Cmd+I |
| <u>U</u> underline (opt-in: `underline: true`) | Ctrl/Cmd+U |
| <s>S</s> strikethrough (opt-in: `strikethrough: true`) | Ctrl/Cmd+Shift+X |
| x<sup>2</sup> superscript (opt-in: `superscript: true`) | Ctrl/Cmd+. |
| x<sub>2</sub> subscript (opt-in) | Ctrl/Cmd+, |
| `</>` inline code (opt-in) | Ctrl/Cmd+E |
| Tx remove formatting (opt-in): clears text styles, alignment, line height, indent | Ctrl/Cmd+\ |
| Font family, Font size dropdowns (opt-in, configurable lists) | |
| Text color, Highlight palettes (opt-in, configurable; optional custom picker) | arrow keys in the grid |
| Align left / center / right / justify (opt-in) | |
| Line height dropdown (opt-in) | |
| Decrease / Increase indent (opt-in; in lists: nest items) | Ctrl/Cmd+[ / Ctrl/Cmd+] |
| Quote (opt-in; click again to take the lines out; in a list: quotes the whole list) | Ctrl/Cmd+Shift+9 · Enter on an empty line: leave the quote |
| Callout (opt-in): a coloured box with an icon around the selected lines: **Info**, **Tip**, **Warning** or **Error** from the Callout menu; pick another kind to switch it, **Remove callout** takes the lines out. In a list: the whole list. Also in the slash menu. HTML `<aside data-callout="warning" role="note">`; the colours and icon come from our CSS, so saved HTML shows them too | Enter on an empty last line: leave the callout |
| Code block dropdown (opt-in): Normal text, Plain text, languages; several selected lines become one block | Enter: new line · Enter on the 2nd empty line at the end, or Ctrl/Cmd+Enter: continue below |
| Horizontal line (opt-in) | |
| Link (opt-in): a popup under the text with Displayed text, Link URL (suggests the document's `#bookmarks`), Open in new tab, Insert. On a link: open / edit / remove. Allowed: `https:`, `http:`, `mailto:`, `tel:`, `#bookmark`; `example.com` gets `https://`, an email gets `mailto:` | Ctrl/Cmd+K · Enter inserts · Escape closes |
| Auto-link (opt-in): a web address or email becomes a link after a space, Enter or paste; pasting a URL over selected text links it | Ctrl/Cmd+Z right after: undo the link only |
| Link preview (opt-in): pasted links (anywhere in the line, several at once) and new links (typed, Ctrl/Cmd+K) get a card each: together at the end (or under their line). Your server reads the page. See [Link preview](#link-preview) | Ctrl/Cmd+Z after a card appears: remove the card, keep the link |
| ✨ AI assistant (opt-in: `ai: { endpoint }` or `{ run }`): actions or your own instruction on the selection (or paragraph); on an empty line it writes. See [AI assistant](#ai-assistant) | Ctrl/Cmd+J (configurable); `/ai` in the slash menu |
| Bookmark (opt-in): a small flag in the text; a Name popup to add or rename it; links point to it with `#name` | Enter saves · Escape closes |
| Insert table (opt-in): a size picker (up to 8 × 10). In a table, tools above it: **Column** (header column, insert left/right, delete), **Row** (header row, insert above/below, delete), **Merge cells** (the selected cells) with ▾ (merge cell up/right/down/left, split cell vertically/horizontally), **Delete table**. Drag a column border to resize | ↓ opens, arrows pick a size, Enter inserts · Tab / Shift+Tab: next / previous cell (Tab in the last cell adds a row) · Alt+F10: into the table tools |
| Insert image (opt-in): address + alternative text; **Upload from computer**, paste and drop with your upload function. Selected image: toolbar above it with **Alternative text**, **Caption**, **left / centered / right** (text wraps beside left and right), **Image size** (25 / 50 / 75 % / Original); drag the corner to resize. Addresses: `https:`, `http:`, same-site paths (`/uploads/a.png`), embedded PNG / JPEG / GIF / WebP | Enter in a caption: new paragraph after the image |
| Columns (opt-in): 2 or 3 side by side (equal, narrow + wide, wide + narrow), any content in each. The block at the cursor goes into the first column. Toolbar above them while the cursor is inside: **Layout**, **Remove columns** (keeps the content), **Delete columns**. Stacked on narrow screens (also in the saved HTML) | Alt+F10: into the columns toolbar |
| Attach file (opt-in): paperclip button, paste or drop, through your upload function; `accept` and `maxSize` checked first. A chip in the text (tile coloured by type + name); hover, tap or select it for its details, Download and Open; read-only: a click opens it in a new tab (or your `onClick`) | Enter on a selected chip: open it |
| Insert video (opt-in): paste a YouTube or Vimeo link (watch page, short link or embed code). Played in privacy mode (youtube-nocookie, Vimeo do-not-track); other sites' iframes are dropped. Click a video for its toolbar: left / centered / right (text wraps), size 25 / 50 / 75 % / full width, or drag the corner. In the editor the first click selects a video, a second click plays it | |
| Special characters Ω, Emoji (opt-in): a grid in groups (tabs jump to a group); clicking inserts the character | |
| Checklist (opt-in): click a box to tick it; HTML has real (disabled) checkboxes | Ctrl/Cmd+Enter: tick / untick · Enter / Tab / Shift+Tab as in lists |
| List style ▾ joined to Bullet / Numbered list (opt-in `listStyles`): 1 / a / A / i / I, ● / ○ / ■ per list; numbered lists also get Start at and Reverse order | Tab from the styles to the fields · Enter applies · Escape closes |
| Dropdown: Paragraph, Heading 1–3 (or the levels you configure, up to 6; in a list item: takes the line out of the list) | ↓/↑ open, arrows/Home/End move, Enter picks, Escape closes · Ctrl/Cmd+Alt+1…6 heading, Ctrl/Cmd+Alt+0 paragraph |
| Bullet list, Numbered list (click again to leave the list; on a heading: turns it into a list item) | Ctrl/Cmd+Shift+8 / 7 · Enter: new item · Enter on empty item: leave list · Tab / Shift+Tab: indent / outdent |
| Undo / Redo | Ctrl/Cmd+Z / Ctrl/Cmd+Y or Shift+Ctrl/Cmd+Z |
| Placeholder (opt-in): grey hint text while the editor is empty; never saved | |
| Markdown in / out (opt-in `markdown: true`): `getMarkdown()` and `setContent(text, { format: 'markdown' })`. See [Markdown](#markdown) | |
| Enter sends (opt-in `submit: { onSubmit }`): Enter calls your function, e.g. to send a chat message. See [Enter sends](#enter-sends-chat) | Enter (or Ctrl/Cmd+Enter with `key: 'Mod-Enter'`) · Shift+Enter: new line (in a list: next item) |
| Word count (opt-in): footer under the text with words and characters (emoji and accents count as one character). With a `limit` counter, a figure the counter already shows is left out (`12 / 500 words · 64 characters`) | |
| Find and replace (opt-in): a panel under the toolbar. Matches are highlighted as you type ("2 of 7"); **Match case**, **Whole words**; **Replace** (the current match, then the next) and **Replace all** (one Undo). Read-only: find only | Ctrl/Cmd+F: open · Enter / Shift+Enter: next / previous · Enter in Replace: replace · Escape: close |
| Format painter (opt-in): click it where the text has the look you want, then select other text: it gets the same text styles (bold, colour, size…; not links, not alignment). Turns off after one use | Select with Shift+arrows: releasing Shift applies it · Escape: cancel |
| Source view (opt-in): the **Source** button shows the HTML in a plain text box (one block per line). Edit it; switching back cleans it like `setContent(html)` (scripts, unknown tags, unsafe links removed) and is one Undo step. While it's shown, other editing buttons are off; the document follows your typing, so saves stay current | |
| Paste from documents (opt-in; word processors and online documents): keeps headings, bullet and numbered lists (nested), bold / italic / underline, links and tables; drops fonts, sizes, colours and the documents' own markup. (Bold and italic written as styles are read in any pasted or loaded HTML.) | |
| Styles (opt-in): a **Styles** dropdown with your own looks, e.g. `[{ label: 'Note box', className: 'note' }, { label: 'Warning', className: 'warning' }]`. Puts that CSS class on the paragraph or heading (one at a time; **Normal** removes it); kept when a paragraph becomes a heading. You write the CSS (e.g. `.note { … }`); the menu shows each option in its own look. Only classes in your list are kept from pasted / loaded HTML | |
| Templates (opt-in): an **Insert template** menu with your ready-made content: `[{ title, description?, icon?, content }]` (`icon` = a short text such as an emoji; `content` = HTML or saved JSON from `getContent()`). Picking one inserts it at the cursor, replacing the selection, in one Undo step; a one-line template joins the current line. Content is cleaned like `setContent` (only what the features that are on support); JSON that doesn't fit throws when the editor is created. A search box appears from 9 templates | Search box: ↓ to the list · Enter: insert the first match · Escape: close |
| Line break (on by default; `lineBreak: false` turns it off): a new line inside the same paragraph or heading (`<br>`), e.g. for addresses; `<br>` in loaded or pasted HTML is kept (when off, it becomes a space). Not in code blocks or captions | Shift+Enter |
| Markdown shortcuts (opt-in): type Markdown and it becomes formatting straight away. At the start of a line: `# ` to `###### ` heading (configured levels only), `- ` / `* ` / `+ ` bullets, `1. ` or `1) ` numbers (`5. ` starts at 5; the next number after a list continues it), `[ ] ` / `[x] ` checklist, `> ` quote, three backticks + space or Enter code block (three backticks + `javascript` sets the language when it's in your list), `---` horizontal line. In text: `**bold**`, `*italic*`, `` `code` ``, `~~strike~~` (after a space or at the line start, so `2*3*4` stays). Only for features that are on; never inside code | Backspace right after: undo the shortcut (the typed text comes back) |
| Smart typing (opt-in): `--` → — (em dash), `...` → …, straight quotes → curly “ ” ‘ ’ (and apostrophes: it’s), `->` → →, `<-` → ←, `(c)` → ©, `(r)` → ®, `(tm)` → ™. Never inside code. With Markdown shortcuts on, `---` still makes a horizontal line | Backspace right after: undo the replacement |
| Slash menu (opt-in): type `/` at the start of a line or after a space: a list of blocks opens under the cursor (headings, Text, bullet / numbered list, checklist, quote, code block, horizontal line, table 3 × 3, image, video, and each template). Keep typing to filter (`/tab` → Table, `/h2` → Heading 2). Picking removes the `/text` and inserts the block. Only features that are on, and only items that can run there; never in code. Closes when nothing matches | ↑ / ↓: choose · Enter: insert · Escape: close (the text stays) |
| Drag handle (opt-in): a ⋮⋮ grip beside the block under the mouse (on touch screens: beside the block you tapped). Click it to select the whole block (then Backspace deletes it); drag it to move the whole block (paragraph, heading, list, quote, table, image): a light copy follows the pointer and the other blocks slide apart where it will land; with columns on, blocks also go into, out of and between columns (a blue line shows where); the text scrolls near the edges. One move is one Undo step. `dragHandle: { moveUp: 'Ctrl-Alt-ArrowUp', moveDown: 'Ctrl-Alt-ArrowDown' }` sets your own shortcut, `false` for none | Cmd+Shift+↑ / ↓ on a Mac, Alt+Shift+↑ / ↓ elsewhere: move the block with the cursor · Escape: cancel a drag |
| Mentions (opt-in): a trigger (`@`, `#`…) at a word start opens suggestions from your `search`; pick one and it becomes a coloured chip (one item: Backspace removes it whole). Not in code | ↑ / ↓: choose · Enter / Tab: insert · Escape: close (the text stays) · read-only: Tab to a chip, Enter opens it (`onClick`) |
| Spell check (opt-in): the browser's own red underline and right-click suggestions; nothing is downloaded or sent anywhere. Code blocks and inline code are skipped. Off: the browser's default | |
| Menu bar (opt-in): **Edit** (undo, redo, select all, find), **View** (source, fullscreen), **Help** (keyboard shortcuts), **Insert** (link, image, video, table, line, characters, emoji…), **Format** (text styles, heading, font, colours, alignment, lists, remove formatting) above the toolbar. Only the commands of features that are on; empty menus are left out | ←/→ between menus · ↓ open · ↑/↓ items · Escape: close |
| Fullscreen (opt-in): the editor fills the window; the page behind doesn't scroll. Also works read-only | Escape: back |
| Print (opt-in): the Print button (also **File** in the menu bar) prints only the document, in the light theme, with its colours (callouts, highlights) and a page number at the bottom (Chrome, Edge); the browser's print window offers **Save as PDF**. Pictures, table rows, cards and callouts aren't split across pages. Also works read-only | Ctrl/Cmd+P in the editor: print the document (outside the editor: the browser prints the page) |
| Keyboard shortcuts help (opt-in): a panel at the top of the text with every shortcut of the features that are on, in groups (Text, Blocks & lists, Editing, While typing, Moving around; two columns when there's room) and a search box; this computer's keys (⌘ on a Mac); also the keys without a button (markdown typing, `/`, `@`, moving blocks, find next); also without a toolbar and read-only | Ctrl/Cmd+/ · type to search · Escape: close |
| Read-only: `editor.setEditable(false)`. Text can be read, selected and copied; editing buttons are disabled; links open and videos play on click | |
