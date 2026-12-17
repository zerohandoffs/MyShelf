import { catalog } from './model.js'
export const categories = {
  all: ['All'],
  books: ['Books'],
  figures: ['Figures'],
  plants: ['Plants'],
  decor: ['Decor'],
  art: ['Art'],
  tech: ['Technology'],
  hobby: ['Sports & hobbies'],
  light: ['Lighting']
}
export const collections = {
  wood: ['Woodland animals'],
  tin: ['Tin toys'],
  sea: ['Ocean life'],
  travel: ['Souvenirs'],
  fantasy: ['Fantasy figures'],
  people: ['People'],
  house: ['Houseplants'],
  flowers: ['Flowers'],
  desert: ['Cacti & succulents'],
  ceramic: ['Ceramics'],
  glass: ['Glass & sculpture'],
  found: ['Antiques'],
  desk: ['Home office'],
  analog: ['Retro technology'],
  tech: ['Electronics & gaming'],
  sport: ['Sports'],
  hobby: ['Music & hobbies'],
  light: ['Table lamps'],
  candle: ['Lanterns & candles'],
  prints: ['Art prints'],
  photo: ['Framed photos'],
  oils: ['Oil paintings'],
  shelf: ['Book sets'],
  novel: ['Themed libraries'],
  pile: ['Book stacks'],
  covers: ['Illustrated covers'],
  tales: ['Fiction covers'],
  cloth: ['Clothbound · editable'],
  folio: ['Vintage · editable'],
  studio: ['Studio essentials']
}
export const normalise = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const extra = {
  'people-17': 'scuba diver diving',
  'hobby-01': 'diving scuba underwater',
  'hobby-02': 'scuba diving underwater',
  'hobby-29': 'scuba diving underwater',
  'photo-08': 'scuba diving underwater',
  'tech-02': 'handheld console',
  'tech-10': 'gamepad joystick',
  'analog-12': 'instant camera',
  'analog-11': 'gramophone turntable',
  'hobby-32': 'cube puzzle',
  'tech-20': 'arcade retro',
  'sport-26': 'basketball hoop'
}
const index = new Map(
  catalog.map(([k, name, , cat, , group = 'studio', , author = '']) => [
    k,
    normalise([
      k, name, cat, author, ...categories[cat], ...collections[group], extra[k] || '',
      group === 'sea' ? 'diving ocean sea' : ''
    ].join(' '))
  ])
)
// Begin with a varied sample. The next rows rotate through collections so a long
// category does not hide the rest of the catalogue.
const featured = [
  'house-04',
  'analog-03',
  'wood-02',
  'novel-06',
  'light-12',
  'photo-03',
  'tin-11',
  'flowers-02',
  'sport-02',
  'sea-03',
  'travel-21',
  'tech-02',
  'covers-08',
  'glass-02',
  'fantasy-05',
  'hobby-01',
  'ceramic-02',
  'prints-01',
  'cloth-01',
  'candle-17',
  'hobby-27',
  'pile-12',
  'people-17',
  'analog-12',
  'monstera',
  'book',
  'sign',
  'astro',
  'globe',
  'beach',
  'camera',
  'stack',
  'artbooks',
  'radio',
  'bonsai',
  'clock'
]
const lead = featured.map((key) => catalog.find((row) => row[0] === key)).filter(Boolean)
const remaining = catalog.filter((o) => !featured.includes(o[0]))
const queues = Object.keys(collections).map((id) => remaining.filter((row) => (row[5] || 'studio') === id))
const all = [...lead]
for (let i = 0; queues.some((q) => q[i]); i++) for (const q of queues) if (q[i]) all.push(q[i])
export const bundledCount = catalog.length
export function setPackRows(packs, rows) {
  for (const [key] of catalog.splice(bundledCount)) index.delete(key)
  for (const [id] of Object.entries(collections)) if (id.startsWith('pack-')) delete collections[id]
  for (const pack of packs) collections['pack-' + pack.id] = [pack.name]
  for (const row of rows) {
    const [key, name, , cat, , group] = row
    index.set(key, normalise([key.split('--')[1], name, ...categories[cat], ...collections[group]].join(' ')))
    catalog.push(row)
  }
}
export const pageSize = 36
export function findItems(s) {
  const terms = normalise(s.query).split(' ').filter(Boolean)
  const list = s.category === 'all' && !s.group ? [...all, ...catalog.slice(bundledCount)] : catalog
  const matches = list.filter(
    ([k, , , cat, , group = 'studio']) =>
      (s.category === 'all' || s.category === cat) &&
      (!s.group || s.group === group || (s.group === 'packs' && group.startsWith('pack-'))) &&
      (!s.favOnly || s.favs.includes(k)) &&
      terms.every((word) => index.get(k).includes(word))
  )
  if (terms.length) {
    const q = terms.join(' ')
    const exact = matches.findIndex(([id]) => normalise(id) === q)
    if (exact > 0) matches.unshift(...matches.splice(exact, 1))
  }
  return matches
}
