# AI assistant

Connect **your own AI** to the editor: any AI service, any server, any language. The package contains no AI code,
no AI company's code and no keys. It shows the AI panel, sends your server a small fixed message and puts the answer
in the text, cleaned like any loaded content.

What users get:

- **Edit:** select text (or just put the cursor in a paragraph), click **✨** (or **Ctrl/Cmd+J**, or type `/ai`),
  pick an action (Fix grammar, Make shorter, Make professional, Translate…, Summarise, Continue writing) or type
  their own instruction. The answer appears as it is written, then **Replace**, **Insert below** or **Discard**.
  Replace and Insert are one Undo step.
- **Write:** on an empty line, the Ask box writes new text (a first draft, an email, a list).
- **Cancel** while it writes, **Try again**, and clear messages when something goes wrong.

## Turn it on

The simplest way: give the address of your server.

```js
createEditor(element, {
  features: { ai: { endpoint: '/api/ai' } },
})
```

Or, for full control, a function (an SDK, a websocket, a bridge to your phone app):

```js
features: {
  ai: {
    run: async (request, { signal }) => {
      const res = await fetch('/api/ai', { method: 'POST', body: JSON.stringify(request), signal })
      return res // or a string, or an async iterable of text pieces (streaming)
    },
  },
}
```

With `/core`: `use: [ai]` (from `@rorix/rixeditor/features`).

## What the editor sends

`endpoint` receives a `POST` with this JSON (`run` receives the same object). It is versioned: new fields may be
added, nothing will be removed or renamed within `version: 1`.

| Field | What it is |
|---|---|
| `version` | `1` |
| `action` | The action's `id` (`grammar`, `shorter`, `professional`, `translate`, `summarize`, `continue`, or your own), or `custom` for the user's own instruction |
| `prompt` | The instruction, e.g. `"Make this shorter. Keep the key points and the language."` or what the user typed |
| `text` | The text to work on, as plain text (`""` when writing new text on an empty line) |
| `html` | The same text as clean HTML (keeps bold, links, lists) |
| `context` | Only with the `context` option: background text, not to be changed (the paragraph or the whole document) |
| `format` | How to write the answer: `markdown` (default), `html` or `text` |

Headers: `Content-Type: application/json`, `Accept: text/event-stream, text/plain, application/json`, plus your
`headers`. Cookies follow `credentials` (default `same-origin`).

## What your server sends back

Any of these, the editor tells them apart by `Content-Type`:

| Answer | Content-Type |
|---|---|
| Plain text, whole or streamed | `text/plain` |
| Server-sent events: `data: <text or JSON>` lines, ending with `data: [DONE]` (optional) | `text/event-stream` |
| JSON: `{ "text": "…" }` | `application/json` |
| One JSON object per line | `application/x-ndjson` |

JSON pieces may be our `{ "text": "…" }` or the shapes the common AI services stream, so your server can usually pass
the AI's streamed answer **straight through** without changing it.

Errors: answer with an HTTP status. **401 / 403** shows "Please sign in again", **429** shows "Too many requests",
anything else shows "Couldn't get a suggestion". No answer within `timeout` (60 s) shows "AI took too long".
With `run`, throw an error with a `status` property for the same messages.

## Your server, step by step

In any language or framework:

1. Check that the user is signed in and allowed to use AI (your usual check).
2. Build the AI's instruction from the request. For example:
   *"You edit text in a document. Instruction: {prompt}. Reply with only the result, written in {format}. Background (do not change): {context}."*
   with `{text}` as the content to work on.
3. Call your AI with **your key, kept on the server**, asking it to stream.
4. Send the stream back (or the whole answer).

Works with:

- **OpenAI and OpenAI-compatible APIs** (Azure OpenAI, Mistral, Groq, DeepSeek, Together, local servers such as
  Ollama, vLLM, LM Studio): chat completions with `stream: true`; send the stream back as it is.
- **Claude (Anthropic)**: the Messages API with `stream: true`; send the stream back as it is.
- **Gemini (Google)**: `streamGenerateContent?alt=sse`; send the stream back as it is.
- **Your company's own AI**: send `text/plain` or `{ "text": "…" }`.

Never put an AI key in the browser: anyone can read it there.

## Options

```js
ai: {
  endpoint: '/api/ai',            // or run: async (request, { signal }) => answer
  headers: () => ({ Authorization: `Bearer ${token}` }), // or a fixed object; called before each request
  credentials: 'same-origin',     // 'include' for a server on another site of yours
  actions: [                      // your menu (default: the 6 above)
    { id: 'grammar', label: 'Fix grammar', prompt: 'Fix spelling and grammar.', icon: 'edit' },
    { id: 'hindi', label: 'Translate to Hindi', prompt: 'Translate to Hindi.', icon: '🇮🇳' }, // our icon by name, or an emoji
    { id: 'continue', label: 'Continue writing', prompt: 'Continue writing.', insert: true }, // answer goes below
    { id: 'translate', label: 'Translate…', prompt: 'Translate to ', ask: true },          // user finishes it
  ],
  custom: true,                   // the "Ask AI…" box (and writing on an empty line); false = actions only
  context: 'selection',           // 'selection' (default: only the text), 'paragraph', 'document'
  format: 'markdown',             // 'markdown' (default), 'html', 'text'
  shortcut: 'Mod-j',              // Ctrl/Cmd+J; another key, or false for none
  timeout: 60000,
  beforeSend: (request) => request,  // change it, or return false to block it
  onResult: (event) => {},           // { action, outcome, error? }
  messages: {},                      // change any text (below)
}
```

Action icons: `icon: 'ai'` (✨, the default), `'edit'` (pen) or `'translate'`, or any emoji or short text.

## Privacy and safety

- **Only the text being worked on is sent**: the selection, else the cursor's paragraph. Nothing else unless you set
  `context` (`'document'` sends the whole document's text as background).
- **The panel shows what will be used:** a chip like "Selection · 12 words", "Paragraph · 40 words" or "New text", and with `context: 'document'` a "Document" chip whose × leaves the document out of this request.
- **`beforeSend`** sees every request first: hide private data, add your own ids, or block it.
  ```js
  beforeSend: (request) => ({ ...request, text: request.text.replace(/\b\d{12}\b/g, '[id]') })
  ```
- **Answers are cleaned** exactly like `setContent(html)`: only what the editor knows stays (no scripts, no event
  handlers, no `javascript:` links, links checked like typed ones). Markdown is read by our own reader, which builds
  text, never HTML strings.
- **Read-only:** the button is off, the shortcut does nothing.
- **Length limit:** an answer that would go over `limit` is refused with a message; nothing is cut silently.

## Logs and usage counts

`onResult` tells you what happened, without the text:

```js
onResult: ({ action, outcome, error }) => analytics.track('ai', { action, outcome })
// outcome: 'replaced' | 'inserted' | 'discarded' | 'cancelled' | 'failed' | 'blocked'
```

## Texts and languages

Every text in the panel can be changed. Defaults:

| Key | Default |
|---|---|
| `button` | Ask AI (the button's tooltip and name) |
| `label` | AI (the word next to the ✨ icon; `''` = icon only) |
| `title` | AI assistant |
| `ask` / `write` | Ask AI to edit or improve… / Ask AI to write… |
| `send`, `cancel`, `replace`, `insertHere`, `insertBelow`, `retry`, `discard` | Send, Cancel, Replace, Insert, Insert below, Try again, Discard |
| `writing` / `ready` | Writing… / Suggestion ready |
| `selection`, `paragraph`, `newText`, `word`, `words` | the chip: Selection / Paragraph · 12 words, New text |
| `document`, `leaveOut` | the Document chip and its × ("Leave out: Document") |
| `close` | Close (the ✕ button's name) |
| `notice` | *(empty: none)*: a note under every answer, e.g. `'AI can make mistakes. Check before using.'` |
| `signIn`, `busy`, `timeout`, `failed`, `blocked`, `empty`, `tooLong` | the error messages |

The action labels are yours (`actions`).

## Keyboard, touch and screen readers

- **Ctrl/Cmd+J** opens the panel, **↓ / ↑** move through the actions, **Enter** picks, **Escape** closes (and
  cancels a running request). Tab works everywhere.
- Every button works with touch, and the panel stays inside the screen on phones.
- Screen readers hear "Suggestion ready" (and errors) once, not every streamed word.

## Types

```ts
import type { AIConfig, AIRequest, AIAction, AIAnswer, AIRun, AIEvent, AIMessages, AIFormat } from '@rorix/rixeditor'
```
