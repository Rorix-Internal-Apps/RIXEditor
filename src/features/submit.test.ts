import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEditor } from '../index.js'
import { resolveFeatures, type Features } from '../config.js'
import { featureList } from '../registry/featureList.js'
import { mentions } from './mentions.js'
import { submit } from './submit.js'
import { ctrl, key, press, type, typingView, viewHTML } from '../testing.js'

const enter = (el: HTMLElement, init: KeyboardEventInit = {}) => key(el, { key: 'Enter', ...init })
const setup = (content: string, features: Features = {}) => {
  const el = document.createElement('div')
  const sent: string[] = []
  const editor = createEditor(el, {
    content,
    features: { submit: { onSubmit: () => void sent.push(editor.getText()) }, ...features },
  })
  return { el, editor, sent }
}

afterEach(() => vi.useRealTimers())

describe('submit (opt-in)', () => {
  it('is off by default; the config is checked', () => {
    expect(resolveFeatures({}, featureList).some((f) => f.feature.name === 'submit')).toBe(false)
    const make = (value: unknown) => () => resolveFeatures({ submit: value } as Features, featureList)
    expect(make(true)).not.toThrow() // on, nothing to call (use: [allFeatures])
    expect(make({ onSubmit: () => {}, key: 'Mod-Enter' })).not.toThrow()
    for (const bad of [{}, { onSubmit: 'x' }, { onSubmit: () => {}, key: 'Space' }]) expect(make(bad)).toThrow(RangeError)
  })

  it('Enter calls onSubmit and adds no paragraph; Shift+Enter is still a line break', () => {
    const { el, editor, sent } = setup('<p>hi</p>')
    enter(el)
    expect(sent).toEqual(['hi'])
    expect(editor.getHTML()).toBe('<p>hi</p>')
    enter(el, { shiftKey: true })
    expect(editor.getHTML()).toBe('<p><br>hi</p>') // the cursor is at the start
    expect(sent).toHaveLength(1)
  })

  it('Shift+Enter in a list starts a new item (on an empty item: leaves the list), in every kind of list; not with Mod-Enter', () => {
    const list = setup('<ul><li><p>a</p></li></ul>') // the cursor is at the start
    enter(list.el, { shiftKey: true })
    expect(list.editor.getHTML()).toBe('<ul><li><p></p></li><li><p>a</p></li></ul>')
    const last = setup('<ul><li><p></p></li></ul>')
    enter(last.el, { shiftKey: true })
    expect(last.editor.getHTML()).toBe('<p></p>')
    expect([list.sent, last.sent]).toEqual([[], []])
    const tasks = setup('<ul data-checklist=""><li data-checked="true"><p>a</p></li></ul>', { checklist: true })
    enter(tasks.el, { shiftKey: true })
    expect(tasks.editor.getContent().doc.content![0].content).toHaveLength(2)
    const el = document.createElement('div')
    const mod = createEditor(el, { content: '<ul><li><p>a</p></li></ul>', features: { submit: { onSubmit: () => {}, key: 'Mod-Enter' } } })
    enter(el, { shiftKey: true })
    expect(mod.getHTML()).toBe('<ul><li><p><br>a</p></li></ul>') // a line break, as without submit
  })

  it('onSubmit returning false lets Enter make a new paragraph', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>hi</p>', features: { submit: { onSubmit: () => false } } })
    enter(el)
    expect(editor.getHTML()).toBe('<p></p><p>hi</p>')
  })

  it("key: 'Mod-Enter' sends on Ctrl/Cmd+Enter only", () => {
    const sent: number[] = []
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p>hi</p>', features: { submit: { onSubmit: () => void sent.push(1), key: 'Mod-Enter' } } })
    enter(el)
    expect(editor.getHTML()).toBe('<p></p><p>hi</p>')
    ctrl(el, 'Enter')
    expect(sent).toHaveLength(1)
  })

  it('Enter in a code block adds a line; in a list item it sends', () => {
    const code = setup('<pre><code>a</code></pre>', { codeBlock: true })
    enter(code.el)
    expect(code.sent).toEqual([])
    const list = setup('<ul><li><p>a</p></li></ul>')
    enter(list.el)
    expect(list.sent).toEqual(['a'])
  })

  it('Enter with the mentions list open picks the person, then the next Enter sends', async () => {
    vi.useFakeTimers()
    const sent: number[] = []
    const features: Features = {
      mentions: { triggers: [{ trigger: '@', search: () => [{ id: 'u1', label: 'Ada' }] }] },
      submit: { onSubmit: () => void sent.push(1) },
    }
    const view = typingView('<p></p>', [mentions, submit], features)
    document.body.append(view.dom.parentElement!)
    type(view, '@a')
    await vi.advanceTimersByTimeAsync(250)
    press(view, 'Enter')
    expect(sent).toEqual([])
    expect(viewHTML(view)).toContain('Ada')
    press(view, 'Enter')
    expect(sent).toEqual([1])
    view.dom.parentElement!.remove()
  })

  it('nothing is sent while an IME is composing', () => {
    const { el, sent } = setup('<p>hi</p>')
    enter(el, { isComposing: true })
    enter(el, { keyCode: 229 }) // Safari: the Enter that confirms a word comes after compositionend
    expect(sent).toEqual([])
    enter(el)
    expect(sent).toHaveLength(1) // a normal Enter sends
  })
})
