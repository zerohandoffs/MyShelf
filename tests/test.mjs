import { buildDir } from '../scripts/edition.mjs'
import fs from 'node:fs'
import { localArt, openArt, sampleArt } from '../client/src/core/edition.js'
import assert from 'node:assert/strict'
import { JSDOM, VirtualConsole } from 'jsdom'
import { createCanvas, Image, loadImage } from '@napi-rs/canvas'
import { presets, catalog } from '../client/src/core/model.js'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { packStore } from '../server/packs.mjs'
import { buildPacks } from '../scripts/packs.mjs'
import { handler } from '../server/index.mjs'
import { port, request as localRequest } from './http.mjs'
import { sceneSources } from './template-fixture.mjs'

const backup = localArt ? 'myshelf-open-local-editor-backup' : 'myshelf-open-editor-backup'
const dir = fs.mkdtempSync(join(tmpdir(), 'myshelf-test-'))
import { build } from 'esbuild'
const bundle = await build({
  entryPoints: ['client/src/main.js'],
  format: 'iife',
  conditions: localArt ? ['extended'] : [],
  define: { 'process.env.MYSHELF_OPEN_ART': JSON.stringify(process.env.MYSHELF_OPEN_ART || 'starter') },
  bundle: true,
  write: false,
  target: 'es2022'
})
const html = fs.readFileSync(buildDir(localArt) + '/index.html', 'utf8')
const issues = []
const logger = new VirtualConsole()
logger.on('jsdomError', (e) => {
  issues.push(e)
  console.log(e.message, e.detail?.stack?.slice(0, 400))
})
logger.on('error', (e) => {
  issues.push(e)
  console.log(e.message, e.stack?.slice(0, 400))
})
const dom = new JSDOM(html, {
  url: 'https://test.invalid/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  virtualConsole: logger
})
const win = dom.window,
  doc = win.document
win.fetch = async () => ({ ok: true, json: async () => ({ cloud: false }) })
win.matchMedia = () => ({ matches: false })
win.ResizeObserver = class {
  observe() {}
  disconnect() {}
}
let imageLoads = 0
win.Image = function () {
  imageLoads++
  return new Image()
}
const canvasMap = new WeakMap()
const events = []
let lastExport
function native(el) {
  if (!canvasMap.has(el)) canvasMap.set(el, createCanvas(el.width, el.height))
  return canvasMap.get(el)
}
win.HTMLCanvasElement.prototype.getContext = function () {
  const c = native(this).getContext('2d')
  if (!c.wrapper) {
    c.wrapper = true
    const draw = c.drawImage.bind(c),
      pattern = c.createPattern.bind(c)
    c.drawImage = (img, ...args) => {
      // The native metering crop changes size with the subject.
      if (img instanceof win.HTMLVideoElement) {
        if (c.canvas.width !== this.width) c.canvas.width = this.width
        if (c.canvas.height !== this.height) c.canvas.height = this.height
      }
      return draw(canvasMap.has(img) ? native(img) : img, ...args)
    }
    c.createPattern = (img, ...args) => pattern(canvasMap.has(img) ? native(img) : img, ...args)
  }
  return c
}
win.HTMLCanvasElement.prototype.toDataURL = function (...args) {
  return native(this).toDataURL(...args)
}
win.HTMLCanvasElement.prototype.toBlob = function (fn, m) {
  events.push([this.width, this.height, m])
  lastExport = native(this).toBuffer(m)
  fn(new win.Blob([lastExport]))
}
const fixture = createCanvas(65, 48)
const brush = fixture.getContext('2d')
brush.fillStyle = '#fff'
brush.fillRect(0, 0, 65, 48)
brush.fillStyle = '#aa0000'
brush.fillRect(10, 10, 35, 25)
// A figure on a base, with background trapped between its legs and a separate white badge.
brush.fillStyle = '#fff'
brush.fillRect(22, 19, 8, 14)
brush.fillRect(15, 13, 3, 3)
brush.fillStyle = '#c8c8c8'
brush.fillRect(22, 30, 8, 3)
const testImage = 'data:image/png;base64,' + fixture.toBuffer('image/png').toString('base64')
win.URL.createObjectURL = (file) => (file?.name === 'test-upload.png' ? testImage : 'blob:test')
win.URL.revokeObjectURL = () => {}
win.HTMLAnchorElement.prototype.click = function () {
  events.push(this.download)
}
win.HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
win.HTMLDialogElement.prototype.close = function () {
  this.open = false
}
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', {
  get() {
    return this.id === 'stage' ? 1040 : 310
  }
})
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', {
  get() {
    return this.id === 'stage' ? 680 : 480
  }
})
win.HTMLElement.prototype.getBoundingClientRect = function () {
  return { left: 0, top: 0, width: 960, height: 540, bottom: 540, right: 960 }
}
process.chdir(buildDir(localArt))
win.localStorage.setItem('ms-open:language', JSON.stringify('legacy'))
win.eval(bundle.outputFiles[0].text)
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const el = (k) => doc.querySelector('[data-act="' + k + '"]')
const click = (k) => {
  assert(el(k), 'No button for ' + k)
  el(k).click()
}
const pointer = (target, event, x, y) =>
  target.dispatchEvent(
    new win.MouseEvent('pointer' + event, { clientX: x, clientY: y, button: 0, bubbles: true })
  )
for (let i = 0; i < 80 && !el('panel:objects'); i++) await wait()
await wait(80)
assert.equal(issues.length, 0)

assert(el('panel:objects') && !doc.querySelector('#modal[open]'))
assert(!el('obs'))
const expectedCount = localArt ? 1000 : sampleArt ? 15 : 30
assert.equal(doc.querySelector('#query').placeholder, 'Search ' + expectedCount + ' objects')
assert.equal(doc.querySelectorAll('#body .asset').length, Math.min(36, expectedCount))
assert(doc.querySelector('#body [data-act="panel:uploads"]'))
doc.querySelector('#body [data-act="panel:uploads"]').click()
assert(!el('cut-file') && !el('trim') && !el('enhance') && el('upload'))
click('panel:objects')
const startupImages = imageLoads
assert(!doc.querySelector('.hd-badge,.quality-bar,[data-act^="quality:"],[data-act="hd-only"]'))
assert(!el('designer') && !el('language'))
assert.equal(doc.documentElement.lang, 'en')
const roomImage = () => native(doc.querySelector('#art')).toBuffer('image/jpeg', 90)
const initial = roomImage()
assert(initial.length > 24000)
fs.writeFileSync(dir + '/initial.jpg', initial)
const currentKey = () => JSON.parse(win.localStorage.getItem(backup))
const sceneRecord = id => JSON.parse(win.localStorage.getItem(backup.replace(/backup$/, 'scene:' + id)))
const checkpoint = () => typeof currentKey() === 'string' ? sceneRecord(currentKey()) : currentKey()
const cards = () => [...doc.querySelectorAll('#scene-list [data-act^="scene-open:"]')]
click('preview')
const zone = doc.querySelector('#preview')
assert(zone && doc.querySelector('#pointer-mode'))
pointer(zone, 'move', 40, 70)
await wait(250)
const posed = () => native(doc.querySelector('#mirror canvas:not([hidden])')).toBuffer('image/jpeg', 90)
const left = posed()
pointer(zone, 'move', 905, 502)
await wait(250)
assert(!posed().equals(left))
assert(!doc.querySelector('video'))
assert(initial.equals(roomImage()))
click('dismiss')
// Export uses the full-resolution artwork without changing the editor.
const sdLoads = imageLoads
click('export')
assert(!el('final') && !doc.querySelector('#modal').textContent.includes('AI'))
click('download')
await until(() => events.length >= 2, 'No Kew export')
assert(imageLoads > sdLoads)
assert(initial.equals(roomImage()))
const fullImage = await loadImage(lastExport)
assert.equal(fullImage.width, 1920)
const output = createCanvas(1920, 1080)
output.getContext('2d').drawImage(fullImage, 0, 0)
assert(!output.toBuffer('image/jpeg', 90).equals(initial))
events.length = 0
click('panel:scenes')
assert.deepEqual([...doc.querySelectorAll('.scene-tabs [role="tab"]')].map(b => b.textContent),
  ['Rooms', 'Custom', 'My Scenes'])
const rooms = doc.querySelectorAll('[data-preset]').length
assert(el('template:kew') && !el('template:studio'))
assert(!el('designer') && !doc.querySelector('[data-preset="empty"]'))
click('scene-tab:custom')
assert(el('template:studio') && !el('template:kew'))
assert.equal(rooms + doc.querySelectorAll('[data-preset]').length, presets.length - 1)
if (openArt) assert.equal(rooms, 9)
click('scene-tab:mine')
assert.equal(cards().length, 0)
assert(doc.querySelector('.scenes-empty') && !el('keep'))
click('scene-tab:rooms')
click('panel:camera')
assert(!doc.querySelector('#body [data-act="preview"]'))
assert(doc.querySelector('header [data-act="preview"]'))
click('panel:objects')
const choose = (id, v) => {
  const sel = doc.querySelector('#' + id)
  sel.value = v
  sel.dispatchEvent(new win.Event('change', { bubbles: true }))
}

click('add:book')
await wait(210)
const firstId = currentKey()
assert.equal(typeof firstId, 'string')
const slide = (key, v) => {
  const input = doc.querySelector('[data-prop="' + key + '"]')
  assert(input, key)
  input.value = v
  for (const event of ['input', 'change']) input.dispatchEvent(new win.Event(event, { bubbles: true }))
}
slide('text', 'Blue World')
await wait(240)
const withTitle = checkpoint()
assert.equal(currentKey(), firstId)
assert.equal(withTitle.objects.at(-1).text, 'Blue World')
click('panel:objects')
click('add:sign')
await wait(90)
click('panel:uploads')
const input = doc.querySelector('#files')
Object.defineProperty(input, 'files', { value: [{ type: 'image/png', name: 'test-upload.png' }] })
input.dispatchEvent(new win.Event('change', { bubbles: true }))
await wait(350)
assert(el('trim') && el('enhance'))
assert(doc.querySelector('#surface-note').textContent.includes('matte'))
click('enhance')
assert(doc.querySelector('#object-mode') && !doc.querySelector('#place-cut'))
click('dismiss')
click('frame:wood')
await wait(210)
assert.equal(currentKey(), firstId)
const uploaded = JSON.stringify(checkpoint())
assert.equal(JSON.parse(uploaded).uploads.length, 1)
assert.equal(JSON.parse(uploaded).objects.at(-1).frame, 'wood')
const projectFile = doc.querySelector('#projectfile')
Object.defineProperty(projectFile, 'files', { value: [{ text: async () => uploaded }] })
projectFile.dispatchEvent(new win.Event('change', { bubbles: true }))
await wait(330)
const restored = checkpoint()
assert.equal(restored.uploads.length, 1)
assert.equal(restored.objects.at(-3).text, 'Blue World')
assert.notEqual(restored.uploads[0].key, JSON.parse(uploaded).uploads[0].key)
click('panel:scenes')
click('scene-tab:mine')
assert.equal(cards().length, 1)
assert(cards()[0].querySelector('img').src.startsWith('data:image/jpeg'))
click('scene-tab:custom')
click('template:empty')
await wait(250)
click('grid')
click('guide')
click('preview')
click('mirror')
click('preview-guide')
click('dismiss')
click('export')
click('download')
await until(() => events.length >= 2, 'Missing PNG')
click('export')
click('res:3840')
click('ext:jpeg')
click('download')
await until(() => events.length >= 4, 'Missing JPG')
assert.deepEqual(events[0], [1920, 1080, 'image/png'])
assert.deepEqual(events[2], [3840, 2160, 'image/jpeg'])
click('project')
assert.deepEqual(Array.from(doc.querySelectorAll('#flyout [data-act]'), e => e.dataset.act),
  ['rename', 'template:empty', 'save-copy', 'import'])
assert(doc.querySelector('nav [data-act="settings"]') && doc.querySelector('nav [data-act="help"]'))
click('save-copy')
assert.equal(doc.documentElement.lang, 'en')
click('help')
assert(doc.querySelector('dialog a[href="/notices.txt"][target="_blank"]'))
click('dismiss')
await wait(250)
const saved = checkpoint()
assert.equal(saved.room.type, 'cabinet')
const button = (id) => {
  const b = doc.getElementById(id)
  assert(b, 'Missing ' + id)
  b.click()
}
async function until(test, msg) {
  for (let i = 0; i < 120; i++) {
    if (test()) return
    await wait(50)
  }
  throw Error(msg)
}
// Exercise the new dialogs with canvas-backed DOM controls.
click('panel:scenes')
click('scene-tab:custom')
click('template:studio')
await until(() => checkpoint().objects.length > 2, 'No filled scene')
click('undo')
await wait(320)
assert.equal(checkpoint().objects.length, saved.objects.length)
click('panel:uploads')
assert(doc.querySelector('[data-act^="trim:upload-"]') && doc.querySelector('[data-act^="enhance:upload-"]'))
input.dispatchEvent(new win.Event('change', { bubbles: true }))
await until(() => el('trim'), 'Missing upload editor')
click('trim')
await until(() => doc.getElementById('place-cut'), 'No cut-out interface')
button('mask-original')
button('edge-remove')
const gapPanel = doc.getElementById('place-cut').closest('dialog')
assert.equal(gapPanel.querySelector('[data-brush="restore"]').textContent, 'Fill')
const clickGap = (panel, x, y) => {
  const target = panel.querySelector('.matte-stage canvas')
  const box = target.getBoundingClientRect()
  for (const event of ['down', 'up'])
    pointer(
      target,
      event,
      box.left + ((x + 0.5) * box.width) / target.width,
      box.top + ((y + 0.5) * box.height) / target.height
    )
}
const alphaAt = (panel, x, y) =>
  native(panel.querySelector('.matte-stage canvas')).getContext('2d').getImageData(x, y, 1, 1).data[3]
const selectBrush = (panel, mode) => panel.querySelector('[data-brush="' + mode + '"]').click()
selectBrush(gapPanel, 'gap')
const viewButton = (action) => gapPanel.querySelector('[data-view="' + action + '"]')
viewButton('in').click()
assert.equal(viewButton('fit').textContent, '200%')
const gapCanvas = gapPanel.querySelector('.matte-stage canvas')
gapCanvas.getBoundingClientRect = () => ({ left: -210, top: -110, width: 1300, height: 960 })
assert.equal(alphaAt(gapPanel, 25, 22), 255)
clickGap(gapPanel, 25, 22)
assert.equal(alphaAt(gapPanel, 25, 22), 0)
assert.equal(alphaAt(gapPanel, 25, 31), 255)
assert.equal(alphaAt(gapPanel, 16, 14), 255)
assert.equal(alphaAt(gapPanel, 30, 26), 255)
const tuneGap = (value) => {
  const slider = doc.getElementById('gap-tolerance')
  slider.value = value
  slider.dispatchEvent(new win.Event('input', { bubbles: true }))
}
tuneGap(60)
assert.equal(alphaAt(gapPanel, 25, 31), 0)
tuneGap(22)
assert.equal(alphaAt(gapPanel, 25, 31), 255)
button('mask-undo')
assert.equal(alphaAt(gapPanel, 25, 22), 255)
viewButton('pan').click()
clickGap(gapPanel, 25, 22)
assert.equal(alphaAt(gapPanel, 25, 22), 255)
viewButton('fit').click()
assert.equal(viewButton('fit').textContent, '100%')
selectBrush(gapPanel, 'erase')
clickGap(gapPanel, 16, 14)
assert.equal(alphaAt(gapPanel, 16, 14), 0)
selectBrush(gapPanel, 'restore')
clickGap(gapPanel, 16, 14)
assert.equal(alphaAt(gapPanel, 16, 14), 255)
selectBrush(gapPanel, 'gap')
clickGap(gapPanel, 25, 22)
tuneGap(60)
button('place-cut')
await until(() => !doc.querySelector('dialog[open]') && doc.getElementById('material'), 'No cutout added')
choose('material', 'glass')
assert(!doc.querySelector('#surface-note').textContent.includes('matte'))
await wait(300)
const last = checkpoint().objects.at(-1)
assert.equal(last.material, 'glass')
const image = checkpoint().uploads.find((u) => u.key === last.key)
assert(image.src.startsWith('data:image/png;base64,'))
assert.equal(Buffer.from(image.src.split(',')[1], 'base64').readUInt32BE(16), 35)
const gapPNG = await loadImage(Buffer.from(image.src.split(',')[1], 'base64'))
const gapExport = createCanvas(gapPNG.width, gapPNG.height).getContext('2d')
gapExport.drawImage(gapPNG, 0, 0)
assert.equal(gapExport.getImageData(15, 12, 1, 1).data[3], 0)
assert.equal(gapExport.getImageData(6, 4, 1, 1).data[3], 255)
click('panel:lighting')
slide('specular', 76)
slide('wear', 45)
slide('contact', 62)
click('panel:camera')
slide('aperture', 22)
slide('distortion', 32)
await wait(260)
assert.equal(checkpoint().room.distortion, 32)


let released = false,
  request
Object.defineProperty(win.navigator, 'mediaDevices', {
  value: {
    getUserMedia: (constraints) => {
      assert.equal(constraints.audio, false)
      return new Promise((resolve) => {
        request = resolve
      })
    }
  }
})
click('preview')
button('tracking-toggle')
click('dismiss')
request({
  getTracks: () => [
    {
      stop: () => {
        released = true
      }
    }
  ]
})
await wait(95)
assert(released, 'camera must stop even when permissions resolve after dismissal')

// The saved key is a server concern. The browser only receives the model and revision.
const providerCalls = []
// Older preferences must not reintroduce a retired option or prevent saving.
const prefs = { sessionKeys: true, active: 'comfy', revision: 'rev-1', providers: { comfy: { model: 'old', port: 8188 } } }
const responseImage = { type: 'image/png', name: 'test-upload.png' }
const apiSecret = 'fake-key-for-the-dom-test'
const plainFetch = win.fetch
win.fetch = async (path, options = {}) => {
  providerCalls.push(path)
  if (path === '/api/settings') {
    assert.equal(options.headers['X-MyShelf'], '4')
    if (options.method === 'POST') {
      const change = JSON.parse(options.body)
      assert.equal(change.revision, prefs.revision)
      if (change.remove) delete prefs.providers[change.id]
      else if (change.id === 'gemini') {
        assert.equal(change.key, apiSecret)
        assert.equal(change.remember, false)
        prefs.providers.gemini = { model: change.model, session: true }
      }
      prefs.active = change.remove ? 'local' : change.id
      prefs.revision += 'x'
    }
    return { ok: true, json: async () => structuredClone(prefs) }
  }
  if (path === '/api/test') {
    const payload = JSON.parse(options.body)
    assert.equal(payload.id, 'gemini')
    assert.equal(payload.key, apiSecret)
    return { ok: true, json: async () => ({ ok: true }) }
  }
  if (path === '/api/image') {
    if (options.headers['X-Provider'] === 'openai') {
      assert.equal(options.headers['X-Task'], 'recreate')
      return { ok: false, status: 502, json: async () => ({
        error: 'provider-policy', providerStatus: 400, message: apiSecret
      }) }
    }
    assert.equal(options.headers['X-Provider'], 'gemini')
    assert.equal(options.headers['X-Task'], 'enhance')
    assert.equal(options.headers['X-Revision'], prefs.revision)
    assert(!JSON.stringify(options.headers).includes(apiSecret))
    return { ok: true, blob: async () => responseImage }
  }
  return plainFetch()
}
click('settings')
const providerButton = (id) => doc.querySelector('[data-service="' + id + '"]')
await until(() => providerButton('manual'), 'Missing settings')
assert.equal(providerButton('local').getAttribute('aria-pressed'), 'true')
assert(!providerButton('comfy'))
assert.equal(doc.querySelectorAll('[data-service]').length, 5)
providerButton('gemini').click()
const keyField = doc.getElementById('provider-key')
assert.equal(keyField.type, 'password')
assert.equal(doc.getElementById('remember-key').checked, false)
keyField.value = apiSecret
choose('provider-model', 'gemini-3-pro-image')
button('test-provider')
await until(() => !doc.getElementById('test-provider').disabled, 'Probe did not finish')
assert(!prefs.providers.gemini)
button('save-provider')
await until(() => doc.getElementById('remove-provider'), 'Save failed')
assert.equal(doc.getElementById('provider-key').value, '')
assert(!JSON.stringify(win.localStorage).includes(apiSecret))
assert(!JSON.stringify(checkpoint()).includes(apiSecret))
click('dismiss')

click('panel:uploads')
input.dispatchEvent(new win.Event('change', { bubbles: true }))
await until(() => el('enhance'), 'Missing object tools')
prefs.providers.openai = { model: 'gpt-image-2' }
click('enhance')
await until(() => doc.getElementById('engine')?.value === 'gemini', 'Missing preferred provider')
assert(!doc.querySelector('#engine option[value="comfy"]'))
const processLabel = () => doc.getElementById('process').textContent.trim()
assert.equal(processLabel(), 'Enhance with Google Gemini')
choose('engine', 'openai')
assert.equal(processLabel(), 'Enhance with OpenAI')
choose('object-mode', 'recreate')
assert.equal(processLabel(), 'Recreate with OpenAI')
assert.equal(providerCalls.filter((path) => path === '/api/image').length, 0)
button('process')
await until(() => !doc.getElementById('process').disabled, 'Recreate did not recover after a refusal')
const errorNote = doc.getElementById('process').closest('dialog').querySelector('.status')
assert.match(errorNote.textContent, /OpenAI blocked this request under its content policy/)
assert(!errorNote.textContent.includes(apiSecret))
assert(errorNote.classList.contains('failed'))
choose('engine', 'gemini')
assert(!errorNote.classList.contains('failed'))
assert(!errorNote.textContent.includes('OpenAI'))
assert.equal(processLabel(), 'Recreate with Google Gemini')
choose('object-mode', 'enhance')
assert.equal(processLabel(), 'Enhance with Google Gemini')
assert(doc.getElementById('disclosure').textContent.includes('$0.14'))
assert.equal(providerCalls.filter((path) => path === '/api/image').length, 1)
button('process')
await until(() => doc.getElementById('review-back-to-ai'), 'Missing generated object review')
const reviewPanel = doc.getElementById('review-back-to-ai').closest('dialog')
assert.equal(reviewPanel.querySelector('[data-brush="restore"]').textContent, 'Fill')
assert.equal(reviewPanel.querySelector('[data-brush="gap"]').getAttribute('aria-pressed'), 'true')
clickGap(reviewPanel, 25, 22)
assert.equal(alphaAt(reviewPanel, 25, 22), 0)
assert.equal(alphaAt(reviewPanel, 16, 14), 255)
reviewPanel.dispatchEvent(
  new win.KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true })
)
assert.equal(alphaAt(reviewPanel, 25, 22), 255)
button('review-back-to-ai')
choose('engine', 'local')
assert.equal(processLabel(), 'Restore detail')
assert(doc.getElementById('object-mode').options[1].disabled)
button('process')
await until(() => doc.getElementById('review-place-cut'), 'Local detail preview missing')
assert.equal(doc.querySelectorAll('#place-cut').length, 0)
assert.equal(doc.getElementById('review-mask-undo').disabled, true)
button('review-back-to-ai')
button('edit-settings')
await until(() => providerButton('manual'), 'Missing nested settings')
providerButton('manual').click()
button('save-provider')
await until(() => doc.getElementById('engine')?.value === 'manual', 'Default did not propagate')
const manualPrompt = doc.getElementById('manual-prompt')
const firstPrompt = manualPrompt.value
choose('object-mode', 'recreate')
assert.notEqual(manualPrompt.value, firstPrompt)
button('reference-download')
await until(() => events.at(-1) === 'MyShelf-object.png', 'Missing object PNG')
assert.deepEqual(events.at(-2), [1024, 1024, 'image/png'])
button('prompt-copy')
await until(() => manualPrompt.parentElement.open, 'Missing clipboard fallback')
const overlayRoot = manualPrompt.closest('dialog')
const dropped = new win.Event('drop', { bubbles: true, cancelable: true })
Object.defineProperty(dropped, 'dataTransfer', { value: { files: [responseImage] } })
overlayRoot.dispatchEvent(dropped)
await until(() => doc.getElementById('review-back-to-ai'), 'No imported mask')
const beforeManual = checkpoint().objects.length
doc.getElementById('review-back-to-ai').closest('dialog').querySelector('#review-place-cut').click()
await until(() => !doc.querySelector('dialog[open]'), 'Object workflow did not close')
await wait(380)
assert.equal(checkpoint().objects.length, beforeManual)
assert.equal(providerCalls.filter((path) => path === '/api/image').length, 2)

click('export')
assert(!el('final'))
click('res:3840')
click('ext:png')
click('download')
await until(() => String(events.at(-1)).endsWith('.png') && events.at(-2)?.[0] === 3840, 'No 4K download')
assert.deepEqual(events.at(-2), [3840, 2160, 'image/png'])
assert.equal(providerCalls.filter((path) => path === '/api/image').length, 2)

click('settings')
await until(() => providerButton('gemini'), 'Settings not reloaded')
providerButton('gemini').click()
button('remove-provider')
button('remove-provider')
await until(() => !doc.getElementById('remove-provider'), 'Key not removed')
assert(!prefs.providers.gemini)
click('dismiss')
win.fetch = plainFetch

// Opening a template is navigation. The first edit forks it and a rapid
// switch must save the outgoing copy even before the next animation frame.
click('panel:scenes')
click('scene-tab:mine')
const prior = cards().length
click('scene-tab:custom')
click('template:studio')
await until(() => currentKey()?.room?.arrangement === 'studio', 'Custom scene did not open')
const count = checkpoint().objects.length
click('scene-tab:mine')
assert.equal(cards().length, prior)
click('panel:objects')
click('add:book')
click('panel:scenes')
click('scene-tab:custom')
click('template:empty')
await until(() => checkpoint()?.name === 'Empty shelves', 'Rapid scene switch failed')
click('panel:scenes')
click('scene-tab:mine')
assert.equal(cards().length, prior + 1)
const personal = cards()[0].dataset.act.split(':')[1]
assert.equal(sceneRecord(personal).objects.length, count + 1)
click('scene-open:' + personal)
await until(() => currentKey() === personal, 'Personal scene did not reopen')
click('panel:objects')
click('add:book')
await until(() => sceneRecord(personal).objects.length === count + 2, 'Personal edit did not persist')
click('undo')
await until(() => sceneRecord(personal).objects.length === count + 1, 'Undo lost the personal scene ID')
click('redo')
await until(() => sceneRecord(personal).objects.length === count + 2, 'Redo lost the personal scene ID')
click('panel:scenes')
click('scene-tab:mine')
assert.equal(cards().length, prior + 1)
click('scene-menu:' + personal)
click('scene-rename:' + personal)
doc.getElementById('newname').value = 'Study & <books>'
doc.getElementById('rename-form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }))
await until(() => cards()[0].textContent.includes('Study & <books>'), 'Scene not renamed')
assert(!cards()[0].querySelector('books'))
click('scene-menu:' + personal)
click('scene-duplicate:' + personal)
await until(() => cards().length === prior + 2, 'Scene was not duplicated')
const second = cards()[0].dataset.act.split(':')[1]
assert.notEqual(second, personal)
assert.equal(sceneRecord(second).name, 'Study & <books> 2')
assert.equal(currentKey(), personal)
click('scene-menu:' + second)
click('scene-delete:' + second)
click('dismiss')
assert(sceneRecord(second))
click('scene-menu:' + second)
click('scene-delete:' + second)
click('scene-remove:' + second)
await until(() => cards().length === prior + 1, 'Confirmed deletion failed')
assert(!sceneRecord(second))
assert.equal(currentKey(), personal)
click('scene-tab:custom')
click('template:studio')
await until(() => currentKey()?.room?.arrangement === 'studio', 'Missing original template')
assert.equal(checkpoint().objects.length, count)
assert.equal(sceneRecord(personal).objects.length, count + 2)
click('scene-tab:mine')
click('scene-open:' + personal)
await until(() => currentKey() === personal, 'Could not reopen named scene')
click('scene-menu:' + personal)
click('scene-delete:' + personal)
click('scene-remove:' + personal)
await until(() => cards().length === prior && !sceneRecord(personal), 'Active scene deletion failed')
assert.equal(checkpoint().objects.length, count)
assert.equal(sceneRecord(firstId).objects.at(-3).text, 'Blue World')

// Exercise the real local HTTP handlers and a temporary pack without touching user files.
const packSource = join(dir, 'sources'), feed = join(dir, 'feed'), installed = join(dir, 'installed')
const packFolder = join(packSource, 'tiny-figures')
const pack = { id: 'tiny-figures', name: 'Tiny & <Figures>', version: 1,
  objects: [{ id: 'owl', name: 'Pocket owl', height: 127, category: 'figures' }] }
for (const [quality, scale] of [['sd', 1], ['hd', 3]]) {
  fs.mkdirSync(join(packFolder, quality), { recursive: true })
  const image = createCanvas(fixture.width * scale, fixture.height * scale)
  image.getContext('2d').drawImage(fixture, 0, 0, image.width, image.height)
  fs.writeFileSync(join(packFolder, quality, 'owl.webp'), image.toBuffer('image/webp', 93))
}
fs.writeFileSync(join(packFolder, 'pack.json'), JSON.stringify(pack))
const offer = (await buildPacks(packSource, feed)).packs[0].objects[0]
const packServer = handler({ port, packs: packStore({ dir: installed, feed, url: '' }) })
const packLoads = []
win.fetch = async (path, options) => {
  const response = await localRequest(path, { ...options, serve: packServer })
  return { status: response.status, ok: response.status === 200, json: async () => JSON.parse(response.data) }
}
win.Image = function () {
  const image = new Image()
  const src = Object.getOwnPropertyDescriptor(Image.prototype, 'src')
  Object.defineProperty(image, 'src', {
    get: src.get,
    set(path) {
      if (path.startsWith('/object-packs/')) {
        packLoads.push(path)
        path = join(installed, 'files', path.split('/').at(-1))
      }
      src.set.call(this, path)
    }
  })
  return image
}
click('panel:objects')
click('check-packs')
await until(() => doc.querySelector('#pack-download'), 'No new packs reported')
assert.match(doc.querySelector('#pack-status').textContent, /1 new object found/)
assert(!doc.querySelector('#pack-content figures'))
const choice = doc.querySelector('#pack-content input')
choice.click()
assert(doc.querySelector('#pack-download').disabled)
choice.click()
button('pack-download')
await until(() => doc.querySelector('#pack-view'), 'Pack was not installed')
assert.equal(doc.querySelector('#query').placeholder, 'Search ' + (expectedCount + 1) + ' objects')
button('pack-view')
assert.equal(doc.querySelector('#collection').value, 'pack-tiny-figures')
const owl = doc.querySelector('#body .asset')
assert.equal(owl.title, 'Pocket owl')
assert.equal(doc.querySelectorAll('#body .asset').length, 1)
owl.click()
await until(() => checkpoint().objects.some(o => o.key === owl.dataset.key), 'Pack object did not save')
assert.deepEqual(packLoads, ['/object-packs/' + offer.sd.hash + '.webp'])
const beforeExport = events.length
click('export')
click('download')
await until(() => events.length >= beforeExport + 2, 'Pack export failed')
assert.equal(packLoads.at(-1), '/object-packs/' + offer.hd.hash + '.webp')
click('check-packs')
await until(() => doc.querySelector('#pack-status').textContent.includes('No updates'), 'Repeated pack offered')
click('dismiss')
const moreProps = join(packSource, 'second-set')
fs.cpSync(packFolder, moreProps, { recursive: true })
fs.writeFileSync(join(moreProps, 'pack.json'), JSON.stringify({ ...pack, id: 'second-set', name: 'Second set' }))
await sceneSources(packSource, 'second-set/owl')
await buildPacks(packSource, feed)
click('panel:scenes')
click('scene-tab:rooms')
click('check-packs')
await until(() => doc.querySelector('#pack-download'), 'Scene packs missing')
assert.match(doc.querySelector('#pack-status').textContent, /2 new rooms.*1 new custom layout.*1 new object/)
const required = doc.querySelector('.pack-list input[value="second-set"]')
assert(required.checked && required.disabled)
doc.querySelector('.pack-list input[value="studio-rooms"]').click()
doc.querySelector('.pack-list input[value="open-layouts"]').click()
assert(!required.disabled)
required.click()
assert(doc.querySelector('#pack-download').disabled)
doc.querySelector('.pack-list input[value="studio-rooms"]').click()
assert(required.checked && required.disabled)
doc.querySelector('.pack-list input[value="open-layouts"]').click()
button('pack-download')
await until(() => doc.querySelector('#pack-view'), 'Scene install failed')
button('pack-view')
const packedButton = id => doc.querySelector('[data-act^="template:scene-' + id + '--"]')
const photoButton = packedButton('studio-rooms--sunny')
assert(photoButton && !packedButton('open-layouts--minimal'))
assert(!photoButton.querySelector('.depth-label'))
assert(packedButton('studio-rooms--loft').querySelector('.depth-label'))
photoButton.click()
await until(() => checkpoint().name === 'Bright studio', 'Photo room not opened')
assert.equal(checkpoint().objects.length, 2)
assert.equal(checkpoint().room.light, 73)
assert.equal(typeof currentKey(), 'object')
click('panel:camera')
click('mirror-room')
await until(() => typeof currentKey() === 'string', 'No copy for edited downloaded room')
const localCopy = currentKey()
click('panel:scenes')
click('scene-tab:custom')
packedButton('open-layouts--minimal').click()
await until(() => checkpoint().name === 'Custom twin', 'Custom template did not open')
assert.equal(checkpoint().room.cols, 2)
assert.equal(checkpoint().room.heights[0], 0.42)
click('scene-tab:rooms')
packedButton('studio-rooms--loft').click()
await until(() => checkpoint().name === 'Loft & <Oak>', '3D room did not open')
assert.equal(checkpoint().room.eyeHeight, 156)
assert.equal(doc.querySelector('.rig-tag b').textContent, 'Loft & <Oak>')
assert(!doc.querySelector('.rig-tag oak'))
click('preview')
assert(doc.querySelector('#pointer-mode'))
click('dismiss')
click('panel:scenes')
click('scene-tab:mine')
click('scene-open:' + localCopy)
await until(() => currentKey() === localCopy, 'Downloaded personal scene did not reopen')
assert(checkpoint().room.mirrored)
click('scene-tab:rooms')
packedButton('studio-rooms--sunny').click()
await until(() => typeof currentKey() === 'object', 'Original photo room missing')
assert(!checkpoint().room.mirrored)
console.log('MyShelf', 'initial images:', startupImages, 'Test render:', dir + '/initial.jpg')
console.log(
  'Objects:',
  catalog.length,
  'Templates:',
  presets.length,
  'Downloads:',
  events,
  'Errors:',
  issues.length
)
assert.equal(issues.length, 0)
win.close()
