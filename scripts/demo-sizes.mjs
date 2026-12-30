// Measures the sizes the demo site shows (demo/sizes.js): what an app really downloads, ProseMirror included,
// minified and gzipped, like a production build. Run after `npm run build`: `npm run sizes:demo`.
// (The build's size check measures only our own code; this is the full cost an app sees.)
import { build } from 'vite'
import { gzipSync } from 'node:zlib'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dist = resolve('dist').replace(/\\/g, '/')
const dir = mkdtempSync(join(tmpdir(), 'demo-sizes-'))
async function size(code) {
  const entry = join(dir, 'app.js')
  writeFileSync(entry, code)
  const r = await build({ configFile: false, logLevel: 'silent', root: dir, mode: 'production', build: { write: false, minify: true, lib: { entry, formats: ['es'], fileName: 'app' } } })
  return gzipSync((Array.isArray(r) ? r : [r]).flatMap((x) => x.output).filter((c) => c.type === 'chunk').map((c) => c.code).join('\n')).length
}
const core = (use) => `import { createEditor } from '${dist}/core.js'\nimport { ${use} } from '${dist}/features.js'\ncreateEditor(document.body, { use: [${use}] })\n`
// every feature the /features entry exports (not the presets)
const names = [...readFileSync('src/features-entry.ts', 'utf8').matchAll(/export \{([^}]*)\} from '\.\/features\//g)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop())).filter((x) => x && !x.startsWith('type '))
try {
  const alone = await size(`import { createEditor } from '${dist}/core.js'\ncreateEditor(document.body)\n`)
  const full = await size(`import { createEditor } from '${dist}/index.js'\ncreateEditor(document.body)\n`)
  const extra = {}
  for (const n of names) extra[n] = (await size(core(n))) - alone
  const presets = { essentials: await size(core('essentials')), standard: await size(core('standard')), allFeatures: await size(core('allFeatures')) }
  writeFileSync('demo/sizes.js', `// Measured ${new Date().toISOString().slice(0, 10)} by scripts/demo-sizes.mjs: what an app downloads (gzip bytes, minified,
// ProseMirror included): /core alone (core features), the full import, what each feature adds to /core, and /core with each
// preset (and with every feature) as a whole.
export const SIZES = ${JSON.stringify({ core: alone, full, extra, presets }, null, 2)}
`)
  console.log({ core: alone, full, presets, features: names.length })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
