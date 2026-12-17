import { W, geometry, isSpine } from '../core/model.js'
import { customType, lettering } from '../renderer/lettering.js'
import { prepareItem, lens, flushMaterialCache } from '../renderer/optics.js'
import { camera, placement } from './camera.js'
import { rigTexture } from './rig.js'
import { emptyWall, roomMeshes } from './room.js'
import { objectMeshes } from './objects.js'
import { rasterize } from './projector.js'

// Lens motion changes only the projection. Wall light, cutouts, their masks
// and the cabinet surfaces are retained until the corresponding inputs change.
let key, pieces, base, wallKey, frame, frameKey
export function drawStudio(ctx, doc, images, bounds, imageFor, revision) {
  const { room, objects } = doc
  const { width, height } = ctx.canvas,
    scale = width / W
  const {
    eyeShiftX,
    eyeShiftY,
    eyeHeight,
    azimuth,
    fieldAngle,
    focus,
    grain,
    cameraOptics,
    tintShift,
    splitWarmth,
    crop,
    viewX,
    viewY,
    warmth,
    falloff,
    light,
    distortion,
    ...model
  } = room
  const roomKey = JSON.stringify([
    room.arrangement,
    room.heights,
    room.boards,
    room.mirrored,
    room.edgeSize,
    room.boardDepth,
    room.led,
    room.finish,
    room.direction,
    room.custom
  ])
  const next = JSON.stringify([model, room.cameraLight ? falloff : 0, objects, revision, scale > 1 ? 2 : 1])
  if (key !== next) {
    const rows = geometry(room).sections
    if (wallKey !== roomKey) {
      base = emptyWall(room, rows, images.get(rigTexture(room, 'wall')))
      wallKey = roomKey
      flushMaterialCache()
    }
    const entries = [],
      groups = new Map()
    for (const o of objects) {
      if (o.hidden) continue
      const img =
        customType(o.key) || isSpine(o.key) ? lettering(o, images.get(o.key)) : imageFor(o.key, room)
      if (!img) continue
      const world = placement(o, room, rows),
        row = world.row
      if (!groups.has(row)) groups.set(row, [])
      const group = groups.get(row)
      const e = { item: o, box: bounds(o, room), world, img, row, cell: row.cells[0], group }
      group.push(e)
      entries.push(e)
    }
    const style = { ...room, photo: 'kew' }
    for (const e of entries) prepareItem(e, style, Math.max(1, scale), base.field, images.get(e.item.inset))
    const list = []
    roomMeshes(list, room, rows, entries, images, base.base, Math.max(1, scale))
    objectMeshes(list, entries, room, rows)
    key = next
    pieces = list
    frameKey = null
  }
  const view = [width, height, eyeHeight, azimuth, fieldAngle, eyeShiftX, eyeShiftY].join('/')
  if (view !== frameKey) {
    frame = rasterize(pieces, camera(room), width, height)
    frameKey = view
  }
  lens(ctx, room, frame, scale)
}
