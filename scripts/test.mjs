import { artwork } from './edition.mjs'
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const local = process.argv.includes('--local-art')
const env = { ...process.env, MYSHELF_OPEN_ART: artwork(local) }
function check(...args) {
  const run = spawnSync(process.execPath, local ? ['--conditions=extended', ...args] : args, { stdio: 'inherit', env })
  if (run.error) throw run.error
  if (run.status !== 0) process.exit(run.status ?? 1)
}
check('scripts/build.mjs', ...(local ? ['--local-art'] : []))
check('--test', ...readdirSync('tests').filter(n => n.endsWith('.test.mjs')).map(n => 'tests/' + n))
check('tests/test.mjs')
