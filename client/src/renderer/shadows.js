import { blankCanvas } from './canvas.js'
import { anchor, clamp } from '../core/model.js'

// Render soft masks at a bounded resolution. A cached blur can then be projected
// onto a wall or a nearby cutout at any zoom, without filtering the 4K canvas.
const softMasks = new WeakMap()

// On canvases without filter support, three separable box passes approximate
// the Gaussian. Work on alpha only, without an off-screen shadow draw that
// WebKit may cull. Each pass transposes its output for the next axis.
function softenAlpha(ctx, sigma, pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)) {
  const { width, height } = ctx.canvas
  const a = new Float32Array(width * height),
    b = new Float32Array(a.length)
  const radius = Math.max(1, Math.round(Math.sqrt(sigma * sigma + 0.25) - 0.5))
  const span = 2 * radius + 1
  function pass(src, dst, w, h) {
    for (let y = 0; y < h; y++) {
      const start = y * w
      let sum = 0
      for (let x = -radius; x < w; x++) {
        if (x + radius < w) sum += src[start + x + radius]
        if (x > radius) sum -= src[start + x - radius - 1]
        if (x >= 0) dst[x * h + y] = sum / span
      }
    }
  }
  for (let i = 0; i < a.length; i++) a[i] = pixels.data[i * 4 + 3]
  for (let i = 0; i < 3; i++) {
    pass(a, b, width, height)
    pass(b, a, height, width)
  }
  for (let i = 0; i < a.length; i++) {
    const q = i * 4
    pixels.data[q] = 22
    pixels.data[q + 1] = 14
    pixels.data[q + 2] = 8
    pixels.data[q + 3] = a[i]
  }
  ctx.putImageData(pixels, 0, 0)
}

function soften(mask, spread) {
  let cache = softMasks.get(mask)
  if (!cache) softMasks.set(mask, (cache = new Map()))
  const w = mask.width,
    h = mask.height
  const ratio = Math.min(1, 256 / Math.max(w, h))
  const sigma = Math.max(0.55, Math.round(spread * h * ratio * 2) / 2)
  if (cache.has(sigma)) return cache.get(sigma)
  const pad = Math.ceil(sigma * 3.25)
  const image = blankCanvas()
  const sw = Math.max(1, Math.round(w * ratio)),
    sh = Math.max(1, Math.round(h * ratio))
  image.width = sw + pad * 2
  image.height = sh + pad * 2
  const ctx = image.getContext('2d')
  if ('filter' in ctx) {
    // Give the sampler transparent pixels outside the silhouette, even when
    // the source is tightly cropped and the backend clamps to its edges.
    const padded = blankCanvas()
    padded.width = image.width
    padded.height = image.height
    padded.getContext('2d').drawImage(mask, pad, pad, sw, sh)
    ctx.filter = 'blur(' + sigma + 'px)'
    ctx.drawImage(padded, 0, 0)
  } else {
    ctx.drawImage(mask, pad, pad, sw, sh)
    softenAlpha(ctx, sigma)
  }
  const result = { image, px: pad / sw, py: pad / sh }
  if (cache.size >= 5) cache.delete(cache.keys().next().value)
  cache.set(sigma, result)
  return result
}
export function project(ctx, mask, cx, cy, w, h, angle, blur, alpha) {
  if (alpha <= 0.001) return
  const { image, px, py } = soften(mask, blur / h)
  ctx.save()
  ctx.translate(cx, cy)
  if (angle) ctx.rotate((angle * Math.PI) / 180)
  ctx.globalAlpha = clamp(alpha, 0, 1)
  ctx.drawImage(image, -w * (0.5 + px), -h * (0.5 + py), w * (1 + 2 * px), h * (1 + 2 * py))
  ctx.restore()
}
// A small strip of occlusion follows the actual lower contour. Each column
// fades quickly in front and more slowly under the object, away from the viewer.
const footprints = new WeakMap()
function footprint(material, box, item) {
  if (footprints.has(material)) return footprints.get(material)
  const { width, height } = material.mask
  const strip = blankCanvas()
  const sx = width / box.w, sy = height / box.h
  const pad = Math.ceil(5 * sx), half = Math.ceil(14 * sy)
  strip.width = width + 2 * pad
  strip.height = 2 * half
  const g = strip.getContext('2d')
  const pixels = g.createImageData(strip.width, strip.height)
  const softness = clamp(box.h * 0.009, 0.95, 2.1)
  for (const part of material.contacts) {
    const start = pad + Math.round(part.x * width - part.edge.length / 2)
    for (let i = 0; i < part.edge.length; i++) {
      if (!part.edge[i]) continue
      const gap = (height * anchor(item) - part.edge[i]) / sy
      const strength = Math.exp(-Math.max(0, gap - 0.8) / 4)
      for (let j = 0; j < strip.height; j++) {
        const d = (j + 0.5 - half) / sy + gap
        const falloff = d / (softness * (d < 0 ? 2.9 : 1.12))
        pixels.data[4 * (j * strip.width + start + i) + 3] = 255 * strength * Math.exp(-falloff * falloff)
      }
    }
  }
  softenAlpha(g, Math.max(0.65, sx * 0.68), pixels)
  const result = { strip, width: strip.width / width, height: strip.height / height }
  footprints.set(material, result)
  return result
}

// Local origin at the object's foot, +Y towards the front edge. The same
// shadow can be laid onto a photographed board or a 3D shelf texture.
export function shelfShadow(ctx, entry, reach, drift, depthScale = 1) {
  const { material, box, item, room } = entry
  const { w, h } = box
  const amount = room.shadow * 0.01
  if (!material || !amount || item.mount) return
  const contact = amount * room.grounding * 0.01
  const cy = (0.5 - anchor(item)) * h
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  function cast(dx, dz, blur, opacity) {
    ctx.save()
    ctx.transform(1, 0, -dx / h, dz / h, 0, 0)
    project(ctx, material.mask, 0, cy, w, h, item.rotate, blur, opacity)
    ctx.restore()
  }
  // The broader shadow follows the key light. Ambient occlusion stays close
  // to the base even when the light moves to the opposite side.
  if (reach > 0) cast(drift, reach, clamp(h * 0.061, 4, 17), amount * (item.glow ? 0.16 : 0.48))
  if (contact) {
    ctx.scale(1, depthScale)
    cast(0, clamp(h * 0.23, 13, 50), clamp(h * 0.13, 7, 25), contact * 0.73)
    if (material.contacts.length) {
      const foot = footprint(material, box, item)
      ctx.globalAlpha = contact
      ctx.translate(0, cy)
      ctx.rotate(item.rotate * Math.PI / 180)
      const sw = foot.width * w, sh = foot.height * h
      ctx.drawImage(foot.strip, -sw / 2, -cy - sh / 2, sw, sh)
    }
  }
  ctx.restore()
}

const depthOf = (o) => (o.mount === 'wall' ? 108 : o.mount === 'hang' ? 65 : o.recess)
export function castOnObject(receiver, group) {
  const { room, item, box, light } = receiver
  if (!room.shadow || !room.contact || item.glow) return []
  const shadows = []
  for (const other of group) {
    if (other === receiver || !other.material || other.item.glow || other.item.hidden) continue
    const { item: caster, box: source } = other
    const dx = box.cx - source.cx
    const gap = Math.abs(dx) - (box.w + source.w) * 0.5
    if (gap > source.h * 0.48 || Math.abs(box.cy - source.cy) > (box.h + source.h) * 0.76) continue
    // A rear item cannot cast forward onto a nearer item. At the same depth
    // a side-lit neighbour can still shade the edge facing the light.
    const delta = depthOf(item) - depthOf(caster)
    if (delta < -3 || (Math.abs(dx) > 2 && dx * light.side < 0)) continue
    if (!light.side && delta < 6) continue
    const depth = clamp(delta / 100, 0, 1)
    const reach = source.h * (0.115 + 0.31 * depth)
    const offset = reach * light.side
    const cy = source.cy - box.cy + source.h * (0.018 + 0.118 * depth)
    const cx = offset - dx
    const blur = Math.max(1.5, source.h * (0.021 + 0.056 * depth))
    if (
      !item.rotate &&
      !caster.rotate &&
      (Math.abs(cx) > (box.w + source.w) / 2 + 3 * blur || Math.abs(cy) > (box.h + source.h) / 2 + 3 * blur)
    )
      continue
    const opacity = (0.17 + 0.3 * Math.abs(light.side) + 0.15 * depth) * (1 - depth * 0.38)
    shadows.push({
      source: other.material,
      cx,
      cy,
      w: source.w,
      h: source.h,
      angle: caster.rotate,
      blur,
      opacity
    })
  }
  return shadows
}

// The target is an isolated source-atop layer: transparent pixels (including
// holes in a handle or between two legs) cannot receive another object's shadow.
export function shadeSurface(ctx, o, b, casts, amount) {
  if (!casts.length || !amount) return
  ctx.save()
  ctx.translate(b.w / 2, b.h / 2)
  ctx.rotate((-o.rotate * Math.PI) / 180)
  for (const cast of casts) {
    project(
      ctx,
      cast.source.mask,
      cast.cx,
      cast.cy,
      cast.w,
      cast.h,
      cast.angle,
      cast.blur,
      cast.opacity * amount
    )
  }
  ctx.restore()
}
