// The public demo site: pick a starting point and features; the editor at the top, the code and the size follow.
import '../src/style.css'
import { createEditor } from '../src/core-entry.ts'
import * as F from '../src/features-entry.ts'
import { SIZES } from './sizes.js'

const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children)
  return e
}
const kb = (bytes) => (bytes / 1024).toFixed(1) + ' kB'

// ----- The feature list (labels and groups for this page only) -----
const CORE = [['heading', 'Headings'], ['bold', 'Bold'], ['italic', 'Italic'], ['lists', 'Lists'], ['lineBreak', 'Line break'], ['history', 'Undo / redo']]
const GROUPS = {
  'Text style': [['underline', 'Underline'], ['strikethrough', 'Strikethrough'], ['superscript', 'Superscript'], ['subscript', 'Subscript'], ['code', 'Inline code'], ['fontFamily', 'Font'], ['fontSize', 'Font size'], ['textColor', 'Text colour'], ['highlight', 'Highlight'], ['removeFormat', 'Clear formatting']],
  Blocks: [['blockquote', 'Quote'], ['callout', 'Callout'], ['codeBlock', 'Code block'], ['horizontalLine', 'Line'], ['checklist', 'Checklist'], ['listStyles', 'List styles'], ['alignment', 'Alignment'], ['lineHeight', 'Line height'], ['indent', 'Indent'], ['columns', 'Columns']],
  Insert: [['link', 'Link'], ['autoLink', 'Auto-link'], ['linkPreview', 'Link preview'], ['bookmark', 'Bookmark'], ['table', 'Table'], ['image', 'Image'], ['video', 'Video'], ['file', 'Files'], ['specialCharacters', 'Symbols'], ['emoji', 'Emoji'], ['mentions', 'Mentions'], ['templates', 'Templates'], ['styles', 'Styles']],
  Typing: [['markdownShortcuts', 'Markdown shortcuts'], ['smartTyping', 'Smart typing'], ['slashMenu', 'Slash menu'], ['dragHandle', 'Drag handle'], ['pasteFromDocuments', 'Paste from documents'], ['spellCheck', 'Spell check'], ['placeholder', 'Placeholder']],
  Tools: [['ai', 'AI assistant'], ['findReplace', 'Find & replace'], ['formatPainter', 'Format painter'], ['sourceView', 'Source view'], ['fullscreen', 'Fullscreen'], ['print', 'Print'], ['menuBar', 'Menu bar'], ['wordCount', 'Word count'], ['shortcutHelp', 'Shortcuts help'], ['markdown', 'Markdown in / out']],
}
const ALL = Object.values(GROUPS).flat().map(([name]) => name)

// Features that need app data: [what this page passes, what you'd write in your app]
const fakeUpload = (file) => new Promise((done) => { const r = new FileReader(); r.onload = () => done({ url: r.result }); r.readAsDataURL(file) })
const SETTINGS = {
  image: [{ upload: fakeUpload }, '{ upload: uploadImage }'],
  file: [{ upload: async (f) => ({ url: '/uploads/' + encodeURIComponent(f.name) }) }, '{ upload: uploadFile }'],
  mentions: [[{ id: 'u1', label: 'Ada Lovelace' }, { id: 'u2', label: 'Alan Turing' }, { id: 'u3', label: 'Grace Hopper' }], "[{ id: 'u1', label: 'Ada Lovelace' } /* … */]"],
  templates: [[{ title: 'Meeting notes', description: 'Agenda and actions', content: '<h2>Meeting notes</h2><p></p>' }], 'myTemplates'],
  styles: [[{ label: 'Lead text', className: 'lead' }, { label: 'Note', className: 'note' }, { label: 'Small print', className: 'small-print' }, { label: 'Big quote', className: 'big-quote' }], "[{ label: 'Lead text', className: 'lead' }, { label: 'Note', className: 'note' }, { label: 'Small print', className: 'small-print' }, { label: 'Big quote', className: 'big-quote' }]"],
  linkPreview: [{ fetch: async (url) => ({ title: new URL(url).hostname, description: 'Demo: in your app, your server sends the real title, text and picture.', siteName: 'Demo preview' }) }, '{ fetch: getPreview }'],
  placeholder: ['Write something…', "'Write something…'"],
  ai: [{ run: (request) => fakeAI(request), context: 'paragraph', messages: { notice: 'Demo answers: in your app, your own AI writes them.' } }, `{
  // request = { action, prompt, text, html, format }: what to ask
  run: async (request, { signal }) => {
    const res = await fetch('/api/ai', { // your server: it asks your AI
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal, // stops the call when the user cancels
    })
    if (!res.ok) throw Object.assign(new Error('AI failed'), { status: res.status })
    return res // text, a stream or { text }: the editor reads it
  },
  context: 'paragraph', // also send the paragraph around the text
}`, `{
  run: askAI,           // your AI call: gets { prompt, text }, returns the answer
  context: 'paragraph', // also send the paragraph around it ('document' = all of it)
  format: 'markdown',   // answers as 'markdown', 'html' or 'text'
  // endpoint: '/api/ai', // with your own server: its route instead of run
}`],
}
// A pretend AI for this page (no network, no keys): made-up answers that stream in word by word, like a real one.
async function* fakeAI({ action, prompt, text }) {
  const first = (text.match(/^[^.!?\n]*[.!?]?/) ?? [''])[0].trim()
  const answers = {
    grammar: text.replace(/\bteh\b/g, 'the').replace(/\bi\b/g, 'I').replace(/^./, (c) => c.toUpperCase()),
    shorter: text.split(/\s+/).slice(0, Math.max(4, Math.ceil(text.split(/\s+/).length / 2))).join(' ').replace(/[,;:]?$/, '…'),
    professional: `Thank you for your message. ${first} Please let me know if you have any questions.`,
    summarize: `**In short:** ${first}`,
    continue: 'And this is where your own AI would carry on, in the same style.',
  }
  const answer = answers[action] ?? (text
    ? `*(${prompt})* ${text}`
    : `## A first draft\n\nThis is a demo answer. In your app, your own AI writes here, following: **${prompt}**.\n\n- A first point\n- A second point`)
  for (const word of answer.split(/(?<= )/)) {
    await new Promise((done) => setTimeout(done, 35))
    yield word
  }
}

// What your app writes for those settings: [a note in TypeScript / JavaScript, a working stand-in in the HTML page]
const HELPERS = {
  image: ['// uploadImage(file) → Promise<{ url }>: your upload to your server', 'const uploadImage = async (file) => ({ url: URL.createObjectURL(file) }) // replace with your upload'],
  file: ['// uploadFile(file) → Promise<{ url }>: your upload to your server', 'const uploadFile = async (file) => ({ url: URL.createObjectURL(file) }) // replace with your upload'],
  linkPreview: ['// getPreview(url) → Promise<{ title, description?, image?, siteName?, icon? }>: ask your server (browsers cannot read other sites)', "const getPreview = async (url) => ({ title: new URL(url).hostname }) // replace with a call to your server"],
  ai: ['', "const askAI = async ({ prompt, text }) => `${prompt}\\n\\n${text}` // replace with a call to your server, which asks your AI"],
  templates: ['// myTemplates: [{ title, description, content }]', "const myTemplates = [{ title: 'Meeting notes', description: 'Agenda and actions', content: '<h2>Meeting notes</h2><p></p>' }]"],
}

// Enter sends (the submit feature): the same note / stand-in as HELPERS
const SEND = ['// send(): post editor.getContent() to your server, then editor.setContent(\'\') to empty the box', "const send = () => { console.log(editor.getContent()); editor.setContent('') } // replace with your send"]

// Presets: the lists /features exports (named like their export), plus Core (nothing to import)
const names = (list) => list.map((f) => f.name)
const PRESETS = [
  { id: 'core', title: 'Core', text: 'Headings, bold, lists, undo', features: [] },
  { id: 'essentials', title: 'Essentials', text: '+ links, quote, underline', features: names(F.essentials) },
  { id: 'standard', title: 'Standard', text: '+ tables, colours, find', features: names(F.standard) },
  { id: 'allFeatures', title: 'All features', text: 'Every feature', features: ALL },
]
const sum = (list) => list.reduce((total, n) => total + (SIZES.extra[n] ?? 0), 0)
/** What /core downloads: a preset measured as a whole, plus what each other feature adds (shared code can make the real
 * total a little lower), never more than /core with every feature. */
const coreSize = (preset, rest) => Math.min(SIZES.presets.allFeatures, (preset ? SIZES.presets[preset] : SIZES.core) + sum(rest))
/** Features switched on by an option (not a chip): /core imports them, unless the preset is `allFeatures`. */
const optionUse = (preset) => (preset?.id === 'allFeatures' ? [] : [...(state.limit ? ['limit'] : []), ...(state.enter ? ['submit'] : [])])

// ----- State: every feature on and the toolbar wrapped, so a first visit shows them all (and the shortest code) -----
const DEFAULT_OPTIONS = { toolbar: 'wrap', frame: '', ring: '', headings: '', limit: '', paste: '', enter: '', readOnly: false } // a preset click goes back to these
const state = {
  theme: '', // '' (follow the page) | 'light' | 'dark' | 'auto'
  off: new Set(), // core features turned off
  on: new Set(ALL), // opt-in features turned on
  ...DEFAULT_OPTIONS,
}

/**
 * The starting point with the shortest code: a preset (or Core) plus the features it lacks, with the ones it has
 * that are unticked set to false ("Standard without tables"). On a tie the smaller preset wins (adding reads better
 * than taking away).
 */
function useList() {
  const on = ALL.filter((n) => state.on.has(n))
  let best
  for (const p of PRESETS) {
    const rest = on.filter((n) => !p.features.includes(n))
    const unticked = p.features.filter((n) => !state.on.has(n))
    const cost = rest.length + unticked.length
    if (!best || cost < best.cost) best = { preset: p.id === 'core' ? undefined : p, rest, unticked, cost }
  }
  return best
}

/** What the code imports from /features for `use`: a preset and/or features. */
function imports() {
  const { preset, rest } = useList()
  return [...(preset ? [preset.id] : []), ...rest, ...optionUse(preset)]
}

// ----- The options object, for the live editor and as code -----
function options(forCode, htmlPage = false) {
  const features = {}
  for (const name of state.off) features[name] = false
  for (const name of useList().unticked) features[name] = false // use: [a preset] minus these
  for (const name of ALL.filter((n) => state.on.has(n))) {
    const s = SETTINGS[name]
    if (s) features[name] = forCode ? { code: (htmlPage && s[2]) || s[1] } : s[0]
  }
  const result = {}
  const use = imports()
  if (use.length) result.use = forCode ? { code: '[' + use.join(', ') + ']' } : use.map((n) => F[n])
  if (state.headings === 'all' && !state.off.has('heading')) features.heading = { levels: [1, 2, 3, 4, 5, 6] } // default: H1–H3
  if (state.enter) features.submit = forCode ? { code: '{ onSubmit: send }' } : { onSubmit: () => (editor.setContent(''), (typed = true), true) } // the demo 'sends' by emptying the box
  if (Object.keys(features).length) result.features = features
  if (state.toolbar === 'off') result.toolbar = false
  if (state.toolbar === 'wrap') result.toolbar = { wrap: true }
  if (state.toolbar === 'bottom') result.toolbar = { position: 'bottom' }
  if (state.frame === 'no') result.frame = false
  if (state.theme) result.theme = state.theme
  if (state.paste) result.paste = { plainText: true }
  if (state.limit === 'chars') result.limit = { characters: 280 }
  if (state.limit === 'words') result.limit = { words: 50 }
  return result
}

/** An options object as source code (values marked { code } are written as they are). */
function source(value, indent = '') {
  if (value && typeof value === 'object' && typeof value.code === 'string' && Object.keys(value).length === 1) return value.code.replaceAll('\n', '\n' + indent) // not features: { code: true }
  if (Array.isArray(value)) return '[' + value.map((v) => source(v, indent)).join(', ') + ']'
  if (value && typeof value === 'object') {
    const inner = indent + '  '
    const lines = Object.entries(value).map(([k, v]) => `${inner}${k}: ${source(v, inner)},`)
    return lines.length ? '{\n' + lines.join('\n') + '\n' + indent + '}' : '{}'
  }
  return typeof value === 'string' ? `'${value}'` : String(value)
}

// ----- The live editor at the top: rebuilt on each change; the text is carried over as HTML, so turning a feature
// off just drops its content (the schema doesn't know it) instead of failing -----
/** The sample picture, drawn here (the site has no image files to spare): a soft banner in the brand colour. */
function samplePicture() {
  const canvas = el('canvas', { width: 960, height: 300 })
  const g = canvas.getContext('2d')
  if (!g) return ''
  const fill = g.createLinearGradient(0, 0, 960, 300)
  fill.addColorStop(0, '#c23a57')
  fill.addColorStop(1, '#f2a65a')
  g.fillStyle = fill
  g.fillRect(0, 0, 960, 300)
  g.fillStyle = 'rgba(255, 255, 255, 0.92)'
  g.font = '600 40px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('Upload, paste or drop pictures', 480, 140)
  g.font = '24px system-ui, sans-serif'
  g.fillText('Resize them, add a caption, wrap text around them', 480, 190)
  return canvas.toDataURL('image/png')
}
// A short tour: the sample uses most features, so a first visit sees them without clicking. A feature that is off
// drops its part (its text stays).
const SAMPLE = `<h1>Welcome to RIXEditor</h1>
<p class="lead">A fast, modern rich text editor for every web app. Everything on this page was made with it: try any button, select some text, or type <code>/</code> on a new line.</p>
<h2>Text</h2>
<p><strong>Bold</strong>, <em>italic</em>, <u>underline</u>, <s>strikethrough</s>, <code>inline code</code>, x<sup>2</sup>, H<sub>2</sub>O, <span style="color: #1565c0">text colour</span>, <mark>highlight</mark> and <a href="https://prosemirror.net">links</a>. Emoji 🎉 and symbols © → ±.</p>
<p style="text-align: center">Centred text. Markdown works too: type <code>## </code>, <code>- </code> or <code>**bold**</code>.</p>
<h2>Lists</h2>
<div data-columns><div data-column><p><strong>To do</strong></p><ul data-checklist><li data-checked="true"><p>Share the agenda</p></li><li data-checked="false"><p>Book the room</p></li><li data-checked="false"><p>Send the notes</p></li></ul></div><div data-column><p><strong>Steps</strong></p><ol style="list-style-type: lower-alpha"><li><p>Pick a preset below</p></li><li><p>Switch features on and off</p></li><li><p>Copy the code</p></li></ol></div></div>
<h2>Blocks</h2>
<aside data-callout="tip"><p>Tip: the Callout menu switches this box to Info, Warning or Error.</p></aside>
<blockquote><p>Every feature you need, styled your way.</p></blockquote>
<pre><code class="language-javascript">const editor = createEditor(el, { features: { table: true } })
editor.onChange((json) => save(json))</code></pre>
<table><tr><th><p>Owner</p></th><th><p>Task</p></th><th><p>Status</p></th></tr><tr><td><p>Ada</p></td><td><p>Write the summary</p></td><td><p><mark>In progress</mark></p></td></tr><tr><td><p>Alan</p></td><td><p>Review the plan</p></td><td><p>Done ✅</p></td></tr></table>
<h2>Pictures, files and people</h2>
<figure><img src="${samplePicture()}" alt="Sample picture"><figcaption>A caption under the picture</figcaption></figure>
<p>Ask <span data-mention="" data-trigger="@" data-id="u1">@Ada Lovelace</span> (type @ for more), and attach files: <a href="https://example.com/files/agenda.pdf" data-file data-name="agenda.pdf" data-size="245760" data-type="application/pdf">agenda.pdf</a></p>
<hr>
<p>Paste a link and it gets a preview card, like this one for https://prosemirror.net</p>
<div data-link-cards><a data-link-card href="https://prosemirror.net"><span data-card-text><strong>ProseMirror</strong><span data-card-description>A toolkit for building rich-text editors on the web.</span><small>prosemirror.net</small></span></a></div>`
let editor = null
let typed = false // until the visitor edits, each rebuild starts from the full sample (a feature turned off and on again comes back)
function build() {
  const content = editor && typed ? editor.getHTML() : SAMPLE
  editor?.destroy()
  $('demo').replaceChildren()
  try {
    editor = createEditor($('demo'), { content, ...options(false) })
    editor.setEditable(!state.readOnly)
    editor.onChange(() => ((typed = true), tab === 'out' && showCode()))
  } catch (error) {
    editor = null
    $('demo').textContent = 'Error: ' + error.message
  }
}

// ----- Size -----
function showSize() {
  const { preset, rest } = useList()
  const total = coreSize(preset?.id, [...rest, ...optionUse(preset)])
  $('size').textContent = '≈ ' + kb(total)
  $('size-bar').style.width = Math.min(100, (total / SIZES.presets.allFeatures) * 100) + '%'
}

// ----- Code tabs -----
let tab = 'code'
function showCode() {
  const imported = imports()
  const featureImport = imported.length ? `import { ${imported.join(', ')} } from '@rorix/rixeditor/features' // added with use\n` : ''
  const helpers = Object.keys(HELPERS).filter((n) => state.on.has(n))
  let code
  if (tab === 'code') {
    const notes = [...helpers.map((n) => HELPERS[n][0]), ...(state.enter ? [SEND[0]] : [])].filter(Boolean).join('\n')
    code = `import '@rorix/rixeditor/style.css' // once in your app${state.ring ? `\n// in your CSS (${state.ring === 'none' ? 'no focus look: your box shows focus' : 'no glow while typing'}):\n// #editor { ${FOCUS_CSS[state.ring]} }` : ''}
import { createEditor } from '@rorix/rixeditor/core' // core features built in
${featureImport}${notes ? '\n' + notes + '\n' : ''}
// TypeScript: add ! after getElementById('editor') (it tells TS the element exists)
const editor = createEditor(document.getElementById('editor'), ${source({ content: { code: 'savedJson' }, ...options(true) })})

editor.onChange((json) => save(json), { wait: 1000 }) // auto-save once typing pauses 1 s
editor.onBlur(() => {
  if (editor.isDirty()) save(editor.getContent())
  editor.markClean()
})${state.readOnly ? '\neditor.setEditable(false)            // read-only' : ''}
// later: editor.destroy()`
  } else if (tab === 'html') {
    // One file, no build step: the browser build from a CDN (ProseMirror inside), the same short code
    const stand = [...helpers.map((n) => HELPERS[n][1]), ...(state.enter ? [SEND[1]] : [])].map((line) => '      ' + line).join('\n')
    code = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@rorix/rixeditor/dist/style.css" />${state.ring ? `\n    <style>#editor { ${FOCUS_CSS[state.ring]} }</style>` : ''}
  </head>
  <body>
    <div id="editor" aria-label="Message" style="height: 400px"></div>

    <script type="module">
      import { createEditor } from 'https://cdn.jsdelivr.net/npm/@rorix/rixeditor/dist/browser/core.js' // core features built in${imported.length ? `\n      import { ${imported.join(', ')} } from 'https://cdn.jsdelivr.net/npm/@rorix/rixeditor/dist/browser/features.js' // added with use` : ''}
${stand ? stand + '\n' : ''}
      const editor = createEditor(document.getElementById('editor'), ${source({ content: { code: "'<p>Hello!</p>'" }, ...options(true, true) }, '      ')})

      editor.onChange((json) => console.log(json)) // save json to your server
    </${'script'}>
  </body>
</html>`
  } else {
    code = editor
      ? `// editor.getContent(): JSON, save this\n${JSON.stringify(editor.getContent(), null, 2)}\n\n// editor.getHTML(): HTML, for emails and previews\n${editor.getHTML()}\n\n// editor.getText(): plain text, for search and notifications\n${editor.getText()}${state.on.has('markdown') ? `\n\n// editor.getMarkdown(): Markdown, e.g. for chat messages\n${editor.getMarkdown()}` : ''}`
      : '// The editor could not be created with these options.'
  }
  $('code').textContent = code // textContent: never HTML
}

// ----- Controls -----
$('presets').append(...PRESETS.map((p) => {
  const b = el('button', { type: 'button', className: 'preset' }, el('b', { textContent: p.title }), el('small', { textContent: `${p.text} · ${kb(p.id === 'core' ? SIZES.core : SIZES.presets[p.id])}` }))
  b.setAttribute('role', 'radio')
  b.dataset.preset = p.id
  b.onclick = () => {
    state.on = new Set(p.features)
    state.off.clear()
    Object.assign(state, DEFAULT_OPTIONS) // each preset starts clean: default options and the sample text
    typed = false
    update()
  }
  return b
}))

function chip(name, label, core) {
  const b = el('button', { type: 'button', className: 'chip', textContent: label })
  b.dataset.name = name
  if (!core) b.append(el('small', { textContent: '+' + ((SIZES.extra[name] ?? 0) / 1024).toFixed(1) }))
  b.onclick = () => {
    const set = core ? state.off : state.on
    set.has(name) ? set.delete(name) : set.add(name)
    update()
  }
  return b
}
const group = (title, ...children) => el('div', { className: 'group' }, el('span', { className: 'label', textContent: title }), ...children)
/** A labelled row of choices in the Options group. */
function choice(label, key, values) {
  const seg = el('div', { className: 'seg' }, ...values.map(([value, text]) => {
    const b = el('button', { type: 'button', textContent: text })
    b.dataset.value = value
    b.onclick = () => ((state[key] = key === 'readOnly' ? value === 'yes' : value), update())
    return b
  }))
  seg.dataset.key = key
  return el('div', { className: 'option' }, el('span', { textContent: label }), seg)
}
/** A group of feature chips, with "4 of 11" and only the actions that can run: Select all (some off), Clear (some on). */
const groupHeads = []
function featureGroup(title, name, items, core) {
  const isOn = (n) => (core ? !state.off.has(n) : state.on.has(n))
  const setAll = (on) => {
    for (const [n] of items) core ? (on ? state.off.delete(n) : state.off.add(n)) : on ? state.on.add(n) : state.on.delete(n)
    update()
  }
  const count = el('span', { className: 'group-count' })
  const all = el('button', { type: 'button', className: 'group-action', textContent: 'Select all', onclick: () => setAll(true) })
  const clear = el('button', { type: 'button', className: 'group-action', textContent: 'Clear', onclick: () => setAll(false) })
  const dot = el('span', { className: 'group-dot', textContent: '·' })
  all.setAttribute('aria-label', `Turn on every ${name} feature`)
  clear.setAttribute('aria-label', `Turn off every ${name} feature`)
  dot.setAttribute('aria-hidden', 'true')
  groupHeads.push(() => {
    const n = items.filter(([x]) => isOn(x)).length
    count.textContent = `${n} of ${items.length}`
    all.hidden = n === items.length
    clear.hidden = !n
    dot.hidden = all.hidden || clear.hidden
  })
  const head = el('div', { className: 'group-head' }, el('span', { className: 'label', textContent: title }), count, el('span', { className: 'group-actions' }, all, dot, clear))
  return el('div', { className: 'group' }, head, el('div', { className: 'chips' }, ...items.map(([n, l]) => chip(n, l, core))))
}
$('groups').append(
  featureGroup('Core · on by default', 'core', CORE, true),
  ...Object.entries(GROUPS).map(([title, items]) => featureGroup(title, title, items, false)),
)
// Options tab: how the editor looks and behaves (not which features it has)
const themeSeg = el('div', { className: 'seg', id: 'theme' }, ...[['', 'Page'], ['light', 'Light'], ['dark', 'Dark'], ['auto', 'System']].map(([value, text]) => {
  const b = el('button', { type: 'button', textContent: text })
  b.dataset.value = value
  return b
}))
$('option-groups').append(
  group('Layout',
    choice('Toolbar', 'toolbar', [['default', 'One row'], ['wrap', 'Wrap'], ['bottom', 'Under the text'], ['off', 'None']]),
    choice('Frame', 'frame', [['', 'Yes'], ['no', 'No (for your own box)']]),
    choice('Headings', 'headings', [['', 'H1–H3'], ['all', 'H1–H6']])),
  group('Look',
    el('div', { className: 'option' }, el('span', { textContent: 'Theme' }), themeSeg),
    choice('Focus', 'ring', [['', 'Glow'], ['border', 'Border only'], ['none', 'None (your box)']])),
  group('Typing',
    choice('Limit', 'limit', [['', 'None'], ['chars', '280 characters'], ['words', '50 words']]),
    choice('Paste', 'paste', [['', 'Normal'], ['plain', 'Plain text']]),
    choice('Enter', 'enter', [['', 'New line'], ['send', 'Sends']])),
  group('Mode', choice('Read-only', 'readOnly', [['no', 'No'], ['yes', 'Yes']])),
)
$('picker-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[role=tab]')
  if (!b) return
  for (const x of $('picker-tabs').children) x.setAttribute('aria-selected', String(x === b))
  $('pane-features').hidden = b.dataset.pane !== 'features'
  $('pane-options').hidden = b.dataset.pane !== 'options'
})

$('theme').addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (b) (state.theme = b.dataset.value), update()
})
$('search').addEventListener('input', () => {
  const q = $('search').value.trim().toLowerCase()
  $('groups').classList.toggle('searching', !!q) // group actions hide: they would also switch chips you can't see
  for (const c of $('groups').querySelectorAll('.chip')) c.hidden = !!q && !c.firstChild.textContent.toLowerCase().includes(q)
  for (const g of $('groups').querySelectorAll('.group')) {
    g.hidden = !!q && ![...g.querySelectorAll('.chip')].some((c) => !c.hidden)
  }
})
const codeTabs = document.querySelector('.output .tabs')
codeTabs.addEventListener('click', (e) => {
  const b = e.target.closest('[role=tab]')
  if (!b) return
  tab = b.dataset.tab
  for (const x of codeTabs.querySelectorAll('[role=tab]')) x.setAttribute('aria-selected', String(x === b)) // only these tabs
  showCode()
})

/** Shows the state on the controls: pressed chips, the matching preset (if any), switches. */
function showControls() {
  for (const c of $('groups').querySelectorAll('.chip')) {
    const n = c.dataset.name
    c.setAttribute('aria-pressed', String(CORE.some(([c]) => c === n) ? !state.off.has(n) : state.on.has(n)))
  }
  for (const show of groupHeads) show()
  // The card the code starts from (the preset in `use`, else Core), with what was added or taken away
  const base = useList().preset ?? PRESETS[0]
  const added = [...state.on].filter((n) => !base.features.includes(n)).length
  const removed = base.features.filter((n) => !state.on.has(n)).length + state.off.size
  const change = [added && `+${added}`, removed && `−${removed}`].filter(Boolean).join(' ')
  const badge = change && `${change} feature${added + removed === 1 ? '' : 's'}`
  for (const b of $('presets').children) {
    const on = b.dataset.preset === base.id
    b.setAttribute('aria-checked', String(on))
    b.querySelector('.preset-change')?.remove()
    if (on && badge) b.querySelector('b').append(el('span', { className: 'preset-change', textContent: badge }))
  }
  for (const seg of $('option-groups').querySelectorAll('.seg[data-key]')) {
    const v = seg.dataset.key === 'readOnly' ? (state.readOnly ? 'yes' : 'no') : state[seg.dataset.key]
    for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.value === v))
  }
  for (const b of $('theme').children) b.setAttribute('aria-pressed', String(b.dataset.value === state.theme))
}

// No focus glow: a CSS setting, not an option (set on the editor's element, like an app's stylesheet would)
// Focus look: CSS variables, not options (set on the editor's element, like an app's stylesheet would)
const FOCUS_CSS = { border: '--re-focus-ring: none;', none: '--re-focus-ring: none; --re-focus-border: var(--re-border);' }
function update() {
  $('demo').style.setProperty('--re-focus-ring', state.ring ? 'none' : null)
  $('demo').style.setProperty('--re-focus-border', state.ring === 'none' ? 'var(--re-border)' : null)
  showControls()
  build()
  showSize()
  showCode()
}
update()

// ----- Copy buttons: the button stays the same; its icon turns into a check and a "Copied!" tooltip shows -----
const copy = (text, button) => navigator.clipboard?.writeText(text).then(() => {
  button.classList.add('copied')
  $('announce').textContent = 'Copied'
  clearTimeout(button.timer)
  button.timer = setTimeout(() => (button.classList.remove('copied'), ($('announce').textContent = '')), 1500)
})
$('copy').onclick = () => copy($('code').textContent, $('copy'))
$('install').onclick = () => copy('npm i @rorix/rixeditor', $('install'))

// ----- Site theme: light by default; the moon / sun button switches the whole page (the editor follows the page's
// color-scheme unless "Editor theme" sets one) -----
const themeButton = $('site-theme')
const setTheme = (dark) => {
  document.documentElement.dataset.siteTheme = dark ? 'dark' : 'light'
  themeButton.setAttribute('aria-pressed', String(dark))
  try { localStorage.setItem('rorix-site-theme', dark ? 'dark' : 'light') } catch {}
}
let saved = null
try { saved = localStorage.getItem('rorix-site-theme') } catch {}
setTheme(saved === 'dark')
themeButton.onclick = () => setTheme(themeButton.getAttribute('aria-pressed') !== 'true')

// ----- Keyboard shortcuts: the button under the editor turns the feature on (so the code shows it) and opens the list -----
const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
$('shortcut-key').textContent = isMac ? '⌘ /' : 'Ctrl /'
$('shortcuts').onclick = () => {
  if (!state.on.has('shortcutHelp')) (state.on.add('shortcutHelp'), update())
  const text = $('demo').querySelector('.ProseMirror')
  text?.focus()
  text?.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: !isMac, metaKey: isMac, bubbles: true, cancelable: true }))
}
// Ctrl/Cmd+/ in the editor while the feature is off: same as the button (the editor only listens once it's on)
$('demo').addEventListener('keydown', (e) => {
  if (e.key !== '/' || !(isMac ? e.metaKey : e.ctrlKey) || e.altKey || (e.shiftKey && /^Digit/.test(e.code)) || state.on.has('shortcutHelp')) return
  e.preventDefault()
  $('shortcuts').click()
}, true)

// The bar under the editor changes its height: drag (mouse or touch) or arrow keys. The width stays the page's.
const demoBox = $('demo')
const resizer = $('demo-resize')
const setHeight = (h) => {
  const max = Math.round(innerHeight * 2)
  const height = Math.round(Math.max(240, Math.min(h, max)))
  demoBox.style.height = `${height}px`
  resizer.setAttribute('aria-valuenow', height)
  resizer.setAttribute('aria-valuemax', max)
}
resizer.addEventListener('pointerdown', (e) => {
  e.preventDefault() // no text selection while dragging
  resizer.setPointerCapture(e.pointerId)
  resizer.classList.add('dragging')
  const startY = e.clientY
  const start = demoBox.offsetHeight
  const move = (ev) => setHeight(start + ev.clientY - startY)
  resizer.addEventListener('pointermove', move)
  // lostpointercapture comes after pointerup and after pointercancel (e.g. the phone takes over the touch)
  resizer.addEventListener('lostpointercapture', () => {
    resizer.removeEventListener('pointermove', move)
    resizer.classList.remove('dragging')
  }, { once: true })
})
resizer.addEventListener('keydown', (e) => {
  const step = { ArrowDown: 40, ArrowUp: -40 }[e.key]
  if (step) setHeight(demoBox.offsetHeight + step)
  else if (e.key === 'Home') setHeight(240)
  else return
  e.preventDefault()
})

// ----- Phone menu (☰): close it once a link is picked (Build jumps within the page) or the page scrolls -----
const navMenu = $('nav-links')
const closeNav = () => navMenu.matches(':popover-open') && navMenu.hidePopover()
navMenu.addEventListener('click', (e) => e.target.closest('a') && closeNav())
addEventListener('scroll', closeNav, { passive: true })
