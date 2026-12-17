import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadImage } from '@napi-rs/canvas'
import {
  hash, check, validId, parseCatalogue, parsePack, compatible, atomic, maxIndex, webpSize, verifyPair,
  layers, verifyLayer, members
} from '../server/pack-format.mjs'

// Prepare a static catalogue locally. No account, credentials or publishing step.
export async function buildPacks(source = 'artwork/pack-sources', output = 'artwork/packs') {
  const folders = (await readdir(source, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
    .map(entry => entry.name).sort()
  check(folders.length, 'No pack folders found in ' + source)
  const index = join(output, 'catalogue.json')
  let previous = []
  try {
    previous = parseCatalogue(JSON.parse(await readFile(index, 'utf8')))
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
  const byId = new Map(previous.map(pack => [pack.id, pack]))
  const files = new Map()
  for (const folder of folders) {
    const dir = join(source, folder)
    const pack = JSON.parse(await readFile(join(dir, 'pack.json'), 'utf8'))
    const templates = ['rooms', 'custom'].includes(pack.kind)
    const records = templates ? pack.templates : pack.objects
    check(validId(folder) && pack.id === folder && Array.isArray(records), 'Invalid pack in ' + dir)
    for (const item of records) {
      check(validId(item?.id), 'Invalid object ID in ' + dir)
      const sizes = []
      if (templates) item.assets = {}
      for (const quality of templates ? layers(pack.kind, item) : ['sd', 'hd']) {
        const filename = join(dir, quality, item.id + '.webp')
        const data = await readFile(filename)
        try {
          sizes.push(webpSize(data))
          await loadImage(data)
        } catch {
          throw Error('Invalid WebP file ' + filename)
        }
        const digest = hash(data)
        if (templates) verifyLayer(quality, sizes.at(-1))
        const target = templates ? item.assets : item
        target[quality] = { hash: digest, bytes: data.length }
        files.set(digest, filename)
      }
      if (!templates) verifyPair(...sizes)
    }
    const next = parsePack(pack)
    const old = byId.get(pack.id)
    check(!old || next.version >= old.version, 'Cannot downgrade ' + pack.id)
    compatible(old, next)
    byId.set(pack.id, next)
  }
  const catalogue = { schema: 1, packs: [...byId.values()] }
  parseCatalogue(catalogue)
  const data = JSON.stringify(catalogue, null, 2)
  check(Buffer.byteLength(data) <= maxIndex, 'Catalogue too large')
  // Validate the whole release before copying anything into the publish folder.
  for (const [digest, filename] of files) {
    const bytes = await readFile(filename)
    check(hash(bytes) === digest, 'File changed during build: ' + filename)
    await atomic(join(output, 'files', digest + '.webp'), bytes)
  }
  await atomic(index, data)
  return catalogue
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const catalogue = await buildPacks()
    for (const pack of catalogue.packs)
      console.log(pack.name + ' v' + pack.version + ' · ' + members(pack).length + ' ' + (pack.kind || 'objects'))
    console.log('Local catalogue ready in artwork/packs. No files were uploaded.')
  } catch (err) {
    console.error(err.message)
    console.error('See docs/object-packs.md for the pack folder layout and version rules.')
    process.exitCode = 1
  }
}
