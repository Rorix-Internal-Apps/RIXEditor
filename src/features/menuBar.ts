import { selectAll } from 'prosemirror-commands'
import { menuBar as drawMenuBar } from '../engine/toolbar.js'
import { icon } from '../icons.js'
import type { Feature, ToolbarButton } from '../registry/feature.js'

/** The menus, by toolbar name ('|' = separator). Items of features that are off are left out. */
const MENUS = [
  { label: 'Edit', items: ['undo', 'redo', '|', 'selectAll', '|', 'findReplace'] },
  { label: 'File', items: ['print'] },
  { label: 'View', items: ['sourceView', 'fullscreen'] },
  {
    label: 'Insert',
    items: ['link', 'bookmark', 'insertImage', 'insertVideo', 'insertFile', 'insertTable', 'columns', 'horizontalLine', 'insertTemplate', '|', 'specialCharacters', 'emoji', '|', 'blockquote', 'callout', 'codeBlock'],
  },
  {
    label: 'Format',
    items: [
      'bold', 'italic', 'underline', 'strikethrough', 'superscript', 'subscript', 'code', '|',
      'heading', 'styles', 'fontFamily', 'fontSize', 'textColor', 'highlight', '|',
      'alignLeft', 'alignCenter', 'alignRight', 'alignJustify', 'lineHeight', '|',
      'bulletList', 'numberedList', 'checklist', 'outdent', 'indent', '|',
      'removeFormat', 'formatPainter',
    ],
  },
  { label: 'Help', items: ['shortcutHelp'] },
]

const selectAllButton: ToolbarButton = {
  type: 'button',
  icon: icon('<rect x="3.5" y="3.5" width="13" height="13" rx="1.5" stroke-dasharray="2.5 2"/><path d="M7 8h6M7 12h6"/>'),
  title: 'Select all (Ctrl/Cmd+A)',
  run: selectAll,
  readOnly: true,
}

/** Menu bar: Edit, View, Insert, Format above the toolbar, built from the same commands as the toolbar. Opt-in. */
export const menuBar: Feature = {
  name: 'menuBar',
  defaultOn: false,
  plugins: (_schema, _settings, controls) => [drawMenuBar(MENUS, { ...controls, selectAll: selectAllButton })],
}
