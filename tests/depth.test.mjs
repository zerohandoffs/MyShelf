import { buildDir } from '../scripts/edition.mjs'
import { localArt, openArt } from '../client/src/core/edition.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas, Image } from '@napi-rs/canvas'
import { newDesign, geometry, presets, catalog, makeObject } from '../client/src/core/model.js'
import { activeRoom, profiles, specs, rigDefaults } from '../client/src/depth/rig.js'
import { camera, placement, pointerAt, projectBounds } from '../client/src/depth/camera.js'
import { quad, rasterize } from '../client/src/depth/projector.js'
import { contactDepth } from '../client/src/depth/objects.js'
import { bounds, ensureDesign, snapshot, ready } from '../client/src/renderer/scene.js'
import { validate } from '../client/src/editor/storage.js'
import { removeBoard, moveBoard } from '../client/src/editor/boards.js'
import { hdKeys } from '../client/src/core/hd.js'
global.Image = Image
global.document = { createElement: () => createCanvas(1, 1) }
process.chdir(buildDir(localArt))

if (localArt) test('Kew preserves all thirty placements from HD Collection including supports and rotation', () => {
  const doc = newDesign('kew'),
    old = newDesign(localArt ? 'hd30' : 'empty')
  const withoutId = ({ id, ...rest }) => rest
  assert.equal(doc.schemaVersion, 5)
  assert.deepEqual(doc.objects.map(withoutId), old.objects.map(withoutId))
  assert.deepEqual(new Set(doc.objects.map((o) => o.key)), hdKeys)
  assert(!activeRoom(old.room))
  assert(activeRoom(doc.room))
})
test('Shelf contact follows curved bases and stays within the board', () => {
  const entry = {
    item: makeObject('globe', 520, 940, 200), box: { h: 200 }, world: { z: 65 },
    material: { contacts: [{ x: 0.5, y: 1, width: 0.7 }] }
  }
  const z = contactDepth(entry, 180)
  assert(z > 80 && z < 95)
  assert(contactDepth(entry, 78) < 78)
  entry.item.key = 'radio'
  assert.equal(contactDepth(entry, 180), entry.world.z)
})
test('Inverse camera rays hit each depth plane for all presets and at lens limits', () => {
  const room = newDesign('kew').room
  const views = Object.values(profiles)
  for (const eyeHeight of [85, 190])
    for (const azimuth of [-12, 12])
      for (const fieldAngle of [42, 76]) views.push({ eyeHeight, azimuth, fieldAngle })
  for (const pose of views) {
    const cam = camera({ ...room, ...pose })
    for (const x of [0, 960, 1920])
      for (const y of [0, 540, 1080])
        for (const z of [-8, 0, 124, 252]) {
          const q = cam.project(x, y, z)
          assert(q.w > 384)
          const p = cam.unproject(q, z)
          assert(Math.hypot(p.x - x, p.y - y) < 1e-7)
          const wallPoint = cam.unproject({ x, y }, 252)
          assert(wallPoint.x >= -860 && wallPoint.x <= 1920 + 860)
          assert(wallPoint.y >= -625 && wallPoint.y <= 1080 + 625)
        }
  }
})
test('Crossing eye level reverses the visible face of the middle shelf', () => {
  const room = newDesign('kew').room
  const y = geometry(room).sections[1].lower
  const diff = (profile) => {
    const { project } = camera({ ...room, ...profile })
    return project(960, y, 186).y - project(960, y, 0).y
  }
  assert(diff(profiles.high) < -12)
  assert(diff(profiles.low) > 12)
})
test('The software depth buffer occludes the rear quad even in reverse submission order and preserves holes', () => {
  const tex = (colour, hole) => {
    const c = createCanvas(40, 40),
      g = c.getContext('2d')
    g.fillStyle = colour
    g.fillRect(0, 0, 40, 40)
    if (hole) g.clearRect(15, 15, 10, 10)
    return c
  }
  const list = []
  const add = (image, z) => quad(list, image, [510, 100, z], [1410, 100, z], [1410, 980, z], [510, 980, z])
  add(tex('red', true), 0)
  add(tex('blue', false), 170)
  const ctx = rasterize(list, camera({ ...rigDefaults, ...profiles.centre }), 320, 180).getContext('2d')
  assert.deepEqual([...ctx.getImageData(160, 90, 1, 1).data], [0, 0, 255, 255])
  assert.deepEqual([...ctx.getImageData(193, 90, 1, 1).data], [255, 0, 0, 255])
})
test('V5 imports V4 and clamps invalid Kew controls on load', async () => {
  const old = newDesign(localArt ? 'hd30' : 'empty')
  old.schemaVersion = 4
  assert(!activeRoom((await validate(old)).room))
  const design = newDesign('kew')
  Object.assign(design.room, { eyeHeight: 230, fieldAngle: -1, azimuth: 11, boardDepth: 31, edgeSize: 'bad' })
  const read = await validate(design)
  assert.equal(read.room.eyeHeight, 190)
  assert.equal(read.room.fieldAngle, 42)
  assert.equal(read.room.azimuth, 11)
  assert.equal(read.room.edgeSize, rigDefaults.edgeSize)
  const recovered = await validate(JSON.parse(JSON.stringify(read)))
  for (const key of Object.keys(specs)) assert.equal(read.room[key], recovered.room[key])
  assert.equal(recovered.room.direction, 'right')
})
test('Projected objects can be picked at all four angles. Moving and removing shelves changes the solid planes.', async () => {
  const doc = newDesign('kew')
  await ensureDesign(doc)
  for (const preset of Object.values(profiles)) {
    const room = { ...doc.room, ...preset }
    for (const o of doc.objects) {
      const b = bounds(o, room)
      const projected = projectBounds(o, b, room)
      const position = pointerAt(room, { x: projected.cx, y: projected.cy }, o)
      assert(Math.hypot(position.x - b.cx, position.y - b.cy) < 0.01, o.key)
    }
  }
  const first = doc.objects.find((o) => o.key === 'design')
  const start = placement(first, doc.room)
  moveBoard(doc, structuredClone(doc), 'h:0', 0, 22)
  const moved = placement(
    doc.objects.find((o) => o.key === 'design'),
    doc.room
  )
  assert.equal(moved.row.lower - start.row.lower, 22)
  removeBoard(doc, structuredClone(doc), 'h:0')
  assert.equal(geometry(doc.room).sections.length, 2)
  assert.equal(snapshot(doc, 640).width, 640)
})
test('Camera, shelf depth and edge controls affect pixels. Camera reset is reversible and 4K fills the frame.', async () => {
  const doc = newDesign('kew')
  await ensureDesign(doc)
  const frame = () => snapshot(doc, 640).toBuffer('image/png')
  const first = frame()
  for (const [k, [min]] of Object.entries(specs)) {
    doc.room[k] = min
    assert(!first.equals(frame()), k)
    doc.room[k] = rigDefaults[k]
  }
  assert(first.equals(frame()))
  Object.assign(doc.room, { eyeHeight: 190, azimuth: 12, boardDepth: 42, fieldAngle: 76 })
  const shot = snapshot(doc, 3840)
  assert.equal(shot.height, 2160)
  const ctx = shot.getContext('2d')
  for (const x of [0, 3839])
    for (const y of [0, 2159]) assert.equal(ctx.getImageData(x, y, 1, 1).data[3], 255)
})


if (openArt) test('All 15 Open layouts fit the shelves and use only the 30 paired objects', async () => {
  const scenes = presets.filter(([id]) => id !== 'empty')
  assert.equal(scenes.length, 15)
  assert.deepEqual(new Set(catalog.map(([key]) => key)), hdKeys)
  assert.equal(hdKeys.size, 30)
  const used = new Set()
  for (const [id] of scenes) {
    const doc = newDesign(id)
    const restored = await validate(structuredClone(doc))
    assert.equal(restored.objects.length, doc.objects.length)
    assert.equal(restored.room.arrangement || restored.room.photo, id)
    assert.equal(restored.room.hd, false)
    const { sections } = geometry(doc.room)
    const boxes = []
    for (const o of doc.objects) {
      const box = bounds(o, doc.room)
      const row = sections.find(s => box.cy >= s.y && box.cy <= s.lower)
      assert(row && box.y >= row.y - 2, id + ' height of ' + o.key)
      assert(row.cells.some(c => box.x >= c.x - 2 && box.x + box.w <= c.x + c.w + 2),
        id + ' width of ' + o.key)
      for (const b of boxes) {
        const dx = Math.min(box.x + box.w, b.x + b.w) - Math.max(box.x, b.x)
        const dy = Math.min(box.y + box.h, b.y + b.h) - Math.max(box.y, b.y)
        assert(dx <= 2 || dy <= 3, id + ' overlap ' + o.key + '/' + b.key)
      }
      boxes.push({ ...box, key: o.key })
      used.add(o.key)
    }
    assert(sections.every(row => boxes.some(b => b.cy >= row.y && b.cy <= row.lower)), id)
  }
  assert.deepEqual(used, hdKeys)
  assert.equal(newDesign('empty').objects.length, 0)
})
if (openArt) test('Older Open projects preserve frames, neutral books and editable lettering', async () => {
  const doc = newDesign('empty')
  await ready()
  const keys = ['mountain', 'nordic', 'book', 'sign']
  doc.objects = keys.map((key,i) => makeObject(key, 240 + i * 405, 290, 124))
  doc.room.hd = true
  const saved = await validate(doc)
  assert.deepEqual(saved.objects.map(o => o.key), keys)
  assert.equal(saved.room.hd, false)
})
