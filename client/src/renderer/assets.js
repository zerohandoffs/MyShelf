import { localArt, sampleArt } from '../core/edition.js'
import { hdKeys, hdKey, hdThumb } from '../core/hd.js'
import { lookup, isSpine, presets } from '../core/model.js'
import { photoKeys } from '../core/interiors.js'

// Do not reuse cached private artwork after switching an old installation to Open.
export const assetRoot = localArt ? 'assets/' : sampleArt ? 'assets/sample/' : 'assets/starter-v4/'
export const sources = Object.create(null)
for (const id of ['low', 'centre', 'high', 'corner']) sources['view-' + id] = assetRoot + 'kew/' + id + '.webp'
sources['kew-wall'] = assetRoot + 'kew/wall.webp'
sources['kew-grain'] = assetRoot + 'kew/walnut.webp'
sources.oak = assetRoot + 'oak.webp'
for (const key of lookup.keys()) {
  if (key !== 'sign' && key !== 'book') sources[key] = assetRoot + 'objects/' + key + '.webp'
  if (isSpine(key)) sources['thumb-' + key] = assetRoot + 'thumbs/' + key + '.webp'
}
for (const key of hdKeys) {
  sources[hdKey(key)] = assetRoot + 'hd/' + key + '.webp'
  sources[hdThumb(key)] = localArt ? assetRoot + 'hd/thumbs/' + key + '.webp' : sources[key]
}
if (!sampleArt) for (const k of photoKeys) sources['room-' + k] = assetRoot + 'rooms/' + k + '.webp'
for (const [k] of presets) sources['thumb-' + k] = assetRoot + 'thumbs/' + k + '.webp'
