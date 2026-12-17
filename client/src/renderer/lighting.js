import { blankCanvas } from './canvas.js'
import { clamp, W, H } from '../core/model.js'

// Read a reduced, empty room once, before any objects or shadows are painted.
// Every 8 world pixels share one lighting sample, independent of output resolution.
const step = 8,
  width = W / step,
  height = H / step
export function makeField(canvas) {
  const c = blankCanvas()
  c.width = width
  c.height = height
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  g.drawImage(canvas, 0, 0, width, height)
  const pixels = g.getImageData(0, 0, width, height).data
  const lum = new Float32Array(width * height)
  const warmth = new Float32Array(lum.length)
  for (let i = 0, q = 0; i < lum.length; i++, q += 4) {
    const r = pixels[q],
      green = pixels[q + 1],
      b = pixels[q + 2]
    lum[i] = r * 0.25 + green * 0.65 + b * 0.1
    // Chromaticity is less sensitive to exposure than an absolute RGB difference.
    warmth[i] = (r - b) / Math.max(105, r + b)
  }
  return { lum, warmth }
}
export function sample(values, x, y) {
  x = clamp(x / step - 0.5, 0, width - 1.001)
  y = clamp(y / step - 0.5, 0, height - 1.001)
  const i = Math.floor(y) * width + Math.floor(x),
    tx = x % 1,
    ty = y % 1
  const a = values[i] * (1 - tx) + values[i + 1] * tx
  return a + (values[i + width] * (1 - tx) + values[i + width + 1] * tx - a) * ty
}
const directionSign = { left: 1, right: -1, front: 0 }
export function localLight(room, field, cell, box, lamps) {
  // Keep every tap inside the same opening, even beside a moved divider.
  const inset = Math.min(19, cell.w * 0.12)
  const radius = clamp(box.w * 0.65, 36, cell.w * 0.42)
  let l = 0,
    r = 0,
    temp = 0
  for (const side of [-1, 0, 1]) {
    const x = clamp(box.cx + side * radius, cell.x + inset, cell.x + cell.w - inset)
    for (const t of [-0.24, 0, 0.24]) {
      const y = clamp(box.cy + box.h * t, cell.y + cell.h * 0.17, cell.y + cell.h * 0.81)
      const light = sample(field.lum, x, y)
      if (side < 0) l += light
      if (side > 0) r += light
      temp += sample(field.warmth, x, y)
    }
  }
  const prior = directionSign[room.direction] ?? 0
  const gradient = clamp((l - r) / 225, -1, 1)
  const spill = lamps[2] - lamps[3]
  // The calibrated window is a prior. A brighter patch or a switched-on
  // lamp can become the local key. Manual direction is never overridden.
  // A weak measured key produces shorter shadows, without switching
  // every object abruptly between centred and full side illumination.
  const key = room.cameraLight ? prior * (0.26 + (0.74 * room.falloff) / 100) : prior
  const bias = room.autoLight ? clamp(prior * 0.68 + gradient * 0.85 + spill * 1.45, -1, 1) : key
  const side = Math.abs(bias) < 0.105 ? 0 : bias
  const direction = side > 0 ? 'left' : side < 0 ? 'right' : 'front'
  // Limit colour spill from saturated walls. Preserve the neutral core of whites.
  const warmth = clamp(temp / 9, -0.5, 0.63)
  const base = { dusk: 0.31, sunset: 0.12, window: -0.018, paper: -0.022 }[room.photo] ?? 0
  const tint = clamp(
    base + 0.59 * warmth + room.led * 0.0008 + Math.max(lamps[2], lamps[3]) * 0.13,
    -0.25,
    0.72
  )
  return { direction, side: Math.round(side * 40) / 40, tint: Math.round(tint * 200) / 200 }
}
