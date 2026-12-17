import { blankCanvas } from './canvas.js'
import { shadeSurface } from './shadows.js'
import { lookup, clamp } from '../core/model.js'

export function materialOf(key) {
  const [, name = '', , cat, , group] = lookup.get(key) || []
  if (cat === 'books') return 'paper'
  if (['helmet', 'camera', 'robot', 'orange', 'van', 'clock'].includes(key)) return 'metal'
  if (['ring', 'jug', 'knot'].includes(key)) return 'ceramic'
  if (['radio', 'horse'].includes(key)) return 'wood'
  if (['bust', 'sport-02', 'lamp'].includes(key)) return 'matte'
  if (group === 'glass' || /glass|crystal|translucent/i.test(name) || cat === 'art') return 'glass'
  if (group === 'tin' || /brass|gold|silver|steel|chrome|metal|copper/i.test(name)) return 'metal'
  if (group === 'wood' || /wood|oak|walnut/i.test(name)) return 'wood'
  if (group === 'ceramic' || /pottery|porcelain|glaz/i.test(name)) return 'ceramic'
  return 'matte'
}
export function hash(key) {
  let n = 2166136261
  for (const ch of key) n = Math.imul(n ^ ch.charCodeAt(0), 16777619)
  return n >>> 0
}
// An object's left and right edges can receive light from nearby lamps or
// occlusion from taller neighbours. Evaluate on every position change, even
// when the underlying textured sprite is cached.
export function neighbourLight(o, b, others, room) {
  const side = room.direction === 'left' ? -1 : room.direction === 'right' ? 1 : 0
  const result = [0, 0, 0, 0]
  for (const { item, box } of others) {
    if (item === o || item.hidden) continue
    const dx = box.cx - b.cx
    const gap = Math.abs(dx) - (box.w + b.w) * 0.5
    if (gap > box.h * 1.55 || gap < -0.66 * Math.min(box.w, b.w)) continue
    const overlap = Math.min(box.y + box.h, b.y + b.h) - Math.max(box.y, b.y)
    if (overlap <= 0) continue
    const i = dx < 0 ? 0 : 1
    const height = clamp(overlap / b.h, 0, 1)
    const depth = Math.exp(-Math.abs(o.recess - item.recess) / 49)
    if (item.glow) {
      result[2 + i] += Math.exp(-Math.max(0, gap) / (0.61 * box.h)) * depth * height
    } else {
      const direct = side === Math.sign(dx)
      const spread = box.h * (direct ? 0.23 : 0.083)
      result[i] += Math.exp(-Math.max(0, gap) / Math.max(spread, 4)) * height * depth * (direct ? 1 : 0.46)
    }
  }
  return result.map((x) => Math.min(1, x))
}
const litCache = new WeakMap()
export function lightSurface(can, b, o, room, near, casts = []) {
  const { w, h } = b
  const material = o.material === 'auto' || !o.material ? materialOf(o.key) : o.material
  const wear = room.wear / 100,
    shine = room.specular / 100
  const metal = material === 'metal',
    glass = material === 'glass',
    wood = material === 'wood'
  const cast = ((room.contact / 100) * room.shadow) / 100
  if (!wear && !shine && !cast && !(room.match && (near[2] || near[3]))) return can
  const key = [
    material,
    wear,
    shine,
    cast,
    room.direction,
    ...near.map((n) => Math.round(n * 255)),
    ...casts.flatMap((s) => [s.source.id, s.cx, s.cy, s.angle, s.opacity])
  ].join('/')
  const cached = litCache.get(can)
  if (cached?.key === key) return cached.canvas
  const canvas = blankCanvas()
  canvas.width = can.width
  canvas.height = can.height
  const c = canvas.getContext('2d')
  c.drawImage(can, 0, 0)
  c.scale(canvas.width / w, canvas.height / h)
  c.globalCompositeOperation = 'source-atop'
  const seed = hash(o.key),
    left = room.direction !== 'right'
  for (const i of [0, 1]) {
    if (!near[i] && !near[i + 2]) continue
    const g = c.createLinearGradient(i ? w : 0, 0, i ? Math.max(0, w - h * 0.53) : Math.min(w, h * 0.53), 0)
    g.addColorStop(0, 'rgba(20,12,5,' + near[i] * cast * 0.24 + ')')
    g.addColorStop(0.46, 'rgba(30,18,9,' + near[i] * cast * 0.075 + ')')
    g.addColorStop(1, 'rgba(30,15,5,0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    if (near[i + 2]) {
      const pool = c.createRadialGradient(i * w, h * 0.5, 0, i * w, h * 0.5, h * 0.9)
      pool.addColorStop(0, 'rgba(255,167,65,' + near[i + 2] * room.match * 0.0037 + ')')
      pool.addColorStop(1, '#ffb56300')
      c.fillStyle = pool
      c.fillRect(0, 0, w, h)
    }
  }
  if (shine && (metal || glass || material === 'ceramic')) {
    const g = c.createLinearGradient(left ? 0 : w, 0, left ? w : 0, h * 0.21)
    const stops = metal
      ? [
          [0, 0.1],
          [0.15, 0.06],
          [0.21, 0.55],
          [0.3, 0.01],
          [0.67, 0],
          [0.74, 0.27],
          [0.86, 0]
        ]
      : glass
        ? [
            [0, 0.06],
            [0.15, 0.032],
            [0.153, 0.25],
            [0.29, 0.19],
            [0.3, 0.03],
            [0.324, 0.19],
            [0.46, 0.14],
            [0.464, 0],
            [1, 0]
          ]
        : [
            [0, 0.01],
            [0.17, 0.19],
            [0.28, 0.05],
            [0.45, 0],
            [1, 0]
          ]
    for (const [at, value] of stops) g.addColorStop(at, 'rgba(254,244,216,' + shine * value + ')')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  }
  if (wear) {
    let rng = seed
    const rand = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let a = 0; a < w * h * 0.0035; a++) {
      c.fillStyle = a % 3 === 0 ? '#4a301f' : '#fbebc8'
      c.globalAlpha = (wood ? 0.25 : 0.18) * wear * rand()
      c.fillRect(rand() * w, rand() * h, 0.5 + rand(), wood ? 2 + rand() * 13 : 0.6 + rand())
    }
  }
  c.globalAlpha = 1
  shadeSurface(c, o, b, casts, cast)
  litCache.set(can, { key, canvas })
  return canvas
}
// Inverse radial mapping keeps the entire output filled. Applied to both
// preview and export. Coordinates in the editor stay rectilinear.
export function distort(ctx, strength, alpha = false) {
  if (!strength) return
  const { width: w, height: h } = ctx.canvas,
    frame = ctx.getImageData(0, 0, w, h)
  const d = frame.data,
    src = d.slice(),
    cx = (w - 1) * 0.5,
    cy = (h - 1) * 0.5
  const factor = strength * 0.00034
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x - cx,
        dy = y - cy,
        s = 1 - factor * (1 - (dx * dx + dy * dy) / (cx * cx + cy * cy))
      const X = cx + dx * s,
        Y = cy + dy * s,
        ix = Math.min(w - 2, Math.floor(X)),
        iy = Math.min(h - 2, Math.floor(Y))
      const u = X - ix,
        v = Y - iy,
        n = (y * w + x) * 4,
        i = (iy * w + ix) * 4,
        k = i + w * 4
      for (let a = alpha ? 3 : 0; a < (alpha ? 4 : 3); a++)
        d[n + a] =
          (src[i + a] * (1 - u) + src[i + 4 + a] * u) * (1 - v) +
          (src[k + a] * (1 - u) + src[k + 4 + a] * u) * v
    }
  ctx.putImageData(frame, 0, 0)
}

// Project opaque pixels in a shallow strip onto the supporting plane. Separate
// spans allow two feet or wheels to cast independent contact shadows.
export function contactSpans(pixels, width, height, anchor = 1) {
  const baseline = Math.min(height - 1, Math.round(height * anchor) - 1)
  const limit = Math.max(0, baseline - Math.ceil(height * 0.075))
  let bottom = baseline
  scan: for (; bottom >= limit; bottom--) {
    for (let x = 0; x < width; x++) if (pixels[(bottom * width + x) * 4 + 3] >= 102) break scan
  }
  if (bottom < limit) return []
  // Only sample the last lip of the base. The underside of a raised planter
  // or a radio can run across almost the full width just above its feet.
  const top = Math.max(0, bottom - Math.max(1, Math.round(height * 0.018)))
  const gap = Math.max(1, Math.floor(width * 0.007))
  const edge = new Uint16Array(width)
  const groups = []
  let start = -1,
    end = -1
  for (let x = 0; x < width; x++) {
    for (let y = bottom; y >= top; y--)
      if (pixels[(y * width + x) * 4 + 3] >= 102) {
        edge[x] = y + 1
        break
      }
    if (!edge[x]) continue
    if (start >= 0 && x - end > gap) {
      groups.push([start, end])
      start = -1
    }
    if (start < 0) start = x
    end = x + 1
  }
  if (start >= 0) groups.push([start, end])
  return groups
    .filter(([a, b]) => b - a >= width * 0.012)
    .map(([a, b]) => ({
      x: (a + b) / (2 * width), width: (b - a) / width, y: (bottom + 1) / height,
      edge: edge.subarray(a, b)
    }))
}
