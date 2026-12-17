import { buildDir } from '../scripts/edition.mjs'
import { localArt, sampleArt } from '../client/src/core/edition.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas, Image, loadImage } from '@napi-rs/canvas'
import { hdKey, hdKeys, hdThumb } from '../client/src/core/hd.js'
import { emptyRoom, geometry, newDesign, makeObject } from '../client/src/core/model.js'
import { validate } from '../client/src/editor/storage.js'
import { sources } from '../client/src/renderer/assets.js'
import {
  ensureDesign,
  prepareOutput,
  images,
  imageFor,
  snapshot,
  bounds
} from '../client/src/renderer/scene.js'
import { castOnObject, project, shelfShadow } from '../client/src/renderer/shadows.js'
import { contactSpans, lightSurface } from '../client/src/renderer/physical.js'
import { castOnRoom } from '../client/src/renderer/optics.js'
import { makeField, localLight } from '../client/src/renderer/lighting.js'

global.Image = Image
global.document = { createElement: () => createCanvas(1, 1) }
process.chdir(buildDir(localArt))

if (!sampleArt) test('An original scene loads no HD files. The HD scene includes 30 distinct full sizes and thumbnails.', async () => {
  const doc = newDesign('hd30')
  assert.equal(doc.objects.length, 30)
  assert.deepEqual(new Set(doc.objects.map((o) => o.key)), hdKeys)
  doc.room.hd = false
  await ensureDesign(doc)
  assert(![...images.keys()].some((key) => key.startsWith('hd-')))
  doc.room.hd = true
  await ensureDesign(doc)
  for (const item of doc.objects) {
    const key = item.key
    const hd = imageFor(key, doc.room)
    const base = imageFor(key, { hd: false })
    assert.equal(base, images.get(key))
    assert.equal(hd, images.get(hdKey(key)))
    assert.notEqual(hd, base)
    assert(Math.max(hd.width, hd.height) >= 1024, key)
    const thumb = await loadImage(sources[hdThumb(key)])
    assert.equal(Math.max(thumb.width, thumb.height), 240)
    const b = bounds(item, doc.room)
    assert(Math.abs(b.w / b.h - hd.width / hd.height) < 0.0001, key)
  }
  const large = snapshot(doc, 3840)
  assert.deepEqual([large.width, large.height], [3840, 2160])
})
test('Only visible objects use HD in the output. Layout and SD editor stay unchanged.', async () => {
  const doc = newDesign('kew')
  assert.equal(doc.room.hd, false)
  assert.equal(hdKeys.size, sampleArt ? 11 : 30)
  const lamp = doc.objects.find(o => o.key === 'orange')
  const hidden = doc.objects.find(o => o.key === 'clock')
  hidden.hidden = true
  const original = structuredClone(doc)
  for (const key of hdKeys) images.delete(hdKey(key))
  await ensureDesign(doc)
  assert(![...images.keys()].some(key => key.startsWith('hd-')))
  const before = bounds(lamp, doc.room)
  const { output, fallback } = await prepareOutput(doc)
  assert.equal(fallback, false)
  assert.deepEqual(doc, original)
  assert(!images.has(hdKey('clock')))
  assert.deepEqual(bounds(lamp, output.room), before)
  for (const obj of output.objects) {
    assert(!obj.hidden)
    const key = obj.key
    assert.equal(imageFor(key, doc.room), images.get(key))
    const img = imageFor(key, output.room)
    assert.equal(img, images.get(hdKeys.has(key) ? hdKey(key) : key))
    if (hdKeys.has(key)) assert(Math.max(img.width, img.height) >= 1024, key)
    assert.deepEqual(bounds(obj, output.room), bounds(obj, doc.room))
  }
  const a = snapshot(doc, 960).toBuffer('image/png')
  const b = snapshot(output, 960).toBuffer('image/png')
  assert(!a.equals(b))
  assert(a.equals(snapshot(doc, 960).toBuffer('image/png')))
})
test('A broken HD image falls back to its original and can be retried', async () => {
  const key = 'orange',
    variant = hdKey(key),
    url = sources[variant]
  const doc = newDesign('empty')
  doc.objects = [makeObject(key, 200, 320, 110)]
  images.delete(variant)
  sources[variant] = 'assets/hd/not-there.webp'
  try {
    const { output, fallback } = await prepareOutput(doc)
    assert(fallback)
    assert.equal(imageFor(key, output.room), images.get(key))
  } finally {
    sources[variant] = url
  }
  const retry = await prepareOutput(doc)
  assert(!retry.fallback)
  assert.notEqual(imageFor(key, retry.output.room), images.get(key))
})
if (!sampleArt) test('Old projects keep their explicit direction. The editor ignores legacy manual quality settings.', async () => {
  const legacy = newDesign('hd30')
  delete legacy.room.autoLight
  delete legacy.room.hd
  delete legacy.room.grounding
  legacy.room.direction = 'right'
  const doc = await validate(legacy)
  assert.equal(doc.room.autoLight, false)
  assert.equal(doc.room.direction, 'right')
  assert.equal(doc.room.hd, false)
  assert.equal(doc.room.grounding, 82)
  Object.assign(doc.room, { hd: true, autoLight: true, grounding: 14, contact: 32, match: 77 })
  const roundtrip = await validate(JSON.parse(JSON.stringify(doc)))
  assert.equal(roundtrip.room.hd, false)
  for (const k of ['autoLight', 'grounding', 'contact', 'match', 'arrangement'])
    assert.equal(roundtrip.room[k], doc.room[k])
})
test('Automatic direction responds to light in the opening and nearby lamps. Manual direction wins.', () => {
  const room = { ...emptyRoom(), direction: 'front' }
  const canvas = createCanvas(1920, 1080)
  const ctx = canvas.getContext('2d')
  const box = { cx: 960, cy: 450, w: 360, h: 310 }
  const cell = { x: 0, y: 0, w: 1920, h: 1080 }
  const read = (left, right, lamps = [0, 0, 0, 0]) => {
    ctx.fillStyle = left
    ctx.fillRect(0, 0, 960, 1080)
    ctx.fillStyle = right
    ctx.fillRect(960, 0, 960, 1080)
    return localLight(room, makeField(canvas), cell, box, lamps)
  }
  const warm = read('#ffbe7a', '#553210'),
    cool = read('#103957', '#84d8ff')
  assert(warm.side > 0 && warm.tint > 0)
  assert(cool.side < 0 && cool.tint < 0)
  assert.equal(read('#777', '#777', [0, 0, 0, 1]).direction, 'right')
  room.autoLight = false
  room.direction = 'left'
  assert.equal(read('#111', '#fff', [0, 0, 0, 1]).direction, 'left')
})
test('A cropped mask has a soft falloff on both sides, including outside its original bounds', () => {
  const mask = createCanvas(80, 80)
  mask.getContext('2d').fillRect(0, 0, 80, 80)
  const ctx = createCanvas(160, 160).getContext('2d')
  project(ctx, mask, 80, 80, 80, 80, 0, 8, 1)
  const alpha = (x) => ctx.getImageData(x, 80, 1, 1).data[3]
  for (const x of [34, 125]) assert(alpha(x) > 10 && alpha(x) < 115)
  assert(alpha(80) > 245 && alpha(10) < 2)
})
test('Canvases without filter support also get a soft, padded mask', () => {
  const previous = document.createElement
  const ctx = createCanvas(160, 160).getContext('2d')
  const mask = createCanvas(80, 80)
  mask.getContext('2d').fillRect(0, 0, 80, 80)
  document.createElement = () => {
    const c = createCanvas(1, 1)
    const original = c.getContext('2d')
    c.getContext = () =>
      new Proxy(original, {
        has: (target, key) => key !== 'filter' && key in target,
        get: (target, key) => (typeof target[key] === 'function' ? target[key].bind(target) : target[key])
      })
    return c
  }
  try {
    project(ctx, mask, 80, 80, 80, 80, 0, 8, 1)
  } finally {
    document.createElement = previous
  }
  const alpha = (x) => ctx.getImageData(x, 80, 1, 1).data[3]
  assert(alpha(32) > 10 && alpha(32) < 100 && alpha(80) > 250)
  assert.equal(alpha(32), alpha(127))
})
test('A low planter shades each foot separately and casts away from the light', () => {
  const mask = createCanvas(100, 100)
  const g = mask.getContext('2d')
  g.fillRect(0, 0, 100, 97)
  g.fillRect(10, 97, 18, 3)
  g.fillRect(72, 97, 18, 3)
  const contacts = contactSpans(g.getImageData(0, 0, 100, 100).data, 100, 100)
  assert.equal(contacts.length, 2)
  const room = { ...emptyRoom(), shadow: 100, grounding: 100 }
  const item = makeObject('bonsai', 100, 80, 100)
  const entry = { material: { mask, contacts }, item, box: { w: 100, h: 100 }, room }
  function draw(direction) {
    const ctx = createCanvas(200, 100).getContext('2d')
    ctx.translate(100, 80)
    shelfShadow(ctx, entry, 60, direction * 48)
    return (x, y) => ctx.getImageData(x, y, 1, 1).data[3]
  }
  const right = draw(1), left = draw(-1)
  for (const x of [69, 131]) {
    assert(right(x, 80) > right(100, 80) + 50)
    assert(right(x, 80) > right(x, 85) + 70)
  }
  assert(right(167, 40) > right(33, 40) + 50)
  assert(left(33, 40) > left(167, 40) + 50)
  room.grounding = 0
  assert(draw(1)(69, 80) < right(69, 80) - 50)
  room.shadow = 0
  assert.equal(draw(1)(69, 80), 0)
  room.shadow = 100
  item.mount = 'wall'
  assert.equal(draw(1)(167, 40), 0)
})
test('A lower shelf receives shadows only inside its opening and above its front edge', () => {
  const room = { ...emptyRoom(), shadow: 100, grounding: 100 }
  const row = geometry(room).openings.at(-1)
  const cell = row.cells[0]
  const item = makeObject('clock', cell.x + cell.w - 65, row.floor, 100)
  const mask = createCanvas(100, 100)
  mask.getContext('2d').fillRect(0, 0, 100, 100)
  const box = { w: 100, h: 100, cx: item.x, cy: item.y - 50 }
  const ctx = createCanvas(1920, 1080).getContext('2d')
  const draw = () => {
    ctx.clearRect(0, 0, 1920, 1080)
    castOnRoom(ctx, { item, box, room, row, cell, material: { mask, contacts: [] }, light: { side: 1 } })
  }
  draw()
  const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3]
  assert(alpha(item.x, row.floor - 4) > 30)
  // This pixel is inside the opening but on the receding side panel.
  assert.equal(alpha(cell.x + cell.w - 30, row.floor - 4), 0)
  assert.equal(alpha(cell.x + cell.w + 1, row.floor - 4), 0)
  assert.equal(alpha(item.x, row.lower + 1), 0)
  item.y -= 23
  box.cy -= 23
  draw()
  assert.equal(alpha(item.x, row.floor - 4), 0)
})
test('A shadow falls onto the receiving cutout, leaves holes clear and respects depth and light direction', () => {
  const room = { ...emptyRoom(), shadow: 100, contact: 100, wear: 0, specular: 0 }
  const target = createCanvas(100, 100)
  const ctx = target.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 100, 100)
  ctx.clearRect(7, 55, 8, 16)
  const mask = createCanvas(100, 100)
  mask.getContext('2d').fillRect(0, 0, 100, 100)
  const item = makeObject('clock', 150, 100, 100)
  const box = { w: 100, h: 100, cx: 150, cy: 50 }
  const receiver = { item, room, box, light: { side: 1 } }
  const caster = { item: { ...item, recess: 10 }, box: { ...box, cx: 50 }, material: { mask, id: 1 } }
  const shadows = () => castOnObject(receiver, [receiver, caster])
  assert.equal(shadows().length, 1)
  const result = lightSurface(target, box, item, room, [0, 0, 0, 0], shadows())
  const pixel = (x, y) => result.getContext('2d').getImageData(x, y, 1, 1).data
  assert(pixel(5, 30)[0] < 205)
  assert.equal(pixel(10, 62)[3], 0)
  assert.equal(pixel(88, 30)[0], 255)
  receiver.light.side = -1
  assert.equal(shadows().length, 0)
  receiver.light.side = 1
  caster.item.recess = 100
  assert.equal(shadows().length, 0)
  caster.item.mount = 'wall'
  assert.equal(shadows().length, 0)
})
test('A divider stops light spill. Changes to contact and room matching invalidate an existing render.', async () => {
  const doc = newDesign('empty')
  Object.assign(doc.room, { grain: 0, focus: 0, distortion: 0, aperture: 0 })
  const [left, right] = geometry(doc.room).sections[1].cells
  const floor = geometry(doc.room).sections[1].floor
  const lamp = makeObject('orange', left.x + left.w - 95, floor, 165)
  const target = makeObject('clock', right.x + 90, floor, 145)
  doc.objects = [target, lamp]
  await ensureDesign(doc)
  const crop = () =>
    Buffer.from(
      snapshot(doc)
        .getContext('2d')
        .getImageData(right.x + 4, right.y + 4, 210, right.h - 5).data
    )
  lamp.glow = true
  const lit = crop()
  lamp.glow = false
  assert(lit.equals(crop()))
  doc.room.grounding = 0
  const noContact = crop()
  assert(!noContact.equals(lit))
  doc.room.match = 0
  assert(!noContact.equals(crop()))
  doc.room.match = 75
  doc.room.grounding = 82
  assert(lit.equals(crop()))
  lamp.x = right.x + 239
  const dark = crop()
  lamp.glow = true
  assert(!dark.equals(crop()))
})
