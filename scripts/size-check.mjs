// Size check (runs after `vite build`): bundles small apps from dist/ the way an app's bundler would and checks that
// /core with only the basics stays small and that features an app doesn't `use` stay out of its bundle.
// Sizes are our own code, gzipped, not minified (ProseMirror is a dependency, so it's left out), like the build output.
import { build } from 'vite'
import { gzipSync } from 'node:zlib'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const LIMIT = 22 * 1024 // basics-only /core, gzip (15 → 16 kB on 2026-12-28: custom toolbar buttons; 16 → 17 kB on 2026-12-30: Step 7 hooks; 17 → 21 kB on 2026-12-30: keepUnknown, a basic feature; 21 → 22 kB on 2026-12-30: lists copied as <li>text for other apps; owner agreed all: "do not worry about size")
const dist = resolve('dist').replace(/\\/g, '/')
// A text only that feature's code has.
// Code (class names, labels) and top-level data (emoji, characters, colours): data leaks when features share one file.
const markers = {
  limit: 'limit reached',
  table: "'Insert table'",
  slashMenu: 'editor-slash-bubble',
  ai: 'editor-ai-panel',
  markdown: '(?<!\\w)_', // core/markdown.ts (only AI uses it): a piece of its _italic_ pattern
  dragHandle: 'editor-drag-handle',
  findReplace: "'Find and replace'",
  file: 'editor-file-name',
  emoji: "'Smileys'",
  specialCharacters: "'Currency'",
  highlight: "'No highlight'",
  columns: "'Remove columns (keep the content)'",
  readRules: 'readRules must be a list',
  columnsIcon: 'x=\\"13\\" y=\\"4\\" width=\\"4.5\\"', // one of its icons, as the build writes it (\"): each icon is its own export, so unused icons drop out too
}

const inStandard = ['table', 'findReplace', 'specialCharacters', 'highlight'] // the markers that are in the standard preset

const dir = mkdtempSync(join(tmpdir(), 'editor-size-'))
async function bundle(code) {
  const entry = join(dir, 'app.js')
  writeFileSync(entry, code)
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    root: dir,
    build: { write: false, minify: false, lib: { entry, formats: ['es'], fileName: 'app' }, rollupOptions: { external: /^prosemirror-/ } },
  })
  const js = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output).filter((c) => c.type === 'chunk').map((c) => c.code).join('\n')
  return { js, gzip: gzipSync(js).length }
}
const has = (js, feature) => js.includes(markers[feature].replace(/'/g, '"')) || js.includes(markers[feature])
const kB = (n) => `${(n / 1024).toFixed(1)} kB`

const errors = []
try {
  const basics = await bundle(`import { createEditor } from '${dist}/core.js'\ncreateEditor(document.body)\n`)
  const withTable = await bundle(
    `import { createEditor } from '${dist}/core.js'\nimport { table } from '${dist}/features.js'\ncreateEditor(document.body, { use: [table] })\n`,
  )
  const withEssentials = await bundle(
    `import { createEditor } from '${dist}/core.js'\nimport { essentials } from '${dist}/features.js'\ncreateEditor(document.body, { use: [essentials] })\n`,
  )
  const withStandard = await bundle(
    `import { createEditor } from '${dist}/core.js'\nimport { standard } from '${dist}/features.js'\ncreateEditor(document.body, { use: [standard] })\n`,
  )
  const withAll = await bundle(
    `import { createEditor } from '${dist}/core.js'\nimport { all } from '${dist}/features.js'\ncreateEditor(document.body, { use: [all] })\n`,
  )
  const full = await bundle(`import { createEditor } from '${dist}/index.js'\ncreateEditor(document.body)\n`)
  console.log(`size: /core basics ${kB(basics.gzip)} (limit ${kB(LIMIT)}) · /core + table ${kB(withTable.gzip)} · /core + essentials ${kB(withEssentials.gzip)} · /core + standard ${kB(withStandard.gzip)} · /core + all ${kB(withAll.gzip)} · full import ${kB(full.gzip)} (gzip)`)
  if (basics.gzip > LIMIT) errors.push(`/core with only the basics is ${kB(basics.gzip)}, over ${kB(LIMIT)}`)
  if (basics.js.includes('editor-toolbar editor-context-toolbar')) errors.push('/core with only the basics contains the floating toolbar (only features that use it should import contextToolbar)')
  for (const feature of Object.keys(markers)) {
    if (has(basics.js, feature)) errors.push(`/core with only the basics contains ${feature}`)
    if (feature !== 'table' && has(withTable.js, feature)) errors.push(`/core + table contains ${feature}`)
    if (has(withEssentials.js, feature)) errors.push(`/core + essentials contains ${feature}`) // none of the markers is in essentials
    if (has(withStandard.js, feature) !== inStandard.includes(feature)) errors.push(`/core + standard ${inStandard.includes(feature) ? 'is missing' : 'contains'} ${feature}`)
  }
  if (!has(withTable.js, 'table')) errors.push('/core + table is missing the table code (marker not found: check the size check)')
  for (const feature of Object.keys(markers)) if (!has(withAll.js, feature)) errors.push(`/core + all is missing ${feature}`)
  if (!has(full.js, 'dragHandle')) errors.push('the full import is missing features (marker not found: check the size check)')
  // The theme needs light-dark() as written (a build workaround breaks the default "follow the page" theme: vite.config cssTarget)
  const css = readFileSync(`${dist}/style.css`, "utf8")
  if (!css.includes("light-dark(") || css.includes("lightningcss")) errors.push("dist/style.css: light-dark() was rewritten (check cssTarget in vite.config.ts)")
  // content.css: the content's look alone, for pages that only show saved content (no editor, no toolbar rules)
  const content = readFileSync(`${dist}/content.css`, "utf8")
  if (!content.includes("light-dark(") || !content.includes(".editor-content") || content.includes(".editor-toolbar")) errors.push("dist/content.css: missing the theme or content rules, or has editor rules")
  console.log(`style.css ${kB(gzipSync(css).length)} · content.css ${kB(gzipSync(content).length)} (gzip)`)
  // The browser build (vite.browser.config.ts) must load without a bundler: no bare imports like "prosemirror-state"
  const browserFiles = readdirSync(`${dist}/browser`, { recursive: true }).filter((f) => String(f).endsWith('.js'))
  for (const file of browserFiles) {
    const js = readFileSync(`${dist}/browser/${file}`, 'utf8')
    if (/^\s*(?:import|export)\b[^'"\n]*["'](?![./])|\bimport\(\s*["'](?![./])/m.test(js)) errors.push(`dist/browser/${file} has a bare import (a browser can't load it without a bundler)`)
  }
  const browserCore = ['core.js', ...browserFiles.filter((f) => readFileSync(`${dist}/browser/core.js`, 'utf8').includes(String(f).replace(/\\/g, '/')))]
  console.log(`browser build: core with the basics ${kB(browserCore.reduce((n, f) => n + gzipSync(readFileSync(`${dist}/browser/${f}`)).length, 0))} · ${browserFiles.length} files (gzip, ProseMirror included)`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
if (errors.length) {
  console.error(`size check failed:\n- ${errors.join('\n- ')}`)
  process.exit(1)
}
