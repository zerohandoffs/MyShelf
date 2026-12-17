import fs from 'node:fs'
import { buildDir } from './edition.mjs'
import { models, validModel, modelFile } from '../client/src/vision/models.js'
for (const [name, url] of Object.entries(models)) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60000) })
  if (!response.ok) throw Error('Model download failed: ' + name)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!validModel(name, bytes)) throw Error('Unexpected model format')
  for (const folder of ['public', ...[false, true].map(buildDir).filter(dir => fs.existsSync(dir + '/studio.js'))]) {
    fs.mkdirSync(folder + '/models', { recursive: true })
    fs.writeFileSync(folder + '/models/' + modelFile(name), bytes)
  }
  console.log(name, bytes.length)
}
