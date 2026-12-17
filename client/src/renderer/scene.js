import { blankCanvas } from './canvas.js'
import { activeRoom } from '../depth/camera.js'
import { rigTexture } from '../depth/rig.js'
import { drawStudio } from '../depth/studio.js'
import { hdKey, hdKeys } from '../core/hd.js'
import { rowsAt } from '../core/compartments.js'
import { distort } from './physical.js'
import { makeField } from './lighting.js'
import { roomPlate, prepareItem, castOnRoom, paintItem, lens, flushMaterialCache } from './optics.js'
import { lettering, customType } from './lettering.js'
import { W, H, nearestRow, isSpine, geometry, anchor, finishes, clamp } from '../core/model.js'
import { sources } from './assets.js'

export const images = new Map()
let assetRevision = 0
export function loadImage(key, url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      images.set(key, img)
      assetRevision++
      resolve(img)
    }
    img.onerror = () => reject(new Error('Invalid image'))
    img.src = url
  })
}
const pending = new Map()
export function ensureImage(key) {
  if (images.has(key)) return Promise.resolve(images.get(key))
  if (pending.has(key)) return pending.get(key)
  const source = sources[key]
  if (!source) return Promise.reject(new Error('No image for ' + key))
  const p = loadImage(key, source).finally(() => pending.delete(key))
  pending.set(key, p)
  return p
}
// The original is a small fallback and keeps undo and the quality switch instant.
// Only decode high-resolution assets used by this design, never the entire catalogue.
const missingHD = new Set()
export function imageFor(key, room) {
  return (room?.hd && hdKeys.has(key) && images.get(hdKey(key))) || images.get(key)
}
export function objectReady(key, room) {
  return images.has(key) && (!room.hd || !hdKeys.has(key) || images.has(hdKey(key)) || missingHD.has(key))
}
export async function ensureObject(key, room) {
  const base = ensureImage(key)
  if (room.hd && hdKeys.has(key) && typeof Image !== 'undefined') {
    const variant = hdKey(key)
    await Promise.all([
      base,
      ensureImage(variant).then(
        () => missingHD.delete(key),
        () => missingHD.add(key)
      )
    ])
  } else await base
  return imageFor(key, room)
}
export async function ensureDesign(doc) {
  await Promise.all(
    [
      ...new Set([
        'oak',
        ...(activeRoom(doc.room) ? ['wall', 'grain'].map(layer => rigTexture(doc.room, layer)) : []),
        ...(doc.room.photo && !activeRoom(doc.room) ? ['room-' + doc.room.photo] : []),
        ...doc.objects.map((o) => o.key)
      ])
    ].map((key) => ensureObject(key, doc.room))
  )
}
// Use a separate view of the scene for file export.
// Keep the editor's framing even when an original has slightly different padding.
export async function prepareOutput(doc) {
  const output = {
    ...doc,
    room: { ...doc.room, hd: true, useSDSize: !doc.room.hd },
    objects: doc.objects.filter(o => !o.hidden)
  }
  await ensureDesign(output)
  const fallback = output.objects.some(o => hdKeys.has(o.key) && !images.has(hdKey(o.key)))
  return { output, fallback }
}
export async function ready() {
  for (const key of ['sign', 'book']) {
    const c = lettering({ key })
    c.src = c.toDataURL('image/png')
    images.set(key, c)
  }
}
export function surface(w, h) {
  const can = blankCanvas()
  can.width = w
  can.height = h
  return can
}
function grad(ctx, x1, y1, x2, y2, ...stops) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2)
  stops.forEach((col, i) =>
    Array.isArray(col) ? g.addColorStop(...col) : g.addColorStop(i / (stops.length - 1), col)
  )
  return g
}
function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}
function ellipse(ctx, x, y, rx, ry, color, inner = 0) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  const g = ctx.createRadialGradient(0, 0, inner, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  rect(ctx, g, -1, -1, 2, 2)
  ctx.restore()
}
let noise
function plaster() {
  if (noise) return noise
  noise = surface(512, 512)
  const ctx = noise.getContext('2d')
  const a = ctx.createImageData(512, 512)
  let seed = 32
  for (let i = 0; i < a.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    a.data[i + 3] = seed % 29
    a.data[i] = a.data[i + 1] = a.data[i + 2] = seed & 0x10000 ? 0 : 255
  }
  ctx.putImageData(a, 0, 0)
  return noise
}
const transparent = 'rgba(40,17,0,0)'
function roomPaint(ctx, room) {
  const { sections, bottom, outer, t, slots } = geometry(room)
  const { wall, woodBack, finish, led, depth } = room
  const reverse = room.direction === 'right'
  const mat = finishes[finish] || ['', '', room.custom, 0.9]
  const oak = images.get('oak'),
    light = room.light / 100
  const X = W * 0.5,
    Y = H * 0.435,
    d = depth * 0.01
  const px = (x) => x + (X - x) * d,
    py = (y) => y + (Y - y) * d
  const wood = (x, y, w, h, vertical = false, n = 0) => {
    if (w <= 0 || h <= 0) return
    ctx.save()
    ctx.translate(x, y)
    if (vertical) {
      ctx.translate(w, 0)
      ctx.rotate(Math.PI / 2)
      ;[h, w] = [w, h]
    }
    const sw = Math.min(1295, Math.max(440, w * 0.87)),
      sh = Math.min(860, Math.max(1, (h * sw) / w))
    ctx.drawImage(
      oak,
      ((1299 - sw) * ((n * 17) % 23)) / 23,
      ((865 - sh) * ((n * 89) % 157)) / 157,
      sw,
      sh,
      0,
      0,
      w,
      h
    )
    ctx.globalAlpha = mat[3]
    rect(ctx, mat[2], 0, 0, w, h)
    ctx.restore()
  }
  const board = (points, vertical, shade, seed) => {
    const x = Math.min(...points.map((p) => p[0])),
      w = Math.max(...points.map((p) => p[0])) - x
    const y = Math.min(...points.map((p) => p[1])),
      h = Math.max(...points.map((p) => p[1])) - y
    ctx.save()
    ctx.beginPath()
    for (const [a, b] of points) ctx.lineTo(a, b)
    ctx.closePath()
    ctx.clip()
    wood(x, y, w, h, vertical, seed)
    rect(ctx, shade, x, y, w, h)
    ctx.restore()
  }
  const edge = (x, y, w, h, vertical = false, n = 0) => {
    wood(x, y, w, h, vertical, n)
    const g = vertical
      ? grad(
          ctx,
          x,
          0,
          x + w,
          0,
          '#38160148',
          [0.08, '#ffffe02b'],
          [0.14, '#ffd8890b'],
          [0.9, '#57240914'],
          '#2c130060'
        )
      : grad(ctx, 0, y, 0, y + h, '#fff8d56b', [0.1, '#ffe4ab24'], [0.88, '#65300d18'], '#170600a8')
    rect(ctx, g, x, y, w, h)
    if (!vertical) rect(ctx, '#250f0055', x, y + h - 1, w, 1)
  }
  rect(ctx, wall, 0, 0, W, H)
  if (woodBack) wood(0, 0, W, H, false, 7)
  else {
    ctx.save()
    ctx.globalAlpha = 0.39
    rect(ctx, ctx.createPattern(plaster(), 'repeat'), 0, 0, W, H)
    ctx.restore()
  }
  for (const row of sections) {
    for (const base of row.cells) {
      const opening = slots[base.r][base.c]
      if (opening.r !== row.r) continue
      const { x, y, w, h, r, c } = opening.cells[0]
      const right = x + w,
        low = opening.lower,
        leftBack = Math.max(x, px(x)),
        rightBack = Math.min(right, px(right))
      const backTop = Math.max(y, py(y)),
        backBottom = Math.min(low, py(low))
      const bw = rightBack - leftBack,
        bh = backBottom - backTop
      const seed = 3 + r * 19 + c * 3,
        open = room.type === 'open'
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      const darkness = (open ? 0.07 : 0.16) + (1 - light) * 0.27
      rect(ctx, 'rgba(46,25,11,' + darkness + ')', x, y, w, h)
      rect(
        ctx,
        grad(
          ctx,
          x,
          backTop,
          x,
          backBottom,
          open && r === 0 ? '#41211103' : '#2b1404a8',
          [0.08, '#331c0a60'],
          [0.38, '#3119071c'],
          [0.8, transparent],
          '#48240945'
        ),
        x,
        y,
        w,
        h
      )
      if (!open) {
        rect(
          ctx,
          grad(
            ctx,
            leftBack,
            y,
            rightBack,
            y,
            '#2c120387',
            [0.052, '#35190040'],
            [0.23, transparent],
            [0.76, transparent],
            [0.96, '#2d170537'],
            '#2b140462'
          ),
          x,
          y,
          w,
          h
        )
        if (px(x) > x)
          board(
            [
              [x, y],
              [px(x), py(y)],
              [px(x), py(low)],
              [x, low]
            ],
            true,
            grad(
              ctx,
              x,
              y,
              px(x),
              y,
              reverse ? '#33150630' : '#38190674',
              reverse ? '#210a00a2' : '#261100bd'
            ),
            seed
          )
        if (px(right) < right)
          board(
            [
              [right, y],
              [px(right), py(y)],
              [px(right), py(low)],
              [right, low]
            ],
            true,
            grad(
              ctx,
              right,
              y,
              px(right),
              y,
              reverse ? '#3614016a' : '#5e300d35',
              reverse ? '#321708ac' : '#45200690'
            ),
            seed + 1
          )
      }
      if (y < Y && (r !== 0 || !open))
        board(
          [
            [x, y],
            [right, y],
            [open ? right + 100 : px(right), py(y)],
            [open ? x - 100 : px(x), py(y)]
          ],
          false,
          grad(ctx, 0, y, 0, py(y), '#1b0b009d', '#100400cd'),
          seed + 2
        )
      if (low > Y)
        board(
          [
            [x, low],
            [right, low],
            [open ? right + 100 : px(right), py(low)],
            [open ? x - 100 : px(x), py(low)]
          ],
          false,
          grad(ctx, 0, low, 0, py(low), '#ffcb850d', '#29100188'),
          seed + 4
        )
      if (y || !open) rect(ctx, grad(ctx, 0, y, 0, y + h * 0.35, '#210d0077', transparent), x, y, w, h * 0.35)
      if (!open) {
        rect(ctx, grad(ctx, x, 0, x + 32, 0, '#220b004d', transparent), x, y, 32, h)
        rect(ctx, grad(ctx, right, 0, right - 32, 0, '#220b003b', transparent), right - 32, y, 32, h)
      }
      rect(ctx, grad(ctx, 0, low - 14, 0, low, transparent, '#36140336'), x, low - 14, w, 14)
      if (led && (r || !open)) {
        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        ctx.globalAlpha = led * 0.01
        rect(ctx, grad(ctx, 0, backTop, 0, backBottom, '#ffb158', '#c97b27a1', '#a2591100'), x, y, w, h)
        ellipse(ctx, x + w * 0.5, backTop, w * 0.64, bh * 0.74, '#ffa83ac7')
        rect(ctx, '#ffe0a8', leftBack, backTop, bw, 3)
        ctx.restore()
      }
      ctx.restore()
    }
    // Keep the grain continuous where fronts still line up. A detached
    // front is clipped to the opening between its two original uprights.
    const changed = row.cells.filter((c) => slots[c.r][c.c].lower !== row.lower)
    if (changed.length) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, W, H)
      for (const c of changed) ctx.rect(c.x, 0, c.w, H)
      ctx.clip('evenodd')
    }
    edge(0, row.lower, W, t, false, row.r + 5)
    if (changed.length) {
      ctx.restore()
      for (const c of changed) {
        const local = slots[c.r][c.c]
        if (local.r !== c.r) continue
        ctx.save()
        ctx.beginPath()
        ctx.rect(c.x, 0, c.w, H)
        ctx.clip()
        edge(0, local.lower, W, t, false, row.r + 5)
        ctx.restore()
      }
    }
    for (const cell of row.cells.slice(1)) {
      const sameAbove = sections[row.r - 1]?.cells.some((c) => Math.abs(c.x - cell.x) < 0.5)
      edge(cell.x - t, row.y - (sameAbove ? t : 0), t, row.h + (sameAbove ? t : 0), true, cell.c * 2 + 23)
    }
  }
  if (outer) {
    edge(0, 0, W, t, false, 20)
    edge(0, 0, outer, bottom, true, 4)
    edge(W - outer, 0, outer, bottom, true, 9)
  }
  if (room.base) {
    rect(ctx, '#2d1c0d', 0, bottom, W, H - bottom)
    const count = room.type === 'open' ? 6 : room.cols > 2 ? room.cols : 4
    for (let i = 0; i < count; i++) {
      const dw = W / count,
        dh = H - bottom,
        dx = i * dw
      edge(dx + 1.5, bottom + 3, dw - 3, dh, false, 42 + i)
      rect(
        ctx,
        grad(ctx, 0, bottom, 0, H, '#17080081', [0.12, '#2e120025'], transparent),
        dx + 1.5,
        bottom + 3,
        dw - 3,
        dh
      )
      const knob = dx + (count % 2 === 0 ? (i % 2 ? 40 : dw - 40) : dw * 0.5),
        ky = bottom + 64
      ellipse(ctx, knob + 6, ky + 9, 18, 19, '#27120099')
      ellipse(ctx, knob, ky, 13, 13, '#2c1a0c')
      const g = ctx.createRadialGradient(knob - 4, ky - 6, 1, knob, ky, 12)
      g.addColorStop(0, '#fff6cb')
      g.addColorStop(0.35, '#e3b667')
      g.addColorStop(0.73, '#9d723c')
      g.addColorStop(0.87, '#5f4123')
      g.addColorStop(1, '#c99b42')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(knob, ky, 10, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}
export function bounds(o, room) {
  const img = room?.useSDSize ? images.get(o.key) : imageFor(o.key, room)
  const pad = o.frame === 'none' ? 0 : o.h * 0.064
  const w = (o.h - 2 * pad) * (o.stretch ?? 100) * 0.01 * (img ? img.width / img.height : 1) + 2 * pad
  const y = o.y - o.h * anchor(o)
  return { x: o.x - w * 0.5, y, w, h: o.h, cx: o.x, cy: y + o.h * 0.5, pad }
}
export function hit(o, p, strict = true, room) {
  const { cx, cy, w, h } = bounds(o, room),
    a = (o.rotate * Math.PI) / 180
  const dx = p.x - cx,
    dy = p.y - cy,
    x = dx * Math.cos(a) + dy * Math.sin(a),
    y = dy * Math.cos(a) - dx * Math.sin(a)
  if (Math.abs(x) > w / 2 || Math.abs(y) > h / 2) return false
  if (!strict || o.frame !== 'none') return true
  const img = imageFor(o.key, room)
  if (!img) return false
  if (!img.mask) {
    const c = surface(125, 125).getContext('2d', { willReadFrequently: true })
    c.drawImage(img, 0, 0, 125, 125)
    img.mask = c.getImageData(0, 0, 125, 125).data
  }
  return (
    img.mask[
      4 * (Math.floor((y / h + 0.5) * 125) * 125 + Math.floor(((o.flip ? -x : x) / w + 0.5) * 125)) + 3
    ] > 35
  )
}
let background, signature, field, buffer
let bufferSignature
// Keep the cutout and its footprint together as the pointer moves. Refresh
// lighting on release and for every export.
let lastItems = new Map()
export function render(ctx, project, dragging = false) {
  if (activeRoom(project.room)) return drawStudio(ctx, project, images, bounds, imageFor, assetRevision)
  const { room, objects } = project,
    z = ctx.canvas.width / W
  // Keep the empty room and its light field when only objects, lighting
  // controls or lens settings change. The custom room also uses direction
  // and brightness to shade the wooden dividers.
  const {
    focus,
    grain,
    cameraOptics,
    tintShift,
    splitWarmth,
    crop,
    viewX,
    viewY,
    distortion,
    warmth,
    falloff,
    hd,
    autoLight,
    match,
    shadow,
    grounding,
    specular,
    wear,
    contact,
    aperture,
    ...material
  } = room
  // A photographic plate already contains its wood shading. Changing
  // exposure there is a lens-only update, even on live camera input.
  if (room.photo) delete material.light
  const sig = JSON.stringify(material) + (z > 1 ? 'large' : 'small')
  if (signature !== sig) {
    const mult = z > 1 ? 2 : 1
    background = surface(W * mult, H * mult)
    const bg = background.getContext('2d')
    bg.scale(mult, mult)
    if (room.photo) {
      if (room.mirrored) {
        bg.translate(W, 0)
        bg.scale(-1, 1)
      }
      roomPlate(bg, { ...room, mirrored: false }, images.get('room-' + room.photo))
    } else roomPaint(bg, room)
    bufferSignature = null
    field = makeField(background)
    signature = sig
    flushMaterialCache()
  }
  // Framing and lens changes only need to resample the existing composition.
  const content = JSON.stringify([
    objects,
    ctx.canvas.width,
    dragging,
    assetRevision,
    room.cameraLight ? falloff : 0,
    hd,
    autoLight,
    match,
    shadow,
    grounding,
    specular,
    wear,
    contact,
    aperture
  ])
  if (content === bufferSignature) {
    lens(ctx, room, buffer, z)
    return
  }
  if (!buffer || buffer.width !== ctx.canvas.width) buffer = surface(ctx.canvas.width, ctx.canvas.height)
  const src = buffer.getContext('2d')
  src.save()
  src.scale(z, z)
  src.imageSmoothingQuality = 'high'
  src.drawImage(background, 0, 0, W, H)
  const layout = geometry(room)
  // Group by actual openings after local panels are moved or removed.
  // Window, light and shadow interactions end at the next physical divider.
  const groups = new Map()
  const layers = []
  for (const item of objects) {
    if (item.hidden) continue
    const img =
      customType(item.key) || isSpine(item.key)
        ? lettering(item, images.get(item.key))
        : imageFor(item.key, room)
    if (!img) continue
    const box = bounds(item, room)
    const rows = rowsAt(layout, item.x)
    const row = rows.find((r) => box.cy >= r.y && box.cy < r.lower) || nearestRow(rows, item.y)
    if (!groups.has(row)) groups.set(row, [])
    const group = groups.get(row)
    const entry = {
      item,
      box,
      img,
      row,
      cell: row.cells[0],
      group,
      cached: dragging && lastItems.get(item.id)
    }
    group.push(entry)
    layers.push(entry)
  }
  for (const entry of layers) prepareItem(entry, room, z, field, images.get(entry.item.inset))
  for (const entry of layers) castOnRoom(src, entry)
  const painted = new Map()
  for (const entry of layers) {
    const lit = paintItem(src, entry, z)
    if (z === 1) painted.set(entry.item.id, { lit, material: entry.material })
  }
  if (z === 1) lastItems = painted
  src.restore()
  bufferSignature = content
  lens(ctx, room, buffer, z)
}
export function snapshot(doc, width = 1920) {
  const can = surface(width, Math.round((width * H) / W))
  const ctx = can.getContext('2d')
  render(ctx, doc)
  distort(ctx, doc.room.distortion)
  return can
}
