import { rowsAt } from '../core/compartments.js'
import { anchor, cellAt, geometry, nearestRow, clamp } from '../core/model.js'
import { seat } from '../core/interiors.js'
import { bounds } from '../renderer/scene.js'

export function opening(o, rows) {
  const { cy } = bounds(o)
  return rows.find((r) => cy >= r.y && cy < r.lower) || nearestRow(rows, cy)
}

// Top and bottom of the rotated silhouette's bounding rectangle.
function extent(o, room) {
  const a = (o.rotate * Math.PI) / 180,
    b = bounds(o, room)
  const c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a))
  return { height: c * b.h + s * b.w, width: c * b.w + s * b.h }
}
export function dropLength(o, row, room) {
  return bounds(o).cy - extent(o, room).height / 2 - row.y
}
export function maxDrop(o, row, room) {
  return Math.max(13, Math.round(row.floor - row.y - extent(o, room).height - 6))
}
export function suspend(o, row, drop, room) {
  const cell = cellAt(row, o.x)
  drop ??= dropLength(o, row, room)
  const { height, width } = extent(o, room)
  const usable = Math.max(10, row.floor - row.y - 18)
  const scale = Math.min(1, usable / height, (cell.w - 4) / width)
  o.h *= scale
  const half = (scale * width) / 2
  o.x = clamp(o.x, cell.x + half, cell.x + cell.w - half)
  const top = clamp(drop, 12, row.floor - row.y - height * scale - 6)
  o.y = row.y + top + (height * scale) / 2 + (anchor(o) - 0.5) * o.h
}
export function mountObject(o, room, mode) {
  if (o.locked || (o.mount || 'shelf') === mode) return
  const row = opening(o, rowsAt(geometry(room), o.x))
  if (mode === 'shelf') {
    delete o.mount
    o.y = seat(row, o.x, o.recess)
    return
  }
  if (mode === 'hang') suspend(o, row, row.h * 0.15, room)
  else if (mode === 'wall' && !o.mount) o.y -= Math.max(0, (bounds(o).y - row.y) * 0.48)
  o.mount = mode
}
