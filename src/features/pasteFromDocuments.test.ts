import { describe, it, expect } from 'vitest'
import { createEditor } from '../index.js'
import '../testing.js' // jsdom gaps (layout)

/** A paste of this HTML, as the browser sends it. */
function paste(el: HTMLElement, html: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { types: ['text/html', 'text/plain'], files: [], getData: (type: string) => (type === 'text/html' ? html : '') } })
  el.querySelector('.ProseMirror')!.dispatchEvent(event)
}

const editorWith = (features: Record<string, unknown>) => {
  const el = document.body.appendChild(document.createElement('div'))
  const editor = createEditor(el, { features, content: '<p></p>' })
  el.querySelector<HTMLElement>('.ProseMirror')!.focus()
  return { el, editor, done: () => (editor.destroy(), el.remove()) }
}

// What a desktop word processor puts on the clipboard for a list (shortened): paragraphs with a fake bullet / number.
const DESKTOP = `<html><body><!--StartFragment-->
<p class=MsoNormal><b>Title</b><o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-18.0pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>One<o:p></o:p></p>
<p class=MsoListParagraphCxSpMiddle style='margin-left:72.0pt;mso-list:l0 level2 lfo1'><![if !supportLists]><span style='font-family:"Courier New"'><span style='mso-list:Ignore'>o<span>&nbsp; </span></span></span><![endif]>Inner<o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='mso-list:l0 level1 lfo1'><![if !supportLists]><span><span style='mso-list:Ignore'>·<span>&nbsp; </span></span></span><![endif]>Two<o:p></o:p></p>
<p class=MsoNormal>Between<o:p></o:p></p>
<p class=MsoListParagraph style='mso-list:l1 level1 lfo2'><![if !supportLists]><span><span style='mso-list:Ignore'>1.<span>&nbsp; </span></span></span><![endif]>First<o:p></o:p></p>
<!--EndFragment--></body></html>`

// What an online document editor puts on the clipboard (shortened).
const ONLINE = `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1234"><h2 dir="ltr"><span style="font-size:16pt;font-weight:400;">Heading</span></h2>
<p dir="ltr" style="line-height:1.38;"><span style="font-weight:700;">Bold</span><span style="font-weight:400;"> and </span><span style="font-style:italic;font-weight:400;">italic</span><span style="color:#ff0000;font-weight:400;"> red</span></p>
<ul><li dir="ltr"><p dir="ltr"><span>A</span></p></li><ul><li dir="ltr"><p dir="ltr"><span>A1</span></p></li></ul><li dir="ltr"><p dir="ltr"><span>B</span></p></li></ul></b>`

describe('paste from office documents (opt-in)', () => {
  it('desktop documents: list paragraphs become real nested lists (bullets and numbers); their own tags are dropped', () => {
    const { el, editor, done } = editorWith({ pasteFromDocuments: true })
    paste(el, DESKTOP)
    expect(editor.getHTML()).toBe(
      '<p><strong>Title</strong></p><ul><li><p>One</p><ul><li><p>Inner</p></li></ul></li><li><p>Two</p></li></ul><p>Between</p><ol><li><p>First</p></li></ol>',
    )
    done()
  })

  it('online documents: not all bold; bold / italic from styles; heading and nested list kept; colours dropped', () => {
    const { el, editor, done } = editorWith({ pasteFromDocuments: true })
    paste(el, ONLINE)
    expect(editor.getHTML()).toBe(
      '<h2>Heading</h2><p><strong>Bold</strong> and <em>italic</em> red</p><ul><li><p>A</p><ul><li><p>A1</p></li></ul></li><li><p>B</p></li></ul>',
    )
    done()
  })

  it('off: document list paragraphs stay plain paragraphs (bold / italic styles are still read: that is general HTML loading)', () => {
    const { el, editor, done } = editorWith({})
    paste(el, DESKTOP)
    expect(editor.getHTML()).not.toContain('<ul>')
    done()
  })
})
