import { test, expect, type Page } from '@playwright/test'

// The editor in real browsers (playwright.config.ts: Chrome, Firefox, Safari, Android and iPhone sizes with touch).
// The unit tests (npm test) check the logic in a fake browser; these check what only a real one does: keys, focus,
// pointer and touch events, clipboard events, CSS (light-dark), layout.

declare global {
  interface Window { make(options?: object): void; api: any; ready: boolean }
}

/** A fresh editor with these options; returns its text area. */
async function open(page: Page, options: object = {}) {
  await page.goto('/e2e/index.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate((o) => window.make(o), options)
  return page.locator('.ProseMirror')
}
const html = (page: Page) => page.evaluate(() => window.api.getHTML() as string)
const button = (page: Page, name: RegExp) => page.getByRole('button', { name })

test.describe('keyboard (desktop)', () => {
  test.skip(({ isMobile }) => isMobile, 'phones type with the on-screen keyboard: see the touch test')

  test('typing and Ctrl/Cmd+B', async ({ page }) => {
    const text = await open(page, { content: '<p></p>' })
    await text.click()
    // Cmd on a Mac (the editor decides from the platform, so ask it), Ctrl elsewhere
    const mod = await page.evaluate(() => (/Mac|iP(hone|[oa]d)/.test(navigator.platform) ? 'Meta' : 'Control'))
    await page.keyboard.type('Hello ')
    await page.keyboard.press(`${mod}+b`)
    await page.keyboard.type('bold')
    expect(await html(page)).toBe('<p>Hello <strong>bold</strong></p>')
  })

  test('Bold and Italic picked before typing stay after a click back into the text', async ({ page }) => {
    const text = await open(page, { content: '<p></p>' })
    await text.click()
    await button(page, /^Bold/).click()
    await button(page, /^Italic/).click()
    await text.click() // quickly, at the same spot: a double click below the line, nothing typed yet
    await expect(button(page, /^Bold/)).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, /^Italic/)).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.type('hi')
    expect(await html(page)).toBe('<p><strong><em>hi</em></strong></p>')
  })

  test('heading menu, then a list: Enter adds an item, Tab nests it', async ({ page }) => {
    const text = await open(page, { content: '<p></p>' })
    await text.click()
    await button(page, /^Heading: /).click()
    await page.locator('.editor-option-h1').click()
    await page.keyboard.type('Title')
    await page.keyboard.press('Enter')
    await button(page, /^Bullet list/).click()
    await page.keyboard.type('One')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Two')
    expect(await html(page)).toBe('<h1>Title</h1><ul><li><p>One</p><ul><li><p>Two</p></li></ul></li></ul>')
  })

  test('table: insert from the size grid, Tab moves to the next cell', async ({ page }) => {
    const text = await open(page, { content: '<p></p>', features: { table: true } })
    await text.click()
    await button(page, /^Insert table/).click()
    await page.getByLabel('2 × 3', { exact: true }).click()
    await page.keyboard.type('a')
    await page.keyboard.press('Tab')
    await page.keyboard.type('b')
    const cells = await page.locator('.ProseMirror td').allTextContents()
    expect(cells.slice(0, 2)).toEqual(['a', 'b'])
    expect(cells).toHaveLength(6)
  })

  test('mentions: type @ and a name, Enter picks it', async ({ page }) => {
    const text = await open(page, { content: '<p></p>', features: { mentions: [{ id: 'u1', label: 'Ada Lovelace' }, { id: 'u2', label: 'Alan Turing' }] } })
    await text.click()
    await page.keyboard.type('Hi @tur')
    await expect(page.locator('.editor-mentions-item[aria-selected="true"]')).toHaveText(/Alan Turing/)
    await page.keyboard.press('Enter')
    expect(await html(page)).toContain('data-id="u2"')
  })

  // Safari on a busy machine sometimes drops the first Tab: retried once (only this test and the speed test retry)
  test.describe(() => {
  test.describe.configure({ retries: 1 })
  test('toolbar keyboard: one Tab stop, arrows move, Escape back to the text, Alt+F10 to the toolbar', async ({ page }) => {
    const text = await open(page, { content: '<p>x</p>' })
    await page.evaluate(() => document.body.prepend(Object.assign(document.createElement('input'), { id: 'before' })))
    await page.focus('#before')
    await expect(page.locator('#before')).toBeFocused() // Safari under load: Tab only once the field really has focus
    await page.keyboard.press('Tab')
    await expect(button(page, /^Heading: Paragraph$/)).toBeFocused() // the toolbar: one stop
    await page.keyboard.press('ArrowRight')
    await expect(button(page, /^Bold/)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(text).toBeFocused() // past the whole toolbar with one Tab
    await page.keyboard.press('Alt+F10')
    await expect(button(page, /^Bold/)).toBeFocused() // back where you were
    await page.keyboard.press('Enter') // Bold on, back in the text
    await page.keyboard.press('Escape')
    await page.keyboard.press('Alt+F10')
    await page.keyboard.press('Escape')
    await expect(text).toBeFocused()
  })
  })

  test('shortcuts help: Ctrl/Cmd+/ lists the shortcuts with this computer\'s keys, also without a toolbar; Escape closes it', async ({ page }) => {
    const text = await open(page, { content: '<p>x</p>', features: { shortcutHelp: true }, toolbar: false })
    await text.click()
    await page.keyboard.press('ControlOrMeta+/')
    const bold = page.locator('.editor-shortcuts tr', { hasText: 'Bold' }).locator('kbd')
    await expect(bold).toHaveText(/^(Ctrl\+B|⌘B)$/)
    const search = page.getByRole('searchbox', { name: 'Search shortcuts' })
    await expect(search).toBeFocused()
    await search.fill('undo')
    await expect(page.locator('.editor-shortcuts tr:visible')).toHaveCount(1)
    await page.keyboard.press('Escape') // closes it (not just clears the search box) and goes back to the text
    await expect(page.locator('.editor-shortcuts')).toHaveCount(0)
    expect(await html(page)).toBe('<p>x</p>') // the "/" wasn't typed
    await page.keyboard.press('ControlOrMeta+Shift+8')
    expect(await html(page)).toMatch(/^<ul[^>]*><li><p>x<\/p><\/li><\/ul>$/)
    await page.keyboard.press('ControlOrMeta+Shift+7')
    expect(await html(page)).toMatch(/^<ol[^>]*><li><p>x<\/p><\/li><\/ol>$/)
  })

  test('a menu opened with the mouse: ↓ and Enter pick from it (menu bar and toolbar dropdown)', async ({ page }) => {
    const text = await open(page, { content: '<p>hello</p>', features: { menuBar: true } })
    await text.locator('p').dblclick() // select the word
    await page.locator('.editor-menubar-title', { hasText: 'Format' }).click()
    await page.keyboard.press('ArrowDown') // into the menu: Bold, its first item
    await page.keyboard.press('Enter')
    expect(await html(page)).toBe('<p><strong>hello</strong></p>')
    await button(page, /^Heading: /).click()
    await page.keyboard.press('ArrowDown') // the current option (Paragraph)
    await page.keyboard.press('ArrowDown') // Heading 1
    await page.keyboard.press('Enter')
    expect(await html(page)).toBe('<h1><strong>hello</strong></h1>')
    await button(page, /^Heading: /).click()
    await page.keyboard.press('Escape') // closes; the keyboard is still in the text
    await page.keyboard.type('!')
    expect(await html(page)).toBe('<h1><strong>!</strong></h1>') // the selected word was replaced (still bold): typing went to the text
  })

  test('slash menu with mentions and list styles: no errors, the menu works', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const text = await open(page, { content: '<p></p>', features: { slashMenu: true, listStyles: true, mentions: [{ id: 'u1', label: 'Ada' }] } })
    await text.click()
    await page.keyboard.type('/numb')
    await page.keyboard.press('Enter')
    expect(await html(page)).toBe('<ol><li><p></p></li></ol>')
    expect(errors).toEqual([])
  })

  test('drag handle: drag the first block below the last', async ({ page }) => {
    await open(page, { content: '<p>First</p><p>Second</p><p>Third</p>', features: { dragHandle: true } })
    const blocks = page.locator('.ProseMirror > p')
    await blocks.first().hover()
    const grip = page.locator('.editor-drag-handle')
    await expect(grip).toBeVisible()
    const from = (await grip.boundingBox())!
    const last = (await blocks.last().boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(last.x + 20, last.y + last.height - 2, { steps: 12 })
    await page.mouse.up()
    expect(await html(page)).toBe('<p>Second</p><p>Third</p><p>First</p>')
  })
})

test('heading sizes: an app\'s bare h1–h6 rules don\'t change them; its own classes (Styles) do', async ({ page }) => {
  await open(page, {
    content: '<h1>One</h1><h2>Two</h2><h3>Three</h3><p>Text</p><h2 class="subtitle">Sub</h2>',
    features: { styles: [{ label: 'Subtitle', className: 'subtitle' }] },
  })
  // The app's CSS, loaded after ours: global heading rules, and the class of one of its Styles options
  await page.addStyleTag({ content: 'h1, h2, h3 { font-size: 12px; font-weight: 400 } .subtitle { font-size: 40px; font-weight: 300 }' })
  const look = (selector: string) => page.locator(`.ProseMirror ${selector}`).evaluate((el) => [parseFloat(getComputedStyle(el).fontSize), getComputedStyle(el).fontWeight])
  const [[h1], [h2, weight], [h3], [p]] = [await look('h1'), await look('h2:not(.subtitle)'), await look('h3'), await look('p')]
  expect(h1).toBeGreaterThan(h2 as number)
  expect(h2).toBeGreaterThan(h3 as number)
  expect(h3).toBeGreaterThan(p as number)
  expect(weight).toBe('700')
  expect(await look('h2.subtitle')).toEqual([40, '300']) // the app's class wins, no special selector needed
})

test('chat box: no frame, toolbar under the text, its menus open upward', async ({ page }) => {
  await open(page, { frame: false, toolbar: { position: 'bottom', items: ['heading', 'bold', 'italic'] }, content: '<p>Hello</p>' }) // short: Heading stays out of ⋮ on phones
  const text = page.locator('.ProseMirror')
  const look = await text.evaluate((el) => {
    const css = getComputedStyle(el)
    return { border: css.borderTopColor, background: css.backgroundColor }
  })
  expect(look).toEqual({ border: 'rgba(0, 0, 0, 0)', background: 'rgba(0, 0, 0, 0)' }) // the app's box frames it
  const toolbar = await page.locator('.editor-toolbar').boundingBox()
  const textBox = await text.boundingBox()
  expect(toolbar!.y).toBeGreaterThanOrEqual(textBox!.y + textBox!.height - 1) // under the text
  await text.click()
  expect(await text.evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none') // no focus ring of its own
  await page.getByRole('button', { name: /^Heading/ }).click()
  const menu = await page.locator('.editor-toolbar [role="menu"]').first().boundingBox()
  expect(menu!.y + menu!.height).toBeLessThanOrEqual(toolbar!.y + 1) // opens upward, above the toolbar
})

test('phones: on a narrow bar the menus go into ⋮ first, Bold and Italic stay in view', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    document.getElementById('editor')!.style.width = '340px'
    window.make({ features: { fontFamily: true, fontSize: true, underline: true, link: true, alignment: true } })
  })
  for (const name of ['bold', 'italic']) {
    const b = page.locator(`.editor-toolbar [data-command="${name}"]`)
    await expect(b).toBeVisible()
    expect(await b.evaluate((el) => !!el.closest('.editor-more-panel'))).toBe(false)
  }
  for (const name of ['heading', 'fontFamily', 'fontSize']) expect(await page.locator(`[data-command="${name}"]`).evaluate((el) => !!el.closest('.editor-more-panel'))).toBe(true)
  const bar = (await page.locator('.editor-toolbar').boundingBox())!
  const more = (await page.locator('.editor-more-toggle').boundingBox())!
  expect(more.x + more.width).toBeLessThanOrEqual(bar.x + bar.width) // everything left fits on the row
})

test('focus glow: on by default; --re-focus-ring: none drops it, the border still shows focus', async ({ page }) => {
  const text = await open(page, { content: '<p>Hi</p>' })
  await text.click()
  expect(await text.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
  await page.evaluate(() => document.getElementById('editor')!.style.setProperty('--re-focus-ring', 'none'))
  const look = await text.evaluate((el) => ({ shadow: getComputedStyle(el).boxShadow, border: getComputedStyle(el).borderTopColor }))
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  const idle = await text.evaluate((el) => getComputedStyle(el).borderTopColor)
  expect(look.shadow).toBe('none')
  expect(look.border).not.toBe(idle) // focus is still visible
})

test("custom buttons: the app's Send stays at the right end (never in ⋮), the keyboard reaches it, it runs", async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    document.getElementById('editor')!.style.width = '260px' // narrow: some buttons go into ⋮
    ;(window as any).sent = []
    const send = { name: 'send', title: 'Send', icon: '➤', end: true, enabled: (e: any) => !e.isEmpty(), run: (e: any) => ((window as any).sent.push(e.getText()), e.setContent('')) }
    window.make({ content: '<p>Hi</p>', toolbar: ['heading', 'bold', 'italic', 'bulletList', 'numberedList', 'undo', 'redo', send] })
  })
  const send = page.locator('.editor-toolbar [data-command="send"]')
  await expect(page.locator('.editor-more-toggle')).toBeVisible()
  const bar = (await page.locator('.editor-toolbar').boundingBox())!
  const box = (await send.boundingBox())!
  expect(box.x + box.width).toBeGreaterThan(bar.x + bar.width - 12) // at the right end, shown
  expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width)
  expect(await send.evaluate((el) => !!el.closest('.editor-more-panel'))).toBe(false)
  await page.locator('.ProseMirror').click()
  await page.keyboard.press('Alt+F10')
  await page.keyboard.press('End')
  await expect(send).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => (window as any).sent)).toEqual(['Hi'])
  await expect(send).toBeDisabled() // empty now
})

test('undo and redo buttons', async ({ page }) => {
  const text = await open(page, { content: '<p></p>', toolbar: ['undo', 'redo'] }) // only these: on a phone the rest goes into ⋮
  await text.click()
  await page.keyboard.type('abc')
  await button(page, /^Undo/).click()
  expect(await html(page)).toBe('<p></p>')
  await button(page, /^Redo/).click()
  expect(await html(page)).toBe('<p>abc</p>')
})

test('paste: formatted, and plain text after Ctrl/Cmd+Shift+V', async ({ page }) => {
  const text = await open(page, { content: '<p></p>', features: { link: true } })
  await text.click()
  // A paste as the browser sends it (headless browsers can't use the real clipboard): a real DataTransfer
  const paste = () =>
    page.evaluate(() => {
      const data = new DataTransfer()
      data.setData('text/html', '<p><b>Bold</b> <a href="https://x.io">link</a></p><p>Two</p>')
      data.setData('text/plain', 'Bold link\nTwo')
      // Firefox empties the data of a ClipboardEvent made by a script, so the data is attached to the event instead
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: data })
      document.querySelector('.ProseMirror')!.dispatchEvent(event)
    })
  await paste()
  expect(await html(page)).toBe('<p><strong>Bold</strong> <a href="https://x.io">link</a></p><p>Two</p>')
  await page.evaluate(() => window.api.setContent('<p></p>'))
  await page.evaluate(() =>
    document.querySelector('.ProseMirror')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true })),
  )
  await paste()
  expect(await html(page)).toBe('<p>Bold link</p><p>Two</p>')
})

test('text pasted from a light web page is readable in the dark theme (the page colours stay out)', async ({ page }) => {
  const text = await open(page, { theme: 'dark', content: '<p></p>', features: { textColor: true, highlight: true } })
  await text.click()
  await page.evaluate(() => {
    const data = new DataTransfer()
    // As Chrome copies a light page: its near-black text on every line, a paragraph's own white box, white behind part of a line
    data.setData(
      'text/html',
      '<p style="color: rgb(0, 0, 0);">Black text from the page</p>' +
        '<p style="background: rgb(255, 255, 255); color: rgb(33, 37, 41);">A paragraph with its own white box</p>' +
        '<p><span style="color: rgb(0, 0, 0); background-color: rgb(255, 255, 255);">part of a line</span></p>',
    )
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: data })
    document.querySelector('.ProseMirror')!.dispatchEvent(event)
  })
  // Every pasted word against what is behind it: WCAG AA (4.5:1)
  const ratios = await page.evaluate(() => {
    const rgb = (css: string) => css.match(/[\d.]+/g)!.map(Number)
    const light = ([r, g, b]: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const behind = (el: Element | null): number[] => {
      for (; el; el = el.parentElement) {
        const c = rgb(getComputedStyle(el).backgroundColor)
        if (c.length < 4 || c[3] > 0) return c
      }
      return [255, 255, 255]
    }
    const words = [...document.querySelectorAll('.ProseMirror p, .ProseMirror p *')].filter((el) => el.textContent!.trim())
    return words.map((el) => {
      const [a, b] = [light(rgb(getComputedStyle(el).color)), light(behind(el))]
      return [el.textContent, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)] as const
    })
  })
  expect(ratios.length).toBeGreaterThanOrEqual(3)
  for (const [words, ratio] of ratios) expect(ratio, words!).toBeGreaterThanOrEqual(4.5)
})

test('link preview: pasted links get a card each at the end; select and Remove preview, or ×; read-only opens', async ({ page, isMobile }) => {
  const text = await open(page)
  await page.evaluate(() => window.make({ content: '<p></p>', features: { link: true, linkPreview: { fetch: async (url: string) => ({ title: 'Title of ' + new URL(url).hostname }) } } }))
  await text.click()
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', 'see https://a.io/ and https://b.io/')
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: data }) // see the paste test
    document.querySelector('.ProseMirror')!.dispatchEvent(event)
  })
  await expect(page.locator('a[data-link-card]')).toHaveCount(2)
  const card = page.locator('a[data-link-card]').first()
  await (isMobile ? card.tap() : card.click())
  expect(page.url()).toContain('/e2e/index.html') // selected, not followed
  await button(page, /^Remove preview$/).click()
  await expect(page.locator('a[data-link-card]')).toHaveCount(1)
  expect(await html(page)).toContain('<p>see https://a.io/ and https://b.io/</p><div data-link-cards=""><a data-link-card="" href="https://b.io/"')
  // × on hover (always shown on touch screens), hidden in read-only
  const remove = card.getByRole('button', { name: 'Remove preview' })
  if (!isMobile) await card.hover()
  await expect(remove).toHaveCSS('opacity', '1')
  // Read-only: a click or tap opens the page in a new tab
  await page.evaluate(() => window.api.setEditable(false))
  await page.context().route('https://b.io/**', (route) => route.fulfill({ body: 'page b' })) // no real network
  const tab = page.context().waitForEvent('page')
  await expect(remove).toBeHidden()
  await (isMobile ? card.tap() : card.click())
  expect((await tab).url()).toBe('https://b.io/')
  await page.evaluate(() => window.api.setEditable(true))
  await (isMobile ? remove.tap() : remove.click())
  await expect(page.locator('a[data-link-card]')).toHaveCount(0)
})

test('AI: the request goes to the endpoint, the streamed answer (server-sent events) is shown, Replace puts it in', async ({ page }) => {
  let sent: unknown
  await page.route('**/api/ai', (route) => {
    sent = route.request().postDataJSON()
    const events = ['{"choices":[{"delta":{"content":"The"}}]}', '{"choices":[{"delta":{"content":" **cat**"}}]}', '[DONE]']
    return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: events.map((e) => `data: ${e}\n\n`).join('') })
  })
  const text = await open(page, { content: '<p>teh cat</p>', features: { ai: { endpoint: '/api/ai' } }, toolbar: ['ai'] })
  await text.click()
  await button(page, /^Ask AI/).click()
  await page.getByRole('button', { name: 'Fix grammar' }).click()
  await page.getByRole('button', { name: 'Replace' }).click()
  expect(await html(page)).toBe('<p>The <strong>cat</strong></p>')
  expect(sent).toMatchObject({ version: 1, action: 'grammar', text: 'teh cat', format: 'markdown' })
})

test('print: the button prints only the text (light theme, page styles) in a frame of its own', async ({ page }) => {
  await open(page, { theme: 'dark', content: '<h2>Report</h2><aside data-callout="warning"><p>Careful</p></aside>', features: { print: true, callout: true }, toolbar: ['print'] })
  // The browser's print dialog can't be driven: the frame's print() is replaced the moment the frame is added
  await page.evaluate(() => new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => {
    const frame = n as HTMLIFrameElement
    if (frame.className !== 'editor-print-frame') return
    frame.contentWindow!.print = () => ((window as any).printed = { html: frame.contentDocument!.body.innerHTML, bg: getComputedStyle(frame.contentDocument!.querySelector('aside')!).backgroundColor })
  }))).observe(document.body, { childList: true }))
  await button(page, /^Print/).click()
  await expect.poll(() => page.evaluate(() => (window as any).printed)).toEqual({
    html: '<div class="editor-content" data-theme="light"><h2>Report</h2><aside data-callout="warning" role="note"><p>Careful</p></aside></div>',
    bg: 'rgb(253, 245, 227)', // the light warning colour, though the editor is dark
  })
})

test('theme: light by default, dark by option, auto follows the system', async ({ page }) => {
  await open(page)
  const background = () => page.evaluate(() => getComputedStyle(document.querySelector('.ProseMirror')!).backgroundColor)
  expect(await background()).toBe('rgb(255, 255, 255)')
  await page.evaluate(() => window.make({ theme: 'dark' }))
  expect(await background()).toBe('rgb(30, 31, 36)')
  await page.evaluate(() => window.make({ theme: 'auto' }))
  await page.emulateMedia({ colorScheme: 'dark' })
  expect(await background()).toBe('rgb(30, 31, 36)')
  await page.emulateMedia({ colorScheme: 'light' })
  expect(await background()).toBe('rgb(255, 255, 255)')
})

test('highlighted text stays dark in dark mode; a text colour the user picked wins', async ({ page }) => {
  await open(page, {
    theme: 'dark',
    features: { highlight: true, textColor: true },
    content: '<p><mark style="background-color:#fff59d">a</mark> <span style="color:#000000"><mark style="background-color:#fff59d">b</mark></span> c</p>',
  })
  const color = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).color)
  expect(await color('.ProseMirror mark')).toBe('rgb(34, 34, 34)') // #222 on the yellow, not the dark theme's light text
  expect(await color('.ProseMirror span mark')).toBe('rgb(0, 0, 0)') // the picked text colour
  expect(await color('.ProseMirror p')).not.toBe('rgb(34, 34, 34)') // other text keeps the dark theme's colour
})

test('--re-color / --re-radius: unset keeps the default look; set, the shades follow it (light and dark) and the corners round', async ({ page }) => {
  await open(page, { content: '<p>x</p>' })
  /** A theme variable as the browser computes it, read through a probe's `color`. */
  const color = (name: string) => page.evaluate((v) => {
    const probe = document.querySelector('.editor-root')!.appendChild(document.createElement('span'))
    probe.style.color = `var(${v})`
    const value = getComputedStyle(probe).color
    probe.remove()
    return value
  }, name)
  const corner = () => page.evaluate(() => getComputedStyle(document.querySelector('.editor-toolbar')!).borderTopLeftRadius)
  const setVars = (css: string) => page.evaluate((s) => document.getElementById('editor')!.setAttribute('style', s), css)

  expect([await color('--re-accent'), await color('--re-primary'), await corner()]).toEqual(['rgb(74, 106, 208)', 'rgb(47, 85, 212)', '4px'])
  await setVars('--re-color: #c23a57; --re-radius: 14px')
  expect([await color('--re-accent'), await color('--re-primary'), await corner()]).toEqual(['rgb(194, 58, 87)', 'rgb(194, 58, 87)', '14px'])
  expect(await color('--re-accent-soft')).toMatch(/^color\(srgb 0\.97\d* 0\.90\d* 0\.92\d*\)$|^rgb\(248, 231, 235\)$/) // 12 % of it on white
  await page.evaluate(() => window.make({ theme: 'dark' }))
  expect(await color('--re-accent')).toMatch(/^color\(srgb 0\.856\d* 0\.536\d* 0\.604\d*\)$|^rgb\(218, 137, 154\)$/) // lighter in dark
})

test('Enter sends (submit): Enter calls onSubmit, Shift+Enter is a new line', async ({ page }, info) => {
  // Android Chrome: ProseMirror leaves every Enter keydown to the browser (and its own DOM reading), so a Shift+Enter
  // there isn't a real one; phones' on-screen keyboards have no Shift+Enter anyway
  const android = info.project.name === 'android'
  const text = await open(page)
  await page.evaluate(() => {
    ;(window as any).sent = []
    window.make({ content: '<p></p>', features: { submit: { onSubmit: () => ((window as any).sent.push(window.api.getText()), window.api.setContent('')) } } })
  })
  await text.click()
  await page.keyboard.type('Hi')
  if (!android) {
    await page.keyboard.press('Shift+Enter') // a line break (iPhone / iPad: ProseMirror's own Enter there, a new paragraph)
    await page.keyboard.type('there')
  }
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => (window as any).sent)).toEqual([android ? 'Hi' : 'Hi\nthere'])
  expect(await html(page)).toBe('<p></p>')
  await page.keyboard.type('Again') // the focus stays in the box
  expect(await html(page)).toBe('<p>Again</p>')
})

test('Enter sends (submit): Shift+Enter in a list starts the next item, twice leaves the list', async ({ page }, info) => {
  test.skip(info.project.name === 'android', 'no real Shift+Enter there (see the test above)')
  const text = await open(page)
  await page.evaluate(() => {
    ;(window as any).sent = []
    window.make({ content: '<ul><li><p></p></li></ul>', features: { submit: { onSubmit: () => void (window as any).sent.push(1) } } })
  })
  await text.click()
  await page.keyboard.type('a')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('b')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('c')
  expect(await html(page)).toBe('<ul><li><p>a</p></li><li><p>b</p></li></ul><p>c</p>')
  expect(await page.evaluate(() => (window as any).sent)).toEqual([])
})

test('read-only: typing changes nothing', async ({ page }) => {
  const text = await open(page, { content: '<p>Fixed</p>' })
  await page.evaluate(() => window.api.setEditable(false))
  await text.click()
  await page.keyboard.type('x')
  expect(await html(page)).toBe('<p>Fixed</p>')
})

test('touch: tap in the text, tap Bold, type', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch: phone sizes only')
  const text = await open(page, { content: '<p></p>' })
  await text.tap()
  await button(page, /^Bold/).tap()
  await page.keyboard.type('Hi')
  expect(await html(page)).toBe('<p><strong>Hi</strong></p>')
})

test('a dropped file no feature takes: "not allowed" message, the page stays', async ({ page }) => {
  const text = await open(page, { content: '<p>Text</p>' })
  const files = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'a.pdf', { type: 'application/pdf' }))
    return data
  })
  await text.dispatchEvent('dragover', { dataTransfer: files })
  await text.dispatchEvent('drop', { dataTransfer: files })
  await expect(page.locator('.editor-upload-failed')).toContainText("Can't add a.pdf: this file type isn't allowed")
  expect(page.url()).toContain('/e2e/index.html')
  expect(await html(page)).toBe('<p>Text</p>')
})

test('limit: typing stops at the limit and the screen matches the saved text; counter in the footer', async ({ page }) => {
  const text = await open(page, { content: '<p></p>', limit: { characters: 10 } })
  await text.click()
  await page.keyboard.type('Hello wonderful world')
  expect(await html(page)).toBe('<p>Hello wond</p>')
  await expect(text).toHaveText('Hello wond') // nothing extra left on screen
  await expect(page.locator('.editor-limit')).toContainText('10 / 10 characters')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('!')
  expect(await html(page)).toBe('<p>Hello won!</p>')
})

test('onFocus / onBlur: leaving the editor, not moving inside it', async ({ page }) => {
  const text = await open(page, { content: '<p>Hi</p>' })
  await page.evaluate(() => {
    ;(window as any).log = []
    window.api.onFocus(() => (window as any).log.push('focus'))
    window.api.onBlur(() => (window as any).log.push('blur'))
  })
  await text.click()
  await button(page, /^Bold/).click() // the toolbar is still the editor
  await page.evaluate(() => document.body.prepend(Object.assign(document.createElement('input'), { id: 'outside' })))
  await page.locator('#outside').click() // outside the editor
  await expect.poll(() => page.evaluate(() => (window as any).log)).toEqual(['focus', 'blur'])
})

// Big documents: ~100 pages (~50k words) with limit and word count (both count the whole text). Loose limits (the
// target on a normal laptop is load under 1 s, a key under 16 ms) so a busy machine doesn't fail the test.
test.describe(() => {
test.describe.configure({ retries: 1 }) // speed depends on the machine: retried once
test('big document: 100 pages load under 2 s, typing under 50 ms a key (limit + word count on)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'speed is checked at desktop size')
  const words = 'the quick brown fox jumps over lazy dog while editors measure every keystroke'.split(' ')
  let w = 0
  const some = (n: number) => Array.from({ length: n }, () => words[w++ % words.length]).join(' ')
  let content = ''
  for (let p = 0; p < 100; p++) {
    content += `<h2>Section ${p + 1}</h2>`
    for (let i = 0; i < 18; i++) content += `<p>${some(10)} <strong>${some(3)}</strong> ${some(14)}.</p>`
    content += '<ul>' + Array.from({ length: 5 }, () => `<li><p>${some(8)}</p></li>`).join('') + '</ul>'
  }
  await open(page)
  const load = await page.evaluate((content) => {
    const t = performance.now()
    window.make({ content, features: { wordCount: true }, limit: { words: 1000000 } })
    document.body.offsetHeight // layout included
    return performance.now() - t
  }, content)
  expect(await page.evaluate(() => window.api.getStats().words)).toBeGreaterThan(45000)
  expect(load).toBeLessThan(2000)

  // Each key: from keydown to the change applied and laid out
  await page.evaluate(() => {
    let start = 0
    ;(window as any).keys = []
    addEventListener('keydown', () => (start = performance.now()), true)
    window.api.onChange(() => {
      document.body.offsetHeight
      if (start) (window as any).keys.push(performance.now() - start), (start = 0)
    })
  })
  await page.locator('.ProseMirror > p').nth(900).click()
  await page.keyboard.type('typing in a long document', { delay: 20 })
  await page.keyboard.press('Enter')
  const keys: number[] = await page.evaluate(() => (window as any).keys)
  keys.sort((a, b) => a - b)
  expect(keys.length).toBeGreaterThan(20)
  expect(keys[Math.floor(keys.length / 2)]).toBeLessThan(50) // the typical key
  await expect(page.locator('.editor-limit')).toContainText('words') // the counter shows the words…
  await expect(page.locator('.editor-word-count')).toContainText('characters') // …so the word count shows only characters
})
})
