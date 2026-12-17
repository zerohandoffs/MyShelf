// A horizontal panel can move independently when the same two uprights
// support it above and below. Column indices may differ across custom rows.
const aligned = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.w - b.w) < 0.01
const gap = (row) => Math.min(row.h, row.source === undefined ? 64 : 80)
export const partKey = (cell) => cell.r + ':' + cell.c
export function customFloor(top, lower, depth) {
  return lower - Math.min((lower - top) * 0.34, Math.max(0, lower - 1080 * 0.435) * depth * 0.005) - 1
}

// Keep the structural rows intact for whole-row commands. Each logical cell
// maps to one actual opening, even if several shelves have been removed.
export function compartments(room, layout) {
  const { sections } = layout
  const slots = sections.map(() => []),
    openings = [],
    panels = []
  const parts = room.parts || {}
  for (const section of sections)
    for (const cell of section.cells) {
      if (slots[cell.r][cell.c]) continue
      const chain = [cell]
      while (true) {
        const last = chain.at(-1)
        const next = sections[last.r + 1]?.cells.find((c) => aligned(last, c))
        if (!next) break
        chain.push(next)
      }
      let top = cell.y,
        first = 0
      const active = []
      for (const [i, c] of chain.entries()) {
        const base = sections[c.r]
        const last = i === chain.length - 1
        const key = partKey(c)
        const editable = !last && base.n > 1
        const removed = editable && parts[key] === null
        const offset = editable && Number.isFinite(parts[key]) ? parts[key] : 0
        const thick = last ? 0 : sections[c.r + 1].y - base.lower
        const panel = { key, cell: c, removed, base: base.lower, thick, offset: 0 }
        if (editable) panels.push(panel)
        if (removed) continue
        active.push({ panel, i, base, offset, first })
        first = i + 1
      }
      // Solve a chain from both ends. Even an imported or resized layout
      // leaves enough clearance for all remaining boards.
      let limit = sections[chain.at(-1).r].lower
      for (let j = active.length - 1; j > 0; j--) {
        limit -= gap(active[j].base) + active[j - 1].panel.thick
        active[j - 1].limit = limit
      }
      for (const [j, entry] of active.entries()) {
        const { panel, i, base, offset, first } = entry
        const minimum = top + gap(base)
        const lower =
          j === active.length - 1 ? base.lower : Math.max(minimum, Math.min(entry.limit, base.lower + offset))
        panel.offset = lower - base.lower
        panel.min = Math.min(Math.ceil(minimum - base.lower - 1e-6), panel.offset)
        if (j > 0) {
          const prev = active[j - 1].panel
          prev.max = Math.max(Math.floor(lower - gap(base) - prev.thick - prev.base + 1e-6), prev.offset)
        }
        const start = sections[chain[first].r]
        const h = lower - top
        const adjusted = { ...panel.cell, y: top, h }
        const opening = {
          ...base,
          cells: [adjusted],
          c: adjusted.c,
          first: chain[first].r,
          start: start.start,
          y: top,
          lower,
          h,
          floor: room.photo ? lower - base.reveal * 0.44 : customFloor(top, lower, room.depth)
        }
        openings.push(opening)
        for (let k = first; k <= i; k++) slots[chain[k].r][chain[k].c] = opening
        top = lower + panel.thick
      }
    }
  return { ...layout, panels, slots, openings: openings.sort((a, b) => a.r - b.r || a.c - b.c) }
}

export function rowsAt(layout, x) {
  const rows = []
  for (const section of layout.sections) {
    let closest = Infinity,
      choice
    for (const cell of section.cells) {
      const dist = Math.max(0, cell.x - x, x - cell.x - cell.w)
      if (dist < closest) {
        closest = dist
        choice = layout.slots[cell.r][cell.c]
      }
    }
    if (rows.at(-1) !== choice) rows.push(choice)
  }
  return rows
}

// Drop unsupported keys and serialise only actual deviations from the row.
export function normalizeParts(room, layout) {
  const entries = layout.panels
    .filter((p) => p.removed || Math.abs(p.offset) > 0.00001)
    .map((p) => [p.key, p.removed ? null : p.offset])
  if (entries.length) room.parts = Object.fromEntries(entries)
  else delete room.parts
}
