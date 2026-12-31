import { Plugin, type Command } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { findList } from '../engine/helpers.js'
import type { Feature, Shortcut } from '../registry/feature.js'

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

/**
 * Shift+Enter in a list = what Enter does there without submit (Enter sends): the next item, or out of the list on an
 * empty item, for every kind of list. It runs the editor's own Enter keys (this feature's Enter steps aside: Shift is
 * down). Outside lists it does nothing, so Shift+Enter stays a line break.
 */
const nextItem: Command = (state, dispatch, view) => {
  if (!findList(state) || !view) return false
  if (!dispatch) return true
  return view.someProp('handleKeyDown', (handle) => handle(view, new KeyboardEvent('keydown', { key: 'Enter' }))) ?? false
}

/** Submit: Enter (or Ctrl/Cmd+Enter) calls the app's `onSubmit`, e.g. to send a chat message. Opt-in. */
export const submit: Feature<Settings> = {
  name: 'submit',
  defaultOn: false,
  settings(value) {
    if (value === true) return null // on, but nothing to call: no key (e.g. `use: [allFeatures]`)
    const v = value as SubmitOptions
    if (typeof v !== 'object' || v === null || typeof v.onSubmit !== 'function' || (v.key !== undefined && v.key !== 'Enter' && v.key !== 'Mod-Enter'))
      throw new RangeError("submit must be true or { onSubmit, key? } with key 'Enter' (default) or 'Mod-Enter'")
    return { onSubmit: v.onSubmit, key: v.key ?? 'Enter' }
  },
  keys: (_schema, settings): Record<string, Command> => (!settings ? {} : settings.key === 'Enter' ? { Enter: send(settings.onSubmit), 'Shift-Enter': nextItem } : { [settings.key]: send(settings.onSubmit) }),
  plugins: (_schema, settings) =>
    settings
      ? [
          new Plugin({
            // handleDOMEvents (not handleKeyDown): it also sees the keydowns ProseMirror leaves to the browser (iOS Enter)
            props: { handleDOMEvents: { keydown: (view, event) => (lastKey.set(view, { ime: event.isComposing || event.keyCode === 229, shift: event.shiftKey }), false) } },
            shortcuts: (settings.key === 'Enter' ? [['Editing', 'Send', 'Enter'], ['Blocks & lists', 'Next list item (Enter sends)', 'Shift+Enter']] : [['Editing', 'Send', 'Ctrl/Cmd+Enter']]) as Shortcut[],
          }),
        ]
      : [],
}
