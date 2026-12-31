import { Plugin, type Command } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { docToDOM } from '../content.js'
import { isMac } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

/**
 * Prints the document only: a hidden frame gets the page's stylesheets and the document's HTML (built by the
 * serializer, like getHTML), always in the light theme, then the browser's print dialog (which offers Save as PDF).
 * A frame, not print CSS on the page: the app's layout (fixed heights, scrolling panels) can't cut the text off.
 */
function printDocument(view: EditorView) {
  const page = view.dom.ownerDocument
  page.querySelector('iframe.editor-print-frame')?.remove() // a frame left from an earlier print
  const frame = page.createElement('iframe')
  frame.className = 'editor-print-frame'
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position: fixed; width: 0; height: 0; border: 0; visibility: hidden'
  page.body.append(frame)
  const win = frame.contentWindow!
  const doc = win.document
  doc.title = page.title // the PDF's default file name
  // The page's own stylesheets (ours included), so the printout looks like the editor's text
  const sheets = [...page.querySelectorAll<HTMLElement>('link[rel="stylesheet"], style')].map((sheet) => doc.importNode(sheet, true))
  doc.head.append(...sheets)
  // Our page number at the bottom centre ("1 / 3"). Page margin boxes: Chrome and Edge (131+), which then leave out
  // their own date / title / address; other browsers skip this and keep theirs (the print window turns them off).
  // A constructed sheet, not a <style> element: a strict CSP (style-src without 'unsafe-inline') blocks those.
  const pages = new (win as Window & typeof globalThis).CSSStyleSheet() // the frame's own
  pages.replaceSync('@page { margin: 16mm 14mm; @bottom-center { content: counter(page) " / " counter(pages); font: 10px system-ui, sans-serif; color: #555; } }')
  doc.adoptedStyleSheets = [pages]
  const content = docToDOM(view.state.doc)
  content.className = 'editor-content'
  content.dataset.theme = 'light'
  doc.body.style.margin = '0'
  doc.body.append(doc.adoptNode(content))
  // Print once the stylesheets have loaded (a link that fails still counts as done); remove the frame afterwards
  const loaded = sheets.filter((sheet) => sheet.tagName === 'LINK').map((link) => new Promise((done) => {
    link.addEventListener('load', done)
    link.addEventListener('error', done)
  }))
  void Promise.all(loaded).then(() => {
    win.addEventListener('afterprint', () => frame.remove())
    win.focus()
    win.print()
  })
}

const printCommand: Command = (_state, dispatch, view) => {
  if (dispatch && view) printDocument(view)
  return true
}

/**
 * Print / Save as PDF: a toolbar button and Ctrl/Cmd+P in the editor print the document only (no toolbar, no rest of
 * the page), through the browser's print dialog. Outside the editor Ctrl/Cmd+P prints the page as usual. Opt-in.
 */
export const print: Feature = {
  name: 'print',
  defaultOn: false,
  plugins: () => [
    new Plugin({
      props: {
        handleDOMEvents: {
          // Here, not in keys: shortcuts don't run in read-only mode, and printing doesn't change the document.
          keydown: (view, event) => {
            // Cmd+P on a Mac (Ctrl+P there moves up a line), Ctrl+P elsewhere
            if (event.key.toLowerCase() !== 'p' || event.shiftKey || event.altKey || !(isMac() ? event.metaKey : event.ctrlKey)) return false
            event.preventDefault()
            return printCommand(view.state, view.dispatch, view)
          },
        },
      },
    }),
  ],
  toolbar: () => ({
    print: { type: 'button', icon: icons.print, title: 'Print (Ctrl/Cmd+P)', run: printCommand, readOnly: true },
  }),
}
