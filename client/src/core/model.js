import { localArt, openArt, sampleArt, starterKeys, starterRows } from './edition.js'
import { hdKeys } from './hd.js'
import { openScenes } from './open-scenes.js'
import { rigDefaults } from '../depth/rig.js'
import { compartments, customFloor } from './compartments.js'
import { additions } from '#collection'
import {
  arrangements,
  rooms,
  photoKeys,
  seat,
  photoItems,
  photoGeometry,
  photoRoom,
  photoObjects
} from './interiors.js'
export const W = 1920,
  H = 1080
const entries = [
  ...photoItems,
  ['monstera', 'Monstera', null, 'plants', 226],
  ['design', 'Design books', null, 'books', 194],
  ['orange', 'Mushroom lamp', null, 'light', 203],
  ['astro', 'Astronaut', null, 'figures', 167],
  ['bauhaus', 'Bauhaus print', null, 'art', 236],
  ['camera', 'Film camera', null, 'tech', 111],
  ['stack', 'Art book stack', null, 'books', 95],
  ['ring', 'Ceramic vase', null, 'decor', 171],
  ['book', 'Custom book', null, 'books', 199],
  ['sign', 'Nameplate', null, 'decor', 66],
  ['pothos', 'Golden pothos', null, 'plants', 250],
  ['radio', 'Retro radio', null, 'tech', 146],
  ['classics', 'Vintage books', null, 'books', 178],
  ['bonsai', 'Bonsai', null, 'plants', 191],
  ['robot', 'Tin robot', null, 'figures', 195],
  ['mountain', 'Mountain view', null, 'art', 171],
  ['globe', 'Brass globe', null, 'decor', 210],
  ['nordic', 'Neutral books', null, 'books', 185],
  ['daisy', 'Daisies', null, 'plants', 230],
  ['knot', 'Sculptural knot', null, 'decor', 133],
  ['car', 'Classic car', null, 'figures', 72],
  ['city', 'New York print', null, 'art', 222],
  ['lamp', 'Linen lamp', null, 'light', 202],
  ['cat', 'Wooden cat', null, 'figures', 184],
  ['cactus', 'Cactus', null, 'plants', 139],
  ['basketball', 'Basketball', null, 'hobby', 167],
  ['helmet', 'Diving helmet', null, 'hobby', 208],
  ['fox', 'Little fox', null, 'figures', 182],
  ['snake', 'Snake plant', null, 'plants', 227],
  ['comics', 'Comic books', null, 'books', 166],
  ['leather', 'Leather editions', null, 'books', 121],
  ['tower', 'Eiffel Tower', null, 'figures', 214],
  ['van', 'Model camper', null, 'figures', 117],
  ['orchid', 'Orchid', null, 'plants', 243],
  ['bust', 'Marble bust', null, 'art', 216],
  ['record', 'Vinyl record', null, 'art', 197],
  ['hourglass', 'Hourglass', null, 'decor', 171],
  ['clock', 'Table clock', null, 'decor', 146],
  ...additions
]
// Keep the previous drawings and editable lettering available for saved projects.
const available = localArt ? entries : entries.filter(([key]) => starterKeys.has(key) || hdKeys.has(key))
export const lookup = new Map(available.map(row => [row[0], row]))
export const currentPackKeys = new Map()
// Use the installed edition for an imported project if this device never had
// the exact artwork revision it references.
export function resolveObjectKey(key) {
  if (lookup.has(key) || typeof key !== 'string' || !key.startsWith('pack-')) return key
  return currentPackKeys.get(key.slice(0, key.lastIndexOf('--'))) || key
}
export const catalog = openArt ? available.filter(([key]) => hdKeys.has(key)) : available
export const isLamp = (k) => lookup.get(k)?.[3] === 'light'
export const isSpine = (k) => !!lookup.get(k)?.[7]
// Aperture in the photographed frame, normalized to a 250 by 250 square.
// Paris is tilted slightly in its wooden stand.
export const apertures = {
  beach: [54, 52, 144, 148],
  mountain: [30, 42, 192, 170],
  city: [33, 29, 183, 191],
  bauhaus: [36, 26, 181, 197],
  paris: [51, 24, 158, 193, -0.099, 0.027]
}
for (const [key, , , , , theme] of additions) {
  if (theme === 'photo') apertures[key] = [21, 21, 208, 208]
}
export const finishes = {
  oak: ['Natural oak', null, '#c19060', 0.18],
  walnut: ['Walnut', null, '#542819', 0.68],
  maple: ['White oak', null, '#dfc9ab', 0.66],
  cherry: ['Cherry', null, '#a55232', 0.58],
  ebony: ['Smoked oak', null, '#413833', 0.85],
  ivory: ['Ivory', null, '#efebe3', 0.95],
  olive: ['Olive', null, '#697461', 0.94],
  black: ['Graphite', null, '#292a2b', 0.96]
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export const emptyRoom = () => ({
  type: 'cabinet',
  rows: 3,
  cols: 4,
  base: true,
  thickness: 26,
  depth: 7,
  finish: 'oak',
  hd: false,
  autoLight: true,
  cameraLight: false,
  cameraOptics: false,
  tintShift: 0,
  splitWarmth: 0,
  grounding: 82,
  contact: 78,
  specular: 42,
  wear: 29,
  aperture: 32,
  distortion: 14,
  wall: '#d3c2a9',
  woodBack: false,
  light: 74,
  warmth: 49,
  falloff: 0,
  direction: 'left',
  led: 0,
  shadow: 66,
  crop: 100,
  viewX: 50,
  viewY: 50,
  mirrored: false,
  photo: null,
  focus: 10,
  grain: 16,
  match: 75,
  divisions: [],
  heights: [],
  splits: [],
  custom: '#8b6a57'
})
// The camera crop is saved and exported. Editor zoom is purely visual.
export function framing(room) {
  const zoom = (room.crop || 100) * 0.01,
    w = W / zoom,
    h = H / zoom
  return { zoom, w, h, x: ((W - w) * (room.viewX ?? 50)) / 100, y: ((H - h) * (room.viewY ?? 50)) / 100 }
}
export const anchor = (o) => (o.key === 'pothos' ? 0.753 : 1)
export function geometry(room) {
  if (room.photo) return compartments(room, photoGeometry(room))
  const { rows, cols, base, thickness: t, depth, heights, divisions } = room
  const open = room.type === 'open',
    offset = open ? 0 : t,
    bottom = H - (base ? 108 : 0)
  const outer = open ? 0 : t
  let y = offset
  const sections = []
  const available = bottom - offset - rows * t
  for (let r = 0; r < rows; r++) {
    const lower = (r === rows - 1 ? 1 : (heights[r] ?? (r + 1) / rows)) * available + offset + r * t
    const n = open ? 1 : divisions[r] || cols
    const usable = W - 2 * outer - (n - 1) * t
    const split = open ? [] : room.splits?.[r] || []
    const cells = []
    for (let c = 0; c < n; c++) {
      const left = split[c - 1] ?? c / n
      const right = split[c] ?? (c + 1) / n
      const x = outer + c * t + left * usable
      cells.push({ x, y, w: (right - left) * usable, h: lower - y, c, r })
    }
    const floor = customFloor(y, lower, depth)
    sections.push({ cells, y, lower, floor, n, h: lower - y, r })
    y = lower + t
  }
  return compartments(room, { sections, bottom, outer, t })
}
// Distance to the opening, not its centre, matters for asymmetric dividers.
export function cellAt(row, x) {
  const distance = (c) => Math.max(0, c.x - x, x - c.x - c.w)
  return row.cells.reduce((a, b) => (distance(b) < distance(a) ? b : a))
}
const photoClearance = 80
// Moving a neighbouring shelf or restoring a deleted board changes the
// available travel. Reserve enough space below for all remaining openings.
export function fitPhotoHeights(room) {
  const base = photoGeometry({ ...room, heights: [] }).sections
  let remaining = base.reduce((sum, r) => sum + r.h - photoClearance, 0)
  let previous = 0
  for (const row of base.slice(0, -1)) {
    remaining -= row.h - photoClearance
    const min = Math.ceil(previous + photoClearance - row.h)
    const height = clamp(room.heights[row.r] || 0, min, Math.floor(remaining))
    if (height || room.heights[row.r] !== undefined) room.heights[row.r] = height
    previous = height
  }
}
export const minOpening = 0.07
export function shelfLimits(room, i) {
  if (room.photo) {
    const rows = photoGeometry(room).sections
    const current = room.heights[i] || 0
    return [
      Math.ceil(current - rows[i].h + photoClearance),
      Math.floor(current + rows[i + 1].h - photoClearance)
    ]
  }
  const left = room.heights[i - 1] ?? i / room.rows
  const right = room.heights[i + 1] ?? (i + 2) / room.rows
  return [left + minOpening, right - minOpening]
}
export function makeObject(key, x, y, h) {
  const entry = lookup.get(key)
  const spine = isSpine(key)
  return {
    id: uid(),
    key,
    x,
    y,
    material: 'auto',
    recess: 44,
    stretch: spine ? 65 + ((Number(key.slice(-2)) * 7) % 24) : 100,
    ...(spine
      ? { text: entry[1], author: entry[7], color: entry[8] }
      : key === 'sign'
        ? { text: 'STUDIO', color: '#2d3533' }
        : key === 'book'
          ? { text: 'MY STORY', color: '#214840' }
          : {}),
    h: h || entry?.[4] || 190,
    rotate: 0,
    flip: false,
    locked: false,
    frame: 'none',
    hue: 0,
    brightness: 100,
    glow: isLamp(key)
  }
}
export const packTemplates = new Map()
export function packDefaults(template) {
  const { key, kind, layout, settings, rows, parallax } = template
  const base = kind === 'rooms' ? photoRoom(key)
    : { ...layout, heights: layout.heights.slice(), rows: rows.length }
  return { ...base, ...(parallax ? rigDefaults : {}), ...settings, arrangement: key }
}
function packedDesign(template, name) {
  const room = { ...emptyRoom(), ...packDefaults(template) }
  const { sections } = geometry(room)
  const objects = template.rows.flatMap((row, r) =>
    row.map(([ref, x, h, lift = 0, recess = 44]) => {
      const key = ref.includes('/') ? currentPackKeys.get('pack-' + ref.replace('/', '--')) : ref
      if (!lookup.has(key)) throw Error('missing-pack')
      const floor = room.photo ? seat(sections[r], x, recess) : sections[r].floor
      return { ...makeObject(key, x, floor - lift, h), recess }
    }))
  return { schemaVersion: 5, name, room, objects, uploads: [] }
}
export function newDesign(preset = 'studio', name) {
  if (packTemplates.has(preset)) {
    const template = packTemplates.get(preset)
    return packedDesign(template, name ?? template.name)
  }
  name ??= 'Home Studio'
  if (sampleArt && !['kew', 'empty', 'studio'].includes(preset)) preset = 'kew'
  const room = emptyRoom()
  const layout = openArt ? openScenes[preset] : null
  if (Object.hasOwn(arrangements, preset)) {
    const a = arrangements[preset]
    Object.assign(room, photoRoom(a.photo), a.settings, { arrangement: preset })
    if (preset === 'kew') Object.assign(room, rigDefaults)
    return { schemaVersion: 5, name, room, objects: photoObjects(room, makeObject, layout || a.rows), uploads: [] }
  }
  if (photoKeys.includes(preset)) {
    Object.assign(room, photoRoom(preset))
    return { schemaVersion: 5, name, room, objects: photoObjects(room, makeObject, layout), uploads: [] }
  }
  let rows = [
    [
      ['pothos', 140, 255],
      ['nordic', 344, 152],
      ['bauhaus', 662, 247],
      ['knot', 834, 119],
      ['classics', 1133, 162],
      ['globe', 1344, 221],
      ['stack', 1618, 106],
      ['camera', 1615, 101, 102],
      ['cat', 1802, 168]
    ],
    [
      ['radio', 170, 144],
      ['design', 370, 141],
      ['ring', 645, 184],
      ['stack', 820, 87],
      ['mountain', 1148, 185],
      ['cactus', 1341, 118],
      ['monstera', 1691, 245]
    ],
    [
      ['orange', 153, 208],
      ['leather', 351, 115],
      ['comics', 653, 169],
      ['astro', 884, 183],
      ['city', 1140, 237],
      ['clock', 1324, 116],
      ['design', 1563, 146],
      ['bonsai', 1770, 172]
    ]
  ]
  if (sampleArt && preset === 'studio') {
    rows = starterRows.map((row) => row.map(([id, x, h]) => [id, 30 + x * 1.32, h * 1.14]))
    room.type = 'open'
    room.base = false
  } else if (preset === 'collection') {
    Object.assign(room, {
      type: 'open',
      rows: 2,
      cols: 1,
      finish: 'walnut',
      wall: '#d6cfc1',
      thickness: 44,
      base: true,
      depth: 9,
      led: 22
    })
    rows = [
      [
        ['robot', 130, 290],
        ['astro', 341, 223],
        ['comics', 679, 260],
        ['globe', 1087, 349],
        ['stack', 1450, 150],
        ['car', 1445, 93, 148],
        ['fox', 1770, 268]
      ],
      [
        ['bauhaus', 227, 364],
        ['camera', 456, 144],
        ['classics', 812, 223],
        ['helmet', 1157, 231],
        ['radio', 1451, 175],
        ['bonsai', 1739, 262]
      ]
    ]
  } else if (preset === 'personal') {
    Object.assign(room, {
      cols: 4,
      rows: 3,
      finish: 'walnut',
      wall: '#a99d8a',
      base: true,
      light: 68,
      led: 29,
      depth: 10,
      thickness: 30,
      divisions: [4, 3, 4]
    })
    rows = [
      [
        ['basketball', 146, 176],
        ['comics', 347, 134],
        ['orchid', 614, 216],
        ['hourglass', 817, 165],
        ['record', 1125, 202],
        ['cat', 1338, 144],
        ['design', 1572, 158],
        ['astro', 1784, 176]
      ],
      [
        ['helmet', 222, 246],
        ['leather', 477, 142],
        ['knot', 790, 124],
        ['nordic', 1058, 193],
        ['bauhaus', 1469, 236],
        ['fox', 1736, 167]
      ],
      [
        ['pothos', 138, 256],
        ['bust', 349, 193],
        ['van', 721, 147],
        ['globe', 1086, 204],
        ['stack', 1296, 91],
        ['camera', 1296, 90, 89],
        ['classics', 1581, 145],
        ['snake', 1780, 214]
      ]
    ]
  } else if (preset === 'library') {
    Object.assign(room, {
      cols: 5,
      rows: 5,
      depth: 6,
      base: true,
      finish: 'maple',
      wall: '#c4b7a3',
      thickness: 17,
      light: 66
    })
    rows = Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => {
        const idx = (c * 3 + r * 7) % 9,
          x = 200 + c * 380
        if (idx === 1 && r === 0)
          return [
            ['leather', x - 75, 92],
            ['hourglass', x + 79, 124]
          ]
        if (idx === 1)
          return [
            ['stack', x - 52, 69],
            ['ring', x + 68, 109]
          ]
        if (idx === 6) return [[r === 3 ? 'comics' : 'classics', x, 146]]
        if (idx === 7)
          return [
            ['nordic', x + 45, 136],
            ['cat', x - 95, 98]
          ]
        if (idx === 4)
          return [
            ['design', x - 79, 127],
            ['cactus', x + 63, 95]
          ]
        if (idx === 8) return [[r === 2 ? 'bonsai' : 'bust', x, 137]]
        return [
          [idx === 3 ? 'nordic' : 'classics', x - 63, 117],
          ['design', x + 100, 107]
        ]
      }).flat()
    )
  } else if (preset === 'gallery') {
    Object.assign(room, {
      cols: 3,
      rows: 3,
      finish: 'ebony',
      wall: '#61534b',
      base: false,
      light: 72,
      led: 62,
      depth: 9,
      thickness: 24,
      divisions: [3, 2, 3]
    })
    rows = [
      [
        ['city', 230, 268],
        ['radio', 445, 128],
        ['nordic', 912, 203],
        ['cat', 1140, 165],
        ['pothos', 1582, 300]
      ],
      [
        ['lamp', 217, 265],
        ['classics', 535, 187],
        ['globe', 800, 219],
        ['mountain', 1290, 231],
        ['ring', 1660, 192]
      ],
      [
        ['stack', 221, 107],
        ['camera', 224, 97, 106],
        ['design', 457, 194],
        ['knot', 966, 174],
        ['astro', 1452, 191],
        ['robot', 1702, 242]
      ]
    ]
  } else if (preset === 'minimal') {
    Object.assign(room, {
      type: 'open',
      rows: 3,
      base: false,
      finish: 'maple',
      wall: '#dfdfd8',
      thickness: 28
    })
    rows = [
      [
        ['monstera', 260, 263],
        ['stack', 598, 95],
        ['ring', 1340, 166],
        ['nordic', 1618, 208]
      ],
      [
        ['bauhaus', 378, 280],
        ['knot', 596, 138],
        ['clock', 1384, 148],
        ['bonsai', 1660, 228]
      ],
      [
        ['radio', 241, 167],
        ['design', 530, 194],
        ['daisy', 1460, 287],
        ['cat', 1710, 176]
      ]
    ]
  } else if (preset === 'empty') rows = []
  room.arrangement = preset
  const { sections } = geometry(room)
  return {
    schemaVersion: 5,
    name,
    room,
    objects: (layout || rows).flatMap((row, r) =>
      row.map(([key, x, h, up = 0]) => makeObject(key, x, sections[r].floor - up, h))
    ),
    uploads: []
  }
}
const layouts = [
  ...Object.entries(arrangements).map(([key, a]) => [key, ...a.label]),
  ...photoKeys.map((k) => [k, ...rooms[k].label]),
  ['studio', 'Home Studio'],
  ['collection', 'The Collector'],
  ['library', 'Reading Room'],
  ['personal', 'Off the Clock'],
  ['minimal', 'Soft Minimal'],
  ['gallery', 'Evening Gallery'],
  ['empty', 'Empty shelves']
]
export const presets = !sampleArt ? layouts : layouts.filter(([id]) => ['kew', 'studio', 'empty'].includes(id))
export function nearestRow(rows, y) {
  return rows.reduce((a, b) => (Math.abs(y - b.floor) < Math.abs(y - a.floor) ? b : a))
}
