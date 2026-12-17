import { sampleArt } from '../core/edition.js'
import { activeRoom, specs } from '../depth/rig.js'
import { normalizeParts } from '../core/compartments.js'
import { arrangements, photoRoom, photoKeys } from '../core/interiors.js'
import {
  fitPhotoHeights,
  geometry,
  apertures,
  lookup,
  resolveObjectKey,
  packTemplates,
  presets,
  clamp,
  emptyRoom,
  makeObject,
  uid,
  finishes
} from '../core/model.js'
import { loadImage, ensureDesign, images, surface } from '../renderer/scene.js'
export const projectSizeLimit = 128 * 1024 * 1024
// Project uploads must be self-contained images, including after a browser restore.
function embeddedImage(src) {
  if (typeof src !== 'string' || src.length > projectSizeLimit) return false
  const prefix = /^data:image\/(?:webp|png|jpeg);base64,/.exec(src)
  if (!prefix) return false
  const data = src.slice(prefix[0].length)
  return data.length > 0 && data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data)
}
export async function validate(project) {
  if (project.schemaVersion !== undefined && ![1, 2, 3, 4, 5].includes(project.schemaVersion))
    throw Error('Unsupported project version')
  const { name, room, objects, uploads } = project
  if (
    typeof name !== 'string' ||
    !Array.isArray(objects) ||
    !Array.isArray(uploads) ||
    !room ||
    objects.length > 5000
  )
    throw Error()
  const m = emptyRoom()
  const template = packTemplates.get(room.photo || room.arrangement)
  if (typeof room.photo === 'string' && room.photo.startsWith('scene-') && template?.kind !== 'rooms')
    throw Error('missing-pack')
  if (sampleArt && room.photo && !template && !(room.photo === 'sunset' && room.arrangement === 'kew'))
    throw Error('Missing optional room pack')
  if (photoKeys.includes(room.photo)) Object.assign(m, photoRoom(room.photo))
  if (template) m.arrangement = template.key
  if (Object.hasOwn(arrangements, room.arrangement) && m.photo === arrangements[room.arrangement].photo)
    m.arrangement = room.arrangement
  if (
    !m.photo &&
    presets.some(
      ([key]) => room.arrangement === key && !photoKeys.includes(key) && !Object.hasOwn(arrangements, key)
    )
  )
    m.arrangement = room.arrangement
  for (const k of ['wall', 'custom']) if (/^#[\da-f]{6}$/i.test(room[k])) m[k] = room[k]
  if (Object.hasOwn(finishes, room.finish) || room.finish === 'custom') m.finish = room.finish
  if (room.type === 'open') m.type = 'open'
  // A legacy manual quality choice must never trigger HD loads in the editor.
  m.hd = false
  // Respect the direction selected in legacy projects, including mirrored photographs.
  if (m.arrangement === 'kew') m.direction = 'right'
  const expected = room.mirrored ? { left: 'right', right: 'left', front: 'front' }[m.direction] : m.direction
  if (['left', 'right', 'front'].includes(room.direction)) m.direction = room.direction
  m.autoLight = typeof room.autoLight === 'boolean' ? room.autoLight : m.direction === expected
  for (const k of ['base', 'woodBack', 'mirrored']) m[k] = !!room[k]
  m.cameraLight = room.cameraLight === true
  m.cameraOptics = room.cameraOptics === true
  const num = (n, min, max, fallback = 0) => (Number.isFinite(n) ? clamp(n, min, max) : fallback)
  if (activeRoom(m))
    for (const [k, [lo, hi, base]] of Object.entries(specs)) m[k] = Math.round(num(room[k], lo, hi, base))
  for (const [k, lo, hi] of [
    ['rows', 1, 6],
    ['cols', 1, 7],
    ['thickness', 12, 56],
    ['depth', 0, 15],
    ['grounding', 0, 100],
    ['contact', 0, 100],
    ['specular', 0, 100],
    ['wear', 0, 100],
    ['aperture', 0, 100],
    ['distortion', 0, 100],
    ['light', 0, 100],
    ['warmth', 0, 100],
    ['falloff', 0, 100],
    ['splitWarmth', -32, 32],
    ['tintShift', -30, 30],
    ['shadow', 0, 100],
    ['led', 0, 100],
    ['grain', 0, 100],
    ['focus', 0, 100],
    ['match', 0, 100],
    ['crop', 100, 160],
    ['viewX', 0, 100],
    ['viewY', 0, 100]
  ])
    m[k] = Math.round(num(room[k], lo, hi, m[k]))
  if (m.photo) {
    const { rows, cols, type } = photoRoom(m.photo)
    Object.assign(m, { rows, cols, type })
    // Only a strictly ordered subset of the calibrated fronts is valid.
    const list = room.boards
    if (
      Array.isArray(list) &&
      list.length <= rows &&
      list.at(-1) === rows - 1 &&
      list.every((v, i) => Number.isInteger(v) && v >= 0 && (!i || v > list[i - 1]))
    ) {
      m.boards = list.slice()
      m.rows = list.length
    }
  }
  for (let i = 0; i < m.rows; i++) {
    if (m.photo) {
      if (i < m.rows - 1 && room.heights?.[i]) m.heights[i] = num(room.heights[i], -1080, 1080)
      continue
    }
    if (room.divisions?.[i]) m.divisions[i] = Math.round(num(room.divisions[i], 1, 7, m.cols))
    const split = room.splits?.[i],
      n = m.divisions[i] || m.cols
    if (
      Array.isArray(split) &&
      split.length === n - 1 &&
      split.every((v, j) => Number.isFinite(v) && v - (split[j - 1] ?? 0) >= 0.03 && v <= 0.97)
    )
      m.splits[i] = split.slice()
    if (i < m.rows - 1 && (room.heights?.[i] || m.heights[i - 1]))
      m.heights[i] = num(
        room.heights?.[i] ?? (i + 1) / m.rows,
        (m.heights[i - 1] ?? i / m.rows) + 0.05,
        1 - (m.rows - i - 1) * 0.05,
        (i + 1) / m.rows
      )
  }
  if (m.photo) fitPhotoHeights(m)
  if (room.parts && typeof room.parts === 'object') {
    m.parts = room.parts
    normalizeParts(m, geometry(m))
  }
  const files = [],
    keys = new Map(Array.from(lookup.keys(), key => [key, key]))
  for (const u of uploads) {
    if (!embeddedImage(u?.src) || typeof u.key !== 'string' || keys.has(u.key)) throw Error('Invalid upload')
    const key = 'upload-' + uid()
    await loadImage(key, u.src)
    files.push({ name: String(u.name).slice(0, 80), src: u.src, key })
    keys.set(u.key, key)
  }
  const items = objects.map((data) => {
    const key = resolveObjectKey(data.key)
    if (!keys.has(key)) {
      if (typeof key === 'string' && key.startsWith('pack-')) throw Error('missing-pack')
      throw Error()
    }
    const o = makeObject(
      keys.get(key),
      num(data.x, 0, 1920),
      num(data.y, 0, 1080),
      num(data.h, 8, 1600, 160)
    )
    if (['auto', 'wood', 'matte', 'glass', 'metal', 'ceramic', 'paper'].includes(data.material))
      o.material = data.material
    if (['hang', 'wall'].includes(data.mount)) o.mount = data.mount
    o.recess = num(data.recess, 0, 100, 44)
    o.stretch = num(data.stretch, 40, 175, 100)
    if (Object.hasOwn(apertures, o.key) && keys.get(data.inset)?.startsWith('upload-')) {
      o.inset = keys.get(data.inset)
      o.printX = num(data.printX, 0, 100, 50)
      o.printY = num(data.printY, 0, 100, 50)
    }
    if (o.text !== undefined) {
      if (o.author !== undefined && typeof data.author === 'string') o.author = data.author.slice(0, 35)
      if (typeof data.text === 'string') o.text = data.text.slice(0, 48)
      if (/^#[0-9a-f]{6}$/i.test(data.color)) o.color = data.color
    }
    for (const p of ['flip', 'locked', 'hidden', 'glow']) o[p] = !!data[p]
    if (['black', 'white', 'wood'].includes(data.frame)) o.frame = data.frame
    o.rotate = num(data.rotate, -180, 180)
    o.brightness = num(data.brightness, 30, 160, 100)
    o.hue = num(data.hue, -180, 180)
    return o
  })
  const doc = { schemaVersion: 5, name: name.slice(0, 72), room: m, objects: items, uploads: files }
  await ensureDesign(doc)
  return doc
}
export async function importImage(file) {
  if (!/^image\/(webp|png|jpe?g|avif|gif)$/.test(file.type)) throw Error()
  const key = 'upload-' + uid(),
    url = URL.createObjectURL(file)
  try {
    const img = await loadImage(key, url)
    const ratio = Math.min(1, 2048 / Math.max(img.width, img.height))
    const can = surface(
      Math.max(1, Math.round(img.width * ratio)),
      Math.max(1, Math.round(img.height * ratio))
    )
    can.getContext('2d').drawImage(img, 0, 0, can.width, can.height)
    let src = can.toDataURL('image/webp', 0.95)
    if (!src.startsWith('data:image/webp;')) src = can.toDataURL('image/png')
    await loadImage(key, src)
    return { key, name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Image', src }
  } finally {
    URL.revokeObjectURL(url)
  }
}
export function download(blob, filename) {
  const a = document.createElement('a')
  a.download = filename.replace(/[<>:"/\\|?*]/g, '_')
  a.href = URL.createObjectURL(blob)
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
