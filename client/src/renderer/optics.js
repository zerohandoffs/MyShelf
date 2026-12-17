import { blankCanvas } from './canvas.js'
import { cameraLook } from './camera-look.js'
// Light transport for the front-facing photographic plates. The low-frequency
// radiance of the wall behind each opening acts as a local exposure reference.
import { localLight, sample } from './lighting.js'
import { project, shelfShadow, castOnObject } from './shadows.js'
import { contactSpans, neighbourLight, lightSurface, hash } from './physical.js'
import { rooms, SX, SY, seat } from '../core/interiors.js'
import { catalog, apertures, geometry, framing, clamp, W, H, finishes, anchor } from '../core/model.js'

const create = (w, h) => {
  const c = blankCanvas()
  c.width = w
  c.height = h
  return c
}
const gaussian = (x, center, radius) => Math.exp(-(((x - center) / radius) ** 2))
const mix = (a, b, t) => a + (b - a) * t
const clamp01 = (x) => clamp(x, 0, 1)

// Silhouettes of the two floating shelves at their photographed positions.
function floatingFront(ctx, index, shift) {
  const points =
    index === 0
      ? [
          [0, 253],
          [1442, 253],
          [1442, 283],
          [1404, 300],
          [25, 300],
          [0, 293]
        ]
      : [
          [0, 526],
          [1402, 523],
          [1440, 528],
          [1440, 560],
          [0, 560]
        ]
  points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * SX, y * SY + shift))
  ctx.closePath()
}

// Follow the actual boards, their exposed edges and the back panel cutouts.
// The same transformed opening coordinates are used for shelf-height changes.
function clipFinish(ctx, room, rows, l, r) {
  const path = (points) => {
    points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * SX, y * SY))
    ctx.closePath()
  }
  ctx.beginPath()
  if (room.photo === 'sunset') {
    for (const row of rows)
      if (row.source < 2) floatingFront(ctx, row.source, row.lower - rooms.sunset.shelves[row.source][1] * SY)
    path([
      [0, 784],
      [32, 768],
      [1400, 764],
      [1456, 816],
      [1456, 941],
      [0, 941]
    ])
  } else if (room.photo === 'dusk') {
    path([
      [302, 0],
      [1672, 0],
      [1672, 941],
      [452, 941],
      [383, 905],
      [302, 869]
    ])
  } else if (room.photo === 'window') {
    path([
      [229, 0],
      [1672, 0],
      [1672, 941],
      [238, 941],
      [230, 855],
      [221, 829],
      [221, 670]
    ])
  } else {
    ctx.rect(l, 0, r - l, H)
    if (room.photo === 'paper') {
      for (const row of rows) {
        const upper = row.y + [42, 23, 14, 6][row.start] * SY,
          lower = row.lower - [2, 2, 15, 40][row.source] * SY
        for (const [a, b] of [
          [75, 347],
          [397, 677],
          [705, 988],
          [1018, 1294],
          [1349, 1596]
        ]) {
          ctx.rect(a * SX, upper, (b - a) * SX, lower - upper)
        }
      }
    }
  }
  ctx.clip('evenodd')
}
// Blend only the wall textures on either side of a removed shelf. The result
// is independent of the current drag position and can be reused across bays.
const joinedOpenings = new WeakMap()
function joinedOpening(img, p, row) {
  if (!joinedOpenings.has(img)) joinedOpenings.set(img, new Map())
  const cache = joinedOpenings.get(img)
  const key = row.start + '-' + row.source
  if (cache.has(key)) return cache.get(key)
  const [top, firstEnd] = p.backing[row.start],
    [lastStart, end] = p.backing[row.source]
  const sw = p.right - p.left,
    h = end - top
  const result = create(sw, h),
    back = result.getContext('2d')
  const cut = firstEnd - top
  const base = end - lastStart
  const first = Math.round(cut * 0.62),
    last = Math.round(base * 0.55)
  // Retain the grain near the real boards. Stretch only the central band.
  back.drawImage(img, p.left, end - last, sw, last, 0, h - last, sw, last)
  back.drawImage(img, p.left, end - base * 0.83, sw, base * 0.83 - last, 0, first, sw, h - first - last)
  back.globalCompositeOperation = 'destination-in'
  const fade = back.createLinearGradient(0, first, 0, h - last)
  fade.addColorStop(0, '#0000')
  fade.addColorStop(1, '#000')
  back.fillStyle = fade
  back.fillRect(0, 0, sw, h)
  back.globalCompositeOperation = 'destination-over'
  back.drawImage(img, p.left, top, sw, first, 0, 0, sw, first)
  back.drawImage(img, p.left, top + first, sw, cut * 0.86 - first, 0, first, sw, h - first - last)
  cache.set(key, result)
  return result
}

// Sample the wall at its native scale. Crossfade the two neighbouring strips
// in their overlap, then feather the repaired area into the original photo.
const wallPatches = new WeakMap()
function wallPatch(img, index) {
  if (!wallPatches.has(img)) wallPatches.set(img, [])
  const patches = wallPatches.get(img)
  if (patches[index]) return patches[index]
  const { backing, right: w } = rooms.sunset
  const [start, top] = backing[index],
    [bottom, end] = backing[index + 1]
  const feather = 50
  const h = bottom - top + 2 * feather
  const above = Math.min(166, top - start),
    below = Math.min(166, end - bottom)
  const patch = create(w, h),
    g = patch.getContext('2d')
  g.drawImage(img, 0, bottom, w, below, 0, h - below, w, below)
  g.globalCompositeOperation = 'destination-in'
  const blend = g.createLinearGradient(0, h - below, 0, above)
  blend.addColorStop(0, '#0000')
  blend.addColorStop(1, '#000')
  g.fillStyle = blend
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'destination-over'
  g.drawImage(img, 0, top - above, w, above, 0, 0, w, above)
  g.globalCompositeOperation = 'destination-in'
  const edge = g.createLinearGradient(0, 0, 0, h)
  edge.addColorStop(0, '#0000')
  edge.addColorStop(feather / h, '#000')
  edge.addColorStop(1 - feather / h, '#000')
  edge.addColorStop(1, '#0000')
  g.fillStyle = edge
  g.fillRect(0, 0, w, h)
  patches[index] = { patch, y: (top - feather) * SY }
  return patches[index]
}

// The sunlit wall is continuous behind both floating shelves. Reveal a fixed
// patch only where an original board and its cast shadow have been exposed.
function drawFloatingShelves(ctx, img, rows) {
  const p = rooms.sunset
  const moved = []
  for (const i of [0, 1]) {
    const row = rows.find((r) => r.source === i)
    const original = p.shelves[i][1] * SY
    if (row?.lower === original) continue
    const { patch, y } = wallPatch(img, i)
    ctx.drawImage(patch, 0, y, patch.width * SX, patch.height * SY)
    if (row) moved.push([i, row.lower - original])
  }
  // Paint fronts only after both gaps have been repaired, since a shelf can
  // move across the original position of a deleted neighbour.
  for (const [i, shift] of moved) {
    const underside = p.shelves[i + 1][0] * SY + shift
    const reach = Math.min(60, p.backing.at(-1)[1] * SY - underside)
    ctx.save()
    const shade = ctx.createLinearGradient(0, underside, 0, underside + reach)
    shade.addColorStop(0, '#35180794')
    shade.addColorStop(0.35, '#421d0a48')
    shade.addColorStop(1, '#421d0a00')
    ctx.fillStyle = shade
    ctx.fillRect(0, underside - 1, 1440 * SX, reach + 1)
    ctx.beginPath()
    floatingFront(ctx, i, shift)
    ctx.clip()
    ctx.drawImage(img, 0, shift, W, H)
    ctx.restore()
  }
}

function drawOpening(ctx, img, p, row) {
  const { start, source } = row
  const upperShift = row.y - p.shelves[start][0] * SY
  const lowerShift = row.lower - p.shelves[source][1] * SY
  if (start === source && !upperShift && !lowerShift) return

  // The original plate already contains the fixed header and cabinet base.
  // Only resize the exposed wall. Snap adjacent cuts to the same pixel to
  // avoid a hairline of the old shelf showing through at fractional edges.
  const top = p.backing[start][0],
    bottom = p.backing[source][1]
  const y = Math.round(top * SY + upperShift),
    end = Math.round(bottom * SY + lowerShift)
  const x = p.left * SX,
    sw = p.right - p.left,
    width = sw * SX
  if (start !== source) ctx.drawImage(joinedOpening(img, p, row), x, y, width, end - y)
  else ctx.drawImage(img, p.left, top, sw, bottom - top, x, y, width, end - y)

  // Translate the front, its upper surface and the underside as one piece.
  if (lowerShift && source + 1 < p.backing.length) {
    const next = Math.round(p.backing[source + 1][0] * SY + lowerShift)
    const h = next - end
    ctx.drawImage(img, p.left, (end - lowerShift) / SY, sw, h / SY, x, end, width, h)
  }
}

export function roomPlate(ctx, room, img) {
  const { sections, openings } = geometry(room)
  drawPlate(ctx, room, img, sections)
  if (!room.parts) return
  // Rebuild only the bays whose panels have been moved or removed. The
  // room is mirrored by the parent transform, so columns keep their IDs.
  const p = rooms[room.photo]
  for (const [c, [left, right]] of p.cells.entries()) {
    const rows = openings.filter((row) => row.c === c)
    if (rows.length === sections.length && rows.every((row, i) => row.lower === sections[i].lower)) continue
    ctx.save()
    ctx.beginPath()
    ctx.rect(left * SX, 0, (right - left) * SX, H)
    ctx.clip()
    drawPlate(ctx, room, img, rows, true)
    ctx.restore()
  }
}
function drawPlate(ctx, room, img, rows, detached = false) {
  const p = rooms[room.photo],
    l = p.left * SX,
    r = p.right * SX
  // Preserve the room and its window at the edges when a board is moved.
  ctx.drawImage(img, 0, 0, W, H)
  if (detached || room.heights.some(Boolean) || rows.length !== p.shelves.length) {
    if (p === rooms.sunset) drawFloatingShelves(ctx, img, rows)
    else for (const row of rows) drawOpening(ctx, img, p, row)
  }
  if (room.finish !== p.finish) {
    ctx.save()
    clipFinish(ctx, room, rows, l, r)
    // Retain the photographed wood highlights while tinting the cabinetry.
    const color = finishes[room.finish]?.[2] || room.custom
    ctx.globalCompositeOperation = 'color'
    ctx.fillStyle = color
    ctx.globalAlpha = 0.82
    ctx.fillRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = 0.7
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  if (room.led) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (const row of rows) {
      const light = ctx.createLinearGradient(0, row.y, 0, row.lower)
      light.addColorStop(0, '#ef9835')
      light.addColorStop(0.35, '#ef8f263e')
      light.addColorStop(1, '#ef8f2600')
      ctx.fillStyle = light
      ctx.globalAlpha = (0.64 * room.led) / 100
      for (const c of row.cells) ctx.fillRect(c.x, c.y, c.w, c.h)
    }
    ctx.restore()
  }
}
const books = new Set([
  'artbooks',
  'novels',
  'poetry',
  'paperback',
  'essays',
  'literature',
  'magazines',
  'fiction',
  'travel',
  'heirloom',
  'design',
  'classics',
  'comics',
  'book',
  'nordic'
])
const frames = new Set(['city', 'mountain', 'bauhaus', 'beach', 'paris', 'record', 'sign'])
const storage = new Set(['archive', 'basket', 'novelStack', 'stack', 'radio', 'leather'])
const plants = new Set([
  'fern',
  'pothos',
  'daisy',
  'snake',
  'monstera',
  'bonsai',
  'orchid',
  'stems',
  'cactus'
])
for (const [key, , , , , group] of catalog) {
  if (['shelf', 'novel', 'covers', 'tales', 'cloth', 'folio'].includes(group)) books.add(key)
  if (group === 'pile') storage.add(key)
  if (['photo', 'prints', 'oils'].includes(group)) frames.add(key)
}
const spriteCache = new Map()
let serial = 0,
  spriteId = 0,
  cachedPixels = 0
export function flushMaterialCache() {
  serial++
  spriteCache.clear()
  cachedPixels = 0
}

function mountPrint(c, key, photo, o, w, h, pad) {
  const [x, y, rw, rh, lean = 0, slope = 0] = apertures[key]
  const fw = (w - 2 * pad) / 250,
    fh = (h - 2 * pad) / 250
  const width = rw * fw,
    height = rh * fh
  const crop = Math.max(width / photo.width, height / photo.height)
  const srcW = width / crop,
    srcH = height / crop
  const sx = (photo.width - srcW) * (o.printX ?? 50) * 0.01,
    sy = (photo.height - srcH) * (o.printY ?? 50) * 0.01
  c.save()
  c.translate(pad + x * fw, pad + y * fh)
  c.transform(1, (slope * fh) / fw, (lean * fw) / fh, 1, 0, 0)
  c.fillStyle = '#f0eadf'
  c.fillRect(0, 0, width, height)
  c.drawImage(photo, sx, sy, srcW, srcH, 0, 0, width, height)
  const light = c.createLinearGradient(0, 0, 0, height)
  light.addColorStop(0, '#25170769')
  light.addColorStop(0.036, '#32291d13')
  light.addColorStop(1, '#ecdec817')
  c.fillStyle = light
  c.fillRect(0, 0, width, height)
  c.restore()
}
function sprite(img, o, b, room, area, field, scale, photoInset) {
  const { row, cell } = area
  const k = JSON.stringify([
    serial,
    room.photo,
    room.mirrored,
    room.hd,
    img.width,
    img.height,
    room.match,
    room.shadow,
    room.grounding,
    room.lightSide,
    room.tint,
    b.w,
    b.h,
    o.key,
    o.x,
    o.y,
    o.h,
    o.hue,
    o.brightness,
    o.rotate,
    o.flip,
    o.color,
    o.text,
    o.author,
    o.frame,
    o.mount,
    o.glow,
    o.recess,
    o.stretch,
    o.inset,
    o.printX,
    o.printY,
    scale > 1 ? scale : 1
  ])
  if (spriteCache.has(k)) return spriteCache.get(k)
  const mult = Math.min(scale > 1 ? scale : 1.33, 2048 / Math.max(b.w, b.h))
  const width = Math.ceil(b.w * mult),
    height = Math.ceil(b.h * mult)
  const can = create(width, height),
    c = can.getContext('2d', { willReadFrequently: true })
  const { w, h, pad } = b
  c.save()
  c.scale(width / w, height / h)
  if (o.flip) {
    c.translate(w, 0)
    c.scale(-1, 1)
  }
  if (o.frame !== 'none') {
    const color = { white: '#e7e1d8', black: '#28231f', wood: '#99633a' }[o.frame]
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#fff4dd99'
    c.lineWidth = 1.5
    c.strokeRect(1, 1, w - 2, h - 2)
    const bevel = pad * 0.39
    c.fillStyle = '#f8f1e2'
    c.fillRect(bevel, bevel, w - 2 * bevel, h - 2 * bevel)
    c.strokeStyle = '#2c160957'
    c.lineWidth = 2
    c.strokeRect(bevel, bevel, w - 2 * bevel, h - 2 * bevel)
  }
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, pad, pad, w - 2 * pad, h - 2 * pad)
  if (photoInset && Object.hasOwn(apertures, o.key)) mountPrint(c, o.key, photoInset, o, w, h, pad)
  if (o.frame !== 'none' || frames.has(o.key)) {
    const glint = c.createLinearGradient(0, 0, w, h)
    glint.addColorStop(0, '#fffff742')
    glint.addColorStop(0.32, '#fafbf512')
    glint.addColorStop(0.335, '#ffffff02')
    glint.addColorStop(1, '#fffbf304')
    c.globalCompositeOperation = 'source-atop'
    c.fillStyle = glint
    c.fillRect(0, 0, w, h)
  }
  c.restore()
  const photo = room.photo,
    night = photo === 'dusk',
    sun = photo === 'sunset',
    oak = photo === 'window'
  const f = room.match * 0.01,
    dir = room.lightSide
  const pix = c.getImageData(0, 0, width, height),
    d = pix.data
  const hue = (o.hue * Math.PI) / 180,
    co = Math.cos(hue),
    si = Math.sin(hue),
    shade = 1 - (o.recess - 44) * 0.0019
  const color = [1 + room.tint * 0.31, 1 - Math.abs(room.tint) * 0.062, 1 - room.tint * 0.59]
  const source = books.has(o.key),
    column = new Float32Array(width),
    sampleX = new Float32Array(width)
  for (let i = 0; i < width; i++) {
    const u = i / width,
      x = b.x + u * w
    const dist = Math.max(0, Math.min(x - cell.x, cell.x + cell.w - x))
    const falloff = 1 - 0.33 * Math.exp(-dist / 25)
    const directional = 1 + (0.5 - u) * dir * (source ? 0.21 : 0.39)
    column[i] = directional * falloff * shade
    sampleX[i] = clamp(x, cell.x + cell.w * 0.065, cell.x + cell.w * 0.935)
  }
  // Keep light samples on the wall, above the back edge of the shelf.
  const reveal = row.reveal ?? Math.max(0, (row.lower - H * 0.435) * room.depth * 0.01)
  const lastY = row.lower - clamp(reveal + 14, row.h * 0.12, row.h * 0.46)
  for (let j = 0; j < height; j++) {
    const v = j / height,
      y = b.y + h * v
    const fieldY = clamp(y, row.y + row.h * 0.14, lastY)
    const head = 1 - (night ? 0.06 : 0.24) * Math.exp(-Math.max(0, y - row.y) / 36)
    const contact = o.mount
      ? 1
      : 1 -
        room.grounding * 0.01 * room.shadow * 0.01 * (source ? 0.32 : 0.27) * Math.exp(-Math.abs(o.y - y) / 5)
    const vertical = head * contact * (night ? 1.24 - 0.43 * v : 1.04 - 0.075 * v)
    for (let i = 0; i < width; i++) {
      const q = 4 * (j * width + i)
      if (!d[q + 3]) continue
      const wall = sample(field.lum, sampleX[i], fieldY)
      const x = b.x + (i * w) / width
      let light
      if (oak) light = 0.334 + wall * 0.00445 + 0.061 * (room.mirrored ? x / W : 1 - x / W)
      else if (night) light = 0.223 + 0.00389 * wall
      else if (sun) light = 0.217 + wall * 0.00395
      else if (photo === 'kew') light = 0.415 + wall * 0.00334
      else if (photo === 'paper') light = 0.236 + 0.00336 * wall
      else light = 0.57 + 0.00203 * wall
      const strength = clamp(light * column[i] * vertical, 0.145, 1.39)
      const red = d[q],
        green = d[q + 1],
        blue = d[q + 2]
      const value = 0.27 * red + 0.64 * green + 0.09 * blue
      const sat = 1 - f * (night ? 0.24 : 0.137)
      let rr = value + (red - value) * sat,
        gg = value + (green - value) * sat,
        bb = value + (blue - value) * sat
      if (hue) {
        const R = (rr - value) * co + (bb - value) * si,
          B = (bb - value) * co - (rr - value) * si
        rr = value + R
        bb = value + B
        gg = value - (R * 0.27 + B * 0.09) / 0.64
      }
      const lamp = o.glow ? clamp01((value - 68) / 95) * 0.95 : 0
      const exposure = (mix(1, strength, f * (1 - lamp)) * o.brightness) / 100
      const bounce = (1 - strength) * f * (night ? 8 : 11)
      d[q] = rr * exposure * mix(1, color[0], f) + bounce * 1.31
      d[q + 1] = gg * exposure * mix(1, color[1], f) + bounce * 0.92
      d[q + 2] = bb * exposure * mix(1, color[2], f) + bounce * 0.64
    }
  }
  c.putImageData(pix, 0, 0)
  // Determine the visible outline of the bookend to project its side cover.
  const sign = b.cx < W * 0.5 ? 1 : -1
  const outline = []
  if (source || frames.has(o.key) || o.frame !== 'none' || storage.has(o.key)) {
    for (let j = 0; j < height; j++) {
      let i = sign > 0 ? width - 1 : 0
      while (i >= 0 && i < width && d[(j * width + i) * 4 + 3] < 160) i -= sign
      if (i < 0 || i >= width) continue
      const q = 4 * (j * width + clamp(i - sign * 4, 0, width - 1))
      outline.push([(i * w) / width, (j * h) / height, d[q], d[q + 1], d[q + 2]])
    }
  }
  // Premultiply an ink mask once per sprite so an off-screen draw cannot be
  // culled by a browser before it produces a shadow.
  const mask = create(width, height),
    mc = mask.getContext('2d')
  mc.drawImage(can, 0, 0)
  mc.globalCompositeOperation = 'source-in'
  mc.fillStyle = '#160e08'
  mc.fillRect(0, 0, width, height)
  const result = { id: ++spriteId, can, outline, mask, contacts: contactSpans(d, width, height, anchor(o)) }
  // Bound total pixel storage as well as the entry count while resizing large cutouts.
  cachedPixels += width * height
  while (spriteCache.size && (cachedPixels > 9000000 || spriteCache.size >= 96)) {
    const oldest = spriteCache.keys().next().value
    const { can } = spriteCache.get(oldest)
    cachedPixels -= can.width * can.height
    spriteCache.delete(oldest)
  }
  spriteCache.set(k, result)
  return result
}
function sidePlane(ctx, o, b, outline, cell) {
  if (
    !outline.length ||
    o.key === 'basket' ||
    o.key === 'radio' ||
    o.key === 'archive' ||
    Math.abs(o.rotate) > 1
  )
    return
  const projection = frames.has(o.key) || o.frame !== 'none' ? 0.006 : Math.min(0.041, b.h * 0.00024)
  const dx = clamp(
    (W * 0.5 - b.cx) * projection,
    Math.min(0, cell.x - b.x),
    Math.max(0, cell.x + cell.w - b.x - b.w)
  )
  const dy = Math.min(0, (H * 0.44 - o.y) * projection)
  if (Math.abs(dx) < 2) return
  const side = outline.slice(Math.floor(outline.length * 0.19), Math.floor(outline.length * 0.88))
  const dir = dx > 0 ? 1 : -1
  if (side.length < 6) return
  const base = side.reduce((n, p) => n + p[0], 0) / side.length
  const edge = outline.filter((p) => Math.abs(p[0] - base) < b.h * 0.18)
  if (!edge.length) return
  const start = edge[0],
    end = edge.at(-1)
  const red = side.reduce((a, p) => a + p[2], 0) / side.length,
    green = side.reduce((a, p) => a + p[3], 0) / side.length,
    blue = side.reduce((a, p) => a + p[4], 0) / side.length
  const x = b.x,
    y = b.y
  const g = ctx.createLinearGradient(x + base, y, x + base + dx, y)
  const tone = (a) =>
    'rgb(' + Math.floor(red * a) + ',' + Math.floor(green * a) + ',' + Math.floor(blue * a) + ')'
  g.addColorStop(0, tone(0.69))
  g.addColorStop(0.12, tone(0.51))
  g.addColorStop(1, tone(0.36))
  ctx.fillStyle = g
  ctx.beginPath()
  for (const p of edge) ctx.lineTo(x + p[0] - dir * 1.8, y + p[1])
  for (let j = edge.length - 1; j >= 0; j--) {
    const p = edge[j]
    ctx.lineTo(x + p[0] + dx, y + p[1] + dy + (b.h - p[1]) * projection * 0.8)
  }
  ctx.closePath()
  ctx.fill()
  if (dy < 0 && books.has(o.key) && !o.rotate) {
    ctx.save()
    ctx.fillStyle = 'rgba(208,180,134,.46)'
    ctx.beginPath()
    ctx.moveTo(x + start[0], y + start[1])
    ctx.lineTo(x + start[0] + dx, y + start[1] + dy + b.h * projection)
    ctx.lineTo(x + start[0] + dx - dir * 7, y + start[1] + dy + b.h * projection)
    ctx.lineTo(x + start[0] - dir * 7, y + start[1])
    ctx.fill()
    ctx.restore()
  }
}
function halo(ctx, x, y, w, h, rgba, hard = 0) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(Math.max(0.1, w), Math.max(0.1, h))
  const g = ctx.createRadialGradient(0, 0, hard, 0, 0, 1)
  g.addColorStop(0, rgba)
  g.addColorStop(1, '#00000000')
  ctx.fillStyle = g
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}
function cord(ctx, b, row, dir, scale, weight) {
  ctx.save()
  ctx.translate(b.cx, row.y)
  ctx.lineCap = 'round'
  ctx.shadowColor = 'rgba(25,13,6,' + weight * 0.5 + ')'
  ctx.shadowOffsetX = dir * 3 * scale
  ctx.shadowOffsetY = 2 * scale
  ctx.shadowBlur = 2 * scale
  ctx.strokeStyle = '#392e24'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, 3)
  ctx.arc(0, 5, 2, Math.PI * 1.5, Math.PI * 3.4)
  ctx.moveTo(0, 7)
  ctx.lineTo(0, b.cy - row.y)
  ctx.stroke()
  ctx.shadowColor = 'transparent'
  ctx.strokeStyle = '#d1b48c'
  ctx.lineWidth = 0.72
  ctx.translate(-0.6 * dir, 0)
  ctx.stroke()
  ctx.restore()
}
// Separate wall projection from compositing: a shadow cast on the wall
// must never be drawn over the foreground simply because its layer came last.
export function prepareItem(entry, room, scale, field, photoInset) {
  const { item, box, cell, group, img } = entry
  const nearby = neighbourLight(item, box, group, room)
  const light = localLight(room, field, cell, box, nearby)
  const local = { ...room, direction: light.direction, lightSide: light.side, tint: light.tint }
  entry.light = light
  entry.room = local
  entry.near = room.direction === light.direction ? nearby : neighbourLight(item, box, group, local)
  entry.material = entry.cached?.material || sprite(img, item, box, local, entry, field, scale, photoInset)
}

function clipOpening(ctx, cell) {
  ctx.beginPath()
  ctx.rect(cell.x, cell.y, cell.w, cell.h + 1)
  ctx.clip()
}

// Match the shelf polygon in roomPaint and the measured slope on photo plates.
function boardPlane(entry) {
  const { row, room, cell } = entry
  const depth = row.reveal ?? Math.max(0, (row.lower - H * 0.435) * room.depth * 0.01)
  const front = x => room.photo ? seat(row, x, 0) : row.lower
  const back = x => front(x) - depth
  const l = cell.x, r = l + cell.w
  const inset = room.photo || room.type === 'open' ? 0 : room.depth * 0.01
  return { depth, front, back, l, r, bl: mix(l, W / 2, inset), br: mix(r, W / 2, inset) }
}
export function castOnRoom(ctx, entry) {
  const { item: o, box: b, room, cell, material, light, row } = entry
  const { w, h, cx, cy } = b
  const weight = room.shadow * 0.01
  const plane = boardPlane(entry)
  const { depth, l, r, back: rear } = plane
  entry.seated = !o.mount && Math.abs(o.y - seat(row, o.x, o.recess)) < 9
  let lateral = 0
  ctx.save()
  clipOpening(ctx, cell)
  if (o.glow) {
    ctx.globalCompositeOperation = 'screen'
    halo(ctx, cx, cy - h * 0.14, h * 1.29, h * 1.16, '#ff951b99')
    if (!o.mount) halo(ctx, cx, o.y, w * 1.08, h * 0.18, '#ff9a3276')
    ctx.globalCompositeOperation = 'source-over'
  }
  if (material && weight) {
    if (depth > 0) {
      ctx.beginPath()
      ctx.moveTo(l, cell.y)
      ctx.lineTo(r, cell.y)
      ctx.lineTo(r, rear(r))
      ctx.lineTo(l, rear(l))
      ctx.clip()
    }
    if (o.mount) {
      const reach = o.mount === 'hang' ? 0.091 : 0.023
      project(
        ctx,
        material.mask,
        cx + light.side * reach * h,
        cy + reach * h * 0.75,
        w,
        h,
        o.rotate,
        Math.max(1.1, reach * h * 0.61),
        weight * 0.53
      )
    } else {
      const back = 1 - o.recess / 100
      const sun = room.photo === 'sunset',
        night = room.photo === 'dusk'
      lateral =
        light.side * h * (night ? 0.17 : sun ? 0.35 : 0.265) * (0.36 + back) + (W / 2 - cx) * 0.024 * back
      const compression = (night ? 0.73 : 0.94) - 0.085 * back
      const projectedH = h * compression
      const base = o.y + h * (sun ? 0.048 : 0.025)
      const softness = h * ((sun ? 0.022 : 0.032) + back * 0.083)
      project(
        ctx,
        material.mask,
        cx + lateral,
        base + (0.5 - anchor(o)) * projectedH,
        w,
        projectedH,
        o.rotate,
        softness,
        weight * (sun ? 0.51 : 0.405) * (o.glow ? 0.3 : 1)
      )
      project(
        ctx,
        material.mask,
        cx + light.side * h * 0.023,
        cy + 1,
        w,
        h,
        o.rotate,
        h * 0.035,
        weight * (0.14 + 0.18 * (1 - back))
      )
    }
  }
  ctx.restore()
  if (entry.seated && weight) supportShadow(ctx, entry, plane, lateral)
}

function supportShadow(ctx, entry, plane, lateral = 0) {
  const { item: o, box: b, room, cell, group } = entry
  if (o.mount || !room.shadow) return
  const support = !plane && group.find(p => p !== entry && !p.item.mount &&
    Math.abs(p.box.y - o.y) < 9 && Math.abs(p.box.cx - o.x) < p.box.w * 0.52)
  if (!plane && !support) return
  ctx.save()
  clipOpening(ctx, cell)
  ctx.beginPath()
  if (support) {
    ctx.rect(support.box.x, support.box.y - 2, support.box.w, support.box.h + 2)
  } else {
    const { l, r, bl, br, front, back, depth } = plane
    const lip = Math.max(0, 2 - depth)
    ctx.moveTo(l, front(l))
    ctx.lineTo(r, front(r))
    ctx.lineTo(br, back(br) - lip)
    ctx.lineTo(bl, back(bl) - lip)
  }
  ctx.clip()
  ctx.translate(o.x, o.y)
  const run = plane ? Math.max(0, o.y - plane.back(o.x)) : 0
  const ratio = clamp(b.h / 100, 0.6, 2.5)
  shelfShadow(ctx, entry, run * ratio, lateral * ratio)
  ctx.restore()
}

export function paintItem(ctx, entry, scale) {
  const { item: o, box: b, room, near, group, row, cell, cached, material } = entry
  const { w, h } = b
  if (!entry.seated) supportShadow(ctx, entry)
  if (o.mount === 'hang') cord(ctx, b, row, room.lightSide, scale, room.shadow / 100)
  if (!o.mount && material) sidePlane(ctx, o, b, material.outline, cell)
  ctx.save()
  ctx.translate(b.cx, b.cy)
  ctx.rotate((o.rotate * Math.PI) / 180)
  const blur = Math.abs(o.recess - 34) * room.aperture * 0.00037 * scale
  if (!cached && blur > 0.18 && 'filter' in ctx) ctx.filter = 'blur(' + blur + 'px)'
  if (room.wear && books.has(o.key) && !o.rotate && h > w * 1.2) {
    const lean = ((hash(o.key) % 21) - 10) * room.wear * 0.000033
    ctx.transform(1, 0, lean, 1, 0, 0)
  }
  const lit = cached?.lit || lightSurface(material.can, b, o, room, near, castOnObject(entry, group))
  ctx.drawImage(lit, -w * 0.5, -h * 0.5, w, h)
  ctx.restore()
  return lit
}
let texture
function makeNoise() {
  if (texture) return texture
  texture = create(512, 512)
  const c = texture.getContext('2d'),
    a = c.createImageData(512, 512)
  let seed = 3867
  for (let j = 0; j < a.data.length; j += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const v = (((seed >> 24) & 255) + ((seed >> 16) & 255) + ((seed >> 8) & 255)) / 3
    a.data[j] = a.data[j + 1] = a.data[j + 2] = v
    a.data[j + 3] = 255
  }
  c.putImageData(a, 0, 0)
  return texture
}
export function lens(ctx, room, scene, scale) {
  ctx.save()
  const w = scene.width,
    h = scene.height,
    r = room.focus * 0.057 * scale
  const v = framing(room)
  const drawFrame = () => ctx.drawImage(scene, v.x * scale, v.y * scale, v.w * scale, v.h * scale, 0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  drawFrame()
  if (!room.cameraOptics && r > 0.15) {
    if ('filter' in ctx) {
      ctx.filter = 'blur(' + r + 'px)'
      drawFrame()
      ctx.filter = 'none'
    } else {
      const ratio = Math.max(1.3, 2.65 * r)
      const small = create(Math.ceil(w / ratio), Math.ceil(h / ratio)),
        g = small.getContext('2d')
      g.imageSmoothingQuality = 'high'
      g.drawImage(scene, v.x * scale, v.y * scale, v.w * scale, v.h * scale, 0, 0, small.width, small.height)
      ctx.drawImage(small, 0, 0, w, h)
    }
  }
  ctx.scale(scale, scale)
  // A broad side light also reaches photographed walls and furniture.
  // Keep this continuous across the frame, independent of output resolution.
  if (!room.cameraLight && room.falloff && room.direction !== 'front') {
    const left = room.direction === 'left'
    const fill = ctx.createLinearGradient(left ? 0 : W, 0, left ? W : 0, 0)
    fill.addColorStop(0, room.warmth > 50 ? '#ffdd9a' : '#fffef3')
    fill.addColorStop(0.68, '#ffffff00')
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = room.falloff * 0.0038
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, W, H)
    const shade = ctx.createLinearGradient(left ? 0 : W, 0, left ? W : 0, 0)
    shade.addColorStop(0.18, '#1a122300')
    shade.addColorStop(1, '#20202b')
    ctx.globalCompositeOperation = 'multiply'
    ctx.globalAlpha = room.falloff * 0.0036
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, W, H)
  }
  const tone = room.warmth - 45
  if (!room.cameraLight && tone !== 0) {
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = Math.abs(tone) / 75
    ctx.fillStyle = tone > 0 ? '#ffa03d' : '#5387ff'
    ctx.fillRect(0, 0, W, H)
  }
  if (!room.cameraLight && room.light !== 72) {
    const dark = room.light < 72
    ctx.globalCompositeOperation = dark ? 'multiply' : 'screen'
    ctx.globalAlpha = Math.abs(room.light - 72) * (dark ? 0.012 : 0.014)
    ctx.fillStyle = dark ? '#111220' : '#f8f1da'
    ctx.fillRect(0, 0, W, H)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  if (room.cameraLight || room.cameraOptics) cameraLook(ctx, room, scale)
  const vignette = ctx.createRadialGradient(W * 0.49, H * 0.46, 330, W * 0.49, H * 0.46, 1180)
  vignette.addColorStop(0, '#100b0500')
  vignette.addColorStop(0.65, '#130e0806')
  vignette.addColorStop(1, '#10090328')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, W, H)
  if (!room.cameraOptics && room.grain) {
    ctx.globalCompositeOperation = 'overlay'
    ctx.globalAlpha = room.grain * 0.0028
    ctx.fillStyle = ctx.createPattern(makeNoise(), 'repeat')
    ctx.fillRect(0, 0, W, H)
  }
  ctx.restore()
}
