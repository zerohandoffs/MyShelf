import { clamp } from '../core/model.js'

// Sample the framed, lit room itself. A white book, a glowing bulb or the
// window alone should not determine the exposure of the entire bookcase.
function roomReference(pixels, w, h) {
  const levels = [[], []],
    casts = [],
    tints = []
  const step = Math.max(1, Math.round(w / 96))
  for (let y = Math.floor(step / 2); y < h; y += step)
    for (let x = Math.floor(step / 2); x < w; x += step) {
      const i = 4 * (y * w + x),
        r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2]
      const luma = (r + 2 * g + b) * 0.25
      if (luma < 10 || luma > 244 || pixels[i + 3] < 240) continue
      levels[x < w / 2 ? 0 : 1].push(luma)
      if (luma < 92 || Math.max(r, g, b) - Math.min(r, g, b) > luma * 0.31) continue
      casts.push((r - b) / (r + b + 12))
      tints.push((2 * g - r - b) / (2 * g + r + b + 24))
    }
  function trimmed(list, base) {
    if (list.length < 12) return base
    list.sort((a, b) => a - b)
    const trim = Math.floor(list.length * 0.16)
    let sum = 0
    for (let i = trim; i < list.length - trim; i++) sum += list[i]
    return sum / (list.length - 2 * trim)
  }
  const left = trimmed(levels[0], 110),
    right = trimmed(levels[1], 110)
  return {
    level: (left + right) * 0.5,
    bias: (left - right) / (left + right + 25),
    cast: trimmed(casts, 0),
    tint: trimmed(tints, 0)
  }
}

// A gain curve with a soft shoulder keeps the black point and protects
// window highlights. Precompute it across the room, not per camera frame.
function balance(pixels, w, h, room) {
  const ref = roomReference(pixels, w, h)
  const delta = room.light - 72
  const target = 110 + delta * (delta < 0 ? 1.93 : 3.25)
  const stops = clamp((target - ref.level) * 0.011, -0.55, 0.55) + delta * 0.016
  const direction = room.direction === 'left' ? 1 : room.direction === 'right' ? -1 : 0
  const side = direction * room.falloff * 0.0068 - clamp(ref.bias * 1.38, -0.24, 0.24)
  const cast = (room.warmth - 45) * 0.013 - clamp(ref.cast * 1.28, -0.15, 0.15)
  const tint = room.tintShift * 0.009 - clamp(ref.tint * 1.25, -0.07, 0.07)
  const columns = 256,
    table = new Uint8ClampedArray(columns * 768),
    offsets = new Uint32Array(w)
  for (let x = 0; x < w; x++) offsets[x] = Math.floor(((x + 0.5) * columns) / w) * 768
  for (let x = 0; x < columns; x++) {
    const u = 1 - (2 * (x + 0.5)) / columns
    const across = u * (1.4 - 0.4 * u * u)
    const exposure = stops + side * across
    const tone = cast + room.splitWarmth * 0.01 * across
    const gains = [
      exposure + tone * 0.86 - tint * 0.6,
      exposure - tone * 0.11 + tint * 0.7,
      exposure - tone * 1.23 - tint * 0.6
    ]
    for (let c = 0; c < 3; c++) {
      const gain = 2 ** gains[c],
        start = x * 768 + c * 256
      for (let v = 0; v < 256; v++) table[start + v] = (gain * v) / (1 + ((gain - 1) * v) / 255)
    }
  }
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++, p += 4) {
      const i = offsets[x]
      pixels[p] = table[i + pixels[p]]
      pixels[p + 1] = table[i + 256 + pixels[p + 1]]
      pixels[p + 2] = table[i + 512 + pixels[p + 2]]
    }
}

// Two separable, fractional-width box filters. Their variances add up to
// the requested blur, including below 1px where canvas filters vary by browser.
// Clamp to the nearest pixel at the edges to avoid dark or transparent rims.
function defocus(pixels, w, h, sigma) {
  if (sigma < 0.12) return
  const variance = (sigma * sigma) / 2
  const n = Math.floor((Math.sqrt(1 + 12 * variance) - 1) / 2)
  const extra = ((2 * n + 1) * (variance - (n * (n + 1)) / 3)) / (2 * ((n + 1) ** 2 - variance))
  const norm = 1 / (2 * n + 1 + 2 * extra)
  const tmp = new Uint8ClampedArray(pixels.length)
  function pass(input, output, lines, length, stride, step) {
    const end = (length - 1) * step
    for (let row = 0; row < lines; row++) {
      const start = row * stride
      let r = input[start] * (n + 1),
        g = input[start + 1] * (n + 1),
        b = input[start + 2] * (n + 1)
      for (let k = 1; k <= n; k++) {
        const p = start + Math.min(end, k * step)
        r += input[p]
        g += input[p + 1]
        b += input[p + 2]
      }
      for (let x = 0, j = start; x < length; x++, j += step) {
        const a = Math.max(start, j - (n + 1) * step),
          z = Math.min(start + end, j + (n + 1) * step)
        output[j] = (r + extra * (input[a] + input[z])) * norm
        output[j + 1] = (g + extra * (input[a + 1] + input[z + 1])) * norm
        output[j + 2] = (b + extra * (input[a + 2] + input[z + 2])) * norm
        const left = Math.max(start, j - n * step)
        r += input[z] - input[left]
        g += input[z + 1] - input[left + 1]
        b += input[z + 2] - input[left + 2]
      }
    }
  }
  for (let k = 0; k < 2; k++) {
    pass(pixels, tmp, h, w, w * 4, 4)
    pass(tmp, pixels, w, h, 4, w * 4)
  }
}

// Keep the noise stable across worker renders and fades. Its scale follows
// the camera output, so an exported 4K background still matches at 720p.
let noise
function sensorPattern() {
  if (noise) return noise
  noise = new Float32Array(1280 * 720)
  let seed = 14931
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    noise[i] = ((seed >>> 24) + ((seed >>> 16) & 255) + ((seed >>> 8) & 255) - 382.5) / 128
  }
  return noise
}

function grain(pixels, w, h, amount) {
  if (!amount) return
  const texture = sensorPattern()
  const ix = new Uint16Array(w),
    fx = new Float32Array(w)
  const weight = new Float32Array(256)
  for (let v = 0; v < 256; v++)
    weight[v] = amount * 0.132 * (1 - (0.5 * v) / 255) * Math.min(1, v / 18, (255 - v) / 25)
  for (let x = 0; x < w; x++) {
    const u = clamp(((x + 0.5) * 1280) / w - 0.5, 0, 1278.999)
    ix[x] = Math.floor(u)
    fx[x] = u - ix[x]
  }
  for (let y = 0, i = 0; y < h; y++) {
    const v = clamp(((y + 0.5) * 720) / h - 0.5, 0, 718.999),
      row = Math.floor(v) * 1280,
      fy = v - Math.floor(v)
    for (let x = 0; x < w; x++, i += 4) {
      const j = row + ix[x],
        f = fx[x]
      const a = texture[j] + f * (texture[j + 1] - texture[j])
      const b = texture[j + 1280] + f * (texture[j + 1281] - texture[j + 1280])
      const n = (a + fy * (b - a)) * weight[pixels[i + 1]]
      pixels[i] += n
      pixels[i + 1] += n
      pixels[i + 2] += n
    }
  }
}

// Only background snapshots take this path. The live portrait is composited
// later, with its original colours, noise, hair and finger mask intact.
export function cameraLook(ctx, room, scale) {
  const { width, height } = ctx.canvas
  const image = ctx.getImageData(0, 0, width, height)
  if (room.cameraLight) balance(image.data, width, height, room)
  if (room.cameraOptics) {
    defocus(image.data, width, height, room.focus * 0.057 * scale)
    grain(image.data, width, height, room.grain)
  }
  ctx.putImageData(image, 0, 0)
}
