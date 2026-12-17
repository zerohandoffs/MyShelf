import { activeRoom, camera } from '../depth/camera.js'
import { framing, geometry } from '../core/model.js'
import { btn, icon } from './ui.js'

// Editor-only grips live outside the canvas, so previews and exports stay clean.
// Keep the same nodes while moving, both for pointer capture and keyboard focus.
export function showBoards(s, interaction) {
  const overlay = document.querySelector('#board-guides')
  overlay.hidden = s.collapsed || s.panel !== 'shelves' || s.tool !== 'select' || interaction.spaceHeld
  if (overlay.hidden) return
  const room = s.doc.room,
    v = framing(room)
  const { sections, panels, t: thickness } = geometry(room)
  const lines = []
  const x = (val) => (100 * (val - v.x)) / v.w
  const y = (val) => (100 * (val - v.y)) / v.h
  const add = (key, vertical, pos, from, to, label) => {
    const start = Math.max(0, from),
      end = Math.min(to, 100)
    if (end - start < 1 || pos < 0 || pos > 100) return
    lines.push({ key, vertical, pos, start, size: end - start, label })
  }
  for (const row of sections) {
    const next = sections[row.r + 1]
    if (next) {
      const label = 'Shelf ' + ((row.source ?? row.r) + 1)
      const individual = s.shelfScope !== 'row' ? panels.filter((p) => p.cell.r === row.r) : []
      if (individual.length) {
        for (const p of individual) {
          if (p.removed) continue
          const c = p.cell
          const index = room.mirrored ? row.n - c.c : c.c + 1
          add(
            'h:' + p.key,
            false,
            y(p.base + p.offset + p.thick / 2),
            x(c.x),
            x(c.x + c.w),
            label + ' · Bay ' + index
          )
        }
      } else {
        const left = Math.min(...row.cells.map((c) => c.x))
        const right = Math.max(...row.cells.map((c) => c.x + c.w))
        if (activeRoom(room)) {
          const rig = camera(room),
            middle = row.lower + room.edgeSize * 0.3
          const a = rig.project(left, middle),
            b = rig.project(right, middle)
          const slope = (b.y - a.y) / (b.x - a.x),
            start = Math.max(v.x, a.x)
          const len = lines.length
          add('h:' + row.r, false, y(a.y + (start - a.x) * slope), x(a.x), x(b.x), label)
          if (lines.length > len) lines.at(-1).slope = slope
        } else add('h:' + row.r, false, y((row.lower + next.y) / 2), x(left), x(right), label)
      }
    }
    if (!room.photo)
      for (const c of row.cells.slice(1)) {
        add(
          'v:' + row.r + ':' + (c.c - 1),
          true,
          x(c.x - thickness / 2),
          y(row.y),
          y(row.lower),
          'Row ' + (row.r + 1) + ', divider ' + c.c
        )
      }
  }
  const id = lines.map((l) => l.key + l.label).join('/')
  if (overlay.dataset.layout !== id) {
    overlay.dataset.layout = id
    overlay.innerHTML = lines
      .map(({ key, vertical, label }) => {
        const move =
          label +
          (vertical
            ? ' · Drag left or right'
            : ' · Drag up or down')
        return (
          '<div class="board-track ' +
          (vertical ? 'v' : 'h') +
          '"><button type="button" data-board="' +
          key +
          '" aria-label="' +
          move +
          '" title="' +
          move +
          '"><span>' +
          icon(vertical ? 'GripVertical' : 'MoveVertical', 16) +
          '</span></button>' +
          btn('remove-board:' + key, 'Trash2', 'Remove ' + label, 'board-remove', 14) +
          '</div>'
        )
      })
      .join('')
  }
  const width = overlay.clientWidth
  for (const [i, line] of lines.entries()) {
    const node = overlay.children[i]
    node.classList.toggle('active', interaction.drag?.board === line.key)
    const { vertical, pos, start, size } = line
    node.classList.toggle('compact', !vertical && size * width < 7200)
    node.style.transformOrigin = 'left center'
    node.style.transform = line.slope ? 'translateY(-50%) rotate(' + Math.atan(line.slope) + 'rad)' : ''
    node.style.left = (vertical ? pos : start) + '%'
    node.style.top = (vertical ? start : pos) + '%'
    node.style[vertical ? 'height' : 'width'] = size + '%'
  }
}
