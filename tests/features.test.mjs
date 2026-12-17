import { buildDir } from '../scripts/edition.mjs'
import { localArt } from '../client/src/core/edition.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { makePlan, fitPlan } from '../client/src/designer/plan.js'
import { edgeMatte, cropBounds, clearPatch } from '../client/src/vision/matte.js'
import { copyMask } from '../client/src/vision/segment.js'
import { meter, backgroundDifference } from '../client/src/vision/light.js'
import { images, bounds } from '../client/src/renderer/scene.js'
import { neighbourLight, materialOf } from '../client/src/renderer/physical.js'
import { restoreDetail } from '../client/src/finish/restoration.js'
import { lookup } from '../client/src/core/model.js'

test('import rejects external images, mixed data and duplicate catalogue keys before decoding', async () => {
  const project = { name: 'Test', objects: [], room: {} }
  for (const src of ['https://example.invalid/image.png', 'data:image/png;base64,AAAA" alt="',
    'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,']) {
    await assert.rejects(validate({ ...project, uploads: [{ key: 'upload-example', src }] }), /Invalid upload/)
  }
  await assert.rejects(validate({ ...project, uploads: [{ key: 'ring', src: 'data:image/png;base64,AAAA' }] }),
    /Invalid upload/)
})

if (localArt) test('personalised layouts respect real widths, cells, themes, density and exclusion', async () => {
  for (const room of ['window', 'dusk', 'sunset', 'paper'])
    for (const density of ['sparse', 'normal', 'rich']) {
      const plan = makePlan({ room, density, prompt: 'Diving, basketball and travel' })
      for (const o of plan.doc.objects)
        if (!images.has(o.key)) images.set(o.key, await loadImage(buildDir(localArt) + '/assets/objects/' + o.key + '.webp'))
      const doc = fitPlan(plan, bounds),
        keys = doc.objects.map((o) => o.key)
      assert.equal(keys.length, new Set(keys).size)
      assert(keys.includes('hobby-01'))
      assert(keys.includes('sport-02'))
      for (const { objects, cell } of plan.bins) {
        let right = cell.x
        for (const obj of objects) {
          const box = bounds(obj)
          assert(box.x >= right - 1)
          assert(box.y >= cell.y - 3, room + ' ' + obj.key)
          right = box.x + box.w
          assert(right < cell.x + cell.w)
        }
      }
    }
  const none = makePlan({ prompt: 'A study with no books' })
  assert(!none.doc.objects.some((o) => lookup.get(o.key)[3] === 'books'))
  assert.equal(makePlan({ prompt: 'Basketball at night' }).doc.room.photo, 'dusk')
  assert.equal(makePlan({ prompt: 'Warm jazz' }).doc.room.photo, 'sunset')
})
test('matte keeps white interior and removes connected white backdrop', () => {
  const w = 40,
    h = 32,
    rgba = new Uint8ClampedArray(w * h * 4).fill(255)
  for (let y = 5; y < 27; y++)
    for (let x = 8; x < 30; x++) if (x !== 19 || y !== 10) rgba[(y * w + x) * 4] = 0
  const alpha = edgeMatte(rgba, w, h)
  assert.equal(alpha[0], 0)
  assert.equal(alpha[10 * w + 19], 255)
  assert.deepEqual(cropBounds(alpha, w, h), { x: 8, y: 5, width: 22, height: 22 })
  assert.equal(cropBounds(new Uint8Array(w * h), w, h), null)
})
test('video mattes, side lighting, warmth and blank frame rejection', () => {
  const w = 100,
    h = 60,
    frame = new Uint8ClampedArray(w * h * 4),
    mask = new Float32Array(w * h)
  assert.equal(meter(frame, mask, w, h), null)
  for (let y = 10; y < h; y++)
    for (let x = 30; x < 70; x++) {
      const n = y * w + x,
        v = x < 50 ? 180 : 90
      mask[n] = 1
      frame.set([v, v - 14, v - 48, 255], n * 4)
    }
  const light = meter(frame, mask, w, h)
  assert.equal(light.direction, 'left')
  assert(light.warmth > 45)
  const diff = backgroundDifference(frame, new Uint8ClampedArray(frame.length))
  assert.equal(diff[0], 0)
  assert.equal(diff[35 * w + 44], 1)
  const copy = copyMask(
    { confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => mask }] },
    w / 2,
    h / 2
  )
  assert.equal(copy.length, (w * h) / 4)
  assert.equal(copy[(15 * w) / 2 + 23], 1)
})
test('nearby lamps add warmth, objects on the light side cast stronger shadows', () => {
  const a = { recess: 45 },
    b = { recess: 37 }
  const box = { cx: 25, y: 5, h: 90, w: 45 },
    target = { ...box, cx: 78 }
  const others = [{ item: b, box }]
  const light = (direction) => neighbourLight(a, target, others, { direction, contact: 80 })
  assert(light('left')[0] > light('right')[0])
  b.glow = true
  assert(light('left')[2] > 0.6)
  assert.equal(materialOf(localArt ? 'tin-01' : 'clock'), 'metal')
  assert.equal(materialOf(localArt ? 'wood-02' : 'jug'), localArt ? 'wood' : 'ceramic')
})
test('local filter preserves alpha, dimensions, and bounded changes', () => {
  const data = Uint8ClampedArray.from({ length: 24 * 20 * 4 }, (_, i) => i % 256)
  const out = restoreDetail(data.slice(), 24, 20)
  assert.notDeepEqual(out, data)
  assert.equal(out.length, data.length)
  for (let i = 0; i < out.length; i++) assert(Math.abs(out[i] - data[i]) <= (i % 4 === 3 ? 0 : 18))
})

test('a clicked gap clears independently of matching paint, corners and prior brush strokes', () => {
  const w = 12,
    h = 11,
    rgba = new Uint8ClampedArray(w * h * 4).fill(255)
  for (let y = 1; y < 10; y++) {
    for (let x = 1; x < 11; x++) {
      const gap = x >= 4 && x <= 7 && y >= 4 && y <= 8
      const whiteDetail = x === 3 && y === 3
      if (!gap && !whiteDetail) rgba.set([60, 40, 35, 255], (y * w + x) * 4)
    }
  }
  const base = edgeMatte(rgba, w, h)
  assert.equal(base[5 * w + 6], 255)
  for (let x = 4; x < 8; x++) base[7 * w + x] = 0
  const next = clearPatch(rgba, base, w, h, 5, 5, 32)
  assert.equal(next[5 * w + 6], 0)
  assert.equal(next[4 * w + 4], 0)
  assert.equal(next[3 * w + 3], 255)
  assert.equal(next[5 * w + 8], 255)
  assert.equal(next[8 * w + 6], 255)
  assert.equal(next[0], 0)
  assert.equal(base[5 * w + 6], 255)
  assert.equal(clearPatch(rgba, next, w, h, 5, 5, 32), next)
  assert.equal(clearPatch(rgba, next, w, h, -1, 5, 32), next)
  assert.deepEqual(cropBounds(next, w, h), cropBounds(base, w, h))
})
test('patch tolerance uses the clicked colour, fades the boundary and respects existing alpha', () => {
  const rgba = new Uint8ClampedArray([255, 245, 235, 225, 220, 215, 205, 255].flatMap((v) => [v, v, v, 255]))
  const base = new Uint8ClampedArray(8).fill(255)
  base[4] = 100
  const next = clearPatch(rgba, base, 8, 1, 0, 0, 30)
  assert.deepEqual([...next.slice(0, 4)], [0, 0, 0, 0])
  assert(next[4] > 0 && next[4] < 100)
  assert.deepEqual([...next.slice(5)], [255, 255, 255])
  assert.deepEqual([...clearPatch(rgba, base, 8, 1, 0, 0, 0)], [0, 255, 255, 255, 100, 255, 255, 255])
  const narrow = clearPatch(rgba, base, 4, 2, 0, 0, 10)
  assert.equal(narrow[7], 255)
  const wrap = clearPatch(rgba, base, 4, 2, 3, 0, 6)
  assert.equal(wrap[4], 100)
})

import { geometry, newDesign, makeObject } from '../client/src/core/model.js'
import { rowsAt } from '../client/src/core/compartments.js'
import { rooms, seat, SX, SY } from '../client/src/core/interiors.js'
import { roomPlate } from '../client/src/renderer/optics.js'
import { copy, snap } from '../client/src/editor/editor.js'
import { editPanel, insertBoard, moveBoard, removeBoard } from '../client/src/editor/boards.js'
import { mountObject, dropLength, suspend } from '../client/src/editor/mounts.js'
import { validate } from '../client/src/editor/storage.js'
import { contactSpans } from '../client/src/renderer/physical.js'
const closeEnough = (a, b) => assert(Math.abs(a - b) < 0.001, a + ' != ' + b)

if (localArt) test('shelf movement, custom divider removal and insertion keep neighbouring fronts in place', async () => {
  const d = newDesign('studio')
  d.objects = []
  const original = geometry(d.room).sections
  moveBoard(d, copy(d), 'v:0:0', 93, 0)
  let rows = geometry(d.room).sections
  closeEnough(rows[0].cells[1].x, original[0].cells[1].x + 93)
  closeEnough(rows[0].cells[2].x, original[0].cells[2].x)
  removeBoard(d, copy(d), 'v:0:1')
  rows = geometry(d.room).sections
  assert.equal(rows[0].n, original[0].n - 1)
  closeEnough(rows[0].cells[1].x, original[0].cells[1].x + 93)
  closeEnough(rows[0].cells[2].x, original[0].cells[3].x)
  moveBoard(d, copy(d), 'h:0', 0, 55)
  rows = geometry(d.room).sections
  closeEnough(rows[0].lower, original[0].lower + 55)
  const spared = rows[0]
  removeBoard(d, copy(d), 'h:1')
  closeEnough(geometry(d.room).sections[0].lower, spared.lower)
  insertBoard(d, copy(d))
  closeEnough(geometry(d.room).sections[0].lower, spared.lower)
  assert.equal(d.room.rows, 3)
  images.set('oak', {})
  const loaded = await validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(geometry(loaded.room), geometry(d.room))
})

if (localArt) test('all photo fronts can be removed, reopened and restored individually in mirrored rooms', async () => {
  for (const photo of ['window', 'sunset', 'dusk', 'paper']) {
    const d = newDesign(photo)
    d.room.mirrored = true
    d.objects = []
    images.set('room-' + photo, {})
    const initial = geometry(d.room).sections
    moveBoard(d, copy(d), 'h:1', 0, 33)
    removeBoard(d, copy(d), 'h:0')
    closeEnough(geometry(d.room).sections[0].lower, initial[1].lower + 33)
    while (d.room.rows > 1) removeBoard(d, copy(d), 'h:0')
    const loaded = await validate(JSON.parse(JSON.stringify(d)))
    assert.equal(geometry(loaded.room).sections.length, 1)
    assert.deepEqual(loaded.room.boards, [initial.length - 1])
    for (let i = initial.length - 2; i >= 0; i--) insertBoard(loaded, copy(loaded), i)
    assert.deepEqual(geometry(loaded.room).sections, initial)
    d.room.boards = [99, -1, 1, 1, initial.length - 1]
    assert.equal((await validate(d)).room.rows, initial.length)
  }
})

if (localArt) test('hung items track the underside, wall items and locked items stay put, mounts survive reload', async () => {
  const d = newDesign('studio')
  let row = geometry(d.room).sections[1]
  const hanging = makeObject('camera', 200, row.floor, 95)
  const wall = makeObject('stack', 680, row.floor, 90)
  const fixed = makeObject('stack', 1250, row.floor, 90)
  fixed.locked = true
  d.objects = [hanging, wall, fixed]
  for (const o of d.objects) if (!images.has(o.key)) images.set(o.key, { width: 120, height: 100 })
  mountObject(hanging, d.room, 'hang')
  mountObject(wall, d.room, 'wall')
  suspend(hanging, row, 53)
  const before = copy(d)
  moveBoard(d, before, 'h:0', 0, -55)
  row = geometry(d.room).sections[1]
  closeEnough(hanging.y, before.objects[0].y - 55)
  closeEnough(dropLength(hanging, row), 53)
  assert.deepEqual(wall, before.objects[1])
  assert.deepEqual(fixed, before.objects[2])
  assert.equal(snap(wall, d, 300, true), null)
  const loaded = await validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(
    loaded.objects.map((o) => o.mount),
    ['hang', 'wall', undefined]
  )
  removeBoard(d, copy(d), 'h:0')
  assert.equal(d.objects.length, 3)
  closeEnough(dropLength(hanging, geometry(d.room).sections[0]), 53)
  mountObject(hanging, d.room, 'shelf')
  closeEnough(hanging.y, geometry(d.room).sections[0].floor)
})
test('separate feet leave a gap in contact shadows', () => {
  const w = 100,
    h = 100,
    data = new Uint8ClampedArray(4 * w * h)
  for (let y = 60; y < h; y++)
    for (let x = 10; x < 90; x++) if (x < 25 || x >= 75) data[(y * w + x) * 4 + 3] = 255
  const spans = contactSpans(data, w, h)
  assert.equal(spans.length, 2)
  assert.equal(spans[0].width, 0.15)
  assert.equal(spans[1].x, 0.825)
  assert.deepEqual(contactSpans(new Uint8Array(data.length), w, h), [])
})

if (localArt) test('designer respects a changed structure, mounted objects and personal space', () => {
  const d = newDesign('studio')
  d.objects = []
  removeBoard(d, copy(d), 'h:0')
  moveBoard(d, copy(d), 'v:0:0', 100, 0)
  const wall = makeObject('camera', 300, 310, 185)
  wall.mount = 'wall'
  const locked = makeObject('stack', 845, 240, 95)
  locked.locked = true
  d.objects = [wall, locked, makeObject('book', 1400, 280, 80), makeObject('bowl', 1740, 300, 150)]
  const original = copy(d)
  const plan = makePlan({ room: 'current', current: d, measure: bounds, prompt: 'Basketball and diving' })
  const result = fitPlan(plan, bounds)
  assert.equal(plan.retained, 3)
  assert.deepEqual(d, original)
  assert.deepEqual(d.room, result.room)
  assert.deepEqual(result.objects.slice(0, 3), original.objects.slice(0, 3))
  assert(result.objects.length > 4)
  for (const o of result.objects.slice(3)) {
    const b = bounds(o),
      reserved = bounds(wall)
    if (b.y < wall.y) assert(b.x >= reserved.x + reserved.w || b.x + b.w <= reserved.x)
  }
})

if (localArt) test('moving a single panel preserves its neighbours, hanging drop, and the local support after saving', async () => {
  for (const preset of ['studio', 'window', 'paper', 'dusk']) {
    const d = newDesign(preset)
    d.objects = []
    if (d.room.photo) images.set('room-' + preset, {})
    images.set('oak', {})
    images.set('camera', { width: 100, height: 100 })
    for (const mirrored of d.room.photo ? [false, true] : [false]) {
      d.room.mirrored = mirrored
      delete d.room.parts
      const base = geometry(d.room),
        [top, below] = base.sections
      const at = (row, c) => {
        const cell = row.cells[c],
          x = cell.x + cell.w / 2
        return makeObject('camera', x, seat(row, x), 45)
      }
      d.objects = [at(top, 0), at(below, 0), at(top, 1), at(below, 1)]
      mountObject(d.objects[1], d.room, 'hang')
      const original = copy(d)
      moveBoard(d, original, 'h:0:0', 0, 90)
      assert.equal(d.room.parts['0:0'], 90)
      closeEnough(d.objects[0].y, original.objects[0].y + 90)
      closeEnough(d.objects[1].y, original.objects[1].y + 90)
      assert.deepEqual(d.objects.slice(2), original.objects.slice(2))
      const adjacent = rowsAt(geometry(d.room), d.objects[2].x)
      closeEnough(adjacent[0].floor, top.floor)
      const loaded = await validate(JSON.parse(JSON.stringify(d)))
      assert.deepEqual(loaded.room.parts, d.room.parts)
      const o = loaded.objects[0]
      const floor = seat(rowsAt(geometry(loaded.room), o.x)[0], o.x)
      o.y = floor - 3
      closeEnough(snap(o, loaded, 5, true), floor)
      assert.equal(o.y, floor)
    }
  }
})

if (localArt) test('deleted fronts produce one opening only in their own bay and can be restored independently', async () => {
  const d = newDesign('paper')
  const original = geometry(d.room)
  const cell = original.sections[0].cells[2]
  const x = cell.x + cell.w / 2
  d.objects = original.sections.map((r) => makeObject('camera', x, seat(r, x), 52))
  for (const r of [1, 0, 2]) removeBoard(d, copy(d), 'h:' + r + ':2')
  const g = geometry(d.room)
  assert.equal(g.openings.length, original.openings.length - 3)
  assert.equal(rowsAt(g, x).length, 1)
  assert.equal(rowsAt(g, 180).length, 4)
  assert.equal(d.objects.length, 4)
  for (const obj of d.objects) closeEnough(obj.y, seat(g.sections[3], obj.x, obj.recess))
  const loaded = await validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(loaded.room.parts, d.room.parts)
  editPanel(loaded, copy(loaded), '1:2', 'restore')
  moveBoard(loaded, copy(loaded), 'h:1:2', 0, -9999)
  let actual = rowsAt(geometry(loaded.room), x)
  assert.equal(actual.length, 2)
  assert(actual[0].h >= 79.99)
  assert(loaded.room.parts['1:2'] < -200)
  editPanel(loaded, copy(loaded), '0:2', 'restore')
  actual = rowsAt(geometry(loaded.room), x)
  assert.equal(actual.length, 3)
  assert(actual.every((r) => r.h >= 79.99))
})

if (localArt) test('a custom upright moves with its attached segment and invalid part records are discarded', async () => {
  const d = newDesign('studio')
  d.objects = []
  moveBoard(d, copy(d), 'h:0:1', 0, 124)
  removeBoard(d, copy(d), 'h:1:1')
  moveBoard(d, copy(d), 'v:1:0', 38, 0)
  const g = geometry(d.room)
  const x = g.sections[0].cells[1].x
  for (const row of g.sections) closeEnough(row.cells[1].x, x)
  assert.equal(rowsAt(g, x + 40).length, 2)
  closeEnough(g.slots[0][1].lower, g.sections[0].lower + 124)
  d.room.parts['99:5'] = null
  d.room.parts['2:0'] = null
  d.room.parts['0:0'] = '400'
  const loaded = await validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(loaded.room.parts, { '0:1': 124, '1:1': null })
})

if (localArt) test('open photo shelves travel beyond the old limit, leaving usable openings across restore and reload', async () => {
  const d = newDesign('sunset')
  d.objects = []
  images.set('room-sunset', {})
  moveBoard(d, copy(d), 'h:0', 0, 138)
  assert.equal(d.room.heights[0], 138)
  removeBoard(d, copy(d), 'h:1')
  moveBoard(d, copy(d), 'h:0', 0, 999)
  const loaded = await validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(loaded.room.heights, d.room.heights)
  insertBoard(loaded, copy(loaded), 1)
  assert(geometry(loaded.room).openings.every((r) => r.h >= 79.99))
})

// Native canvas interpolation can differ by one channel level after a translation.
const sameFront = (before, after) => before.every((v, i) => Math.abs(v - after[i]) <= 1)

function plateCanvas(t, scale = 1) {
  globalThis.document = { createElement: () => createCanvas(1, 1) }
  t.after(() => {
    delete globalThis.document
  })
  const ctx = createCanvas(1920 * scale, 1080 * scale).getContext('2d')
  ctx.scale(scale, scale)
  return {
    paint: (doc, img) => roomPlate(ctx, doc.room, img),
    pixels: (x, y, w, h) => Buffer.from(ctx.getImageData(x * scale, y * scale, w * scale, h * scale).data)
  }
}

if (localArt) test('cabinet headers stay fixed and the front and underside translate together at both render scales', async (t) => {
  for (const scale of [1, 2]) {
    const { paint, pixels } = plateCanvas(t, scale)
    for (const key of ['window', 'dusk', 'paper']) {
      const p = rooms[key]
      const img = await loadImage(buildDir(localArt) + '/assets/rooms/' + key + '.webp')
      const original = newDesign(key)
      original.objects = []
      const x = Math.ceil(p.cells[0][0] * SX) + 10
      const header = () => pixels(x, 0, 300, Math.floor(p.backing[0][0] * SY))
      const base = () => pixels(x, Math.ceil(p.backing.at(-1)[1] * SY), 300, 100)
      const front = (dy) => pixels(x, Math.round(p.shelves[0][1] * SY) + dy, 300, 30)
      paint(original, img)
      const top = header(),
        bottom = base(),
        board = front(0)
      for (const [id, dy] of [
        ['h:0:0', 120],
        ['h:0', -120]
      ]) {
        const doc = copy(original)
        moveBoard(doc, original, id, 0, dy)
        paint(doc, img)
        assert(top.equals(header()), key + ' header ' + id)
        assert(bottom.equals(base()), key + ' base ' + id)
        assert(sameFront(board, front(dy)), key + ' front ' + id)
        assert(!board.equals(front(0)))
      }
      const merged = copy(original)
      removeBoard(merged, original, 'h:0:0')
      moveBoard(merged, copy(merged), 'h:1:0', 0, -999)
      paint(merged, img)
      assert(top.equals(header()), key + ' merged header')
      assert(bottom.equals(base()), key + ' merged base')
    }
  }
})

if (localArt) test('moving a floating shelf across a removed neighbour leaves the sunlit wall in place', async (t) => {
  const { paint, pixels } = plateCanvas(t)
  const img = await loadImage(buildDir(localArt) + '/assets/rooms/sunset.webp')
  const d = newDesign('sunset')
  d.objects = []
  paint(d, img)
  const top = pixels(0, 0, 1600, 215)
  const base = pixels(0, 879, 1600, 180)
  const board = pixels(100, 295, 1200, 25)
  removeBoard(d, copy(d), 'h:1')
  moveBoard(d, copy(d), 'h:0', 0, 145)
  paint(d, img)
  const exposed = pixels(0, 210, 1600, 200)
  assert(!board.equals(pixels(100, 295, 1200, 25)))
  moveBoard(d, copy(d), 'h:0', 0, 999)
  paint(d, img)
  const dy = d.room.heights[0]
  assert(dy > 340)
  assert(sameFront(board, pixels(100, 295 + dy, 1200, 25)))
  assert(top.equals(pixels(0, 0, 1600, 215)))
  assert(exposed.equals(pixels(0, 210, 1600, 200)))
  assert(base.equals(pixels(0, 879, 1600, 180)))
})
