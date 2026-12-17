import { artwork } from './edition.mjs'
// Only an explicit request can select the optional local catalogue.
const local = process.argv.includes('--local-art')
process.env.MYSHELF_OPEN_ART = artwork(local)
const { start } = await import('../server/index.mjs')
start()
