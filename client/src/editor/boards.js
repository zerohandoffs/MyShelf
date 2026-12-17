import { geometry, clamp, W, shelfLimits, fitPhotoHeights } from '../core/model.js'
import { adapt } from './editor.js'

function widths(row, t) {
  return row.cells.slice(1).map((cell, i) => (cell.x - (i + 2) * t) / (W - (row.n + 1) * t))
}

// The document keeps only local changes. Null denotes a missing panel.
export function editPanel(doc, before, key, value) {
  const panel = geometry(before.room).panels.find((p) => p.key === key)
  if (!panel) return
  const room = doc.room
  room.parts = { ...before.room.parts }
  if (value === 'restore') delete room.parts[key]
  else if (value === null) room.parts[key] = null
  else if (!panel.removed) room.parts[key] = clamp(value, panel.min, panel.max)
  // A slider may have shrunk a group on the previous input event.
  doc.objects = before.objects.map((o) => ({ ...o }))
  adapt(doc, before, { local: true })
}

function shiftParts(room, index, amount) {
  if (!room.parts) return
  const parts = {}
  for (const [key, value] of Object.entries(room.parts)) {
    const [r, c] = key.split(':').map(Number)
    if (amount < 0 && r === index) continue
    parts[(r >= index ? r + amount : r) + ':' + c] = value
  }
  room.parts = parts
}

// If a segment was split from its neighbours, its bounding uprights must
// move together in the rows it spans. Do not reconnect a deleted shelf.
function moveUpright(doc, before, layout, r, c, dx) {
  const { sections, panels, t } = layout
  const right = sections[r].cells[c + 1].x
  const edits = panels.filter((p) => p.removed || p.offset)
  const coupled = (i) =>
    edits.some(
      (p) =>
        p.cell.r === i &&
        (Math.abs(p.cell.x - right) < 0.01 || Math.abs(p.cell.x + p.cell.w + t - right) < 0.01)
    )
  let top = r,
    bottom = r
  while (coupled(top - 1)) top--
  while (coupled(bottom)) bottom++
  const connected = []
  let lo = -Infinity,
    hi = Infinity
  for (let i = top; i <= bottom; i++) {
    const row = sections[i],
      j = row.cells.findIndex((cell) => Math.abs(cell.x - right) < 0.01) - 1
    if (j < 0) continue
    lo = Math.max(lo, Math.min(0, 82 - row.cells[j].w))
    hi = Math.min(hi, Math.max(0, row.cells[j + 1].w - 82))
    connected.push({ row, j })
  }
  for (const { row, j } of connected) {
    const splits = widths(row, t)
    splits[j] += clamp(dx, lo, hi) / (W - (row.n + 1) * t)
    doc.room.splits[row.r] = splits
  }
  adapt(doc, before, { local: true, divider: c })
}

// Board IDs are local to the current structure. Always solve against the drag
// start so that dragging back out of a tight opening restores the original size.
export function moveBoard(doc, before, key, dx, dy) {
  const room = doc.room
  const layout = geometry(before.room)
  const { sections, t, bottom } = layout
  const [axis, r, c] = key.split(':')
  const row = sections[+r]
  if (!row) return
  if (axis === 'h' && c !== undefined) {
    const panel = layout.panels.find((p) => p.key === r + ':' + c)
    if (panel && !panel.removed) editPanel(doc, before, panel.key, panel.offset + Math.round(dy))
  } else if (axis === 'h' && sections[+r + 1]) {
    const origin = before.room.heights[r] ?? (room.photo ? 0 : (+r + 1) / room.rows)
    const available = bottom - sections[0].y - t * room.rows
    const delta = room.photo ? Math.round(dy) : dy / available
    room.heights[r] = clamp(origin + delta, ...shelfLimits(before.room, +r))
    adapt(doc, before, { affected: [+r, +r + 1] })
  } else if (axis === 'v' && !room.photo && row.cells[+c + 1]) {
    moveUpright(doc, before, layout, +r, +c, dx)
  }
}

export function removeBoard(doc, before, key) {
  const room = doc.room
  const { sections, t, bottom } = geometry(before.room)
  const [axis, i, j] = key.split(':')
  const r = +i,
    c = +j,
    row = sections[r]
  if (!row) return
  if (axis === 'h' && j !== undefined) {
    editPanel(doc, before, i + ':' + j, null)
  } else if (axis === 'v' && !room.photo && row.cells[c + 1]) {
    const cells = row.cells.filter((cell) => cell.c !== c + 1)
    // Retain offsets on unaffected shelves to the right of the removed post.
    if (room.parts) {
      const parts = {}
      for (const [key, value] of Object.entries(room.parts)) {
        const [ri, col] = key.split(':').map(Number)
        if (ri === r && (col === c || col === c + 1)) continue
        parts[ri + ':' + (ri === r && col > c + 1 ? col - 1 : col)] = value
      }
      room.parts = parts
    }
    room.divisions[r] = cells.length
    room.splits[r] = widths({ cells, n: cells.length }, t)
    adapt(doc, before, { affected: [r], mergedDivider: c, local: true })
  } else if (axis === 'h' && sections[r + 1]) {
    const remaining = sections.filter((s) => s.r !== r)
    shiftParts(room, r, -1)
    room.rows = remaining.length
    if (room.photo) {
      room.boards = remaining.map((s) => s.source)
      room.heights.splice(r, 1)
    } else {
      // The lower row supplies the new dividers. Keep all other fronts fixed.
      room.divisions.splice(r, 1)
      room.splits.splice(r, 1)
      const offset = sections[0].y
      const usable = bottom - offset - room.rows * t
      room.heights = remaining.slice(0, -1).map((s, i) => (s.lower - offset - i * t) / usable)
    }
    adapt(doc, before, { removedRow: r, affected: [r, r + 1] })
  }
}

// Restore one calibrated photo front, or bisect the tallest custom opening.
// A resting object belongs to the lower surface, a pendant to the upper one.
export function insertBoard(doc, before, source) {
  const m = doc.room
  const { sections, bottom, t } = geometry(before.room)
  let r
  if (m.photo) {
    r = sections.findIndex((row) => row.start <= source && source < row.source)
    if (r < 0) return
    m.boards.splice(r, 0, source)
    m.heights = sections.map((row) => m.heights[row.r] || 0)
    m.heights.splice(r, 0, 0)
    m.heights.pop()
    if (m.boards.every((id, i) => id === i)) delete m.boards
  } else {
    if (m.rows >= 6) return
    const row = sections.reduce((a, b) => (a.h >= b.h ? a : b))
    r = row.r
    const fronts = sections.slice(0, -1).map((s) => s.lower)
    fronts.splice(r, 0, (row.y + row.lower - t) / 2)
    const offset = sections[0].y,
      available = bottom - offset - (m.rows + 1) * t
    m.heights = fronts.map((y, i) => (y - offset - i * t) / available)
    m.divisions.length = m.splits.length = m.rows
    m.divisions.splice(r, 0, m.divisions[r])
    m.splits.splice(r, 0, m.splits[r]?.slice())
  }
  shiftParts(m, r, 1)
  m.rows++
  if (m.photo) fitPhotoHeights(m)
  adapt(doc, before, { insertedRow: r, local: true })
}
