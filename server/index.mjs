import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { createServer } from 'node:http'
import { registry, InvalidSettings } from './settings.mjs'
import { ProviderError } from './provider-error.mjs'
import { packStore } from './packs.mjs'
import { PackError } from './pack-format.mjs'
import { tasks } from '../client/src/ai/catalog.js'

import { localArt } from '../client/src/core/edition.js'
import { buildDir, serverPort } from '../scripts/edition.mjs'

const root = new URL('../' + buildDir(localArt) + '/', import.meta.url)
const mime = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  wasm: 'application/wasm',
  webp: 'image/webp',
  woff2: 'font/woff2',
  txt: 'text/plain',
  task: 'application/octet-stream',
  tflite: 'application/octet-stream'
}
function write(res, status, data, type = 'application/json') {
  if (res.destroyed) return
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data))
}
async function body(req, limit) {
  let size = 0
  const result = []
  for await (const bytes of req) {
    size += bytes.length
    if (size > limit) throw new RangeError('Size limit')
    result.push(bytes)
  }
  return Buffer.concat(result)
}
function imageType(data) {
  if (!Buffer.isBuffer(data) || data.length < 32 || data.length > 24 * 1024 * 1024) return
  if (data.toString('hex', 0, 8) === '89504e470d0a1a0a' && data.toString('ascii', 12, 16) === 'IHDR')
    return 'image/png'
  if (data.toString('hex', 0, 3) === 'ffd8ff') return 'image/jpeg'
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
}
export function handler({ port, provider = null, settings = null, packs = packStore() }) {
  const hosts = ['localhost:' + port, '127.0.0.1:' + port]
  let busy = false
  return async function serve(req, res) {
    if (!hosts.includes(req.headers.host)) return write(res, 403, { error: 'host' })
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), display-capture=()')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://storage.googleapis.com/mediapipe-models/; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'"
    )
    const url = req.url.split('?')[0]
    if (url.startsWith('/api/')) {
      // Retired tools have no implicit access to keys saved for object edits.
      const legacy = provider
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
        return write(res, 403, { error: 'origin' })
      if (url === '/api/capabilities' && req.method === 'GET') return write(res, 200, { cloud: !!legacy })
      const packAPI = ['/api/packs', '/api/packs/check', '/api/packs/install'].includes(url)
      if (!packAPI && !['/api/settings', '/api/test', '/api/design', '/api/finish', '/api/image'].includes(url))
        return write(res, 404, { error: 'missing' })
      const sameOrigin = req.headers.origin === 'http://' + req.headers.host
      if (req.headers['x-myshelf'] !== '4' || (req.headers.origin && !sameOrigin))
        return write(res, 403, { error: 'origin' })
      if (packAPI) {
        const list = url === '/api/packs'
        if (list ? req.method !== 'GET' : req.method !== 'POST' || !sameOrigin)
          return write(res, 403, { error: 'origin' })
        const controller = new AbortController()
        res.once('close', () => { if (!res.writableEnded) controller.abort() })
        try {
          if (list) return write(res, 200, await packs.list())
          if (url === '/api/packs/check') return write(res, 200, await packs.check(controller.signal))
          const selection = JSON.parse((await body(req, 16384)).toString('utf8'))
          return write(res, 200, await packs.install(selection, controller.signal))
        } catch (err) {
          const error = err instanceof PackError ? err.message
            : err instanceof SyntaxError || err instanceof RangeError ? 'selection'
            : ['EACCES', 'ENOSPC', 'EROFS'].includes(err.code) ? 'storage' : 'source-unavailable'
          const status = error === 'selection' ? 400 : ['stale', 'busy'].includes(error) ? 409 : 502
          return write(res, status, { error })
        }
      }
      if (url === '/api/settings' && settings && req.method === 'GET')
        return write(res, 200, settings.publicState())
      if (req.method !== 'POST' || !sameOrigin) return write(res, 403, { error: 'origin' })
      if (busy) return write(res, 429, { error: 'busy' })
      const controller = new AbortController()
      res.once('close', () => {
        if (!res.writableEnded) controller.abort()
      })
      const { signal } = controller
      busy = true
      try {
        if (url === '/api/settings' || url === '/api/test') {
          if (!settings) return write(res, 503, { error: 'not-configured' })
          let data
          const input = await body(req, 8192)
          try {
            data = JSON.parse(input.toString('utf8'))
          } catch {
            throw new InvalidSettings()
          }
          if (!data || typeof data.id !== 'string') throw new InvalidSettings()
          if (url === '/api/test') return write(res, 200, await settings.test(data, signal))
          if (data.revision !== settings.publicState().revision) return write(res, 409, { error: 'stale' })
          return write(res, 200, settings.save(data))
        }
        const image = url === '/api/image'
        const adapter = image ? settings?.get(req.headers['x-provider']) : legacy
        if (!adapter) return write(res, 503, { error: 'not-configured' })
        if (url === '/api/design') {
          const prompt = (await body(req, 2400)).toString('utf8').trim()
          if (!prompt || prompt.length > 480) return write(res, 400, { error: 'prompt' })
          return write(res, 200, await adapter.design(prompt, signal))
        }
        if (image && req.headers['x-revision'] !== settings.publicState().revision)
          return write(res, 409, { error: 'stale' })
        const task = image ? req.headers['x-task'] : 'finish'
        if (!tasks.includes(task)) return write(res, 400, { error: 'task' })
        const bytes = await body(req, 12 * 1024 * 1024)
        const w = task === 'finish' ? 1920 : 1024,
          h = task === 'finish' ? 1080 : 1024
        if (imageType(bytes) !== 'image/png' || bytes.readUInt32BE(16) !== w || bytes.readUInt32BE(20) !== h)
          return write(res, 400, { error: 'image' })
        const result = image ? await adapter.edit(bytes, task, signal) : await adapter.finish(bytes, signal)
        const type = imageType(result)
        if (!type) throw new ProviderError('invalid-result')
        write(res, 200, result, type)
      } catch (e) {
        if (e instanceof ProviderError)
          return write(res, 502, { error: e.message, providerStatus: e.status })
        if (e.name === 'TimeoutError') return write(res, 504, { error: 'provider-timeout' })
        const status = e instanceof InvalidSettings ? 400 : e instanceof RangeError ? 413 : 502
        write(res, status, { error: status === 400 ? 'invalid-settings' : 'processing' })
      } finally {
        busy = false
      }
      return
    }
    const file = url === '/' ? 'index.html' : url.slice(1),
      type = mime[file.split('.').at(-1)]
    if (
      !['GET', 'HEAD'].includes(req.method) ||
      typeof type !== 'string' ||
      !/^([\w-]+\/)*[\w-]+\.\w+$/.test(file)
    )
      return write(res, 404, { error: 'missing' })
    const packed = /^object-packs\/([a-f0-9]{64})\.webp$/.exec(file)
    let target = new URL(file, root)
    let stat
    try {
      if (packed) target = await packs.file(packed[1])
      if (!target) return write(res, 404, { error: 'missing' })
      stat = await fs.promises.stat(target)
    } catch {
      return write(res, 404, { error: 'missing' })
    }
    if (!stat.isFile()) return write(res, 404, { error: 'missing' })
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': packed ? 'private, max-age=31536000, immutable'
        : file.startsWith('assets/') ? 'private, max-age=3600' : 'no-cache'
    })
    if (req.method === 'HEAD') return res.end()
    fs.createReadStream(target)
      .on('error', () => res.destroy())
      .pipe(res)
  }
}
export function start() {
  if (!fs.existsSync(new URL('studio.js', root)) || !fs.existsSync(new URL('index.html', root)) ||
      fs.existsSync(new URL('.local-art', root)) !== localArt) {
    throw Error('Rebuild this catalogue with npm run ' + (localArt ? 'build:local' : 'build'))
  }
  if (fs.existsSync(new URL('../.env', import.meta.url)))
    process.loadEnvFile(new URL('../.env', import.meta.url))
  const port = serverPort(localArt, process.env.PORT)
  const settings = registry()
  const url = 'http://127.0.0.1:' + port
  const app = createServer(handler({ port, settings }))
  app.on('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE' ? 'MyShelf port is already in use. Set PORT in .env.' : error.message
    )
    process.exitCode = 1
  })
  app.listen(port, '127.0.0.1', () => {
    console.log('MyShelf Open  ·  ' + url + '  ·  Ctrl+C to stop')
    if (process.argv.includes('--open')) {
      const page = url
      const [command, ...args] =
        process.platform === 'win32'
          ? ['rundll32', 'url.dll,FileProtocolHandler', page]
          : [process.platform === 'darwin' ? 'open' : 'xdg-open', page]
      spawn(command, args, { stdio: 'ignore' }).on('error', () =>
        console.log('Open ' + page + ' in your browser.')
      )
    }
  })
}
