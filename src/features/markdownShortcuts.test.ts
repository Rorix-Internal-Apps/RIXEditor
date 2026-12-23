import { describe, it, expect } from 'vitest'
import type { Features } from '../config.js'
import { createEditor } from '../index.js'
import { press, type, typingView, viewHTML as html } from '../testing.js'
import { markdownShortcuts } from './markdownShortcuts.js'

/** A view with the shortcuts (and only these features on, or all of them), the cursor at the end of `html`. */
const setup = (content = '<p></p>', features?: Features) => typingView(content, [markdownShortcuts], features)

describe('markdownShortcuts (opt-in)', () => {
  it('is off by default', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<p># a</p>' })
    expect(editor.getHTML()).toBe('<p># a</p>')
  })

  it('block shortcuts at the start of a line', () => {
    expect(html(type(setup(), '## Title'))).toBe('<h2>Title</h2>')
    expect(html(type(setup(), '- a'))).toBe('<ul><li><p>a</p></li></ul>')
    expect(html(type(setup(), '* a'))).toBe('<ul><li><p>a</p></li></ul>')
    expect(html(type(setup(), '3. a'))).toBe('<ol start="3"><li><p>a</p></li></ol>')
    expect(html(type(setup(), '1) a'))).toBe('<ol><li><p>a</p></li></ol>')
    expect(html(type(setup(), '> a'))).toBe('<blockquote><p>a</p></blockquote>')
    expect(html(type(setup(), '[x] a'))).toMatch(/^<ul data-checklist=""><li data-checked="true">.*<p>a<\/p><\/div><\/li><\/ul>$/)
    expect(html(type(setup(), '[ ] a'))).toMatch(/data-checked="false"/)
    expect(html(type(setup(), '```javascript x'))).toBe('<pre><code class="language-javascript">x</code></pre>')
    expect(html(type(setup(), '```js x'))).toBe('<pre><code>x</code></pre>') // not in the language list: plain
    expect(html(type(setup(), '---'))).toBe('<hr><p></p>')
  })

  it('inline shortcuts; typing after them is plain', () => {
    expect(html(type(setup(), 'a **b** c'))).toBe('<p>a <strong>b</strong> c</p>')
    expect(html(type(setup(), 'a *b* c'))).toBe('<p>a <em>b</em> c</p>')
    expect(html(type(setup(), 'a `b` c'))).toBe('<p>a <code>b</code> c</p>')
    expect(html(type(setup(), 'a ~~b~~ c'))).toMatch(/^<p>a <s>b<\/s> c<\/p>$/)
  })

  it('leaves alone: mid-word markers, unconfigured heading levels, code blocks, inline code', () => {
    expect(html(type(setup(), '2*3*4'))).toBe('<p>2*3*4</p>')
    expect(html(type(setup(), 'a**b**'))).toBe('<p>a**b**</p>')
    expect(html(type(setup(), '#### a'))).toBe('<p>#### a</p>') // H1–H3 by default
    expect(html(type(setup('<pre><code></code></pre>'), '# a **b**'))).toBe('<pre><code># a **b**</code></pre>')
    expect(html(type(setup('<p><code>x</code></p>'), ' *a*'))).toBe('<p><code>x *a*</code></p>')
  })

  it('only for features that are on', () => {
    const basics = { markdownShortcuts: true } as Features
    expect(html(type(setup('<p></p>', basics), '> a'))).toBe('<p>&gt; a</p>')
    expect(html(type(setup('<p></p>', basics), '[ ] a'))).toBe('<p>[ ] a</p>')
    expect(html(type(setup('<p></p>', basics), '---'))).toBe('<p>---</p>')
    expect(html(type(setup('<p></p>', basics), '`a`'))).toBe('<p>`a`</p>')
    expect(html(type(setup('<p></p>', basics), '# a'))).toBe('<h1>a</h1>')
  })

  it('Backspace right after a shortcut puts the typed text back', () => {
    const view = type(setup(), '# ')
    expect(html(view)).toBe('<h1></h1>')
    press(view, 'Backspace')
    expect(html(view)).toBe('<p># </p>')
    const bold = type(setup(), '**b**')
    expect(html(bold)).toBe('<p><strong>b</strong></p>')
    press(bold, 'Backspace')
    expect(html(bold)).toBe('<p>**b**</p>')
  })

  it('Enter after ``` makes a code block; a numbered line continues the list before it', () => {
    const view = type(setup(), '```')
    press(view, 'Enter')
    expect(html(view)).toBe('<pre><code></code></pre>')
    expect(html(type(setup('<ol><li><p>a</p></li><li><p>b</p></li></ol><p></p>'), '3. c'))).toBe('<ol><li><p>a</p></li><li><p>b</p></li><li><p>c</p></li></ol>')
  })

  it('keeps the line\'s alignment', () => {
    expect(html(type(setup('<p style="text-align: center"></p>'), '# a'))).toMatch(/^<h1 style="text-align: center;?">a<\/h1>$/)
  })
})
