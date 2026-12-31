import { DOMParser as SchemaParser, DOMSerializer, Slice, type Schema } from 'prosemirror-model'
import { Plugin, PluginKey, type Command, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { closeHistory } from 'prosemirror-history'
import { Bubble } from '../engine/bubble.js'
import { textHidden } from '../engine/helpers.js'
import { markdownToDOM } from '../engine/markdown.js'
import { readStyles } from '../content.js'
import * as icons from '../icons.js'
import type { Feature, ToolbarControl } from '../registry/feature.js'

// The AI hook: a socket for the app's own AI. We ship no AI code, no vendor and no keys: the app gives an `endpoint`
// (its server, any language) or a `run` function. The answer is cleaned through the schema like `setContent(html)`.

/** An action in the AI menu. `prompt` = the instruction sent. `insert`: the answer goes below (Continue writing). `ask`: puts `prompt` in the Ask box to finish (Translate to …). */
export interface AIAction {
  /** Your name for it, sent with the request and in `onResult`, e.g. 'grammar'. */
  id: string
  /** The text in the menu, e.g. 'Fix grammar'. */
  label: string
  /** The instruction sent to the AI, e.g. 'Fix spelling and grammar.' */
  prompt: string
  /** `true`: the answer goes below the text instead of replacing it (e.g. Continue writing). */
  insert?: boolean
  /** `true`: puts `prompt` in the Ask box for the user to finish (e.g. 'Translate to '). */
  ask?: boolean
  /** Shown before the label: one of our icons ('ai', 'edit', 'translate') or any emoji / short text (set as text). Default: ✨ ('ai'). */
  icon?: string
}
/** How the AI should write its answer (sent in the request; the answer is read the same way). */
export type AIFormat = 'markdown' | 'html' | 'text'
/** What the editor sends: a fixed, versioned message (POSTed as JSON to `endpoint`, or given to `run`). */
export interface AIRequest {
  version: 1
  /** The action's id, or 'custom' for the user's own instruction from the Ask box. */
  action: string
  /** The instruction, e.g. 'Make this shorter. …' or what the user typed. */
  prompt: string
  /** The text to work on (the selection, else the cursor's paragraph); '' when writing new text on an empty line. */
  text: string
  /** The same as clean HTML. */
  html: string
  /** Background text, not to be changed (option `context`: the paragraph or the whole document). */
  context?: string
  format: AIFormat
}
/**
 * The answer: text, a stream of text pieces, or a fetch `Response` (read like `endpoint`'s: plain or streamed text,
 * server-sent events, JSON / NDJSON from common AI services). Throw (with `status` for HTTP errors) to show an error.
 */
export type AIAnswer = string | Response | AsyncIterable<string>
export type AIRun = (request: AIRequest, options: { signal: AbortSignal }) => AIAnswer | Promise<AIAnswer>
/** What happened, for the app's logs and usage counts (no text: the app has the request in `beforeSend`). */
export interface AIEvent {
  /** The action's `id`, or 'custom' for the Ask box. */
  action: string
  /** What happened to the answer. */
  outcome: 'replaced' | 'inserted' | 'discarded' | 'cancelled' | 'failed' | 'blocked'
  /** What went wrong, when `outcome` is 'failed'. */
  error?: unknown
}
/** Every text the AI panel shows: change any (language, tone) or set `notice` to show a note under answers. */
export interface AIMessages {
  /** The tooltip and name of the toolbar button. */
  button: string
  /** The word next to its icon; empty = icon only. */
  label: string
  /** The panel's name. Default 'AI assistant'. */
  title: string
  /** The Ask box hint when text is selected. Default 'Ask AI to edit or improve…'. */
  ask: string
  /** The Ask box hint with nothing selected. Default 'Ask AI to write…'. */
  write: string
  /** The send button. Default 'Send'. */
  send: string
  /** While the answer comes in. Default 'Writing…'. */
  writing: string
  /** When the answer is complete. Default 'Suggestion ready'. */
  ready: string
  /** Stops a running answer. Default 'Cancel'. */
  cancel: string
  /** Puts the answer in place of the text. Default 'Replace'. */
  replace: string
  /** Puts the answer at the cursor. Default 'Insert'. */
  insertHere: string
  /** Puts the answer below the text. Default 'Insert below'. */
  insertBelow: string
  /** Asks again. Default 'Try again'. */
  retry: string
  /** Throws the answer away. Default 'Discard'. */
  discard: string
  /** The chip that says what the AI works on: 'Selection · 12 words', 'Paragraph · 40 words', 'New text'. */
  selection: string
  /** Default 'Paragraph'. */
  paragraph: string
  /** Default 'New text'. */
  newText: string
  /** Default 'word' (1 word). */
  word: string
  /** Default 'words' (12 words). */
  words: string
  /** The chip for the whole document sent as background (`context: 'document'`), and its × ('Leave out: Document'). */
  document: string
  /** Default 'Leave out'. */
  leaveOut: string
  /** The ✕ button's name. */
  close: string
  /** A note under every answer, e.g. 'AI can make mistakes. Check before using.' Empty = none (default). */
  notice: string
  /** Your server answered 401 / 403. Default 'Please sign in again to use AI.' */
  signIn: string
  /** Your server answered 429. Default 'Too many requests. Try again in a moment.' */
  busy: string
  /** No full answer within `timeout`. Default 'AI took too long to answer.' */
  timeout: string
  /** Any other error. Default "Couldn't get a suggestion." */
  failed: string
  /** `beforeSend` returned false. Default "This text can't be sent to AI." */
  blocked: string
  /** The answer was empty. Default 'AI gave no answer.' */
  empty: string
  /** The answer goes over the editor's `limit`. Default "The suggestion doesn't fit the length limit." */
  tooLong: string
}
export interface AIConfig {
  /** Your server's address: the editor POSTs the `AIRequest` as JSON there and reads the answer (streamed or not). */
  endpoint?: string
  /** Extra request headers for `endpoint` (sign-in token, CSRF), or a function returning them (called per request). */
  headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>)
  /** Cookies for `endpoint`: 'same-origin' (default), 'include' (another site of yours), 'omit'. */
  credentials?: RequestCredentials
  /** Instead of `endpoint`: your own function, for full control (an SDK, a websocket, a phone app bridge). */
  run?: AIRun
  /** The menu's actions. Default: Fix grammar, Make shorter, Make professional, Translate…, Summarise, Continue writing. */
  actions?: AIAction[]
  /** The "Ask AI…" box for the user's own instruction, also used to write new text on an empty line (default true). */
  custom?: boolean
  /** Background sent with the text: 'selection' (nothing more, default), 'paragraph' (the paragraph around it), 'document'. */
  context?: 'selection' | 'paragraph' | 'document'
  /** How answers are written: 'markdown' (default: AIs write it), 'html', or 'text'. */
  format?: AIFormat
  /** Shortcut that opens the panel (ProseMirror key name), default 'Mod-j' (Ctrl/Cmd+J); false = none. */
  shortcut?: string | false
  /** Milliseconds to wait for the whole answer (default 60000). */
  timeout?: number
  /** Called before sending: return the request (changed: hide private data, add ids) or false to block it. */
  beforeSend?: (request: AIRequest) => AIRequest | false | Promise<AIRequest | false>
  /** Called when an answer is used, thrown away or fails: `{ action, outcome, error? }` (e.g. for your statistics). */
  onResult?: (event: AIEvent) => void
  /** Your own texts for the panel (another language, another tone), e.g. `{ title: 'Assistant', send: 'Go' }`. */
  messages?: Partial<AIMessages>
}
type Settings = Required<Omit<AIConfig, 'endpoint' | 'headers' | 'credentials' | 'beforeSend' | 'onResult' | 'messages'>> &
  Pick<AIConfig, 'beforeSend' | 'onResult'> & { messages: AIMessages }

const MESSAGES: AIMessages = {
  button: 'Ask AI',
  label: 'AI',
  title: 'AI assistant',
  ask: 'Ask AI to edit or improve…',
  write: 'Ask AI to write…',
  send: 'Send',
  writing: 'Writing…',
  ready: 'Suggestion ready',
  cancel: 'Cancel',
  replace: 'Replace',
  insertHere: 'Insert',
  insertBelow: 'Insert below',
  retry: 'Try again',
  discard: 'Discard',
  notice: '',
  close: 'Close',
  selection: 'Selection',
  paragraph: 'Paragraph',
  newText: 'New text',
  word: 'word',
  words: 'words',
  document: 'Document',
  leaveOut: 'Leave out',
  signIn: 'Please sign in again to use AI.',
  busy: 'Too many requests. Try again in a moment.',
  timeout: 'AI took too long to answer.',
  failed: "Couldn't get a suggestion.",
  blocked: "This text can't be sent to AI.",
  empty: 'AI gave no answer.',
  tooLong: "The suggestion doesn't fit the length limit.",
}
const ACTIONS: AIAction[] = [
  { id: 'grammar', label: 'Fix grammar', icon: 'edit', prompt: 'Fix spelling and grammar. Keep the meaning, tone and language.' },
  { id: 'shorter', label: 'Make shorter', icon: 'edit', prompt: 'Make this shorter. Keep the key points and the language.' },
  { id: 'professional', label: 'Make professional', icon: 'edit', prompt: 'Rewrite this in a clear, professional tone. Keep the language.' },
  { id: 'translate', label: 'Translate…', icon: 'translate', prompt: 'Translate to ', ask: true },
  { id: 'summarize', label: 'Summarise', icon: 'ai', prompt: 'Summarise this in a few sentences, in the same language.' },
  { id: 'continue', label: 'Continue writing', icon: 'ai', prompt: 'Continue writing after this text, in the same style and language. Reply with only the new text.', insert: true },
]
/** Our icons an action can name (anything else in `icon` is shown as text, e.g. an emoji). */
const ACTION_ICONS: Record<string, string> = { ai: icons.ai, edit: icons.edit, translate: icons.translate }

const MESSAGE =
  'ai must be true or { endpoint or run, actions?, custom?, context?, format?, shortcut?, timeout?, headers?, credentials?, beforeSend?, onResult?, messages? }'

function settingsOf(value: unknown): Settings | null {
  if (value === true) return null // on, but nothing to connect to: no button (e.g. `use: [allFeatures]`)
  const v = (value ?? {}) as AIConfig
  const fail = (ok: unknown) => {
    if (!ok) throw new RangeError(MESSAGE)
  }
  const { endpoint, headers, credentials } = v
  fail(typeof v === 'object' && !!(typeof endpoint === 'string' && endpoint) !== (typeof v.run === 'function')) // one of the two
  fail(headers === undefined || typeof headers === 'function' || typeof headers === 'object')
  for (const f of [v.beforeSend, v.onResult]) fail(f === undefined || typeof f === 'function')
  const actions = v.actions ?? ACTIONS
  fail(Array.isArray(actions) && actions.every((a) => a && typeof a.id === 'string' && typeof a.label === 'string' && typeof a.prompt === 'string' && (a.icon === undefined || typeof a.icon === 'string')))
  const { custom = true, context = 'selection', format = 'markdown', shortcut = 'Mod-j', timeout = 60000 } = v
  fail(typeof custom === 'boolean' && ['selection', 'paragraph', 'document'].includes(context) && ['markdown', 'html', 'text'].includes(format))
  fail((shortcut === false || typeof shortcut === 'string') && typeof timeout === 'number' && timeout > 0)
  const messages = { ...MESSAGES, ...v.messages }
  fail(Object.values(messages).every((m) => typeof m === 'string'))
  const run: AIRun =
    v.run ??
    (async (request, { signal }) =>
      fetch(endpoint!, {
        method: 'POST',
        credentials,
        signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, text/plain, application/json', ...(typeof headers === 'function' ? await headers() : headers) },
        body: JSON.stringify(request),
      }))
  return { run, actions, custom, context, format, shortcut, timeout, beforeSend: v.beforeSend, onResult: v.onResult, messages }
}

/** The text an answer gives, from the common shapes (our own `{ text }`, chat / message / candidate APIs, raw strings). */
function textOf(data: any): string {
  const found =
    typeof data === 'string' ? data
    : data?.text ?? data?.delta?.text ?? data?.delta ?? data?.choices?.[0]?.delta?.content ?? data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text ??
      data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? '').join('') ?? data?.content?.[0]?.text ?? data?.message?.content ?? data?.response ?? data?.output_text
  return typeof found === 'string' ? found : ''
}

/** The answer's text, piece by piece as it comes. */
async function* pieces(answer: AIAnswer): AsyncGenerator<string> {
  if (typeof answer === 'string') return yield answer
  if (Symbol.asyncIterator in answer) return yield* answer // (a Response from another window isn't `instanceof Response`)
  if (!answer.ok) throw Object.assign(new Error(`AI request failed: HTTP ${answer.status}`), { status: answer.status })
  const type = answer.headers.get('content-type') ?? ''
  const events = type.includes('event-stream')
  const lines = events || /ndjson|jsonl/.test(type)
  if (!lines && type.includes('json')) return yield textOf(await answer.json())
  if (!answer.body) return yield await answer.text()
  const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  for (;;) {
    const { value = '', done } = await reader.read()
    if (!lines) {
      if (done) return
      yield value
      continue
    }
    const all = (rest + value).split(/\r?\n/)
    rest = done ? '' : all.pop()!
    for (const line of all) {
      const data = events ? /^data: ?(.*)$/.exec(line)?.[1] : line
      if (data === '[DONE]') return
      if (!data?.trim()) continue
      try {
        yield textOf(JSON.parse(data))
      } catch {
        yield data // a plain text event
      }
    }
    if (done) return
  }
}

type Target = { from: number; to: number; write: boolean; selected: boolean }
const key = new PluginKey<Target | null>('ai')

/** What the AI works on: the selection, else the cursor's paragraph; `write` = there's no text (an empty line: write new). */
function targetOf(state: EditorState): Target | null {
  const { from, to, empty, $from } = state.selection
  if (!empty) return { from, to, write: !state.doc.textBetween(from, to).trim(), selected: true }
  if (!$from.parent.isTextblock) return null
  return { from: $from.start(), to: $from.end(), write: !$from.parent.textContent.trim(), selected: false }
}

const opener =
  (custom: boolean): Command =>
  (state, dispatch, view) => {
    if (textHidden(state) || (view && !view.editable)) return false
    if (key.getState(state)) {
      if (dispatch) dispatch(state.tr.setMeta(key, 'close'))
      return true
    }
    const target = targetOf(state)
    if (!target || (target.write && !custom)) return false
    if (dispatch) dispatch(state.tr.setMeta(key, target))
    return true
  }

/** 'Mod-j' → 'Ctrl/Cmd+J', as tooltips write keys. */
const keyLabel = (shortcut: string) =>
  shortcut
    .replace('Mod', 'Ctrl/Cmd')
    .split('-')
    .map((part) => (part.length === 1 ? part.toUpperCase() : part))
    .join('+')

function aiPlugin(schema: Schema, s: Settings): Plugin {
  const m = s.messages
  const parser = SchemaParser.fromSchema(schema)
  /** The answer as DOM for the schema parser (Markdown and text built with textContent; HTML in an inert document). */
  const answerDOM = (answer: string): HTMLElement => {
    if (s.format === 'markdown') return markdownToDOM(answer, document)
    if (s.format === 'html') return readStyles(new DOMParser().parseFromString(answer, 'text/html').body, schema) // styles under a strict CSP too
    const box = document.createElement('div')
    for (const para of answer.split(/\n{2,}/)) {
      const p = box.appendChild(document.createElement('p'))
      para.split('\n').forEach((line, n) => p.append(...(n ? [document.createElement('br')] : []), line))
    }
    return box
  }

  return new Plugin<Target | null>({
    key,
    state: {
      init: () => null,
      apply(tr, target) {
        const meta = tr.getMeta(key)
        if (meta === 'close') return null
        if (meta) return meta
        if (!target || !tr.docChanged) return target
        const from = tr.mapping.map(target.from, 1)
        return { ...target, from, to: Math.max(from, tr.mapping.map(target.to, -1)) }
      },
    },
    props: {
      // The text being worked on stays marked while the panel is open.
      decorations: (state) => {
        const target = key.getState(state)
        return target && target.to > target.from ? DecorationSet.create(state.doc, [Decoration.inline(target.from, target.to, { class: 'editor-ai-target' })]) : null
      },
      handleKeyDown(view, event) {
        if (event.key !== 'Escape' || !key.getState(view.state)) return false
        view.dispatch(view.state.tr.setMeta(key, 'close'))
        return true
      },
    },
    view(view: EditorView) {
      let running: AbortController | null = null
      let answer = ''
      let last: { action: AIAction; prompt: string } | null = null
      let shown: Target | null = null
      let pending = false // an answer is shown, not used yet (closing it = discarded)
      let withDocument = true // the document chip's × turns it off for this opening
      const report = (outcome: AIEvent['outcome'], error?: unknown) => last && s.onResult?.({ action: last.action.id, outcome, ...(error === undefined ? {} : { error }) })
      const stop = () => {
        running?.abort()
        running = null
      }
      const close = () => view.dispatch(view.state.tr.setMeta(key, 'close'))
      // A click in the text closes the menu (an answer that is writing or ready stays: ✕, Discard or Escape close it).
      // Clicks outside the editor close every state (the bubble does that).
      const clickInText = () => {
        if (target() && !running && !pending) close()
      }
      view.dom.addEventListener('mousedown', clickInText)
      const bubble = new Bubble(view, close)
      const closeButton = bubble.button(m.close, close, { icon: icons.close, className: 'editor-ai-close' })
      bubble.dom.classList.add('editor-ai-panel')
      bubble.whole = true // a form, never squeezed into a small editor with a scrollbar: the window when the box is too small
      const status = bubble.text('editor-ai-status', '')
      status.setAttribute('role', 'status') // read out: "Suggestion ready", errors (not every streamed word)
      const preview = bubble.text('editor-ai-preview editor-content', '')
      const notice = m.notice ? bubble.text('editor-ai-notice', m.notice) : null
      const target = () => key.getState(view.state)

      const show = (parts: (HTMLElement | false | null | undefined)[], focus?: HTMLElement | null) => {
        const t = target()
        if (!t) return
        bubble.show([...parts.filter((p): p is HTMLElement => !!p), closeButton], t.from, t.to, m.title, 'dialog')
        focus?.focus()
      }

      const menu = (prompt = '') => {
        stop()
        status.textContent = ''
        const t = target()
        const write = t?.write
        // What the AI will use: the text (with its word count), and the document as background, which × leaves out.
        const chip = (text: string, icon: string, ...more: HTMLElement[]) => {
          const el = bubble.group('editor-ai-chip', ...more)
          el.insertAdjacentHTML('afterbegin', icon) // our own constant SVG
          el.insertBefore(bubble.text('editor-ai-chip-text', text), el.children[1] ?? null)
          return el
        }
        const count = t && !write ? view.state.doc.textBetween(t.from, t.to, ' ', ' ').split(/\s+/).filter(Boolean).length : 0
        const chips = bubble.group('editor-ai-chips', t && chip(write ? m.newText : `${t.selected ? m.selection : m.paragraph} · ${count} ${count === 1 ? m.word : m.words}`, write ? icons.ai : icons.file))
        if (s.context === 'document' && withDocument) {
          const leave = bubble.button(`${m.leaveOut}: ${m.document}`, () => ((withDocument = false), docChip.remove(), input?.focus()), { icon: icons.close, className: 'editor-ai-chip-remove' })
          const docChip = chip(m.document, icons.file, leave)
          chips.append(docChip)
        }
        let input: HTMLInputElement | null = null
        let ask: HTMLElement | null = null
        if (s.custom) {
          input = view.dom.ownerDocument.createElement('input')
          input.type = 'text'
          input.className = 'editor-ai-input'
          input.placeholder = write ? m.write : m.ask
          input.setAttribute('aria-label', input.placeholder)
          input.value = prompt
          const send = () => input!.value.trim() && start({ id: 'custom', label: '', prompt: input!.value.trim() }, input!.value.trim())
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') send()
            else if (e.key === 'ArrowDown') (actions.querySelector('button') as HTMLElement | null)?.focus()
            else return
            e.preventDefault()
          })
          ask = bubble.group('editor-ai-ask', input, bubble.button(m.send, send, { primary: true }))
        }
        const actions = bubble.group('editor-ai-actions')
        if (!write)
          for (const action of s.actions)
            if (!action.ask || input) {
              const row = bubble.button(action.label, () => {
                if (!action.ask || !input) return start(action, action.prompt)
                input.value = action.prompt
                input.focus()
              })
              const mark = row.insertBefore(view.dom.ownerDocument.createElement('span'), row.firstChild)
              mark.className = 'editor-ai-icon'
              mark.setAttribute('aria-hidden', 'true')
              const named = ACTION_ICONS[action.icon ?? 'ai']
              if (named) mark.innerHTML = named // our own constant SVG
              else mark.textContent = action.icon! // an app's emoji, as text
              actions.append(row)
            }
        actions.addEventListener('keydown', (e) => {
          const buttons = [...actions.querySelectorAll('button')]
          const at = buttons.indexOf(e.target as HTMLButtonElement)
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
          if (!step) return
          e.preventDefault()
          const next = buttons[at + step]
          if (next) next.focus()
          else if (step < 0) input?.focus()
        })
        show([chips, ask, actions.childElementCount > 0 && actions], prompt ? input : (input ?? (actions.firstElementChild as HTMLElement)))
        if (prompt) input?.setSelectionRange(prompt.length, prompt.length)
      }

      const failed = (message: string) => {
        status.textContent = message
        status.classList.add('editor-ai-error')
        const retry = bubble.button(m.retry, () => last && start(last.action, last.prompt), { primary: true })
        show([status, bubble.group('editor-bubble-buttons', bubble.button(m.discard, close), retry)], retry)
      }

      const start = async (action: AIAction, prompt: string) => {
        const t = target()
        if (!t) return
        stop()
        const controller = (running = new AbortController())
        const ours = () => running === controller
        last = { action, prompt }
        answer = ''
        preview.replaceChildren()
        preview.setAttribute('aria-busy', 'true')
        status.classList.remove('editor-ai-error')
        status.textContent = m.writing
        pending = false
        const cancel = bubble.button(m.cancel, () => (stop(), report('cancelled'), menu()))
        show([status, preview, bubble.group('editor-bubble-buttons', cancel)], cancel)
        const fail = (message: string, outcome: AIEvent['outcome'], error?: unknown) => {
          if (!ours()) return
          stop()
          report(outcome, error)
          failed(message)
        }
        const timer = setTimeout(() => fail(m.timeout, 'failed', new Error('timeout')), s.timeout)
        try {
          const { doc } = view.state
          const html = (from: number, to: number) => {
            const div = document.createElement('div')
            div.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.slice(from, to).content, { document }))
            return div.innerHTML
          }
          const $from = doc.resolve(t.from)
          const context =
            s.context === 'document' && withDocument ? doc.textBetween(0, doc.content.size, '\n\n', ' ')
            : s.context === 'paragraph' && $from.parent.isTextblock ? $from.parent.textContent
            : undefined
          let request: AIRequest | false = {
            version: 1,
            action: action.id,
            prompt,
            text: t.write ? '' : doc.textBetween(t.from, t.to, '\n\n', ' '),
            html: t.write ? '' : html(t.from, t.to),
            ...(context === undefined ? {} : { context }),
            format: s.format,
          }
          if (s.beforeSend) request = await s.beforeSend(request)
          if (!ours()) return
          if (request === false) return fail(m.blocked, 'blocked')
          for await (const piece of pieces(await s.run(request, { signal: controller.signal }))) {
            if (!ours()) return
            answer += piece
            preview.textContent = answer
          }
          if (!ours()) return
          if (!answer.trim()) return fail(m.empty, 'failed')
          running = null
          done()
        } catch (error) {
          const code = (error as { status?: number })?.status
          fail(code === 401 || code === 403 ? m.signIn : code === 429 ? m.busy : m.failed, 'failed', error)
        } finally {
          clearTimeout(timer)
        }
      }

      const done = () => {
        const t = target()
        if (!t) return
        preview.replaceChildren(DOMSerializer.fromSchema(schema).serializeFragment(parser.parse(answerDOM(answer)).content, { document }))
        preview.removeAttribute('aria-busy')
        status.textContent = m.ready
        const insert = !t.write && last?.action.insert
        const replace = bubble.button(t.write ? m.insertHere : m.replace, () => accept(false), { primary: !insert })
        const below = !t.write && bubble.button(m.insertBelow, () => accept(true), { primary: insert })
        pending = true
        const buttons = bubble.group('editor-bubble-buttons editor-ai-buttons', bubble.button(m.discard, close), bubble.button(m.retry, () => last && start(last.action, last.prompt)), replace, below)
        show([status, preview, notice, buttons], insert ? (below as HTMLElement) : replace)
      }

      /** Puts the answer in: over the text, or below its paragraph. One transaction (one Undo step), cleaned by the schema. */
      const accept = (below: boolean) => {
        const t = target()
        if (!t) return
        const dom = answerDOM(answer)
        const tr = view.state.tr
        if (below) {
          const $to = tr.doc.resolve(t.to)
          const at = $to.parent.isTextblock && $to.depth ? $to.after() : t.to
          tr.replaceRange(at, at, new Slice(parser.parse(dom).content, 0, 0))
        } else {
          tr.replaceRange(t.from, t.to, parser.parseSlice(dom))
        }
        const before = view.state.doc
        pending = false
        view.dispatch(closeHistory(tr).setMeta(key, 'close').scrollIntoView())
        if (view.state.doc === before) return ((pending = true), failed(m.tooLong)) // stopped (the length limit)
        report(below ? 'inserted' : 'replaced')
        view.focus()
      }

      return {
        update() {
          const t = target()
          if (!t) {
            if (running) report('cancelled')
            else if (pending) report('discarded')
            stop()
            pending = false
            shown = null
            return bubble.hide()
          }
          if (!view.editable) return void Promise.resolve().then(close)
          if (!shown) ((withDocument = true), menu())
          else if (shown.from !== t.from || shown.to !== t.to) bubble.place(t.from, t.to)
          shown = t
        },
        destroy() {
          view.dom.removeEventListener('mousedown', clickInText)
          stop()
          bubble.destroy()
        },
      }
    },
  })
}

/**
 * AI hook (opt-in): `features: { ai: { endpoint: '/api/ai' } }` or `{ run }`. ✨ button, Ctrl/Cmd+J and "/ai" open a panel
 * under the selection (or the cursor's paragraph): pick an action or ask; the answer streams in, then Replace, Insert below
 * or Discard (one Undo step). On an empty line it writes new text. No AI code or keys in the package: see docs/AI.md.
 * `true` = on with nothing to connect (no button), e.g. `use: [allFeatures]`.
 */
export const ai: Feature<Settings | null> = {
  name: 'ai',
  defaultOn: false,
  settings: settingsOf,
  toolbar: (_, s): Record<string, ToolbarControl> =>
    s ? { ai: { type: 'button', icon: icons.ai, title: s.shortcut ? `${s.messages.button} (${keyLabel(s.shortcut)})` : s.messages.button, label: s.messages.label || undefined, run: opener(s.custom) } } : {},
  keys: (_, s) => (s?.shortcut ? { [s.shortcut]: opener(s.custom) } : {}),
  plugins: (schema, s) => (s ? [aiPlugin(schema, s)] : []),
}
