import { history as historyPlugin, undo, redo } from 'prosemirror-history'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/** Undo / redo. Changes less than 500 ms apart undo together (ProseMirror default). On by default. */
export const history: Feature = {
  name: 'history',
  defaultOn: true,
  plugins: () => [historyPlugin()],
  keys: () => ({ 'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo }),
  toolbar: () => ({
    undo: { type: 'button', icon: icons.undo, title: 'Undo (Ctrl/Cmd+Z)', run: undo },
    redo: { type: 'button', icon: icons.redo, title: 'Redo (Ctrl/Cmd+Y)', run: redo },
  }),
}
