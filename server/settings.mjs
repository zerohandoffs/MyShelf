import fs from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { models, services as editorServices } from '../client/src/ai/catalog.js'
import { service } from './services.mjs'

// Keep existing local connections intact when saving another provider.
const services = [...editorServices, 'comfy']

export class InvalidSettings extends Error {}
function check(condition) {
  if (!condition) throw new InvalidSettings()
}
const isDirect = (id) => id === 'local' || id === 'manual'

export function registry({
  file = join(homedir(), '.config', 'myshelf-open', 'providers.json'),
  env = process.env,
  request = fetch
} = {}) {
  const envKey = env.MYSHELF_OPEN_CLOUD === '1' ? env.MYSHELF_OPEN_API_KEY : undefined
  let state = {}
  try {
    if (fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file, 'utf8'))
    check(state && typeof state === 'object' && !Array.isArray(state))
  } catch {
    // A JSON parse exception may contain a fragment of the key.
    throw new InvalidSettings('Cannot read provider settings. Check your local providers.json file.')
  }
  let active = state.active ?? 'local',
    revision = randomUUID()
  const entries = {}
  const fallback = (id) => (id === 'openai' && envKey ? env.MYSHELF_OPEN_IMAGE_MODEL : undefined)
  function configure(id, opts, testing = false) {
    check(services.includes(id))
    if (isDirect(id)) return {}
    const previous = entries[id]
    if (id === 'comfy') {
      const { port = 8188, model = '' } = opts
      check(Number.isInteger(port) && port >= 1024 && port <= 65535)
      check(typeof model === 'string' && model.length <= 512 && !/[\u0000-\u001f]/.test(model))
      check(testing || model.trim())
      return { port, model }
    }
    const model = opts.model ?? previous?.model ?? fallback(id) ?? models[id][0][0]
    check(
      models[id].some(([name]) => name === model) ||
        (id === 'openai' && model === fallback(id) && /^[\w.-]+$/.test(model))
    )
    const key = opts.key || previous?.key || (id === 'openai' ? envKey : null)
    check(typeof key === 'string' && /^[!-~]{1,1024}$/.test(key))
    if (id === 'openai' && key === envKey) return { model }
    const remember = opts.remember === true ||
      (opts.remember === undefined && !opts.key && previous?.key && !previous.session)
    return { model, key, ...(!remember && { session: true }) }
  }
  for (const id of services) {
    if (isDirect(id)) continue
    if (state.entries?.[id] || (id === 'openai' && envKey)) {
      const entry = state.entries?.[id] ?? {}
      if (id === 'openai' && !envKey && !entry.key) continue
      entries[id] = configure(id, { ...entry, remember: true })
    }
  }
  function ready(id) {
    return services.includes(id) && (isDirect(id) || !!entries[id])
  }
  if (!ready(active)) active = 'local'
  function publicState() {
    const providers = {}
    for (const [id, { model, port, key, session }] of Object.entries(entries)) {
      providers[id] = { model, port, session: !!session, environment: id === 'openai' && !!envKey && !key }
    }
    return { active, revision, providers, sessionKeys: true }
  }
  function save(data) {
    const { id, remove } = data
    check(services.includes(id))
    const next = { ...entries }
    if (remove) {
      check(!isDirect(id))
      delete next[id]
      if (id === 'openai' && envKey) next[id] = { model: fallback(id) || models[id][0][0] }
    } else if (!isDirect(id)) next[id] = configure(id, data)
    const nextActive = remove ? (active === id ? 'local' : active) : id
    const temp = file + '.' + randomUUID()
    fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    try {
      // Filter every provider on every write, including changes to unrelated settings.
      const persisted = Object.fromEntries(Object.entries(next).filter(([, entry]) => !entry.session))
      const activeOnRestart = next[nextActive]?.session ? 'local' : nextActive
      fs.writeFileSync(temp, JSON.stringify({ active: activeOnRestart, entries: persisted }), {
        flag: 'wx',
        mode: 0o600
      })
      fs.renameSync(temp, file)
    } finally {
      fs.rmSync(temp, { force: true })
    }
    if (remove) delete entries[id]
    Object.assign(entries, next)
    active = nextActive
    revision = randomUUID()
    return publicState()
  }
  function adapter(id, config = entries[id]) {
    if (!config || isDirect(id)) return null
    const opts =
      id === 'openai' ? { ...config, key: config.key ?? envKey, textModel: env.MYSHELF_OPEN_TEXT_MODEL } : config
    return service(id, opts, request)
  }
  function test(data, signal) {
    const config = configure(data.id, data, true)
    if (isDirect(data.id)) return { ok: true }
    return adapter(data.id, config).test(signal)
  }
  return { publicState, save, test, get: (id) => (ready(id) ? adapter(id) : null) }
}
