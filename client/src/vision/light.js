import { clamp } from '../core/model.js'

const median = (values) => {
  const a = values.slice().sort((a, b) => a - b)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
const luminance = (p, i) => p[i] * 0.25 + p[i + 1] * 0.65 + p[i + 2] * 0.1

// Find the upper part of one coherent foreground, favouring the centre.
// Exclude the boundary band where background colours leak into the mask.
export function subject(mask, w, h) {
  const rows = []
  for (let y = 0; y < h; y++) {
    let best = null
    for (let x = 0; x < w; ) {
      if (!(mask[y * w + x] > 0.8)) {
        x++
        continue
      }
      const start = x
      while (x < w && mask[y * w + x] > 0.8) x++
      const width = x - start
      if (width < w * 0.052) continue
      const cx = (start + x) / 2
      const score = width * (1 - Math.abs(cx / w - 0.5))
      if (!best || score > best.score) best = { y, cx, width, score }
    }
    if (best) rows.push(best)
  }
  if (rows.length < h * 0.24) return null
  const top = rows[0].y,
    size = rows.at(-1).y - top
  const upper = rows.filter((row) => row.y >= top + size * 0.12 && row.y <= top + size * 0.4)
  if (upper.length < Math.max(4, size * 0.18)) return null
  const cx = median(upper.map((r) => r.cx))
  const width = median(upper.map((r) => r.width))
  if (width > w * 0.76 || cx < w * 0.12 || cx > w * 0.88 || width < w * 0.067) return null
  return { cx, width, cy: top + size * 0.26, radius: Math.min(width * 0.38, h * 0.16), upper }
}

// Camera white balance and wall colours vary. Use near-neutral midtones as a
// weak reference. This estimates a relative cast, never a Kelvin temperature.
function ambient(pixels, mask, w, h) {
  const casts = [],
    tints = [],
    levels = []
  for (let y = 1; y < h; y += 5)
    for (let x = 1; x < w; x += 5) {
      const i = w * y + x
      if (mask[i] > 0.08) continue
      const p = i * 4,
        r = pixels[p],
        g = pixels[p + 1],
        b = pixels[p + 2]
      const l = luminance(pixels, p)
      if (l < 24 || l > 231) continue
      levels.push(l)
      if (Math.max(r, g, b) - Math.min(r, g, b) < Math.min(52, l * 0.31)) {
        casts.push((r - b) / (r + b + 12))
        tints.push((2 * g - r - b) / (2 * g + r + b + 24))
      }
    }
  return {
    cast: casts.length >= 24 ? median(casts) : null,
    tint: tints.length >= 24 ? median(tints) : 0,
    level: levels.length >= 24 ? median(levels) : null
  }
}

// Compare paired samples on the two sides at the same height. Median row
// differences limit the effect of specular highlights, glasses and clothing.
export function meter(pixels, mask, w, h) {
  const head = subject(mask, w, h)
  if (!head) return null
  const { cx, cy, upper, radius } = head
  const levels = [],
    biases = [],
    tones = [],
    differences = []
  for (const row of upper) {
    if (Math.abs(row.cx - cx) > radius * 0.65) continue
    const across = [],
      brightness = [],
      split = []
    for (let dx = 0.5; dx < Math.min(radius, row.width * 0.4); dx++) {
      const a = row.y * w + Math.floor(cx - dx),
        b = row.y * w + Math.floor(cx + dx)
      if (mask[a] < 0.83 || mask[b] < 0.83) continue
      const left = luminance(pixels, 4 * a),
        right = luminance(pixels, 4 * b)
      if (Math.min(left, right) < 16 || Math.max(left, right) > 241) continue
      brightness.push((left + right) / 2)
      across.push((left - right) / (left + right + 25))
      // Subtract paired chromaticities. A person's own colour largely
      // cancels, leaving the difference between a window and a warm lamp.
      const l = chroma(pixels, 4 * a),
        r = chroma(pixels, 4 * b)
      // Weight both sides equally even when the centre column is unpaired.
      tones.push((l + r) / 2)
      if (Math.min(left, right) >= 38) split.push(l - r)
    }
    if (brightness.length >= Math.max(3, radius * 0.4)) {
      levels.push(median(brightness))
      biases.push(median(across))
      if (split.length >= 3) differences.push(median(split))
    }
  }
  if (levels.length < Math.max(4, upper.length * 0.45)) return null
  const level = median(levels)
  if (level < 29 || level > 229) return null
  const reference = ambient(pixels, mask, w, h)
  const faceCast = clamp(median(tones) - 0.115, -0.25, 0.25)
  // Prefer neutral surroundings to estimates derived from skin or clothing.
  const cast = reference.cast === null ? faceCast * 0.55 : faceCast * 0.24 + reference.cast * 1.04
  const split = differences.length >= levels.length * 0.6 ? median(differences) : 0
  const bias = median(biases)
  const exposure = reference.level === null ? level : level * 0.69 + reference.level * 0.31
  return {
    ...lightSettings(bias, exposure, cast),
    tintShift: Math.round(clamp(reference.tint * 300, -30, 30)),
    splitWarmth: Math.abs(split) < 0.025 ? 0 : Math.round(clamp(split * 130, -32, 32)),
    bias,
    cx: cx / w,
    cy: cy / h,
    span: (radius * 2) / w
  }
}
function chroma(pixels, p) {
  const red = pixels[p],
    blue = pixels[p + 2]
  return (red - blue) / (red + blue + 12)
}
function lightSettings(bias, exposure, cast) {
  const strength = clamp((Math.abs(bias) - 0.04) / 0.28, 0, 1)
  const direction = Math.abs(bias) < 0.052 ? 'front' : bias > 0 ? 'left' : 'right'
  return {
    direction,
    warmth: Math.round(clamp(44 + cast * 120, 19, 74)),
    // The room renderer interprets 72 as the middle exposure.
    light: Math.round(clamp(72 + (exposure - 132) * (exposure > 132 ? 0.14 : 0.29), 44, 82)),
    falloff: direction === 'front' ? 0 : Math.round(15 + strength * 78),
    shadow: Math.round(55 + strength * 38)
  }
}

// A small native pixel crop avoids measuring softness introduced by resizing
// the segmentation input. Use diagonal differences in smooth areas to estimate
// grain and relative edge width on high-contrast contours to estimate blur.
export function detail(pixels, w, h, sourceWidth) {
  const luma = new Float32Array(w * h)
  for (let i = 0; i < luma.length; i++) luma[i] = luminance(pixels, i * 4)
  const noise = [],
    edges = []
  for (let y = 3; y < h - 3; y += 2)
    for (let x = 3; x < w - 3; x += 2) {
      const i = y * w + x,
        v = luma[i]
      if (v < 18 || v > 236) continue
      const sx = Math.abs(luma[i + 3] - luma[i - 3]),
        sy = Math.abs(luma[i + 3 * w] - luma[i - 3 * w])
      if (Math.max(sx, sy) < 13 && Math.abs(v - luma[i + w + 1]) < 14) {
        noise.push(Math.abs(v - luma[i + 1] - luma[i + w] + luma[i + w + 1]) / 2)
      }
      const d = sx > sy ? 1 : w,
        wide = Math.max(sx, sy)
      if (wide < 38) continue
      // Align the short span with the edge even when it falls between
      // stride-two samples. Keep the strongest section of a wide ramp.
      const narrow = Math.max(
        Math.abs(luma[i + d] - luma[i - d]),
        Math.abs(v - luma[i - 2 * d]),
        Math.abs(v - luma[i + 2 * d])
      )
      const left = Math.abs(v - luma[i - 3 * d]),
        right = Math.abs(luma[i + 3 * d] - v)
      if (Math.min(left, right) < wide * 0.14 && narrow < wide * 0.75) continue
      if (narrow > 0.23 * wide) edges.push(Math.min(1, narrow / wide))
    }
  const estimate = {}
  const pixelScale = 1280 / sourceWidth
  if (noise.length >= 70)
    estimate.grain = Math.round(clamp(5 + median(noise) * 8 * Math.min(1, pixelScale), 5, 54))
  if (edges.length >= 18) {
    const ratio = edges.sort((a, b) => a - b)[Math.floor(edges.length * 0.8)]
    // Convert native edge width to the 720p output plane. The shelf sits
    // behind the face, so even a sharp camera has a small defocus term.
    const spread = (1 - ratio) * 2.45 * pixelScale
    estimate.focus = Math.round(clamp(Math.hypot(0.58, spread) / 0.038, 12, 52))
  }
  return estimate
}

export const frameCount = 9
// Collect scalar features only. A subject leaving frame or a prolonged pause
// invalidates the burst. Drop outliers rather than averaging a flickering key.
export function calibration() {
  let samples = [],
    last = -Infinity
  function reset() {
    samples = []
    last = -Infinity
  }
  return {
    reset,
    add(sample, now) {
      if (!sample || now - last > 650) reset()
      if (!sample || now - last < 110) return { count: samples.length }
      last = now
      samples.push(sample)
      if (samples.length < frameCount) return { count: samples.length }
      const med = (key, list = samples) => median(list.map((s) => s[key]))
      const bias = med('bias'),
        cx = med('cx'),
        cy = med('cy'),
        light = med('light'),
        warmth = med('warmth')
      const stable = samples.filter(
        (s) =>
          Math.abs(s.bias - bias) < 0.082 &&
          Math.abs(s.cx - cx) < 0.047 &&
          Math.abs(s.cy - cy) < 0.065 &&
          Math.abs(s.light - light) <= 5 &&
          Math.abs(s.warmth - warmth) <= 8
      )
      if (stable.length < 7) {
        samples.shift()
        return { count: samples.length, moving: true }
      }
      const { direction, falloff, shadow } = lightSettings(med('bias', stable), 132, 0)
      const result = {
        direction,
        falloff,
        shadow,
        light: Math.round(med('light', stable)),
        warmth: Math.round(med('warmth', stable))
      }
      for (const key of ['focus', 'grain', 'tintShift', 'splitWarmth']) {
        const known = stable.filter((s) => Number.isFinite(s[key]))
        if (known.length < 5) continue
        const centre = med(key, known)
        const tolerance = key === 'focus' ? 5 : 7
        if (known.filter((s) => Math.abs(s[key] - centre) <= tolerance).length >= 5)
          result[key] = Math.round(centre)
      }
      reset()
      return { count: frameCount, result }
    }
  }
}

// Explicit simulations for trying the controls without sharing a camera.
export const examples = {
  lamp: { ...lightSettings(0.24, 102, 0.187), tintShift: -5, splitWarmth: 21, grain: 22, focus: 21 },
  day: { ...lightSettings(-0.17, 165, -0.108), tintShift: 2, splitWarmth: 13, grain: 8, focus: 15 },
  evening: { ...lightSettings(0, 65, 0.056), tintShift: -6, splitWarmth: 0, grain: 39, focus: 32 }
}

export function backgroundDifference(a, b) {
  const result = new Float32Array(a.length / 4)
  for (let i = 0; i < a.length; i += 4) {
    const diff = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
    result[i / 4] = clamp((diff - 42) / 58, 0, 1)
  }
  return result
}
