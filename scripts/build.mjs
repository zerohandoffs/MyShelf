import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { artwork, buildDir } from './edition.mjs'
const localArt = process.argv.includes('--local-art')
process.env.MYSHELF_OPEN_ART = artwork(localArt)
const { sources } = await import('../client/src/renderer/assets.js')

const require = createRequire(import.meta.url)
const dir = buildDir(localArt)
const starterBuild = localArt ? null : await import('./starter.mjs')
starterBuild?.checkStarter()
const assets = [...new Set(Object.values(sources))]
if (localArt) for (const file of assets) fs.accessSync('.local/' + file)
const moduleDir = (name) => {
  let dir = path.dirname(require.resolve(name))
  while (
    !fs.existsSync(path.join(dir, 'package.json')) ||
    JSON.parse(fs.readFileSync(path.join(dir, 'package.json'))).name !== name
  ) {
    if (dir === path.dirname(dir)) throw Error('Missing ' + name)
    dir = path.dirname(dir)
  }
  return dir
}
const fontDir = moduleDir('@fontsource-variable/dm-sans')
// Finder may recreate .DS_Store during a rebuild.
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
fs.mkdirSync(dir)
if (localArt) {
  for (const file of assets) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.copyFileSync('.local/' + file, path.join(dir, file))
  }
  fs.writeFileSync(dir + '/.local-art', 'Local use only')
} else {
  await starterBuild.starter(dir)
}
for (const file of assets) fs.accessSync(path.join(dir, file))
for (const id of ['person', 'object']) {
  const file = 'models/' + id + '.tflite'
  if (fs.existsSync('public/' + file)) {
    fs.mkdirSync(dir + '/models', { recursive: true })
    fs.copyFileSync('public/' + file, dir + '/' + file)
  }
}
fs.copyFileSync('client/index.html', dir + '/index.html')
fs.mkdirSync(dir + '/fonts')
for (const lang of ['latin', 'latin-ext']) {
  fs.copyFileSync(
    fontDir + '/files/dm-sans-' + lang + '-wght-normal.woff2',
    dir + '/fonts/' + lang + '.woff2'
  )
}
const wasmDir = moduleDir('@mediapipe/tasks-vision') + '/wasm'
fs.mkdirSync(dir + '/wasm')
for (const name of ['vision_wasm_internal', 'vision_wasm_nosimd_internal']) {
  for (const extension of ['js', 'wasm']) {
    const file = name + '.' + extension
    fs.copyFileSync(path.join(wasmDir, file), path.join(dir, 'wasm', file))
  }
}
const thirdPartyNotices = [fontDir, moduleDir('lucide')]
  .map((d) => fs.readFileSync(d + '/LICENSE', 'utf8'))
  .join('\n\n')
const artworkNotice = localArt
  ? 'Private extended catalogue. Local use only.\n'
  : fs.readFileSync('CONTENT-LICENSE.txt', 'utf8')
fs.writeFileSync(
  dir + '/notices.txt',
  artworkNotice +
    '\nMyShelf Open code and documentation\n\n' +
    fs.readFileSync('LICENSE', 'utf8') +
    '\nArtwork, textures, content packs and model files are outside the scope of this license.\n' +
    '\nThird-party notices\n\n' +
    thirdPartyNotices +
    '\n\nMediaPipe Tasks Vision 0.10.21 · Google LLC · Apache-2.0\n' +
    fs.readFileSync('docs/Apache-2.0.txt', 'utf8')
)
fs.writeFileSync(
  dir + '/studio.css',
  ['style', 'studio', 'providers', 'perspective', 'parallax', 'packs']
    .map((k) => fs.readFileSync('client/src/ui/' + k + '.css', 'utf8'))
    .join('\n')
)
await build({
  entryPoints: {
    studio: 'client/src/main.js',
    enhance: 'client/src/finish/worker.js',
    relight: 'client/src/vision/light-worker.js'
  },
  outdir: dir,
  define: { 'process.env.MYSHELF_OPEN_ART': JSON.stringify(process.env.MYSHELF_OPEN_ART) },
  conditions: localArt ? ['extended'] : [],
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2022',
  chunkNames: 'chunks/[name]-[hash]',
  legalComments: 'eof',
  minify: true,
  logLevel: 'info'
})
