import type { Node } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import type { DecorationSet, EditorView, NodeView } from 'prosemirror-view'
import { formPlugin, openForm } from '../engine/bubble.js'
import { canInsertBlock, cleanHref, cleanSrc, insertBlockNode } from '../engine/helpers.js'
import { addFiles, startUpload, uploadPlugin, type UploadAdapter } from '../engine/upload.js'
import { boxAt, boxAttrs, boxControls, boxStyle, isWidth, MediaBox, readBox, setBox } from '../engine/media.js'
import { contextToolbar } from '../engine/toolbar.js'
import * as icons from '../icons.js'
import { serializing } from '../content.js'
import type { Feature } from '../registry/feature.js'

// The upload function and its progress box are shared with the file feature (engine/upload.ts).
export type { UploadAdapter }

export interface ImageSettings {
  /** Upload from the computer, paste and drop. Without it, images are added by address only. */
  upload: UploadAdapter | null
  /** Quick sizes in the image toolbar, in % of the text width. */
  sizes: number[]
}

/** File types that can be uploaded (pictures browsers show everywhere; no SVG, which can hold scripts). */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

// The image address check lives in engine/helpers.ts (mentions use it for avatars too).
export { cleanSrc }

/**
 * Image settings read from HTML: `<img>`, the `<figure>` around it (width, float) when there is one, and a link
 * around the picture or its figure (`<a href><img></a>`, as every editor and web page writes it).
 */
function readImage(img: HTMLElement, box: HTMLElement) {
  const src = cleanSrc(img.getAttribute('src'))
  if (!src) return false
  const link = img.closest('a[href]')
  const href = cleanHref(link?.getAttribute('href'))
  return { src, alt: img.getAttribute('alt') ?? '', ...readBox(box), href, target: href && link!.getAttribute('target') === '_blank' ? '_blank' : null }
}

/** The image's link: an address (cleaned like text links; '' removes it), or open in a new tab on / off. */
const setImageLink =
  (href: string): Command =>
  (state, dispatch) => {
    const at = imageAt(state)
    const clean = href.trim() ? cleanHref(href) : null
    if (!at || (href.trim() && !clean)) return false // an address that isn't allowed changes nothing
    return setImage({ href: clean, target: clean ? at.node.attrs.target : null })(state, dispatch)
  }
const setImageNewTab = (on: boolean): Command => (state, dispatch) => !!imageAt(state)?.node.attrs.href && setImage({ target: on ? '_blank' : null })(state, dispatch)

const imageAt = (state: EditorState) => boxAt(state, 'image')
const setImage = (attrs: Record<string, unknown>) => setBox('image', attrs)

/** Caption on: an empty caption under the image, with the cursor in it. Off: removes it (and its text). */
const toggleCaption: Command = (state, dispatch) => {
  const at = imageAt(state)
  if (!at) return false
  if (dispatch) {
    const caption = at.node.firstChild
    const tr = state.tr
    if (caption) tr.delete(at.pos + 1, at.pos + 1 + caption.nodeSize).setSelection(NodeSelection.create(tr.doc, at.pos))
    else tr.insert(at.pos + 1, state.schema.nodes.image_caption.create()).setSelection(TextSelection.create(tr.doc, at.pos + 2))
    dispatch(tr.scrollIntoView())
  }
  return true
}

/** Enter in a caption: a new paragraph after the image (a caption is one line). */
const leaveCaption: Command = (state, dispatch) => {
  const { $from } = state.selection
  if ($from.parent.type.name !== 'image_caption') return false
  if (dispatch) {
    const after = $from.after($from.depth - 1)
    const tr = state.tr.insert(after, state.schema.nodes.paragraph.create())
    dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView())
  }
  return true
}

/** Inserts an image at the cursor and selects it (so its toolbar shows). Refuses bad addresses. */
export const insertImage =
  (src: string, alt = ''): Command =>
  (state, dispatch) => {
    const clean = cleanSrc(src)
    const type = state.schema.nodes.image
    if (!clean || !canInsertBlock(state, type)) return false
    if (dispatch) {
      const { tr, pos } = insertBlockNode(state, type.create({ src: clean, alt }))!
      dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView())
    }
    return true
  }

// Uploads: a box (name + progress bar) stands where the image will go, then becomes the image (engine/upload.ts).
// Pictures pasted, dropped or picked come here when there's an upload function; other files go to the file feature.

const uploadKey = new PluginKey<DecorationSet>('imageUpload')

const imageUploads = (upload: UploadAdapter | null) =>
  uploadPlugin(uploadKey, {
    accepts: (file) => !!upload && IMAGE_TYPES.includes(file.type),
    add: (view, file, pos) =>
      startUpload(view, uploadKey, pos, file, upload!, (url) => {
        const src = cleanSrc(url)
        return src ? view.state.schema.nodes.image.create({ src, alt: '' }) : null
      }),
  })

// The Insert image form: Image URL, Alternative text, Insert (and Upload from computer with an upload function).

const imageFormKey = new PluginKey<boolean>('imageForm')

function imageForm(upload: UploadAdapter | null) {
  return formPlugin(imageFormKey, 'Insert image', (b, view) => {
    const doc = view.dom.ownerDocument
    const url = b.field('Image URL', '', 'https://example.com/photo.jpg')
    const alt = b.field('Alternative text', '', 'Describe the image')
    const error = b.text('editor-bubble-error', '')
    error.hidden = true
    error.setAttribute('role', 'alert')
    const submit = () => {
      if (insertImage(url.input.value, alt.input.value.trim())(view.state, view.dispatch)) return view.focus()
      error.textContent = 'Enter an image address starting with https:// (or a path like /images/photo.jpg).'
      error.hidden = false
      url.input.setAttribute('aria-invalid', 'true')
      url.input.focus()
    }
    for (const input of [url.input, alt.input]) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') (e.preventDefault(), submit())
      })
    }
    let picker: HTMLInputElement | null = null
    let uploadButton: HTMLButtonElement | null = null
    if (upload) {
      picker = Object.assign(doc.createElement('input'), { type: 'file', accept: IMAGE_TYPES.join(','), multiple: true, hidden: true })
      picker.addEventListener('change', () => {
        const files = [...picker!.files!]
        view.dispatch(view.state.tr.setMeta(imageFormKey, false))
        addFiles(view, files, view.state.selection.from)
        view.focus()
      })
      uploadButton = b.button('Upload from computer', () => picker!.click(), { className: 'editor-bubble-secondary' })
    }
    const buttons = b.group('editor-bubble-buttons', uploadButton, b.button('Insert', submit, { primary: true }))
    const parts = [b.text('editor-bubble-title', 'Image'), url.row, alt.row, error, buttons, ...(picker ? [picker] : [])]
    return { parts, focus: url.input }
  })
}

/** In the editor: the picture (with a corner handle to resize it while selected) and its caption. */
class ImageView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private readonly box: MediaBox
  private readonly img: HTMLImageElement

  constructor(
    private node: Node,
    view: EditorView,
    getPos: () => number | undefined,
  ) {
    const doc = view.dom.ownerDocument
    this.box = new MediaBox(view, getPos, () => this.node, 'editor-image')
    this.dom = this.box.dom
    this.img = doc.createElement('img')
    this.img.draggable = false
    this.box.frame.prepend(this.img)
    // A click on the picture selects the image (ProseMirror only does that by itself for nodes without content).
    this.box.frame.addEventListener('mousedown', (e) => {
      const pos = getPos()
      if (e.target === this.box.handle || pos === undefined || !view.editable) return
      e.preventDefault()
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)))
      view.focus()
    })
    this.contentDOM = doc.createElement('div')
    this.contentDOM.className = 'editor-image-caption'
    this.dom.append(this.contentDOM)
    this.render()
  }

  private render() {
    this.img.src = this.node.attrs.src // checked by cleanSrc
    this.img.alt = this.node.attrs.alt
    this.box.render(this.node.attrs.width)
  }

  update(node: Node) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    return true
  }

  selectNode() {
    this.dom.classList.add('ProseMirror-selectednode')
  }

  deselectNode() {
    this.dom.classList.remove('ProseMirror-selectednode')
  }

  stopEvent(event: Event) {
    return event.target === this.box.handle || (event.type === 'mousedown' && this.box.frame.contains(event.target as globalThis.Node))
  }

  ignoreMutation(mutation: { target: globalThis.Node }) {
    return !this.contentDOM.contains(mutation.target)
  }
}

/**
 * Images: an Insert image form (address + alternative text; Upload from computer, paste and drop with the app's
 * `upload` function), and an image toolbar above the selected image: alternative text, caption, left / centred /
 * right (text wraps beside left and right images), size. A selected image can be resized by dragging its corner.
 * Opt-in. Settings: `{ upload, sizes: [25, 50, 75] }`.
 */
export const image: Feature<ImageSettings> = {
  name: 'image',
  defaultOn: false,
  settings: (value) => {
    const options = (value === true ? {} : value) as Partial<Record<keyof ImageSettings, unknown>>
    if (!options || typeof options !== 'object') throw new RangeError('image must be true, false or { upload, sizes }')
    const upload = options.upload ?? null
    if (upload !== null && typeof upload !== 'function') throw new RangeError('image.upload must be a function (file, progress) => Promise<{ url }>')
    const sizes = options.sizes ?? [25, 50, 75]
    if (!Array.isArray(sizes) || !sizes.every(isWidth)) throw new RangeError('image.sizes must be whole numbers from 1 to 100 (percent)')
    return { upload: upload as UploadAdapter | null, sizes }
  },
  nodes: () => ({
    image: {
      group: 'block',
      content: 'image_caption?',
      isolating: true,
      draggable: true,
      attrs: {
        src: { validate: (v) => { if (cleanSrc(v) !== v) throw new RangeError('Image address not allowed') } },
        alt: { default: '', validate: 'string' },
        ...boxAttrs('Image'),
        href: { default: null, validate: (v) => { if (v !== null && cleanHref(v) !== v) throw new RangeError(`Image link not allowed: ${v}`) } },
        target: { default: null, validate: (v) => { if (v !== null && v !== '_blank') throw new RangeError(`Invalid image link target: ${v}`) } },
      },
      parseDOM: [
        {
          tag: 'figure',
          getAttrs: (dom) => {
            const img = (dom as HTMLElement).querySelector('img')
            return img ? readImage(img, dom as HTMLElement) : false
          },
          // Only the caption is read as content (the <img> is the node itself).
          contentElement: (dom) => {
            const box = dom.ownerDocument!.createElement('div')
            const caption = (dom as HTMLElement).querySelector('figcaption')
            if (caption) box.append(caption.cloneNode(true))
            return box
          },
        },
        { tag: 'img[src]', getAttrs: (dom) => readImage(dom as HTMLElement, dom as HTMLElement) },
      ],
      // <figure style="width; float"><a href><img src alt></a><figcaption>…</figcaption></figure> (no <a> without a link)
      // Built by hand (an array can't hold the caption hole next to the <img>), in the document being serialized (a server DOM too)
      toDOM(node) {
        const page = serializing.page ?? document
        const figure = page.createElement('figure')
        const style = boxStyle(node.attrs.width, node.attrs.align)
        if (style) figure.style.cssText = style // CSSOM: a style attribute set from code is blocked by a strict CSP
        const img = page.createElement('img')
        img.setAttribute('src', node.attrs.src)
        img.setAttribute('alt', node.attrs.alt)
        if (node.attrs.width) img.style.width = '100%'
        if (node.attrs.href) {
          const link = page.createElement('a')
          link.setAttribute('href', node.attrs.href)
          if (node.attrs.target) {
            link.setAttribute('target', '_blank')
            link.setAttribute('rel', 'noopener noreferrer')
          }
          link.append(img)
          figure.append(link)
        } else figure.append(img)
        return { dom: figure, contentDOM: figure }
      },
    },
    image_caption: {
      content: 'inline*',
      parseDOM: [{ tag: 'figcaption' }],
      toDOM: () => ['figcaption', 0],
    },
  }),
  keys: () => ({ Enter: leaveCaption }),
  plugins: (_schema, { upload, sizes }) => [
    imageForm(upload),
    imageUploads(upload),
    otherSitePictures,
    new Plugin({ props: { nodeViews: { image: (node, view, getPos) => new ImageView(node, view, getPos) } } }),
    floatingToolbar(sizes),
  ],
  toolbar: () => ({
    insertImage: { type: 'button', icon: icons.image, title: 'Insert image', run: openForm(imageFormKey, (state) => canInsertBlock(state, state.schema.nodes.image)) },
  }),
}

const SITE_PATH = /^\/(?!\/)/
/**
 * A picture pasted from another site with an address like `/assets/x.png` points at that site and can't load here,
 * so it's left out (its caption text stays). Our own copies (ProseMirror marks them with data-pm-slice) keep their
 * `/uploads/…` pictures, and setContent is not affected.
 */
const otherSitePictures = new Plugin({
  props: {
    transformPastedHTML(html) {
      if (html.includes('data-pm-slice') || !/<img/i.test(html)) return html
      // An inert document: nothing in the pasted HTML runs or loads.
      const body = new DOMParser().parseFromString(html, 'text/html').body
      for (const img of body.querySelectorAll('img')) if (SITE_PATH.test(img.getAttribute('src')?.trim() ?? '')) img.remove()
      return body.innerHTML
    },
  },
})

/** The floating toolbar above the image while the cursor is in it (engine/toolbar.ts draws it). */
const floatingToolbar = (sizes: number[]) =>
  contextToolbar({
    label: 'Image',
    range: (state) => {
      const at = imageAt(state)
      return at && { from: at.pos, to: at.pos + at.node.nodeSize }
    },
    controls: [
      {
        type: 'dropdown',
        title: 'Alternative text',
        icon: icons.altText,
        options: [],
        fields: [{ type: 'text', label: 'Alternative text', placeholder: 'Describe the image', value: (state) => imageAt(state)?.node.attrs.alt ?? null, run: (alt) => setImage({ alt: alt.trim() }) }],
      },
      { type: 'button', title: 'Caption', icon: icons.caption, run: toggleCaption, active: (state) => !!imageAt(state)?.node.firstChild },
      {
        type: 'dropdown',
        title: 'Link',
        icon: icons.link,
        options: [],
        fields: [
          { type: 'text', label: 'Link address', placeholder: 'https://… (empty: no link)', value: (state) => (imageAt(state) ? (imageAt(state)!.node.attrs.href ?? '') : null), run: setImageLink },
          { type: 'switch', label: 'Open in new tab', value: (state) => (imageAt(state)?.node.attrs.href ? imageAt(state)!.node.attrs.target === '_blank' : null), run: setImageNewTab },
        ],
      },
      ...boxControls('image', 'Image', sizes, 'Original'),
    ],
  })
