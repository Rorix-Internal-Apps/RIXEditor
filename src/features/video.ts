import type { Node } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, type Command } from 'prosemirror-state'
import type { EditorView, NodeView } from 'prosemirror-view'
import { formPlugin, openForm } from '../core/bubble.js'
import { canInsertBlock, insertBlockNode } from '../core/helpers.js'
import { boxAt, boxAttrs, boxControls, boxStyle, MediaBox, readBox } from '../core/media.js'
import { contextToolbar } from '../core/toolbar.js'
import * as icons from '../icons.js'
import type { Feature } from './feature.js'

export type VideoProvider = 'youtube' | 'vimeo'

interface Provider {
  label: string
  id: RegExp
  /** The video id in a link to this site, or null. */
  find: (url: URL) => string | null | undefined
  /** The player address (privacy mode: no tracking cookies until the viewer plays). */
  embed: (id: string) => string
}

const PROVIDERS: Record<VideoProvider, Provider> = {
  youtube: {
    label: 'YouTube',
    id: /^[\w-]{11}$/,
    find(url) {
      const host = url.hostname.replace(/^(www|m)\./, '')
      const path = url.pathname.split('/').filter(Boolean)
      if (host === 'youtu.be') return path[0]
      if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null
      if (path[0] === 'watch') return url.searchParams.get('v')
      return ['embed', 'shorts', 'live'].includes(path[0]) ? path[1] : null
    },
    embed: (id) => `https://www.youtube-nocookie.com/embed/${id}`,
  },
  vimeo: {
    label: 'Vimeo',
    id: /^\d{1,12}$/,
    find(url) {
      const host = url.hostname.replace(/^www\./, '')
      const path = url.pathname.split('/').filter(Boolean)
      if (host === 'vimeo.com') return path[0]
      return host === 'player.vimeo.com' && path[0] === 'video' ? path[1] : null
    },
    embed: (id) => `https://player.vimeo.com/video/${id}?dnt=1`,
  },
}

/** A link from an allowed site (watch page, short link or embed code) → its player address. Anything else: null. */
export function videoSrc(raw: string, providers: VideoProvider[]): { src: string; label: string } | null {
  const text = raw.trim()
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  for (const name of providers) {
    const provider = PROVIDERS[name]
    const id = provider.find(url)
    if (id && provider.id.test(id)) return { src: provider.embed(id), label: provider.label }
  }
  return null
}

export interface VideoSettings {
  providers: VideoProvider[]
}

/** Inserts a video for a link from an allowed site, and selects it. Refuses other links. */
const insertVideo =
  (link: string, providers: VideoProvider[]): Command =>
  (state, dispatch) => {
    const found = videoSrc(link, providers)
    const type = state.schema.nodes.video
    if (!found || !canInsertBlock(state, type)) return false
    if (dispatch) {
      const { tr, pos } = insertBlockNode(state, type.create({ src: found.src }))!
      dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView())
    }
    return true
  }

const videoFormKey = new PluginKey<boolean>('videoForm')

/** The player's attributes (privacy: lazy, no full referrer). */
function playerAttrs(src: string, providers: VideoProvider[]): Record<string, string> {
  return {
    src,
    title: `${videoSrc(src, providers)?.label ?? 'Video'} video`,
    loading: 'lazy',
    allow: 'clipboard-write; encrypted-media; picture-in-picture; fullscreen',
    allowfullscreen: '',
    referrerpolicy: 'strict-origin-when-cross-origin',
    style: 'display: block; width: 100%; aspect-ratio: 16 / 9; border: 0',
  }
}

/** In the editor: the player (it doesn't play here; a click selects it) with a corner handle to resize it. */
class VideoView implements NodeView {
  dom: HTMLElement
  private readonly box: MediaBox
  private readonly player: HTMLIFrameElement

  constructor(
    private node: Node,
    view: EditorView,
    getPos: () => number | undefined,
    providers: VideoProvider[],
  ) {
    this.box = new MediaBox(view, getPos, () => this.node, 'editor-video')
    this.dom = this.box.dom
    this.dom.setAttribute('data-video', '')
    this.player = view.dom.ownerDocument.createElement('iframe')
    for (const [name, value] of Object.entries(playerAttrs(node.attrs.src, providers))) this.player.setAttribute(name, value)
    this.box.frame.prepend(this.player)
    this.box.render(node.attrs.width)
  }

  update(node: Node) {
    if (node.type !== this.node.type || node.attrs.src !== this.node.attrs.src) return false // a new address: redraw (reloads the player)
    this.node = node
    this.box.render(node.attrs.width)
    return true
  }

  stopEvent(event: Event) {
    return event.target === this.box.handle
  }

  ignoreMutation() {
    return true
  }
}

/**
 * Video embeds from an allowlist of sites (default YouTube and Vimeo), in privacy mode. Insert video asks for a link;
 * pasted embed code (`<iframe>`) from those sites is kept, any other iframe is dropped. Opt-in.
 * Settings: `{ providers: ['youtube'] }`.
 */
export const video: Feature<VideoSettings> = {
  name: 'video',
  defaultOn: false,
  settings: (value) => {
    const providers = value === true ? ['youtube', 'vimeo'] : (value as { providers?: unknown })?.providers
    if (!Array.isArray(providers) || !providers.length || !providers.every((p) => p in PROVIDERS)) {
      throw new RangeError("video must be true, false or { providers: ['youtube', 'vimeo'] }")
    }
    return { providers: providers as VideoProvider[] }
  },
  nodes: ({ providers }) => ({
    video: {
      group: 'block',
      atom: true,
      draggable: true,
      attrs: {
        // Only a player address we make ourselves from an allowed site.
        src: { validate: (v) => { if (typeof v !== 'string' || videoSrc(v, providers)?.src !== v) throw new RangeError('Video address not allowed') } },
        ...boxAttrs('Video'),
      },
      parseDOM: [
        {
          // Saved by us: <figure style="width; float"><iframe></figure>
          tag: 'figure',
          getAttrs: (dom) => {
            const found = videoSrc((dom as HTMLElement).querySelector('iframe')?.getAttribute('src') ?? '', providers)
            return found ? { src: found.src, ...readBox(dom as HTMLElement) } : false
          },
        },
        {
          tag: 'iframe[src]',
          getAttrs: (dom) => {
            const found = videoSrc((dom as HTMLElement).getAttribute('src') ?? '', providers)
            return found ? { src: found.src } : false
          },
        },
      ],
      toDOM(node) {
        const style = boxStyle(node.attrs.width, node.attrs.align)
        return ['figure', { 'data-video': '', ...(style && { style }) }, ['iframe', playerAttrs(node.attrs.src, providers)]]
      },
    },
  }),
  plugins: (_schema, { providers }) => [
    new Plugin({ props: { nodeViews: { video: (node, view, getPos) => new VideoView(node, view, getPos, providers) } } }),
    formPlugin(videoFormKey, 'Insert video', (b, view) => {
      const names = providers.map((p) => PROVIDERS[p].label).join(' or ')
      const url = b.field('Video link', '', 'https://www.youtube.com/watch?v=…')
      const error = b.text('editor-bubble-error', '')
      error.hidden = true
      error.setAttribute('role', 'alert')
      const submit = () => {
        if (insertVideo(url.input.value, providers)(view.state, view.dispatch)) return view.focus()
        error.textContent = `Paste a ${names} link.`
        error.hidden = false
        url.input.setAttribute('aria-invalid', 'true')
        url.input.focus()
      }
      url.input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') (e.preventDefault(), submit())
      })
      const hint = b.text('editor-bubble-hint', `Videos from ${names}.`)
      return { parts: [b.text('editor-bubble-title', 'Video'), url.row, hint, error, b.group('editor-bubble-buttons', b.button('Insert', submit, { primary: true }))], focus: url.input }
    }),
    floatingToolbar(),
  ],
  toolbar: () => ({
    insertVideo: { type: 'button', icon: icons.video, title: 'Insert video', run: openForm(videoFormKey, (state) => canInsertBlock(state, state.schema.nodes.video)) },
  }),
}

/** The floating toolbar above the video while the cursor is in it (core/toolbar.ts draws it). */
const floatingToolbar = () =>
  contextToolbar({
    label: 'Video',
    range: (state) => {
      const at = boxAt(state, 'video')
      return at && { from: at.pos, to: at.pos + at.node.nodeSize }
    },
    controls: boxControls('video', 'Video', [25, 50, 75], 'Full width'),
  })
