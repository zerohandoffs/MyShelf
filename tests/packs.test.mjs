import { test } from 'node:test'
import assert from 'node:assert/strict'
import { port, request } from './http.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdir, mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { createCanvas } from '@napi-rs/canvas'
import { handler } from '../server/index.mjs'
import { packStore } from '../server/packs.mjs'
import { hash, parseCatalogue, webpSize } from '../server/pack-format.mjs'
import { buildPacks } from '../scripts/packs.mjs'
import { registerPacks } from '../client/src/editor/packs.js'
import { findItems } from '../client/src/core/catalogue.js'
import { lookup, resolveObjectKey, presets, newDesign, geometry } from '../client/src/core/model.js'
import { activeRoom, rigTexture } from '../client/src/depth/rig.js'
import { sceneSources } from './template-fixture.mjs'
import { sources } from '../client/src/renderer/assets.js'
import { hdKey, hdKeys } from '../client/src/core/hd.js'

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'myshelf-packs-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'source'), feed = join(root, 'feed'), dir = join(root, 'installed')
  function image(width, color) {
    const canvas = createCanvas(width, width * 2)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'rgb(' + color + ',130,30)'
    ctx.fillRect(0, 0, width, width * 2)
    ctx.clearRect(0, 0, 1 + color % 7, 5)
    return canvas.toBuffer('image/webp', 100)
  }
  async function add(id, count, version = 1, changeHD = false) {
    const pack = { id, name: 'Pack ' + id, version, objects: [] }
    const folder = join(source, id)
    for (const q of ['sd', 'hd']) await mkdir(join(folder, q), { recursive: true })
    for (let i = 0; i < count; i++) {
      const key = 'toy-' + i
      pack.objects.push({ id: key, name: 'Miniature ' + i, category: 'figures', height: 120 })
      await writeFile(join(folder, 'sd', key + '.webp'), image(24, 8 * i))
      await writeFile(join(folder, 'hd', key + '.webp'), image(48, changeHD && !i ? 250 : 8 * i))
    }
    await writeFile(join(folder, 'pack.json'), JSON.stringify(pack))
  }
  return { feed, dir, source, add, publish: () => buildPacks(source, feed) }
}

test('30 objects install offline, one HD change downloads once and the old scene stays intact', async t => {
  const { dir, feed, add, publish } = await fixture(t)
  await add('models', 30)
  const catalogue = await publish()
  const calls = []
  const options = {
    dir, url: 'https://example.invalid/art',
    request: async (url, init) => {
      assert.equal(url.origin, 'https://example.invalid')
      assert.equal(init.redirect, 'error')
      assert.equal(init.credentials, 'omit')
      assert(url.pathname.startsWith('/art/'))
      calls.push(url.pathname)
      return new Response(await readFile(join(feed, url.pathname.slice(5))))
    }
  }
  const store = packStore(options)
  assert.deepEqual(await store.list(), { packs: [], objects: [], templates: [] })
  assert.equal(calls.length, 0)
  const report = await store.check()
  assert.equal(report.updates[0].added, 30)
  assert.deepEqual(calls, ['/art/catalogue.json'])
  const selection = { ids: ['models'], revision: report.revision }
  const first = await store.install(selection)
  assert.equal(first.objects.length, 30)
  const original = first.objects[0]
  registerPacks(first, [])
  assert.equal(findItems({ group: 'pack-models', query: 'miniature', category: 'figures' }).length, 30)
  assert.equal(lookup.get(original.key)[4], 120)
  assert(hdKeys.has(original.key))
  assert.equal(sources[original.key], '/object-packs/' + original.sd + '.webp')
  assert.equal(sources[hdKey(original.key)], '/object-packs/' + original.hd + '.webp')
  const offline = packStore({ ...options, request: () => assert.fail('No network on startup') })
  assert.deepEqual(await offline.list(), first)
  assert.equal(hash(await readFile(await offline.file(original.hd))), original.hd)
  assert.deepEqual((await store.check()).updates, [])
  await assert.rejects(store.install(selection), /stale/)
  await add('models', 30, 2, true)
  const second = await publish()
  assert.notEqual(second.packs[0].objects[0].hd.hash, catalogue.packs[0].objects[0].hd.hash)
  const delta = await store.check()
  assert.equal(delta.updates[0].updated, 1)
  assert.equal(delta.updates[0].added, 0)
  assert.equal(delta.updates[0].bytes, second.packs[0].objects[0].hd.bytes)
  calls.length = 0
  const updated = await store.install({ ...selection, revision: delta.revision })
  assert.equal(calls.filter(path => path.endsWith('.webp')).length, 1)
  const favs = registerPacks(updated, [original.key])
  const items = findItems({ group: 'packs', query: '', category: 'all' })
  assert.equal(items.length, 30)
  assert(!items.some(([key]) => key === original.key))
  assert.equal(resolveObjectKey(original.key), original.key)
  assert.notEqual(favs[0], original.key)
  assert.equal(resolveObjectKey('pack-models--toy-0--oldhash'), favs[0])
  assert.equal(hash(await readFile(await store.file(original.hd))), original.hd)
  assert.deepEqual((await store.check()).updates, [])
  await rm(await store.file(original.sd))
  const repair = await store.check()
  assert.equal(repair.updates[0].updated, 1)
  await store.install({ ...selection, revision: repair.revision })
  assert.deepEqual((await store.check()).updates, [])
})

test('Partial downloads never activate, broken source pairs and version reuse are rejected', async t => {
  const { dir, feed, source, add, publish } = await fixture(t)
  await add('toys', 2)
  const catalogue = await publish()
  const store = packStore({ dir, feed, url: '' })
  const { revision } = await store.check()
  const file = catalogue.packs[0].objects[0].hd
  const path = join(feed, 'files', file.hash + '.webp')
  const original = await readFile(path)
  await writeFile(path, Buffer.alloc(file.bytes))
  await assert.rejects(store.install({ revision, ids: ['toys'] }), /checksum/)
  assert.deepEqual(await store.list(), { objects: [], packs: [], templates: [] })
  assert.equal(await store.file(catalogue.packs[0].objects[0].sd.hash), null)
  await writeFile(path, original)
  const retry = await store.check()
  const cancelled = AbortSignal.abort()
  await assert.rejects(store.install({ revision: retry.revision, ids: ['toys'] }, cancelled), /aborted/i)
  await store.install({ revision: retry.revision, ids: ['toys'] })
  assert.equal((await store.list()).objects.length, 2)
  const before = await readdir(join(feed, 'files'))
  await add('toys', 2, 1, true)
  await assert.rejects(publish(), /version-conflict/)
  assert.deepEqual(await readdir(join(feed, 'files')), before)
  await add('toys', 1, 2)
  await assert.rejects(publish(), /missing-objects/)
  await rm(join(source, 'toys', 'sd', 'toy-0.webp'))
  await assert.rejects(publish(), /ENOENT/)
  const pack = catalogue.packs[0]
  for (const bad of [{ id: '../test' }, { objects: [...pack.objects, pack.objects[0]] },
    { objects: [{ ...pack.objects[0], hd: { hash: 'a', bytes: 30 } }] }]) {
    assert.throws(() => parseCatalogue({ schema: 1, packs: [{ ...pack, ...bad }] }))
  }
  assert.throws(() => webpSize(Buffer.alloc(120)))
  await assert.rejects(packStore({ dir, url: 'http://example.invalid' }).check(), /invalid-source/)
})

test('Local pack API checks origin, supports selected packs and serves installed files only', async t => {
  const { dir, feed, add, publish } = await fixture(t)
  const store = packStore({ dir, feed, url: '' })
  assert.deepEqual((await store.check()).updates, [])
  await add('trains', 2)
  await add('robots', 1)
  const catalogue = await publish()
  const serve = handler({ port, packs: store })
  const get = url => request(url, { serve })
  const post = (action, data) => request('/api/packs/' + action,
    { method: 'POST', serve, body: JSON.stringify(data) })
  assert.equal((await request('/api/packs', { serve, headers: { 'x-myshelf': '' } })).status, 403)
  assert.equal((await request('/api/packs/install', { serve, method: 'POST',
    headers: { origin: 'https://other.invalid' } })).status, 403)
  const report = JSON.parse((await post('check')).data)
  assert.equal(report.updates.length, 2)
  const id = catalogue.packs.find(p => p.id === 'trains').objects[0].sd.hash
  const url = '/object-packs/' + id + '.webp'
  assert.equal((await get(url)).status, 404)
  const response = await post('install', { ids: ['trains'], revision: report.revision })
  assert.equal(response.status, 200)
  assert.equal(JSON.parse(response.data).objects.length, 2)
  assert.equal(JSON.parse((await get('/api/packs')).data).packs[0].id, 'trains')
  assert.equal(JSON.parse((await post('check')).data).updates.length, 1)
  const file = await get(url)
  assert.equal(file.headers['Content-Type'], 'image/webp')
  assert.equal(hash(file.data), id)
  assert.equal((await get('/object-packs/installed.json')).status, 404)
})

test('Room and Custom packs install dependencies exactly once and retain old calibrations', async t => {
  const { dir, feed, source, add, publish } = await fixture(t)
  await sceneSources(source, 'trains/toy-0')
  await assert.rejects(publish(), /missing-dependency/)
  await add('trains', 2)
  await add('unrelated', 1)
  const catalogue = await publish()
  const store = packStore({ dir, feed, url: '' })
  const first = await store.check()
  const rooms = first.updates.find(p => p.kind === 'rooms')
  assert.equal(rooms.added, 2)
  assert.deepEqual(rooms.requires, ['trains'])
  assert.equal(rooms.parallax, true)
  const layout = catalogue.packs.find(p => p.kind === 'rooms').templates[0].layout
  layout.backing[1][1] = 12345
  assert.throws(() => parseCatalogue(catalogue), /invalid-catalogue/)
  const result = await store.install({ revision: first.revision, ids: ['studio-rooms'] })
  assert.equal(result.objects.length, 2)
  assert.equal(result.templates.length, 2)
  assert(!result.packs.some(p => p.id === 'unrelated'))
  const originalCount = presets.length
  registerPacks(result, [])
  registerPacks(result, [])
  assert.equal(presets.length, originalCount + 2)
  const [photo, studio] = result.templates
  const day = newDesign(photo.key)
  assert.equal(day.room.light, 73)
  assert.equal(geometry(day.room).sections.length, 2)
  assert.equal(day.objects[0].key, result.objects[0].key)
  assert.equal(day.objects[0].recess, 45)
  assert.equal(activeRoom(day.room), false)
  const loft = newDesign(studio.key)
  assert(activeRoom(loft.room))
  assert.equal(loft.room.eyeHeight, 156)
  for (const layer of ['wall', 'grain'])
    assert.equal(sources[rigTexture(loft.room, layer)], '/object-packs/' + studio.assets[layer].hash + '.webp')
  const next = await store.check()
  assert.deepEqual(next.updates.find(p => p.kind === 'custom').requires, [])
  const withCustom = await store.install({ revision: next.revision, ids: ['open-layouts'] })
  registerPacks(withCustom, [])
  const custom = withCustom.templates.find(t => t.kind === 'custom')
  const editable = newDesign(custom.key)
  editable.room.heights[0] = 0.4
  assert.equal(newDesign(custom.key).room.heights[0], 0.42)
  assert.equal(editable.room.photo, null)
  await sceneSources(source, 'trains/toy-0', 2)
  await publish()
  const delta = await store.check()
  assert.equal(delta.updates.find(p => p.kind === 'rooms').updated, 1)
  await store.install({ revision: delta.revision, ids: ['studio-rooms'] })
  await rm(feed, { recursive: true })
  const offline = packStore({ dir, feed, url: '' })
  const latest = await offline.list()
  registerPacks(latest, [])
  assert.equal(presets.length, originalCount + 3)
  assert.equal(newDesign(photo.key).room.light, 73)
  assert(!presets.some(([key]) => key === photo.key))
  assert.equal(newDesign(presets.find(([, name]) => name === photo.name)[0]).room.light, 74)
  assert(await offline.file(photo.assets.plate.hash))
})
