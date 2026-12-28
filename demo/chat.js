// The demo's "Your box, your buttons" section: the guide's three layouts, live, each as a different use (comments,
// chat, notes). Plain JavaScript, as an app would write it.
import { createEditor, contentToDOM } from '../src/index.ts'

const LAYOUTS = [
  { title: 'Buttons under the text', short: 'Under', placeholder: 'Write a comment…', action: 'Post', actionLabel: 'Post' },
  { title: 'Buttons beside the text', short: 'Beside', placeholder: 'Write a message…', action: '➤', actionLabel: 'Send', row: true },
  { title: 'Your buttons in the toolbar', short: 'In toolbar', placeholder: 'Add a note…', action: '➤', actionLabel: 'Add note', inToolbar: true },
]

// The code each tab shows (HTML, CSS and JavaScript, each with its own tab), ready to copy: the same as the guide's "Chat box layouts" (HTML, CSS, JavaScript).
const CSS = `.composer { border: 1px solid #c8ccd2; border-radius: 16px; padding: 4px 6px; }
.composer:focus-within { border-color: #2563eb; box-shadow: 0 0 0 2px #2563eb33; }
.composer #message { min-height: 0; max-height: 12rem; } /* grows with the text, then scrolls */`
const IMPORTS = `import { createEditor } from '@rorix/rixeditor'
import '@rorix/rixeditor/style.css'`
const SEND = `function send() {
  if (editor.isEmpty()) return
  save(editor.getContent()) // your app: post / send / save it
  editor.setContent('')     // clear`
const appButtons = (layout) => `const sendButton = document.getElementById('send')
const editor = createEditor(document.getElementById('message'), {
  frame: false,
  toolbar: false,
  features: { submit: { onSubmit: send }, placeholder: '${layout.placeholder}' },
})
const refresh = () => (sendButton.disabled = editor.isEmpty())
editor.onChange(refresh)
refresh()

${SEND}
  refresh() // setContent doesn't call onChange
  editor.focus()
}
sendButton.addEventListener('click', send)
document.getElementById('emoji').addEventListener('click', () => (editor.insertText('😀'), editor.focus()))
editor.onFiles((files) => addAttachments(files)) // pasted / dropped files: your tray`

function codeFor(layout) {
  if (layout.inToolbar)
    return {
      html: `<div class="composer">
  <div id="message" aria-label="Note"></div>
</div>`,
      css: CSS,
      js: `${IMPORTS}

const editor = createEditor(document.getElementById('message'), {
  frame: false,
  toolbar: {
    position: 'bottom',
    items: [
      'bold', 'italic', 'link', '|', 'bulletList', 'checklist', '|',
      { name: 'smiley', title: 'Emoji', icon: '😀', run: (editor) => editor.insertText('😀') },
      // at the right end, never in ⋮; grey while the box is empty (checked after every change)
      { name: 'send', title: '${layout.actionLabel} (Enter)', icon: '${layout.action}', end: true, enabled: (editor) => !editor.isEmpty(), run: send },
    ],
  },
  features: { link: true, checklist: true, submit: { onSubmit: send }, placeholder: '${layout.placeholder}' },
})

${SEND}
  editor.focus()
}
editor.onFiles((files) => addAttachments(files)) // pasted / dropped files: your tray`,
    }
  const send = layout.row
    ? `<button type="button" id="send" aria-label="${layout.actionLabel}">${layout.action}</button>`
    : `<button type="button" id="send">${layout.action}</button>`
  const html = layout.row
    ? `<div class="composer composer-row">
  <button type="button" id="emoji" aria-label="Emoji">😀</button>
  <div id="message" aria-label="Message"></div>
  ${send}
</div>`
    : `<div class="composer">
  <div id="message" aria-label="Comment"></div>
  <div class="composer-actions">
    <button type="button" id="emoji" aria-label="Emoji">😀</button>
    ${send}
  </div>
</div>`
  const css = layout.row
    ? `.composer-row { display: flex; align-items: flex-end; gap: 4px; }
.composer-row #message { flex: 1; min-width: 0; }`
    : `.composer-actions { display: flex; gap: 4px; }
.composer-actions #send { margin-left: auto; }`
  return { html, css: `${CSS}
${css}`, js: `${IMPORTS}

${appButtons(layout)}` }
}

const make = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children)
  return e
}
const button = (label, text, className = '') => make('button', { type: 'button', className, textContent: text, ariaLabel: label })

function liveBox(layout) {
  const log = make('ul', { className: 'chat-log', ariaLabel: 'Posted' })
  log.setAttribute('aria-live', 'polite')
  const message = make('div', { className: 'chat-message', ariaLabel: layout.placeholder.replace('…', '') })
  const emoji = button('Emoji', '😀')
  const send = button(layout.actionLabel, layout.action, 'chat-send')
  const composer = layout.inToolbar
    ? make('div', { className: 'composer' }, message)
    : layout.row
      ? make('div', { className: 'composer composer-row' }, emoji, message, send)
      : make('div', { className: 'composer' }, message, make('div', { className: 'composer-actions' }, emoji, send))

  const toolbar = layout.inToolbar
    ? {
        position: 'bottom',
        items: [
          'bold', 'italic', 'link', '|', 'bulletList', 'checklist', '|',
          { name: 'smiley', title: 'Emoji', icon: '😀', run: (e) => e.insertText('😀') },
          // At the right end, never in ⋮; greyed out while the box is empty (checked after every change)
          { name: 'send', title: `${layout.actionLabel} (Enter)`, icon: layout.action, end: true, enabled: (e) => !e.isEmpty(), run: post },
        ],
      }
    : false
  const editor = createEditor(message, {
    frame: false,
    toolbar,
    features: { link: true, checklist: !!layout.inToolbar, submit: { onSubmit: post }, placeholder: layout.placeholder },
  })
  const refresh = () => (send.disabled = editor.isEmpty()) // only for the app's own button (layouts 1 and 2)
  editor.onChange(refresh)
  refresh()

  function post() {
    if (editor.isEmpty()) return
    const shown = make('div', { className: 'editor-content' })
    shown.append(contentToDOM(editor.getContent())) // elements, no HTML string
    log.append(make('li', {}, shown))
    log.scrollTop = log.scrollHeight
    editor.setContent('') // doesn't call onChange…
    refresh() // …so update the button here
    editor.focus()
  }
  send.addEventListener('click', post)
  emoji.addEventListener('click', () => (editor.insertText('😀'), editor.focus()))
  editor.onFiles((files) => log.append(...files.map((file) => make('li', { className: 'chat-file', textContent: `📎 ${file.name}` }))))

  return make('div', { className: 'chat-live-box' }, log, composer)
}

// One panel like the builder: a tab per layout, the live box on the left, its code (with Copy) on the right.
const tabs = document.getElementById('chat-tabs')
const boxes = document.getElementById('chat-boxes')
const code = document.getElementById('chat-code')
const copy = document.getElementById('chat-copy')
if (tabs) {
  // Code tabs: HTML / CSS / JavaScript of the layout shown; Copy copies the part shown
  const PARTS = [['html', 'HTML'], ['css', 'CSS'], ['js', 'JavaScript']]
  let parts = {}
  let part = 'html'
  const partTabs = document.getElementById('chat-code-tabs')
  const partButtons = PARTS.map(([key, label]) => make('button', { type: 'button', role: 'tab', textContent: label, onclick: () => showPart(key) }))
  partTabs.append(...partButtons)
  const showPart = (key) => {
    part = key
    partButtons.forEach((b, i) => b.setAttribute('aria-selected', String(PARTS[i][0] === key)))
    code.textContent = parts[key]
    code.scrollTop = 0
  }
  const lives = LAYOUTS.map(liveBox)
  boxes.append(...lives)
  // Full names; phones show the short ones (CSS), so the tabs fit without a scrollbar
  const buttons = LAYOUTS.map((layout, i) => make('button', { type: 'button', role: 'tab', onclick: () => show(i) },
    make('span', { className: 'tab-long', textContent: `${i + 1}. ${layout.title}` }), make('span', { className: 'tab-short', textContent: layout.short })))
  tabs.append(...buttons)
  const show = (index, focus = false) => {
    buttons.forEach((b, i) => (b.setAttribute('aria-selected', String(i === index)), (b.tabIndex = i === index ? 0 : -1)))
    lives.forEach((live, i) => (live.hidden = i !== index))
    parts = codeFor(LAYOUTS[index])
    showPart(part)
    if (focus) buttons[index].focus()
  }
  // Tabs keyboard (WAI-ARIA): ← → move between the layouts
  tabs.addEventListener('keydown', (e) => {
    const at = buttons.indexOf(e.target)
    if (at < 0 || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    e.preventDefault()
    show((at + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length, true)
  })
  copy.addEventListener('click', () =>
    navigator.clipboard?.writeText(code.textContent).then(() => {
      copy.classList.add('copied')
      document.getElementById('announce').textContent = 'Copied'
      clearTimeout(copy.timer)
      copy.timer = setTimeout(() => copy.classList.remove('copied'), 1500)
    }),
  )
  show(0)
}
