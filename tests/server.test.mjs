import { buildDir, serverPort } from '../scripts/edition.mjs'
import { localArt, openArt, sampleArt } from '../client/src/core/edition.js'
import { port, request } from './http.mjs'
import { test } from 'node:test'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { handler } from '../server/index.mjs'
import { requestProvider } from '../server/provider-error.mjs'
import { createProvider } from '../server/openai.mjs'
import { loadImage, createCanvas } from '@napi-rs/canvas'
import { catalog, isSpine, presets } from '../client/src/core/model.js'
import { findItems, collections } from '../client/src/core/catalogue.js'
import { hdKey, hdKeys } from '../client/src/core/hd.js'
import { assetRoot, sources } from '../client/src/renderer/assets.js'
import { createHash } from 'node:crypto'

test('The local artwork cannot occupy the Open build or its default port', () => {
  assert.equal(buildDir(false), 'dist')
  assert.equal(buildDir(true), '.local/dist')
  assert.equal(serverPort(false), 5218)
  assert.equal(serverPort(true), 5219)
  assert.throws(() => serverPort(true, '5218'), /reserved/)
})

test('local server exposes only production assets and no secret material', async () => {
  const home = await request('/')
  assert.equal(home.status, 200)
  assert(home.data.equals(fs.readFileSync(buildDir(localArt) + '/index.html')))
  assert(home.data.length < 4000)
  assert(home.headers['Content-Security-Policy'].includes("frame-ancestors 'none'"))
  assert(home.headers['Content-Security-Policy'].includes("form-action 'none'"))
  assert.equal(home.headers['Cross-Origin-Resource-Policy'], 'same-origin')
  assert.equal(home.headers['Referrer-Policy'], 'no-referrer')
  for (const url of [
    '/client/src/main.js', '/obs.html', '/api/output/session', '/.local-art',
    '/.env',
    '/../package.json',
    '/server/openai.mjs',
    '/assets/objects/missing.webp'
  ]) {
    assert.equal((await request(url)).status, 404)
  }
  for (const file of [
    'studio.js',
    'studio.css',
    'enhance.js',
    'fonts/latin.woff2',
    'wasm/vision_wasm_internal.wasm',
    ...fs.readdirSync(buildDir(localArt) + '/chunks').map((n) => 'chunks/' + n)
  ]) {
    assert.equal((await request('/' + file)).status, 200)
  }
  assert.equal((await request('/', { headers: { host: 'notlocal.invalid' } })).status, 403)
  assert.equal(
    (await request('/api/design', { method: 'POST', headers: { origin: 'https://other.invalid' } })).status,
    403
  )
  assert.equal((await request('/api/finish', { method: 'POST' })).status, 503)
  assert.deepEqual(JSON.parse((await request('/api/capabilities')).data), { cloud: false })
})
test('cloud adapters send text or composed PNG only and reject invalid keys and input', async () => {
  let calls = 0
  const png = createCanvas(1920, 1080).toBuffer('image/png')
  const provider = createProvider({
    key: 'local-test',
    request: async (url, args) => {
      calls++
      assert.equal(args.headers.Authorization, 'Bearer local-test')
      if (url.endsWith('/responses')) {
        const body = JSON.parse(args.body)
        assert.equal(body.input, 'test design')
        assert.equal(body.store, false)
        const items = ['ring', 'stack', 'not-real', 'ring', 'orange', 'clock']
        return Response.json({
          output: [{ content: [{ type: 'output_text', text: JSON.stringify({ room: localArt ? 'window' : 'kew', items }) }] }]
        })
      }
      assert(url.endsWith('/images/edits'))
      assert.equal(args.body.get('image').size, png.length)
      return Response.json({ data: [{ b64_json: png.toString('base64') }] })
    }
  })
  const opts = { method: 'POST', serve: handler({ port, provider }) }
  const plan = await request('/api/design', { ...opts, body: 'test design' })
  assert.deepEqual(JSON.parse(plan.data), { room: localArt ? 'window' : 'kew', items: ['ring', 'stack', 'orange', 'clock'] })
  assert.equal((await request('/api/finish', { ...opts, body: 'wrong' })).status, 400)
  assert.equal((await request('/api/design', { ...opts, body: 'x'.repeat(2500) })).status, 413)
  const final = await request('/api/finish', { ...opts, body: png })
  assert.equal(final.status, 200)
  assert.deepEqual(final.data, png)
  assert.equal(calls, 2)
})
test('catalogue keys and asset fingerprints', async () => {
  const hashes = new Set()
  const filtered = findItems({ category: 'all', query: '' })
  assert.equal(filtered.length, localArt ? 1000 : sampleArt ? 15 : 30)
  assert.equal(new Set(filtered.map((r) => r[0])).size, catalog.length)
  assert.equal(Object.keys(collections).length, 30)
  const categories = {
    books: 250,
    figures: 200,
    plants: 100,
    art: 100,
    decor: 150,
    tech: 75,
    hobby: 75,
    light: 50
  }
  if (localArt) for (const [cat, n] of Object.entries(categories))
    assert.equal(findItems({ category: cat, query: '' }).length, n)
  for (const [key] of catalog) {
    assert.equal(findItems({ category: 'all', query: key })[0][0], key)
    if (key === 'book' || key === 'sign') continue
    const path = assetRoot + 'objects/' + key + '.webp'
    assert.equal(sources[key], path)
    const r = await request('/' + path)
    assert.equal(r.status, 200)
    assert.equal(r.headers['Content-Type'], 'image/webp')
    const img = await loadImage(r.data)
    assert(img.width > 0 && img.height > 0)
    hashes.add(createHash('sha256').update(r.data).digest('hex'))
    if (isSpine(key))
      assert.equal((await request('/' + assetRoot + 'thumbs/' + key + '.webp', { method: 'HEAD' })).status, 200)
  }
  assert.equal(hashes.size, catalog.length - (openArt ? 0 : 2))
  for (const [key] of presets)
    assert.equal((await request('/' + assetRoot + 'thumbs/' + key + '.webp', { method: 'HEAD' })).status, 200)
})

import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registry } from '../server/settings.mjs'
import { models, promptFor } from '../client/src/ai/catalog.js'

function testSettings(t, upstream, env = {}) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'myshelf-config-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'secrets', 'provider.json')
  const create = () => registry({ file, env, request: upstream })
  const settings = create(),
    serve = handler({ port, settings })
  const read = () => request('/api/settings', { serve })
  const post = (path, body, headers = {}) =>
    request('/api/' + path, {
      method: 'POST',
      body: Buffer.isBuffer(body)
        ? body
        : JSON.stringify({ revision: settings.publicState().revision, ...body }),
      headers,
      serve
    })
  return { settings, file, create, read, post, serve }
}
test('provider response limits cover both declared size and streamed data', async () => {
  const chunk = new Uint8Array(1024 * 1024)
  for (const declared of [true, false]) {
    let cancelled = false
    const upstream = async () => new Response(new ReadableStream({
      pull(controller) { controller.enqueue(chunk) },
      cancel() { cancelled = true }
    }), { headers: declared ? { 'content-length': String(50 * chunk.length) } : {} })
    await assert.rejects(requestProvider(upstream, 'https://example.invalid', {}), /invalid-result/)
    assert(cancelled)
  }
})
test('invalid local settings never echo a key fragment', t => {
  const { file, create, post } = testSettings(t, () => assert.fail('unexpected request'))
  return post('settings', { id: 'local' }).then(() => {
    fs.writeFileSync(file, 'invalid-key-fragment')
    assert.throws(create, err => !err.message.includes('invalid-key-fragment') && /Cannot read/.test(err.message))
  })
})
test('settings store keeps credentials private, validates origin and supports removal', async (t) => {
  const secret = 'secret-must-not-be-echoed'
  const { file, read, post, create, serve } = testSettings(t, async () => {
    throw Error(secret)
  })
  const config = { id: 'openai', key: secret, remember: true }
  assert.equal(JSON.parse((await read()).data).active, 'local')
  assert.equal((await request('/api/settings', { serve, headers: { 'x-myshelf': undefined } })).status, 403)
  assert.equal((await request('/api/settings', { serve, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403)
  assert.equal((await post('settings', config, { origin: 'http://other.invalid' })).status, 403)
  assert.equal((await post('settings', { ...config, model: 'https://other.invalid' })).status, 400)
  assert.equal(
    (await post('settings', { id: 'comfy', port: 'http://remote.invalid', model: 'test' })).status,
    400
  )
  assert.equal((await post('settings', { id: '__proto__' })).status, 400)
  assert.equal((await post('settings', { id: 'openai', key: 'bad\nkey' })).status, 400)
  assert.equal((await post('settings', { ...config, revision: 'old' })).status, 409)
  const failed = await post('test', config)
  assert.equal(failed.status, 502)
  assert(!failed.data.includes(secret))
  assert(!fs.existsSync(file))
  const saved = await post('settings', config)
  assert.equal(saved.status, 200)
  assert(!saved.data.includes(secret))
  assert(!(await read()).data.includes(secret))
  assert.equal(create().publicState().active, 'openai')
  assert.equal((await post('design', 'example')).status, 503)
  assert.equal((await post('finish', 'example')).status, 503)
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  assert.equal((await post('settings', { id: 'openai', key: '', model: models.openai[1][0] })).status, 200)
  assert(fs.readFileSync(file, 'utf8').includes(secret))
  assert.equal((await post('settings', { id: 'openai', remove: true })).status, 200)
  assert(!fs.readFileSync(file, 'utf8').includes(secret))
  assert.equal(create().publicState().active, 'local')
  assert.equal(create().get('openai'), null)
})
test('session keys never reach disk, even when saving another provider or changing defaults', async t => {
  const { post, read, file, create, settings } = testSettings(t, () => assert.fail('unexpected request'))
  const value = 'session-test-value'
  assert.equal((await post('settings', { id: 'gemini', key: value })).status, 200)
  assert(settings.get('gemini'))
  assert(settings.publicState().sessionKeys)
  assert(settings.publicState().providers.gemini.session)
  assert(!fs.readFileSync(file, 'utf8').includes(value))
  assert.equal(create().publicState().active, 'local')
  await post('settings', { id: 'fal', key: 'remember-test-value', remember: true })
  assert(!(await read()).data.includes(value))
  assert(!fs.readFileSync(file, 'utf8').includes(value))
  assert.equal(create().get('gemini'), null)
  assert(create().get('fal'))
  await post('settings', { id: 'fal', remember: false })
  assert(settings.get('fal'))
  assert.equal(create().get('fal'), null)
  assert(!fs.readFileSync(file, 'utf8').includes('remember-test-value'))
})
test('environment key never copied into saved preferences', async (t) => {
  const env = { MYSHELF_OPEN_CLOUD: '1', MYSHELF_OPEN_API_KEY: 'env-secret' }
  const { post, read, file, create } = testSettings(t, async () => {}, env)
  assert(JSON.parse((await read()).data).providers.openai.environment)
  assert.equal((await post('settings', { id: 'openai' })).status, 200)
  assert(!fs.readFileSync(file, 'utf8').includes(env.MYSHELF_OPEN_API_KEY))
  assert.equal(create().publicState().active, 'openai')
  env.MYSHELF_OPEN_CLOUD = '0'
  assert.equal(create().publicState().active, 'local')
})
const objectPNG = createCanvas(1024, 1024).toBuffer('image/png')
test('Recreate distinguishes explicit safety blocks from other errors without leaking or retrying', async (t) => {
  const secret = 'private-key-and-prompt'
  let reply, calls = 0
  const { settings, post } = testSettings(t, async () => {
    calls++
    return reply()
  })
  settings.save({ id: 'openai', key: secret, model: 'gpt-image-2.5-sunburst' })
  const headers = { 'x-provider': 'openai', 'x-task': 'recreate', 'x-revision': settings.publicState().revision }
  async function check(send, reason, status) {
    reply = send
    const before = calls
    const result = await post('image', objectPNG, headers)
    assert.equal(calls, before + 1)
    assert.equal(result.status, 502)
    assert(!result.data.includes(secret))
    const expected = { error: 'provider-' + reason }
    if (status) expected.providerStatus = status
    assert.deepEqual(JSON.parse(result.data), expected)
  }
  for (const [status, detail, reason] of [
    [400, { code: 'moderation_blocked' }, 'policy'],
    [400, { type: 'content_policy_violation' }, 'policy'],
    [400, { message: 'Your request was rejected by our safety system.' }, 'policy'],
    [400, { code: 'image_generation_user_error', message: 'Unknown error for this figure' }, 'rejected'],
    [400, { code: 'invalid_image' }, 'image'],
    [401, {}, 'auth'],
    [403, {}, 'access'],
    [404, { code: 'model_not_found' }, 'model'],
    [429, { code: 'insufficient_quota' }, 'billing'],
    [429, {}, 'rate-limit']
  ]) {
    const error = { ...detail, message: (detail.message || '') + ' ' + secret, param: secret }
    await check(() => Response.json({ error }, { status }), reason, status)
  }
  await check(() => new Response(secret, { status: 503 }), 'unavailable', 503)
  await check(() => new Response(secret, { status: 504 }), 'timeout', 504)
  await check(() => { throw new DOMException(secret, 'TimeoutError') }, 'timeout')
  await check(() => { throw new TypeError(secret) }, 'network')
  await check(() => Response.json({ data: [] }), 'invalid-result')
})
for (const id of ['openai', 'gemini', 'fal'])
  test(id + ' · free probe, explicit edits and model binding', async (t) => {
    const calls = []
    const model = models[id][0][0]
    const { post, settings, file } = testSettings(t, async (url, options) => {
      calls.push({ url, options })
      assert.equal(options.redirect, 'error')
      assert(!url.includes('secret'))
      if (id === 'gemini') assert.equal(options.headers['x-goog-api-key'], 'secret')
      else assert.equal(options.headers.Authorization, (id === 'fal' ? 'Key ' : 'Bearer ') + 'secret')
      if (!options.body)
        return Response.json({ id: model, name: 'models/' + model, prices: [{ endpoint_id: model }] })
      const data = objectPNG.toString('base64')
      if (id === 'openai') {
        assert(url.endsWith('/images/edits'))
        assert.equal(options.body.get('model'), model)
        assert.equal(options.body.get('size'), '1024x1024')
        assert.equal(options.body.get('prompt'), promptFor('recreate'))
        return Response.json({ data: [{ b64_json: data }] })
      }
      const body = JSON.parse(options.body)
      if (id === 'gemini') {
        assert(url.endsWith('/' + model + ':generateContent'))
        assert.equal(body.contents[0].parts[0].inlineData.data, data)
        assert.equal(body.generationConfig.imageConfig.aspectRatio, '1:1')
        return Response.json({ candidates: [{ content: { parts: [{ inlineData: { data } }] } }] })
      }
      assert.equal(url, 'https://fal.run/' + model)
      assert.equal(body.sync_mode, true)
      assert.equal(body.image_urls[0], 'data:image/png;base64,' + data)
      return Response.json({ images: [{ url: body.image_urls[0] }] })
    })
    const config = { id, key: 'secret', model }
    assert.equal((await post('test', config)).status, 200)
    assert.equal(calls.length, 1)
    assert(!fs.existsSync(file))
    assert.equal((await post('settings', config)).status, 200)
    const headers = { 'x-provider': id, 'x-task': 'recreate', 'x-revision': settings.publicState().revision }
    assert.equal((await post('image', objectPNG, { ...headers, 'x-revision': 'old' })).status, 409)
    assert.equal((await post('image', objectPNG, { ...headers, 'x-task': 'finish' })).status, 400)
    assert.equal((await post('image', objectPNG, { ...headers, 'x-task': 'unknown' })).status, 400)
    const result = await post('image', objectPNG, headers)
    assert.equal(result.status, 200)
    assert(result.data.equals(objectPNG))
    assert.equal(calls.length, 2)
  })
test('fal image downloads reject unexpected URLs and never forward credentials', async (t) => {
  let url = 'http://127.0.0.1/'
  const { settings } = testSettings(t, async (path, opts) => {
    if (path.startsWith('https://fal.run/')) return Response.json({ images: [{ url }] })
    assert.equal(path, 'https://v3.fal.media/result.png')
    assert(!opts.headers)
    assert.equal(opts.redirect, 'error')
    return new Response(objectPNG)
  })
  settings.save({ id: 'fal', key: 'secret' })
  const edit = () => settings.get('fal').edit(objectPNG, 'enhance', new AbortController().signal)
  await assert.rejects(edit, /Unexpected host/)
  url = 'https://fal.media.other.test/img.png'
  await assert.rejects(edit, /Unexpected host/)
  url = 'https://v3.fal.media/result.png'
  assert((await edit()).equals(objectPNG))
})
test('ComfyUI uses a local checkpoint and a constrained preview workflow', async (t) => {
  const model = 'SDXL/test.safetensors'
  const { settings, post } = testSettings(t, async (path, opts) => {
    const url = new URL(path)
    assert.equal(url.origin, 'http://127.0.0.1:8188')
    assert.equal(opts.redirect, 'error')
    assert(!opts.headers?.Authorization)
    switch (url.pathname) {
      case '/object_info/CheckpointLoaderSimple':
        return Response.json({ CheckpointLoaderSimple: { input: { required: { ckpt_name: [[model]] } } } })
      case '/upload/image':
        return Response.json({ name: opts.body.get('image').name })
      case '/prompt': {
        const { prompt } = JSON.parse(opts.body)
        assert.equal(prompt[1].inputs.ckpt_name, model)
        assert.equal(prompt[7].inputs.denoise, 0.24)
        assert.equal(prompt[9].class_type, 'PreviewImage')
        return Response.json({ prompt_id: 'item' })
      }
      case '/history/item':
        return Response.json({
          item: { outputs: { 9: { images: [{ filename: 'ComfyUI_temp_0001.png', type: 'temp' }] } } }
        })
      case '/view':
        return new Response(objectPNG)
      default:
        assert.fail(path)
    }
  })
  const config = { id: 'comfy', port: 8188 }
  assert.deepEqual(JSON.parse((await post('test', config)).data).checkpoints, [model])
  assert.equal((await post('settings', { ...config, model })).status, 200)
  const r = await post('image', objectPNG, {
    'x-provider': 'comfy',
    'x-task': 'enhance',
    'x-revision': settings.publicState().revision
  })
  assert.equal(r.status, 200)
  assert(r.data.equals(objectPNG))
})

test('Open ignores unrelated environment credentials', (t) => {
  const old = { MYSHELF_CLOUD: '1', OPENAI_API_KEY: 'unused-test-value' }
  const state = testSettings(t, () => assert.fail('unexpected request'), old).create().publicState()
  assert.equal(state.active, 'local')
  assert.deepEqual(state.providers, {})
})

test('License notices identify the artwork edition and preserve the software licenses', async () => {
  const response = await request('/notices.txt')
  assert.equal(response.status, 200)
  const notices = response.data.toString('utf8')
  const contentLicense = fs.readFileSync('CONTENT-LICENSE.txt', 'utf8')
  assert.equal(notices.includes(contentLicense), !localArt)
  assert.equal(notices.includes('Private extended catalogue. Local use only.'), localArt)
  for (const file of ['LICENSE', 'docs/Apache-2.0.txt']) {
    assert(notices.includes(fs.readFileSync(file, 'utf8')), file)
  }
})

test('Distribution contains only the selected artwork and no video publishing entry points', () => {
  const expected = [...new Set(Object.values(sources))].sort()
  const files = fs.readdirSync(buildDir(localArt), { recursive: true }).map(x => x.replaceAll('\\', '/'))
  assert.deepEqual(files.filter(x => x.endsWith('.webp')).sort(), expected)
  assert.equal(files.includes('.local-art'), localArt)
  assert(!files.some(name => /obs\.html|obs\.js|jpeg-worker|\.myshelf$|providers\.json|\.env$/.test(name)))
  if (!localArt) assert(!files.some(name => name.startsWith('assets/rooms/') || name.startsWith('assets/hd/')))
})

if (!localArt && fs.existsSync('artwork/starter')) test('The starter serves the original pack unchanged', async () => {
  const keys = ['kew-wall', 'kew-grain', 'oak',
    'mountain', 'nordic', 'room-sunset', 'room-window', 'room-dusk', 'room-paper',
    ...catalog.map(([key]) => key),
    ...Array.from(hdKeys, hdKey)]
  assert.equal(keys.length, 69)
  for (const key of keys) {
    const url = sources[key]
    const actual = await request('/' + url)
    assert.equal(actual.status, 200)
    assert(actual.data.equals(fs.readFileSync('artwork/starter/' + url.slice(assetRoot.length))), key)
  }
})
