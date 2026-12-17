import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { finishes, lookup } from '../client/src/core/model.js'
import { specs } from '../client/src/depth/rig.js'

export const hash = data => createHash('sha256').update(data).digest('hex')
export const validId = id => typeof id === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && id.length <= 48
export const maxIndex = 4 * 1024 * 1024
const categories = new Set(['books', 'figures', 'plants', 'decor', 'art', 'tech', 'hobby', 'light'])
const label = value => typeof value === 'string' && value.trim() && value.length <= 72 && !/[\x00-\x1f]/.test(value)
export class PackError extends Error {}
export function check(ok, code = 'invalid-catalogue') {
  if (!ok) throw new PackError(code)
}

export const members = pack => pack.templates || pack.objects
export const assets = item => item.assets ? Object.values(item.assets) : [item.sd, item.hd]
export const layers = (kind, item) => kind === 'custom' ? ['preview']
  : item.parallax ? ['preview', 'wall', 'grain'] : ['preview', 'plate']

function file(value) {
  check(typeof value?.hash === 'string' && /^[a-f0-9]{64}$/.test(value.hash))
  check(Number.isInteger(value.bytes) && value.bytes >= 20 && value.bytes <= 12 * 1024 * 1024)
  return { hash: value.hash, bytes: value.bytes }
}
const range = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
const integer = (v, lo, hi) => Number.isInteger(v) && range(v, lo, hi)
const list = (v, n) => Array.isArray(v) && v.length === n

// Calibrated photo rooms use the same 1672 × 941 plate coordinates as the
// built-in rooms. The solid shelf renderer has a single continuous opening.
function calibration(input, n, depth) {
  const { left, right, cells, shelves, backing, type } = input || {}
  check(integer(left, 0, 1671) && integer(right, left + 1, 1672))
  check(['cabinet', 'open'].includes(type) && Array.isArray(cells) && integer(cells.length, 1, 7))
  if (depth) check(type === 'open' && cells.length === 1 && right <= 1450)
  let edge = left
  for (const cell of cells) {
    check(list(cell, 2) && integer(cell[0], edge, right) && integer(cell[1], cell[0] + 1, right))
    edge = cell[1]
  }
  check(list(shelves, n) && list(backing, n))
  let lower = 0
  for (const [i, shelf] of shelves.entries()) {
    check(list(shelf, 4) && integer(shelf[0], lower, 940) && integer(shelf[1], shelf[0] + 70, 941))
    check(range(shelf[2], 0, shelf[1] - shelf[0]) && range(shelf[3], -60, 60))
    const cut = backing[i]
    check(list(cut, 2) && integer(cut[0], shelf[0], shelf[1]) && integer(cut[1], cut[0] + 1, shelf[1]))
    lower = shelf[1]
  }
  return { left, right, cells, shelves, backing, type }
}
function structure(input, n) {
  const { type = 'cabinet', cols = 3, base = true, depth = 7, thickness = 26,
    woodBack = false, wall = '#d3c2a9', heights = [] } = input || {}
  check(['cabinet', 'open'].includes(type) && integer(cols, 1, 7))
  check(typeof base === 'boolean' && typeof woodBack === 'boolean')
  check(integer(depth, 0, 15) && integer(thickness, 12, 56))
  check(typeof wall === 'string' && /^#[0-9a-f]{6}$/i.test(wall))
  check(list(heights, 0) || list(heights, n - 1))
  heights.forEach((v, i) => check(range(v, (heights[i - 1] || 0) + 0.07, 0.93)))
  return { type, cols, base, depth, thickness, woodBack, wall, heights }
}
function template(item, kind) {
  const { id, rows, settings = {}, parallax = false } = item
  const room = kind === 'rooms'
  check(typeof parallax === 'boolean' && (room || !parallax))
  check(Array.isArray(rows) && integer(rows.length, 1, 6))
  for (const row of rows) {
    check(Array.isArray(row) && row.length <= 100)
    for (const place of row) {
      check(Array.isArray(place) && integer(place.length, 3, 5))
      const [ref, x, h, lift = 0, recess = 44] = place
      check(typeof ref === 'string' && (ref.includes('/')
        ? ref.split('/').length === 2 && ref.split('/').every(validId)
        : lookup.has(ref) && !ref.startsWith('pack-')), 'missing-dependency')
      check(range(x, 0, 1920) && range(h, 1, 1080) && range(lift, 0, 1080) && range(recess, 0, 100))
    }
  }
  check(settings && typeof settings === 'object' && !Array.isArray(settings))
  const values = {}
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'direction') check(['left', 'right', 'front'].includes(value))
    else if (key === 'finish') check(typeof value === 'string' && Object.hasOwn(finishes, value))
    else if (parallax && Object.hasOwn(specs, key)) check(integer(value, ...specs[key]))
    else check(['light', 'warmth', 'shadow', 'grounding', 'contact', 'specular', 'wear', 'led',
      'falloff', 'focus', 'grain', 'match', 'aperture', 'distortion'].includes(key) && integer(value, 0, 100))
    values[key] = value
  }
  const files = Object.fromEntries(layers(kind, item).map(key => [key, file(item.assets?.[key])]))
  const layout = room ? calibration(item.layout, rows.length, parallax) : structure(item.layout, rows.length)
  return { id, name: item.name.trim(), parallax, layout, settings: values, rows, assets: files }
}
export function verifyLayer(key, [w, h]) {
  if (key === 'preview') check(Math.abs(w / h - 16 / 9) < 0.04 && w <= 1920, 'invalid-preview')
  else check(w === 1672 && h === 941, 'invalid-room')
}
export function dependencies(pack) {
  const required = new Map()
  for (const item of pack.templates || []) {
    for (const row of item.rows) for (const [ref] of row) {
      if (!ref.includes('/')) continue
      const [id, key] = ref.split('/')
      if (!required.has(id)) required.set(id, new Set())
      required.get(id).add(key)
    }
  }
  return required
}
// Copy known fields only. Neither the catalogue nor the browser can choose a file path.
export function parsePack(pack) {
  check(validId(pack?.id) && label(pack.name) && Number.isSafeInteger(pack.version) && pack.version > 0)
  const kind = pack.kind ?? 'objects'
  check(['objects', 'rooms', 'custom'].includes(kind))
  const items = kind === 'objects' ? pack.objects : pack.templates
  check(Array.isArray(items) && items.length > 0 && items.length <= 500)
  const ids = new Set()
  const records = items.map(item => {
    check(validId(item?.id) && !ids.has(item.id) && label(item.name))
    ids.add(item.id)
    if (kind !== 'objects') return template(item, kind)
    check(categories.has(item.category) && Number.isInteger(item.height) && item.height >= 1 && item.height <= 1080)
    const sd = file(item.sd), hd = file(item.hd)
    check(sd.hash !== hd.hash)
    return { id: item.id, name: item.name.trim(), category: item.category, height: item.height, sd, hd }
  })
  return { id: pack.id, name: pack.name.trim(), version: pack.version,
    ...(kind === 'objects' ? { objects: records } : { kind, templates: records }) }
}

export function parseCatalogue(data) {
  check(data?.schema === 1 && Array.isArray(data.packs) && data.packs.length <= 250)
  const packs = data.packs.map(parsePack)
  check(new Set(packs.map(p => p.id)).size === packs.length)
  for (const pack of packs) for (const [id, keys] of dependencies(pack)) {
    const found = new Set(packs.find(p => p.id === id)?.objects?.map(o => o.id))
    for (const key of keys) check(found.has(key), 'missing-dependency')
  }
  return packs
}

export function compatible(previous, pack) {
  if (!previous) return
  check(previous.kind === pack.kind, 'version-conflict')
  if (previous.version === pack.version)
    check(JSON.stringify(previous) === JSON.stringify(pack), 'version-conflict')
  const current = new Set(members(pack).map(o => o.id))
  check(members(previous).every(o => current.has(o.id)), 'missing-objects')
}

// Only still WebP files are allowed. Bound the decoded dimensions before loading artwork.
export function webpSize(bytes) {
  const valid = ok => check(ok, 'invalid-image')
  valid(bytes.length >= 25 && bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.readUInt32LE(4) + 8 === bytes.length && bytes.toString('latin1', 8, 12) === 'WEBP')
  let frame, canvas
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('latin1', offset, offset + 4)
    const n = bytes.readUInt32LE(offset + 4)
    const start = offset + 8
    valid(start + n <= bytes.length && type !== 'ANIM' && type !== 'ANMF')
    if (type === 'VP8X') {
      valid(n === 10 && !(bytes[start] & 2))
      canvas = [bytes.readUIntLE(start + 4, 3) + 1, bytes.readUIntLE(start + 7, 3) + 1]
    } else if (type === 'VP8L') {
      valid(!frame && n > 5 && bytes[start] === 47)
      const bits = bytes.readUInt32LE(start + 1)
      frame = [(bits & 16383) + 1, ((bits >>> 14) & 16383) + 1]
    } else if (type === 'VP8 ') {
      valid(!frame && n > 10 && bytes.readUIntLE(start + 3, 3) === 0x2a019d)
      frame = [bytes.readUInt16LE(start + 6) & 16383, bytes.readUInt16LE(start + 8) & 16383]
    }
    offset = start + n + (n % 2)
  }
  valid(frame && frame.every((v, i) => v > 0 && v <= 8192 && (!canvas || v === canvas[i])))
  valid(frame[0] * frame[1] <= 16777216)
  return frame
}

export function verifyPair(sd, hd) {
  check(hd[0] > sd[0] && hd[1] > sd[1] &&
    Math.abs((sd[0] * hd[1]) / (hd[0] * sd[1]) - 1) < 0.05, 'invalid-pair')
}

export async function atomic(file, data) {
  await mkdir(dirname(file), { recursive: true })
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, data, { flag: 'wx' })
    await rename(temp, file)
  } finally {
    await rm(temp, { force: true })
  }
}
