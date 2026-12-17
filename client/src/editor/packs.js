import { hdKey, hdKeys, hdThumb } from '../core/hd.js'
import { lookup, currentPackKeys, packTemplates, presets } from '../core/model.js'
import { photoKeys, rooms } from '../core/interiors.js'
import { setPackRows } from '../core/catalogue.js'
import { sources } from '../renderer/assets.js'

export async function packRequest(action = '', signal, data) {
  const response = await fetch('/api/packs' + action, {
    method: action ? 'POST' : 'GET',
    redirect: 'error',
    headers: { 'X-MyShelf': '4' },
    body: data && JSON.stringify(data),
    signal
  })
  if (response.status === 404) throw Error('restart')
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result
}

// Register URLs only. The normal renderer loads SD on demand and HD on export.
export function registerPacks(library, favs) {
  const rows = []
  currentPackKeys.clear()
  for (const item of library.objects) {
    const { key, name, category, height, pack, sd, hd } = item
    const row = [key, name, name, category, height, 'pack-' + pack]
    lookup.set(key, row)
    hdKeys.add(key)
    sources[key] = sources[hdThumb(key)] = '/object-packs/' + sd + '.webp'
    sources[hdKey(key)] = '/object-packs/' + hd + '.webp'
    if (item.current) {
      rows.push(row)
      currentPackKeys.set(key.slice(0, key.lastIndexOf('--')), key)
    }
  }
  setPackRows(library.packs.filter(p => !p.kind || p.kind === 'objects'), rows)
  // Keep older calibrations available to My Scenes without showing stale cards.
  for (let i = presets.length - 1; i >= 0; i--)
    if (packTemplates.has(presets[i][0])) presets.splice(i, 1)
  for (const template of library.templates || []) {
    const { key, name, kind, layout, settings, parallax, assets } = template
    packTemplates.set(key, template)
    const url = file => '/object-packs/' + file.hash + '.webp'
    sources['thumb-' + key] = url(assets.preview)
    if (kind === 'rooms') {
      rooms[key] = { ...layout, label: [name], finish: settings.finish || 'walnut',
        direction: settings.direction || 'left', parallax }
      if (!photoKeys.includes(key)) photoKeys.push(key)
      if (parallax) {
        sources[key + '-wall'] = url(assets.wall)
        sources[key + '-grain'] = url(assets.grain)
      } else sources['room-' + key] = url(assets.plate)
    }
    if (template.current) presets.push([key, name])
  }
  return [...new Set(favs.map(key => currentPackKeys.get(key.slice(0, key.lastIndexOf('--'))) || key))]
}
