import { localArt } from '../core/edition.js'
import { catalog, geometry, makeObject, newDesign, lookup } from '../core/model.js'
import { normalise, findItems } from '../core/catalogue.js'
import { seat, photoKeys } from '../core/interiors.js'
import { hash } from '../renderer/physical.js'

// Keywords link related collections. Literal titles, authors, colours and IDs
// are also indexed, so a specific object ranks above a general theme.
const themes = [
  [
    /scuba|diving|underwater|ocean|marine/,
    'hobby-01 people-17 photo-08 hobby-02 sea-03 sea-02 hobby-29 sea-06 sea-12 travel-06'
  ],
  [/basket|nba/, 'sport-02 people-05 photo-30 sport-26 basketball sport-28 sport-09'],
  [/sport|football/, 'sport-01 sport-02 sport-06 sport-09 sport-16 sport-26 sport-28'],
  [
    /travel|adventure/,
    'travel-06 novel-01 analog-25 photo-05 globe shelf-03 pile-14 travel-21'
  ],
  [
    /jazz|music|vinyl|rock/,
    'analog-20 record hobby-27 novel-10 hobby-05 hobby-06 tech-34 prints-28'
  ],
  [
    /gamer|gaming|game|arcade|retro/,
    'tech-20 tech-10 tech-02 tin-01 tech-28 analog-03 pile-16 novel-17'
  ],
  [
    /book|library|writer/,
    'novel-16 poetry classics essays shelf-08 cloth-01 folio-01 novel-03 novel-08'
  ],
  [
    /plant|nature|botanical/,
    'house-04 bonsai fern house-22 house-17 flowers-02 monstera house-09 house-24'
  ],
  [/photograph|cinema|film/, 'camera pile-12 analog-25 shelf-15 photo-05 analog-12'],
  [
    /art |gallery|design/,
    'prints-01 novel-04 oils-06 artbooks prints-11 design bust ceramic-02'
  ],
  [/space|sci fi/, 'astro tin-09 novel-06 candle-08 tin-04 robot'],
  [/antique|vintage/, 'found-05 globe clock heirloom analog-01 leather hourglass']
]
const neutral =
  'novel-04 pile-12 novel-01 house-04 ceramic-02 shelf-05 shelf-15 clock novel-11 house-24 novel-10 light-13 artbooks globe fern flowers-02 camera travel-06 novel-13 wood-02'.split(
    ' '
  )
const common =
  'warm and with shelf room the for love like would'.split(
    ' '
  )
function generator(seed) {
  let state = seed
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
}
function interestKeys(text) {
  const words = normalise(text)
    .split(' ')
    .filter((s) => s.length > 2 && !common.includes(s))
  const groups = themes.filter(([re]) => re.test(normalise(text))).map(([, str]) => str.split(' '))
  for (const word of words) {
    const exact = findItems({ query: word, category: 'all' }).map((r) => r[0])
    if (exact.length && exact.length < 55) groups.push(exact.slice(0, 15))
  }
  const keys = []
  const direct = findItems({ query: text, category: 'all' })
  if (direct.length <= 6) keys.push(...direct.map((r) => r[0]))
  for (let i = 0; i < 15; i++) for (const g of groups) if (g[i]) keys.push(g[i])
  return [...new Set(keys)]
}
// Carve existing objects out of the available shelf widths. Work in scene
// coordinates so this also works with mirrored plates and custom dividers.
function unoccupied(cell, occupied) {
  let gaps = [cell]
  for (const { left, right, top, bottom } of occupied) {
    if (bottom <= cell.y || top >= cell.y + cell.h) continue
    gaps = gaps.flatMap((g) => {
      const end = g.x + g.w
      if (right <= g.x || left >= end) return [g]
      return [
        { ...g, w: left - g.x },
        { ...g, x: right, w: end - right }
      ].filter((part) => part.w >= 150)
    })
  }
  return gaps
}
function obstacle(o, measure, room) {
  const b = measure(o, room),
    a = (o.rotate * Math.PI) / 180
  const c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a))
  const halfW = (b.w * c + b.h * s) / 2 + 6,
    halfH = (b.h * c + b.w * s) / 2
  return { left: b.cx - halfW, right: b.cx + halfW, top: b.cy - halfH, bottom: b.cy + halfH }
}
export function makePlan({
  prompt = '',
  room = 'auto',
  density = 'normal',
  seed = 0,
  proposal,
  current,
  measure
}) {
  const text = normalise(prompt)
  const rnd = generator(hash(prompt) + seed * 557)
  const suggested = /night|dark|gamer|gaming/.test(text)
    ? 'dusk'
    : /warm|vinyl|sunset/.test(text)
      ? 'sunset'
      : /library|full/.test(text)
        ? 'paper'
        : 'window'
  const scene = !localArt ? 'kew' : photoKeys.includes(room)
    ? room
    : photoKeys.includes(proposal?.room)
      ? proposal.room
      : suggested
  const keep = room === 'current' && current
  const doc = keep
    ? { ...current }
    : newDesign(scene, prompt.trim().slice(0, 56) || 'My shelf')
  if (!keep && typeof current?.room?.hd === 'boolean') doc.room.hd = current.room.hd
  const style =
    density === 'auto'
      ? /minimal|few/.test(text)
        ? 'sparse'
        : /full|collector/.test(text)
          ? 'rich'
          : 'normal'
      : density
  const preferred = interestKeys(prompt)
  const ai = (proposal?.items || []).filter((k) => lookup.has(k))
  const base = [...new Set([...ai, ...preferred])]
  const top = base.splice(0, seed === 0 ? 9 : 4)
  function shuffle(list) {
    return list
      .map((k) => [k, rnd()])
      .sort((a, b) => a[1] - b[1])
      .map((a) => a[0])
  }
  const omit = new Set()
  for (const [re, cat] of [
    [/no books/, 'books'],
    [/no plants/, 'plants'],
    [/no figures/, 'figures']
  ])
    if (re.test(text)) omit.add(cat)
  const valid = (k) => lookup.has(k) && !omit.has(lookup.get(k)[3])
  const primary = [...top, ...shuffle(base)].filter(valid)
  const extra = shuffle(neutral)
    .concat(
      shuffle(
        catalog
          .filter((r) => !localArt ? !['sign', 'book'].includes(r[0]) : ['novel', 'shelf', 'pile', 'wood', 'house', 'ceramic'].includes(r[5]))
          .map((r) => r[0])
      )
    )
    .filter(valid)
  doc.objects = keep
    ? current.objects.filter(
        (o) => o.locked || o.mount || o.inset || o.key.startsWith('upload-') || o.text !== undefined
      )
    : []
  const used = new Set(doc.objects.map((o) => o.key))
  const occupied = doc.objects.filter((o) => !o.hidden).map((o) => obstacle(o, measure, doc.room))
  const retained = doc.objects.length
  const bins = []
  for (const row of geometry(doc.room).openings)
    for (const cell of row.cells.flatMap((c) => unoccupied(c, occupied))) {
      if (cell.w < 150) continue
      const capacity = Math.max(
        1,
        Math.round(cell.w / { sparse: 350, normal: 220, rich: 163 }[style] + rnd() * 0.5 - 0.25)
      )
      bins.push({ row, cell, capacity, objects: [], bias: 0.32 + 0.36 * rnd() })
    }
  // Place subjects at the edges of the call first. Leave the centre calmer.
  bins.sort((a, b) => Math.abs(b.cell.x + b.cell.w / 2 - 960) - Math.abs(a.cell.x + a.cell.w / 2 - 960))
  for (let i = 0; i < 12; i++)
    for (const bin of bins) {
      if (i >= bin.capacity) continue
      const queue = primary.length && (i === 0 || rnd() < 0.6) ? primary : extra
      while (queue.length && used.has(queue[0])) queue.shift()
      const k = queue.shift()
      if (!k) continue
      used.add(k)
      const item = makeObject(k, 0, 0)
      item.h = Math.min(item.h * (0.97 + 0.14 * rnd()) * (bin.cell.w > 1200 ? 1.13 : 1), bin.cell.h * 0.84)
      item.recess = 24 + Math.round(rnd() * 40)
      bin.objects.push(item)
      doc.objects.push(item)
    }
  if (!keep && /cool|blue/.test(text)) doc.room.warmth = 30
  if (!keep && /warm|golden/.test(text)) doc.room.warmth = 57
  return { doc, bins, retained }
}
export function fitPlan({ doc, bins }, measure) {
  for (const { cell, row, objects, bias } of bins) {
    const spacing = Math.min(24, cell.w * 0.047)
    const sum = objects.reduce((n, o) => n + measure(o, doc.room).w, 0)
    const factor = Math.min(1, (cell.w - spacing * (objects.length + 1)) / Math.max(1, sum))
    // A long unbroken shelf has two clusters with space for the caller.
    const free = Math.max(0, cell.w - sum * factor - spacing * (objects.length + 1))
    const split = cell.w > 1200 && objects.length > 1 ? Math.ceil(objects.length * 0.5) : 0
    const centre = split ? free * 0.69 : 0
    let x = cell.x + spacing + bias * (free - centre)
    for (const [index, o] of objects.entries()) {
      if (split && split === index) x += centre
      o.h *= factor
      const w = measure(o, doc.room).w
      o.x = x + w / 2
      o.y = seat(row, o.x, o.recess)
      x += w + spacing
    }
  }
  return doc
}
