import { describe, it, expect } from 'vitest'
import { createEditor, contentToHTML, type Content } from '../index.js'
import { dropdownOptions, key, labels, pick, selectAll, toolbarButton, v } from '../testing.js'

const title = 'Code block'
const code = (text: string, language: string | null = null): Content =>
  v({ type: 'doc', content: [{ type: 'code_block', attrs: { language }, content: [{ type: 'text', text }] }] })

describe('code block (opt-in)', () => {
  it('is off by default: no dropdown, <pre> keeps only its text, code block JSON is rejected', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { content: '<pre><code class="language-javascript">let a</code></pre>' })
    expect(labels(el)).not.toContain(title)
    expect(editor.getHTML()).toBe('<p>let a</p>')
    expect(() => editor.setContent(code('a'))).toThrow()
    const listed = document.createElement('div')
    createEditor(listed, { toolbar: ['codeBlock', 'bold'] }) // listed while off: skipped
    expect(listed.querySelector('[data-command="codeBlock"]')).toBeNull()
  })

  it('when on: a dropdown with Normal text, Plain text and the languages; picking one sets / changes the language', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { codeBlock: true }, content: '<p>let a</p>' })
    expect(toolbarButton(el, title).querySelector('svg')).not.toBeNull()
    expect(dropdownOptions(el, title).map((o) => o.textContent)).toEqual([
      'Normal text', 'Plain text', 'JavaScript', 'TypeScript', 'HTML', 'CSS', 'JSON', 'Python', 'Java', 'C#', 'SQL', 'Shell',
    ])
    expect(dropdownOptions(el, title)[0].disabled).toBe(true) // Normal text: only inside a code block
    pick(el, title, 'JavaScript')
    expect(editor.getContent()).toEqual(code('let a', 'javascript'))
    expect(editor.getHTML()).toBe('<pre><code class="language-javascript">let a</code></pre>')
    expect(dropdownOptions(el, title)[2].getAttribute('aria-checked')).toBe('true')
    pick(el, title, 'Python')
    expect(editor.getHTML()).toBe('<pre><code class="language-python">let a</code></pre>')
    pick(el, title, 'Plain text')
    expect(editor.getHTML()).toBe('<pre><code>let a</code></pre>')
    pick(el, title, 'Normal text')
    expect(editor.getHTML()).toBe('<p>let a</p>')
  })

  it('several selected lines become ONE code block; Normal text turns each line back into a paragraph', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { codeBlock: true }, content: '<p>a</p><h2>b</h2><p>c</p>' })
    selectAll(el)
    pick(el, title, 'Plain text')
    expect(editor.getContent()).toEqual(code('a\nb\nc'))
    pick(el, title, 'Normal text')
    expect(editor.getHTML()).toBe('<p>a</p><p>b</p><p>c</p>')
  })

  it('text styles are removed in code, and the Bold button is disabled there', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { codeBlock: true }, content: '<p><b>a</b></p>' })
    pick(el, title, 'Plain text')
    expect(editor.getHTML()).toBe('<pre><code>a</code></pre>')
    expect(toolbarButton(el, 'Bold (Ctrl/Cmd+B)').disabled).toBe(true)
  })

  it('Enter adds a line; Enter on the second empty line at the end leaves the block', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { codeBlock: true }, content: '<pre><code></code></pre>' })
    key(el, { key: 'Enter' })
    key(el, { key: 'Enter' })
    expect(editor.getContent()).toEqual(v({ type: 'doc', content: [{ type: 'code_block', attrs: { language: null }, content: [{ type: 'text', text: '\n\n' }] }] }))
    key(el, { key: 'Enter' })
    expect(editor.getHTML()).toBe('<pre><code></code></pre><p></p>')
  })

  it('in a list item, the line leaves the list and becomes a code block (the option is not disabled)', () => {
    const el = document.createElement('div')
    const editor = createEditor(el, { features: { codeBlock: true }, content: '<ul><li><p>a</p></li></ul>' })
    pick(el, title, 'SQL')
    expect(editor.getHTML()).toBe('<pre><code class="language-sql">a</code></pre>')
  })

  it('loads from JSON and HTML: keeps spaces and newlines, reads language classes, drops unknown languages', () => {
    const editor = createEditor(document.createElement('div'), { features: { codeBlock: true }, content: code('x', 'css') })
    expect(editor.getContent()).toEqual(code('x', 'css'))
    editor.setContent('<pre><code class="hljs language-json">{\n  "a": 1\n}</code></pre>')
    expect(editor.getContent()).toEqual(code('{\n  "a": 1\n}', 'json'))
    editor.setContent('<pre data-language="bash">ls</pre><pre class="lang-ruby" onclick="alert(1)"><code><b>x</b></code></pre>')
    expect(editor.getHTML()).toBe('<pre><code class="language-bash">ls</code></pre><pre><code>x</code></pre>')
    expect(() => editor.setContent(code('x', 'ruby'))).toThrow(/language/)
    expect(contentToHTML(code('x', 'javascript'))).toBe('<pre><code class="language-javascript">x</code></pre>')
  })

  it('own language list; a bad one throws', () => {
    const el = document.createElement('div')
    createEditor(el, { features: { codeBlock: { languages: [{ label: 'Go', value: 'go' }] } } })
    expect(dropdownOptions(el, title).map((o) => o.textContent)).toEqual(['Normal text', 'Plain text', 'Go'])
    const bad = (languages: unknown) => () => createEditor(document.createElement('div'), { features: { codeBlock: { languages } as never } })
    expect(bad([{ label: 'X', value: 'a b' }])).toThrow(/codeBlock language/)
    expect(bad('go')).toThrow(/codeBlock must be/)
  })
})
