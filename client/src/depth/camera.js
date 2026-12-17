// World axes: X right, Y down, Z back from the front of the shelves.
// One centimetre in the cabinetry is six V4 layout units.
import { W, H, geometry, anchor, clamp, nearestRow } from '../core/model.js'
import { seat } from '../core/interiors.js'

export { activeRoom, rigDefaults, profiles, specs } from './rig.js'
import { activeRoom } from './rig.js'
const rad = Math.PI / 180
export function camera(room) {
  const { eyeHeight, azimuth, fieldAngle } = room
  const f = W / 2 / Math.tan((fieldAngle * rad) / 2)
  // Dolly as the lens changes to keep the front elevation in frame.
  const yaw = -azimuth * rad
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw)
  const rise = (eyeHeight - 136) * 6
  const d = f * 1.014
  const pitch = Math.atan2(rise, d)
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  const eye = [W / 2 - sy * d, H / 2 - rise, -cy * d]
  const right = [cy, 0, -sy],
    down = [-sy * sp, cp, -cy * sp],
    forward = [sy * cp, sp, cy * cp]
  // Off-axis projection holds the centre of the shelf front fixed. Moving
  // along the sensor basis exposes different parts of the sides and back.
  const dx = (room.eyeShiftX || 0) * 6, dy = (room.eyeShiftY || 0) * 6
  const distance = Math.hypot(d, rise)
  const ox = W / 2 + f * dx / distance, oy = H / 2 + f * dy / distance
  for (let i = 0; i < 3; i++) eye[i] += dx * right[i] + dy * down[i]
  function project(x, y, z = 0) {
    x -= eye[0]
    y -= eye[1]
    z -= eye[2]
    const w = Math.max(1, x * forward[0] + y * forward[1] + z * forward[2])
    return {
      x: ox + (f * (x * right[0] + z * right[2])) / w,
      y: oy + (f * (x * down[0] + y * down[1] + z * down[2])) / w,
      w
    }
  }
  // Intersect a ray with an item's actual depth plane, not the front frame.
  function unproject(p, z = 0) {
    const x = (p.x - ox) / f,
      y = (p.y - oy) / f
    const k = (z - eye[2]) / (forward[2] + x * right[2] + y * down[2])
    return {
      x: eye[0] + k * (forward[0] + x * right[0] + y * down[0]),
      y: eye[1] + k * (forward[1] + y * down[1])
    }
  }
  return { project, unproject, eye, f }
}

export function placement(o, room, rows = geometry(room).sections) {
  const row =
    rows.find((r) => o.y - o.h * (anchor(o) - 0.5) >= r.y && o.y - o.h * (anchor(o) - 0.5) < r.lower) ||
    nearestRow(rows, o.y)
  const depth = room.boardDepth * 6
  const z =
    o.mount === 'wall'
      ? depth - 4
      : o.mount === 'hang'
        ? depth * 0.39
        : depth * (0.075 + 0.7 * clamp(o.recess / 100, 0, 1))
  const lift = o.mount ? 0 : seat(row, o.x, o.recess) - o.y
  const dy =
    o.mount === 'wall'
      ? 0
      : o.mount === 'hang'
        ? row.r
          ? rows[row.r - 1].lower + room.edgeSize * 0.6 - row.y
          : 0
        : row.lower - seat(row, o.x, o.recess) + (o.key === 'pothos' ? o.h * 0.02 : -0.28)
  return { row, z, dy, lift }
}
export function projectBounds(o, b, room) {
  if (!activeRoom(room)) return b
  const { project } = camera(room),
    { z, dy } = placement(o, room)
  const p = project(b.cx, b.cy + dy, z)
  const l = project(b.x, b.cy + dy, z),
    r = project(b.x + b.w, b.cy + dy, z)
  const w = Math.hypot(r.x - l.x, r.y - l.y),
    h = project(b.cx, b.y + dy + b.h, z).y - project(b.cx, b.y + dy, z).y
  return {
    x: p.x - w / 2,
    y: p.y - h / 2,
    w,
    h,
    cx: p.x,
    cy: p.y,
    angle: Math.atan2(r.y - l.y, r.x - l.x) / rad
  }
}
export function pointerAt(room, p, o) {
  if (!activeRoom(room)) return p
  const { z, dy } = o ? placement(o, room) : { z: room.boardDepth * 2.4, dy: 0 }
  const a = camera(room).unproject(p, z)
  a.y -= dy
  return a
}
