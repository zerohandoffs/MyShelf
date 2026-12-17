import fs from 'node:fs'
import path from 'node:path'
import { createCanvas, Image } from '@napi-rs/canvas'
import { newDesign, presets, lookup } from '../client/src/core/model.js'
import { assetRoot } from '../client/src/renderer/assets.js'
import { profiles } from '../client/src/depth/rig.js'
import { ready, ensureDesign, snapshot } from '../client/src/renderer/scene.js'
import { photoKeys } from '../client/src/core/interiors.js'
import { hdKeys } from '../client/src/core/hd.js'

// Copy only the starter list. No other artwork or user uploads can enter this build.
const pack = path.resolve('artwork/starter')
const files = [
  'kew/walnut', 'kew/wall', 'oak',
  ...photoKeys.map(key => 'rooms/' + key),
  ...[...lookup.keys()].filter(key => key !== 'book' && key !== 'sign').map(key => 'objects/' + key),
  ...Array.from(hdKeys, key => 'hd/' + key)
]
export function checkStarter() {
  if (fs.existsSync(pack)) for (const name of files) fs.accessSync(path.join(pack, name + '.webp'))
}
export async function starter(dir) {
  const previous = process.cwd()
  process.chdir(dir)
  try {
    globalThis.Image = Image
    globalThis.document = { createElement: () => createCanvas(1, 1) }
    function write(name, canvas) {
      const file = assetRoot + name + '.webp'
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, canvas.toBuffer('image/webp', 91))
    }
    if (fs.existsSync(pack)) {
      for (const name of files) {
        const file = assetRoot + name + '.webp'
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.copyFileSync(path.join(pack, name + '.webp'), file)
      }
      console.log('Starter artwork loaded from artwork/starter')
    } else {
      console.warn('No artwork/starter pack installed. Building with the source-only sample drawings.')
      const { sampleArt } = await import('./sample-art.mjs')
      sampleArt(write)
    }
    await ready()
    for (const [id] of presets) {
      const scene = newDesign(id)
      await ensureDesign(scene)
      write('thumbs/' + id, snapshot(scene, 512))
      if (id === 'kew')
        for (const [view, pose] of Object.entries(profiles))
          write('kew/' + view, snapshot({ ...scene, room: { ...scene.room, ...pose } }, 320))
    }
  } finally {
    process.chdir(previous)
    delete globalThis.Image
    delete globalThis.document
  }
}
