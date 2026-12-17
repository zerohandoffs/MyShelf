import { rowsAt, normalizeParts } from '../core/compartments.js'
import { seat } from '../core/interiors.js'
import { opening, suspend, dropLength } from './mounts.js'
import { W, H, cellAt, framing, anchor, makeObject, geometry, nearestRow, clamp, uid } from '../core/model.js'
import { images, bounds } from '../renderer/scene.js'
export const copy = (d) => ({
  ...d,
  room: {
    ...d.room,
    ...(d.room.parts ? { parts: { ...d.room.parts } } : {}),
    splits: (d.room.splits || []).map((s) => s?.slice()),
    ...(d.room.boards ? { boards: d.room.boards.slice() } : {}),
    divisions: [...d.room.divisions],
    heights: [...d.room.heights]
  },
  objects: d.objects.map((o) => ({ ...o })),
  uploads: d.uploads.slice()
})
export function fitObject(o, room) {
  const b = bounds(o, room)
  if (b.w > W * 0.99) o.h *= (W * 0.99) / b.w
  o.x = clamp(o.x, 0, W)
  o.y = clamp(o.y, 0, H)
}
function placeInCell(o, cell, room) {
  if (o.h * anchor(o) > cell.h * 0.96) o.h = (cell.h * 0.96) / anchor(o)
  const w = bounds(o, room).w
  if (w > cell.w * 0.97) o.h *= (cell.w * 0.97) / w
  const half = bounds(o, room).w * 0.5
  o.x = clamp(o.x, cell.x + half, cell.x + cell.w - half)
}
// Objects resting on a different item (for example a camera on a book stack)
// travel with their support while the spacing of the furniture changes.
function groupsForRow(objects, room) {
  const groups = []
  for (const o of objects.slice().sort((a, b) => b.y - a.y)) {
    const box = bounds(o, room)
    const base = groups.find((g) =>
      g.members.some((m) => {
        const b = bounds(m, room)
        return Math.abs(b.y - o.y) < 9 && Math.abs(o.x - m.x) < b.w * 0.52
      })
    )
    const group = base || { members: [], x: o.x, left: Infinity, right: -Infinity, top: Infinity }
    group.members.push(o)
    group.left = Math.min(group.left, box.x)
    group.right = Math.max(group.right, box.x + box.w)
    group.top = Math.min(group.top, box.y)
    if (!base) groups.push(group)
  }
  return groups
}
export function adapt(
  doc,
  original,
  { affected, removedRow, insertedRow, divider, mergedDivider, local = false } = {}
) {
  const old = geometry(original.room),
    layout = geometry(doc.room)
  if (doc.room.parts) normalizeParts(doc.room, layout)
  const rows = layout.sections
  const distribute =
    mergedDivider === undefined &&
    (doc.room.photo !== original.room.photo ||
      old.sections.length > rows.length ||
      old.sections.some((r, i) => r.n !== rows[i]?.n) ||
      divider !== undefined ||
      (insertedRow === undefined && JSON.stringify(doc.room.splits) !== JSON.stringify(original.room.splits)))
  function target(row, x, hanging = false) {
    const index = hanging ? row.first : row.r
    let to
    if (insertedRow !== undefined)
      to = index + Number(index > insertedRow || (!hanging && index === insertedRow))
    else if (removedRow !== undefined) to = index - Number(index > removedRow)
    else to = Math.min(rows.length - 1, Math.floor(((index + 0.5) * rows.length) / old.sections.length))
    const dest = rows[to]
    let column = cellAt(dest, x).c
    if (mergedDivider !== undefined) column = row.c - Number(row.c > mergedDivider)
    else if (row.n === dest.n && !doc.room.photo && !original.room.photo) column = row.c
    return layout.slots[to][column] || layout.slots[to][cellAt(dest, x).c]
  }
  const dest = new Map(doc.objects.map((o) => [o.id, o]))
  const bins = new Map(),
    byOpening = new Map()
  for (const o of original.objects) {
    if (o.locked || o.mount === 'wall') continue
    const row = opening(o, rowsAt(old, o.x))
    if (affected && !affected.some((i) => i >= row.first && i <= row.r)) continue
    const next = target(row, o.x, o.mount === 'hang')
    const from = row.cells[0],
      cell = next.cells[0]
    if (local && row.y === next.y && row.lower === next.lower && from.x === cell.x && from.w === cell.w)
      continue
    if (o.mount === 'hang') {
      const item = dest.get(o.id)
      Object.assign(item, o)
      suspend(item, next, dropLength(o, row, original.room), doc.room)
      continue
    }
    if (!byOpening.has(row)) byOpening.set(row, [])
    byOpening.get(row).push(o)
  }
  for (const [row, objects] of byOpening) {
    for (const g of groupsForRow(objects, original.room)) {
      const r = target(row, g.x),
        cell = r.cells[0]
      if (divider !== undefined && !local && row.c !== divider && row.c !== divider + 1) continue
      g.row = row
      g.target = r
      g.scale = Math.min(1, (r.floor - r.y - 3) / Math.max(1, row.floor - g.top))
      if (!bins.has(cell)) bins.set(cell, [])
      bins.get(cell).push(g)
    }
  }
  for (const [cell, groups] of bins) {
    groups.sort((a, b) => a.x - b.x)
    const pack = distribute || groups.some((g) => g.row !== groups[0].row)
    const gap = pack ? Math.min(6, (cell.w / (groups.length + 1)) * 0.12) : 0
    const width = (g) => (g.right - g.left) * g.scale
    const sum = groups.reduce((n, g) => n + width(g), 0)
    const scale = pack ? Math.min(1, (cell.w - gap * (groups.length + 1)) / Math.max(1, sum)) : 1
    let left = cell.x + gap,
      remaining = sum * scale + gap * groups.length
    for (const g of groups) {
      g.scale *= scale
      const x = pack ? clamp(g.x - (g.x - g.left) * g.scale, left, cell.x + cell.w - remaining) : g.left
      left = x + width(g) + gap
      remaining -= width(g) + gap
      for (const prev of g.members) {
        const o = dest.get(prev.id)
        o.x = pack ? x + (prev.x - g.left) * g.scale : prev.x
        o.h = prev.h * g.scale
        o.y = seat(g.target, o.x, prev.recess) - (seat(g.row, prev.x, prev.recess) - prev.y) * g.scale
        fitObject(o, doc.room)
      }
    }
  }
}
export function snap(o, doc, dist, enabled) {
  if (!enabled || o.mount) return null
  const rows = rowsAt(geometry(doc.room), o.x)
  const row = nearestRow(rows, o.y)
  let y = seat(row, o.x, o.recess)
  for (const item of doc.objects) {
    if (item.id === o.id || item.mount || item.hidden || Math.abs(item.rotate) > 1) continue
    const b = bounds(item, doc.room)
    if (Math.abs(item.x - o.x) < b.w * 0.53 && Math.abs(o.y - b.y) < Math.abs(y - o.y)) y = b.y
  }
  if (Math.abs(o.y - y) <= dist) {
    o.y = y
    return y
  }
  return null
}
export function addToScene(doc, key, point, magnet = true, duplicate) {
  const layout = geometry(doc.room)
  const o = duplicate ? { ...duplicate, id: uid(), locked: false } : makeObject(key, 0, 0)
  if (!duplicate && key.startsWith('upload-')) {
    const img = images.get(key)
    o.h = Math.min(235, (330 * img.height) / img.width)
  }
  if (point) {
    o.x = point.x
    o.y = point.y + (anchor(o) - 0.5) * o.h
    fitObject(o, doc.room)
    if (magnet) {
      const row = rowsAt(layout, point.x).find(
        (r) => point.y >= r.y && point.y <= r.lower + doc.room.thickness
      )
      if (row) {
        const cell = cellAt(row, point.x)
        placeInCell(o, cell, doc.room)
        o.y = point.y + (anchor(o) - 0.5) * o.h
        if (snap(o, doc, 40, true) === null) o.y = seat(row, o.x, o.recess)
      }
    }
  } else {
    let best = Infinity,
      where
    const v = framing(doc.room)
    for (const row of layout.openings)
      for (const cell of row.cells) {
        if (doc.room.photo && cell.w < 120) continue
        const test = { ...o }
        placeInCell(test, cell, doc.room)
        const w = bounds(test, doc.room).w,
          half = w / 2
        const start = cell.x + half,
          end = cell.x + cell.w - half
        const existing = doc.objects
          .filter((item) => !item.hidden)
          .map((item) => bounds(item, doc.room))
          .filter((b) => b.cy >= cell.y && b.cy < cell.y + cell.h)
        for (let j = 0; j <= 45; j++) {
          const x = start + ((end - start) * j) / 45
          const overlap = existing.reduce(
            (sum, b) => sum + Math.max(0, Math.min(x + half + 10, b.x + b.w) - Math.max(x - half - 10, b.x)),
            0
          )
          const lost =
            Math.max(0, v.x - x + half) +
            Math.max(0, x + half - v.x - v.w) +
            Math.max(0, v.y - row.floor + test.h * anchor(test)) +
            Math.max(0, row.floor - v.y - v.h)
          const penalty =
            lost * 10 +
            overlap * 4 +
            Math.abs(x - cell.x - cell.w / 2) * 0.02 +
            (duplicate ? Math.hypot(x - o.x, row.floor - o.y) * 0.1 : 0)
          if (penalty < best) {
            best = penalty
            where = { x, y: seat(row, x, test.recess), h: test.h }
          }
        }
      }
    Object.assign(o, where)
  }
  if (o.mount === 'hang') suspend(o, opening(o, rowsAt(layout, o.x)), 30, doc.room)
  else if (o.mount === 'wall') o.y = duplicate.y
  doc.objects.push(o)
  return o
}
export function changeStructure(doc, key, val) {
  const m = doc.room
  if (key === 'rows') {
    m.rows = val
    m.heights = []
    m.divisions = m.divisions.slice(0, val)
    m.splits = m.splits.slice(0, val)
  } else if (key === 'cols') {
    m.cols = val
    m.divisions = []
    m.splits = []
  } else if (key.startsWith('row')) {
    const r = Number(key.slice(3))
    m.divisions[r] = val
    m.splits[r] = undefined
  } else if (key.startsWith('height')) m.heights[Number(key.slice(6))] = m.photo ? val : val / 100
  else m[key] = val
}
