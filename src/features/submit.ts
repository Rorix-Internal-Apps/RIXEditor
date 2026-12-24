import { Plugin, type Command } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { Feature, Shortcut } from './feature.js'

export interface SubmitOptions {
  /** Called on the key (e.g. send the message). Return `false` to let the key do its normal job instead (a new line). */
  onSubmit: () => boolean | void
  /** 'Enter' (default, chat style: Shift+Enter is a new line) or 'Mod-Enter' (Ctrl/Cmd+Enter, e.g. comment boxes). */
  key?: 'Enter' | 'Mod-Enter'
}

type Settings = Required<SubmitOptions> | null

// The last real keydown, for the command (keymaps get no event). IME: Safari sends the Enter that confirms a word after
// compositionend (view.composing is already false then), with keyCode 229. Shift: on iOS ProseMirror lets the browser
// handle Enter and then runs the keymaps with a plain "Enter", Shift+Enter (iPad keyboard) included.
const lastKey = new WeakMap<EditorView, { ime: boolean; shift: boolean }>()

/**
 * Not while an open list (mentions, slash menu) has the key: those handle it first (plugin key handlers run before
 * keymaps). Not in a code block (codeBlock comes first in FEATURE_ORDER: Enter adds a line there). Not while an IME is
 * composing (Japanese, Chinese…: Enter picks the word). Side-effect free without `dispatch`.
 */
const send = (onSubmit: SubmitOptions['onSubmit']): Command => (_state, dispatch, view) => {
  const key = view && lastKey.get(view)
  if (view?.composing || key?.ime || key?.shift) return false
  if (!dispatch) return true
  return onSubmit() !== false
}

/** Submit: Enter (or Ctrl/Cmd+Enter) calls the app's `onSubmit`, e.g. to send a chat message. Opt-in. */
export const submit: Feature<Settings> = {
  name: 'submit',
  defaultOn: false,
  settings(value) {
    if (value === true) return null // on, but nothing to call: no key (e.g. `use: [all]`)
    const v = value as SubmitOptions
    if (typeof v !== 'object' || v === null || typeof v.onSubmit !== 'function' || (v.key !== undefined && v.key !== 'Enter' && v.key !== 'Mod-Enter'))
      throw new RangeError("submit must be true or { onSubmit, key? } with key 'Enter' (default) or 'Mod-Enter'")
    return { onSubmit: v.onSubmit, key: v.key ?? 'Enter' }
  },
  keys: (_schema, settings) => (settings ? { [settings.key]: send(settings.onSubmit) } : {}),
  plugins: (_schema, settings) =>
    settings
      ? [
          new Plugin({
            // handleDOMEvents (not handleKeyDown): it also sees the keydowns ProseMirror leaves to the browser (iOS Enter)
            props: { handleDOMEvents: { keydown: (view, event) => (lastKey.set(view, { ime: event.isComposing || event.keyCode === 229, shift: event.shiftKey }), false) } },
            shortcuts: [['Editing', 'Send', settings.key === 'Enter' ? 'Enter' : 'Ctrl/Cmd+Enter']] satisfies Shortcut[],
          }),
        ]
      : [],
}
