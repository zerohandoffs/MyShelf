import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localArt } from '../client/src/core/edition.js'
import {
  PackError, check, parseCatalogue, parsePack, compatible, maxIndex, hash, webpSize, verifyPair, atomic,
  members, assets, verifyLayer, dependencies
} from './pack-format.mjs'

// Set the release URL here once a public catalogue has been published.
// A checkout without a URL reads only the local publisher's output.
const releaseURL = ''
const root = fileURLToPath(new URL('../', import.meta.url))
const fingerprint = item => hash(JSON.stringify(item)).slice(0, 24)
const keyOf = (pack, item) => 'pack-' + pack.id + '--' + item.id + '--' + fingerprint(item)

async function limitedRead(file, limit) {
  check((await stat(file)).size <= limit, 'size-limit')
  const data = await readFile(file)
  check(data.length <= limit, 'size-limit')
  return data
}

function parse(data, code) {
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw new PackError(code)
  }
}

export function packStore({
  dir = join(root, '.local', localArt ? 'local-object-packs' : 'object-packs'),
  feed = join(root, 'artwork', 'packs'),
  url = process.env.MYSHELF_PACKS_URL || releaseURL,
  request = fetch
} = {}) {
  const registry = join(dir, 'installed.json')
  const image = id => join(dir, 'files', id + '.webp')
  let busy = false
  let known

  // Only the local operator sets this HTTPS origin. Do not follow redirects, send
  // credentials, or accept links from a downloaded catalogue.
  function baseURL() {
    let base
    try { base = new URL(url) } catch { throw new PackError('invalid-source') }
    check(base.protocol === 'https:' && !base.username && !base.password && !base.search && !base.hash,
      'invalid-source')
    if (!base.pathname.endsWith('/')) base.pathname += '/'
    return base
  }
  async function get(name, limit, signal) {
    signal?.throwIfAborted()
    if (!url) return limitedRead(join(feed, name), limit)
    const timeout = AbortSignal.timeout(30000)
    const response = await request(new URL(name, baseURL()), {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout, redirect: 'error', credentials: 'omit'
    })
    check(response.ok && response.body, 'source-unavailable')
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.length
      check(size <= limit, 'size-limit')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  async function installed() {
    try {
      const data = parse(await readFile(registry), 'storage')
      const packs = parseCatalogue(data)
      const previous = data.previous.map(parsePack)
      return { schema: 1, packs, previous }
    } catch (err) {
      if (err.code === 'ENOENT') return { schema: 1, packs: [], previous: [] }
      throw new PackError('storage')
    }
  }
  // The saved scene references an immutable object revision, even after a newer
  // edition of that object is installed. Only current editions enter search.
  function library(state) {
    const files = new Set()
    const rows = new Map()
    const templates = new Map()
    const packs = state.packs.map(p =>
      ({ id: p.id, name: p.name, version: p.version, kind: p.kind || 'objects', count: members(p).length }))
    for (const pack of [...state.previous, ...state.packs]) {
      for (const item of members(pack)) {
        for (const file of assets(item)) files.add(file.hash)
        if (pack.templates) {
          const key = 'scene-' + pack.id + '--' + item.id + '--' + fingerprint(item)
          templates.set(key, { ...item, key, kind: pack.kind, pack: pack.id, current: state.packs.includes(pack) })
          continue
        }
        const key = keyOf(pack, item)
        rows.set(key, {
          key, pack: pack.id, name: item.name, category: item.category, height: item.height,
          sd: item.sd.hash, hd: item.hd.hash, current: state.packs.includes(pack)
        })
      }
    }
    known = files
    return { packs, objects: [...rows.values()], templates: [...templates.values()] }
  }
  async function inspect(signal) {
    const state = await installed()
    let data
    try {
      data = await get('catalogue.json', maxIndex, signal)
    } catch (err) {
      if (!url && err.code === 'ENOENT') data = Buffer.from('{"schema":1,"packs":[]}')
      else throw err
    }
    const offered = parseCatalogue(parse(data, 'invalid-catalogue'))
    const plans = []
    const verified = new Map()
    for (const next of offered) {
      const old = state.packs.find(p => p.id === next.id)
      if (old && old.version > next.version) continue
      compatible(old, next)
      const prior = new Map(old && members(old).map(o => [o.id, fingerprint(o)]))
      const missing = new Map()
      let added = 0, updated = 0
      for (const obj of members(next)) {
        let repair = false
        for (const file of assets(obj)) {
          signal?.throwIfAborted()
          if (!verified.has(file.hash)) {
            try {
              const bytes = await limitedRead(image(file.hash), file.bytes)
              if (bytes.length === file.bytes && hash(bytes) === file.hash)
                verified.set(file.hash, webpSize(bytes))
            } catch (err) {
              if (err.code !== 'ENOENT' && !(err instanceof PackError)) throw err
            }
          }
          if (!verified.has(file.hash)) {
            missing.set(file.hash, file)
            repair = true
          }
        }
        if (!prior.has(obj.id)) added++
        else if (repair || prior.get(obj.id) !== fingerprint(obj)) updated++
      }
      if (old?.version === next.version && !missing.size) continue
      const bytes = [...missing.values()].reduce((n, f) => n + f.bytes, 0)
      plans.push({ next, missing, info: { id: next.id, name: next.name, version: next.version,
        kind: next.kind || 'objects', added, updated, bytes, requires: [], files: [...missing.values()],
        parallax: next.templates?.some(item => item.parallax) || false } })
    }
    // A template may depend only on object packs. Already installed objects
    // satisfy a reference unless the corresponding images need repair.
    for (const { next, info } of plans) {
      for (const [id, keys] of dependencies(next)) {
        const existing = state.packs.find(p => p.id === id)?.objects || []
        const plan = plans.find(p => p.next.id === id)
        if (!plan) continue
        if ([...keys].some(key => {
          const obj = existing.find(o => o.id === key)
          return !obj || assets(obj).some(file => plan.missing.has(file.hash))
        })) info.requires.push(id)
      }
    }
    const report = {
      source: url ? baseURL().hostname : 'Local catalogue',
      revision: hash(JSON.stringify([state.packs, offered, plans.map(p => [...p.missing.keys()])])),
      updates: plans.map(p => p.info)
    }
    return { state, plans, report, verified }
  }

  async function install(selection, signal) {
    check(!busy, 'busy')
    busy = true
    try {
      check(Array.isArray(selection?.ids) && selection.ids.length > 0 && selection.ids.length <= 250, 'selection')
      const { state, plans, report, verified } = await inspect(signal)
      check(selection.revision === report.revision, 'stale')
      const requested = plans.filter(p => selection.ids.includes(p.next.id))
      check(requested.length === selection.ids.length, 'stale')
      const required = new Set(requested.flatMap(p => p.info.requires))
      const chosen = plans.filter(p => requested.includes(p) || required.has(p.next.id))
      const queue = [...new Map(chosen.flatMap(p => [...p.missing])).values()]
      check(queue.reduce((n, f) => n + f.bytes, 0) <= 512 * 1024 * 1024, 'size-limit')
      // Verified files can be reused on retry. They stay invisible until all
      // selected pairs are present and the registry is atomically replaced.
      for (let i = 0; i < queue.length; i += 4) {
        signal?.throwIfAborted()
        const batch = await Promise.allSettled(queue.slice(i, i + 4).map(async file => {
          const bytes = await get('files/' + file.hash + '.webp', file.bytes, signal)
          check(bytes.length === file.bytes && hash(bytes) === file.hash, 'checksum')
          verified.set(file.hash, webpSize(bytes))
          await atomic(image(file.hash), bytes)
        }))
        const failed = batch.find(r => r.status === 'rejected')
        if (failed) throw failed.reason
      }
      for (const { next } of chosen) {
        for (const obj of next.objects || []) verifyPair(verified.get(obj.sd.hash), verified.get(obj.hd.hash))
        for (const item of next.templates || [])
          for (const [key, file] of Object.entries(item.assets)) verifyLayer(key, verified.get(file.hash))
        const old = state.packs.find(p => p.id === next.id)
        if (old && old.version !== next.version) state.previous.push(old)
        state.packs = state.packs.filter(p => p.id !== next.id)
        state.packs.push(next)
      }
      signal?.throwIfAborted()
      check(state.packs.length <= 250, 'size-limit')
      parseCatalogue(state)
      await atomic(registry, JSON.stringify(state))
      return library(state)
    } finally {
      busy = false
    }
  }
  return {
    list: async () => library(await installed()),
    check: async signal => (await inspect(signal)).report,
    install,
    async file(id) {
      if (!known) library(await installed())
      return known.has(id) ? image(id) : null
    }
  }
}
