import { Plugin, PluginKey, type Command } from 'prosemirror-state'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

const key = new PluginKey<boolean>('fullscreen')

const toggle: Command = (state, dispatch) => {
  if (dispatch) dispatch(state.tr.setMeta(key, !key.getState(state)))
  return true
}

const exit: Command = (state, dispatch) => {
  if (!key.getState(state)) return false
  if (dispatch) dispatch(state.tr.setMeta(key, false))
  return true
}

/**
 * Fullscreen: the editor (toolbar, text, footer) fills the browser window; the page behind it doesn't scroll.
 * The toolbar button or Escape switches back. Works in read-only mode too. Opt-in.
 */
export const fullscreen: Feature = {
  name: 'fullscreen',
  defaultOn: false,
  keys: () => ({ Escape: exit }), // last in feature order: open popups close first
  plugins: () => [
    new Plugin<boolean>({
      key,
      state: {
        init: () => false,
        apply: (tr, on) => tr.getMeta(key) ?? on,
      },
      props: {
        handleDOMEvents: {
          // Read-only: shortcuts don't run, so Escape is handled here.
          keydown: (view, event) => !view.editable && event.key === 'Escape' && exit(view.state, view.dispatch),
        },
      },
      view(view) {
        const root = view.dom.parentElement!
        const page = view.dom.ownerDocument.documentElement
        let shown = false
        const show = (on: boolean) => {
          if (on === shown) return
          shown = on
          root.classList.toggle('editor-fullscreen', on)
          page.classList.toggle('editor-fullscreen-page', on) // the page behind doesn't scroll
        }
        return {
          update: () => show(!!key.getState(view.state)),
          destroy: () => show(false),
        }
      },
    }),
  ],
  toolbar: () => ({
    fullscreen: { type: 'button', icon: icons.fullscreen, title: 'Fullscreen (Escape to exit)', run: toggle, active: (state) => !!key.getState(state), readOnly: true, whileTextHidden: true },
  }),
}
