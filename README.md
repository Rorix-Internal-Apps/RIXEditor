# RIXEditor

**A fast, modern rich text (WYSIWYG) editor for any web app, with or without a framework.** Free for commercial use (MIT).

`@rorix/rixeditor` is built on [ProseMirror](https://prosemirror.net), with a ready-made toolbar, 60 features you switch on when you need them, and clean JSON to save. Written in TypeScript; no framework needed.

[![npm](https://img.shields.io/npm/v/@rorix/rixeditor.svg)](https://www.npmjs.com/package/@rorix/rixeditor)
[![CI](https://github.com/Rorix-Internal-Apps/RIXEditor/actions/workflows/pages.yml/badge.svg)](https://github.com/Rorix-Internal-Apps/RIXEditor/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**[Live demo](https://rorix-internal-apps.github.io/RIXEditor/)** · **[Full guide](./docs/GUIDE.md)** · **[npm](https://www.npmjs.com/package/@rorix/rixeditor)**

[![RIXEditor: menu bar, toolbar, headings, text styles, a checklist, a callout and code](https://raw.githubusercontent.com/Rorix-Internal-Apps/RIXEditor/main/docs/screenshot.png)](https://rorix-internal-apps.github.io/RIXEditor/)

## Why this editor

- **Your own AI, built in:** an AI assistant that works with any AI service through your server. No AI company inside, no key in the browser, answers stream in and are previewed before they change anything.
- **Everything included, free:** tables, mentions, paste from documents, find and replace, uploads, slash menu, columns, print and more. MIT licence, no licence key, no paid tier, no cloud service.
- **Fast to load:** from 92 kB (gzip, ProseMirror included) for the core features. Every feature is one switch, and a feature you turn off is fully gone: not downloaded, not in your saved data.
- **Data that lasts:** versioned JSON to store, clean HTML to show; older saved content always loads in newer versions.
- **Works everywhere:** any framework or none; Chrome, Edge, Firefox, Safari, iPhone and Android, with mouse, keyboard and touch. On phones the toolbar stays one row, and menus never spill outside the editor.
- **Safe by default:** pasted and loaded HTML is cleaned; scripts and unsafe links never get in.
- **Easy to style and accessible:** light and dark themes, your brand colour with one CSS line, full keyboard use, screen reader labels, WCAG AA colours.

## Quick start

```sh
npm install @rorix/rixeditor
```

```html
<div id="editor"></div>
```

```js
import '@rorix/rixeditor/style.css'
import { createEditor } from '@rorix/rixeditor'

const editor = createEditor(document.getElementById('editor'), {
  content: '<p>Hello!</p>',                // saved JSON or HTML
  features: { link: true, table: true },   // switch on what you need
})

editor.onChange((json) => save(json))      // after every edit
```

That's it: a toolbar, headings, bold, italic, lists, links, tables, undo and redo.

## Save and load

```js
editor.getContent()          // { version: 1, doc: {...} }: store this in your database
editor.setContent(saved)     // load saved JSON (or an HTML string)
editor.getHTML()             // clean HTML for emails, previews, other pages
editor.getText()             // plain text, e.g. for search
```

| Method | What it does |
|---|---|
| `onChange(fn, { wait })` | Runs after edits. `wait: 1000` = auto-save once typing pauses for 1 s |
| `setEditable(false)` | Read-only mode |
| `isEmpty()` / `isDirty()` / `markClean()` | Empty? Changed since loading or saving? |
| `focus()` / `insertText(text)` | Focus the text; type text at the cursor (e.g. from your emoji picker) |
| `getMarkdown()` / `setContent(text, { format: 'markdown' })` | Markdown out and in (`markdown: true`), e.g. for chat messages |
| `getStats()` | `{ words, characters }` |
| `onFocus(fn)` / `onBlur(fn)` | The user entered or left the editor |
| `onFiles(fn)` | Pasted or dropped files go to your own attachment tray |
| `destroy()` | Removes the editor (a waiting auto-save runs first) |

Show saved content on a page without an editor: `contentToHTML(saved)`, or `contentToDOM(saved)` for elements
without an HTML string (works under a strict Content Security Policy, like the editor itself); on a server,
`contentToHTML(saved, { document })` with a server DOM such as jsdom. Both also take old
HTML (cleaned); `htmlToContent(html, { features })` turns it into JSON for good. Old posts always open, even after you turn a
feature off or take a value out of a list: what no longer fits is left out, its text kept (`repairContent` tells you what).

## Features

The core features are on by default. Everything else is off until you switch it on: `features: { table: true }`. Features with settings take an object: `image: { upload: myUpload }`.

| Group | Features |
|---|---|
| **Core** (on) | Paragraphs, headings, bold, italic, bullet and numbered lists, line break, undo / redo |
| **Text** | Underline, strikethrough, superscript, subscript, inline code, font, size, text colour, highlight, remove formatting, format painter |
| **Paragraphs** | Alignment, line height, indent, list styles (1 / a / i, ● / ○ / ■), checklist, quote, callout (info / tip / warning / error), code block, horizontal line, your own styles |
| **Insert** | Link, auto-link, link preview cards, bookmark, table, columns, image (with upload), video (YouTube, Vimeo), file attachments, mentions (@), emoji, special characters, templates |
| **Typing** | Markdown shortcuts (`# `, `- `, `**bold**`), smart typing (— … “ ”), slash menu (`/`), drag blocks to move them |
| **AI** | Your own AI (any service, any server): fix, shorten, rewrite, translate, summarise, continue or write new text, streamed in; see the [AI guide](./docs/AI.md) |
| **Tools** | Find and replace, word count, character / word limit, placeholder, source view (HTML), paste from documents, paste as plain text, spell check, print / PDF, fullscreen, menu bar, keyboard shortcuts panel |

Every feature, setting and shortcut is in the [full guide](./docs/GUIDE.md#features). Try them all in the [live demo](https://rorix-internal-apps.github.io/RIXEditor/).

## Load only what you use

`@rorix/rixeditor` includes every feature. For the fastest app, use `/core` (the core features) and add features one by one:

```js
import { createEditor } from '@rorix/rixeditor/core'
import { table, image, link } from '@rorix/rixeditor/features'

createEditor(el, { use: [table, image, link] })
```

**One rule:** import everything from the path your `createEditor` comes from. With `/core`, keep your `use` list in one place and pass it to the functions that read saved content too:

```js
import { createEditor, contentToDOM } from '@rorix/rixeditor/core'
import { table, image, link } from '@rorix/rixeditor/features'

const use = [table, image, link]
createEditor(el, { use })
messageBox.replaceChildren(contentToDOM(saved, { use })) // showing a saved post
```

Ready-made groups: `essentials` (comments, notes), `standard` (articles, documents) and `allFeatures`, e.g. `use: [standard, image]`.

The options are the same with both imports, `use` included: moving to `/core` later only changes the import line. With `@rorix/rixeditor`, `use` turns features on but doesn't make the download smaller; only `/core` does.

What your app downloads (minified, gzip, ProseMirror included):

| Setup | Size |
|---|---|
| `/core` alone (with toolbar) | ~92 kB |
| `/core` + `standard` | ~122 kB |
| Everything (60 features) | ~166 kB |

About 70 kB of each is ProseMirror, the engine underneath: if your app already uses ProseMirror, that part is shared.

## Size and look

The editor takes the size of its element, so you size it with normal CSS. Colours come from CSS variables:

```css
#editor {
  height: 400px;          /* or min-height / max-height: grows, then scrolls */
  --re-color: #c23a57;    /* your brand colour: buttons, links, selection */
  --re-radius: 12px;      /* rounded corners */
}
```

Dark mode: `createEditor(el, { theme: 'dark' })` (or `'light'` / `'auto'`). Without it, the editor follows your page. More in the guide: [theme](./docs/GUIDE.md#theme-light-dark-and-your-own-colours), [size](./docs/GUIDE.md#size).

## Use it in any app

The editor is plain JavaScript: you give it an element, so it fits any framework, or none. Two steps:

```js
const editor = createEditor(element) // 1. once the element is on the page
editor.destroy()                     // 2. when the element is removed (page or view closed)
```

Add `@rorix/rixeditor/style.css` to your app's styles, before your own CSS. More (keeping it out of reactive state,
"unsaved changes" warnings, a faster first page): [Use it in your app](./docs/GUIDE.md#use-it-in-your-app).

## FAQ

**Is it free for commercial use?**
Yes. It's MIT licensed: free in personal and commercial projects, open or closed source. No licence key, no paid tier, no usage limits.

**Does it work with my framework?**
Yes. It's framework-free: you give it an element, so it fits any framework, or none. See [Use it in any app](#use-it-in-any-app).

**Why JSON and not HTML for saving?**
JSON is exact and checked when loaded, so saved content always opens the same way. HTML is supported for loading and showing.

**Is pasted content safe?**
Yes. Pasted and loaded HTML goes through the editor's rules: scripts, unknown tags and unsafe links are removed.

**How do image and file uploads work?**
You give one function that sends the file to your server and returns its address. See [image upload](./docs/GUIDE.md#image-upload).

**How do link preview cards get the page's title and picture?**
Your server reads the page (browsers can't read other sites) and the editor draws the card. See [link preview](./docs/GUIDE.md#link-preview).

**Can I connect AI (any AI service, or my company's own)?**
Yes: give the editor your server's address and it sends the text there; your server calls your AI and keys stay on the server. The package contains no AI code. See the [AI guide](./docs/AI.md).

**Can I use it without a build tool (no Vite, webpack…)?**
Yes: load `dist/browser/index.js` (or `core.js` + `features.js`) with `<script type="module">`. ProseMirror is inside and there are no bare imports, so it also runs under a strict Content Security Policy (`script-src 'self'; style-src 'self'`), every feature included. See [the guide](./docs/GUIDE.md#without-a-build-tool).

**Can it read and write Markdown?**
Yes: `features: { markdown: true }`, then `editor.getMarkdown()` and `editor.setContent(text, { format: 'markdown' })`. What it writes loads back the same; mentions come back with `{ mentions }`, and `contentToDOM(text, { format: 'markdown' })` shows a message without an editor. See [Markdown](./docs/GUIDE.md#markdown).

**Can Enter send the message (chat)?**
Yes: `features: { submit: { onSubmit: send } }`. Shift+Enter is a new line (in a list: the next item); mention and slash lists, code blocks and IME typing keep their Enter. See [Enter sends](./docs/GUIDE.md#enter-sends-chat).

**Does it work with server-side rendering?**
Yes: importing the package on the server is safe; create the editor in the browser only (once its element is on the page). Server code can store and send the JSON.

**Can I build a chat box with my own Send button?**
Yes: `frame: false` lets the editor sit inside your own box, next to your own buttons; `toolbar: { position: 'bottom' }` puts formatting under the text; your own buttons (Send, emoji, attach) can go in the toolbar too, with `end: true` for Send at the right end. See [Chat box layouts](./docs/GUIDE.md#chat-box-layouts) and the demo.

**Can I change the toolbar?**
Yes: `toolbar: { remove: ['print'] }` leaves a few buttons out, `defaultToolbar` is the default order to move buttons in, `toolbar: ['bold', 'italic', '|', 'link']` gives exactly your buttons, `toolbar: false` none. See [configuration](./docs/GUIDE.md#configuration).

## Repository layout

| Folder | What it is |
|---|---|
| `src/` | The editor: `engine/` (runs the editor), `registry/` (the feature contract and lists), `features/` (one file per feature, with its tests), `presets/` |
| `e2e/` | Browser tests (Chrome, Firefox, Safari, Android, iPhone) |
| `demo/` | The live demo site |
| `docs/` | The full guide |

## Contributing

```sh
npm install
npm run dev             # the demo at /demo/
npm test                # unit tests
npm run test:browsers   # browser tests (first time: npx playwright install)
npm run build           # build + size check
```

## License

[MIT](./LICENSE) © Rorix
