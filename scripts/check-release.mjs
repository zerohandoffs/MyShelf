// Review the exact Git index, even with unsaved or unstaged local changes.
// This check uses only Node and Git. It never prints a matched secret.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { TextDecoder } from 'node:util'
import { hdKeys } from '../client/src/core/hd.js'

const git = (args, input) => execFileSync('git', args, { input, maxBuffer: 64 * 1024 * 1024 })
const entries = git(['ls-files', '--stage', '-z']).toString().split('\0').filter(Boolean).map(line => {
  const [mode, oid, stage, file] = line.split(/[ \t]/, 4)
  if (stage !== '0' || !['100644', '100755'].includes(mode) || !line.endsWith('\t' + file))
    throw Error('Resolve index conflicts, rename unexpected paths and remove links before release.')
  return { file, oid, mode }
})
const art = new Set(['docs/kew.webp'])
for (const key of ['kew/wall', 'kew/walnut', 'oak', 'objects/mountain', 'objects/nordic',
  'rooms/dusk', 'rooms/paper', 'rooms/sunset', 'rooms/window',
  ...Array.from(hdKeys).flatMap(key => ['objects/' + key, 'hd/' + key])])
  art.add('artwork/starter/' + key + '.webp')

const required = new Set(['.gitattributes', '.gitignore', '.prettierignore', '.prettierrc.json',
  '.github/workflows/ci.yml', 'README.md', 'SECURITY.md', 'PRIVACY.md', 'CONTRIBUTING.md',
  'GETTING_STARTED.md', 'LICENSE', 'CONTENT-LICENSE.txt', 'package.json', 'package-lock.json',
  'Start-MyShelf-Open.command', 'Start-MyShelf-Open.cmd', 'client/index.html', 'docs/Apache-2.0.txt',
  'docs/object-packs.md', 'docs/release.md', 'scripts/check-release.mjs', ...art])
const source = /^(?:client\/src\/(?:[a-z-]+\/)*[a-z-]+\.(?:js|css)|(?:tests|scripts|server)\/[a-z-]+(?:\.test)?\.mjs)$/
const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const rules = [
  ['credential', /(?:sk-(?:proj-|svcacct-)?[\w-]{20,}|\bgh[pousr]_[\w]{20,}|github_pat_\w{20,}|AIza[\w-]{30,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bnpm_[A-Za-z0-9]{30,}|\bxox[baprs]-[\w-]{12,}|\beyJ[\w-]{10,}\.[\w-]{8,}\.[\w-]{8,})/],
  ['credential material', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|https?:\/\/[^\s/"'<>]+:[^\s/"'<>]+@|\bBearer [\w.-]{24,}/i],
  ['secret assignment', /\b(?:api[_-]?key|access[_-]?token|secret|password|auth[_-]?token|client[_-]?secret)\b["']?\s*[:=]\s*["']?[a-z\d_+./=-]{32,}/i],
  ['local path', /\/(?:Users|home)\/[^/\s]+\/|[a-z]:[\\/]Users[\\/]|file:\/\/\//i],
  ['language', /[\u00c7\u00e7\u00d6\u00f6\u00dc\u00fc\u011e\u011f\u0130\u0131\u015e\u015f]/],
  ['unexpected binary', /\x00/]
]
const errors = []
const fail = (file, reason) => errors.push(file + ' (' + reason + ')')
const utf8 = new TextDecoder('utf-8', { fatal: true })
function scanImage(file, data) {
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP' ||
      data.readUInt32LE(4) + 8 !== data.length) return fail(file, 'invalid WebP')
  let pos = 12, frames = 0
  for (; pos + 8 <= data.length;) {
    const kind = data.toString('latin1', pos, pos + 4)
    const size = data.readUInt32LE(pos + 4)
    pos += 8
    if (kind === 'VP8 ' || kind === 'VP8L') frames++
    else if (kind === 'ICCP') {
      // The starter uses one standard sRGB profile. Review any new profile.
      const hash = createHash('sha256').update(data.subarray(pos, pos + size)).digest('hex')
      if (hash !== '12afb4d9953adee0607d347daee5b78b18d6b3cab2d572b88970703f5edb37bc')
        fail(file, 'unknown colour profile')
    } else if (!['VP8X', 'ALPH'].includes(kind)) fail(file, 'unexpected metadata or animation')
    pos += size + size % 2
  }
  if (pos !== data.length || frames !== 1) fail(file, 'unexpected image structure')
}
function scanText(file, data) {
  let text
  try { text = utf8.decode(data) } catch { return fail(file, 'invalid UTF-8') }
  for (const [label, rule] of rules) if (rule.test(text)) fail(file, label)
  for (const address of text.match(email) || []) if (address !== 'zerohandoffs@gmail.com')
    fail(file, 'unexpected email')
  if (file === 'package-lock.json') {
    for (const [key, pkg] of Object.entries(JSON.parse(text).packages)) {
      if (!key) continue
      if (!/^https:\/\/registry\.npmjs\.org\/[a-z0-9@_./-]+\.tgz$/i.test(pkg.resolved) ||
          !/^sha512-[a-z0-9+/]{86}==$/i.test(pkg.integrity)) fail(file, 'check package origin or digest')
    }
  }
}

const blobs = git(['cat-file', '--batch'], entries.map(e => e.oid + '\n').join(''))
let pos = 0
for (const { file, mode, oid } of entries) {
  const end = blobs.indexOf(10, pos)
  const [id, type, size] = blobs.toString('ascii', pos, end).split(' ')
  if (oid !== id || type !== 'blob') throw Error('Cannot read staged file.')
  const bytes = blobs.subarray(end + 1, end + 1 + Number(size))
  pos = end + 2 + Number(size)
  if (!required.delete(file) && !source.test(file)) fail(file, 'unexpected path')
  if ((mode === '100755') !== (file === 'Start-MyShelf-Open.command')) fail(file, 'unexpected mode')
  if (art.has(file)) scanImage(file, bytes)
  else scanText(file, bytes)
}
for (const file of required) fail(file, 'missing')
if (errors.length) {
  console.error('Release review failed. Inspect these entries locally.\n' + [...new Set(errors)].join('\n'))
  process.exitCode = 1
} else {
  console.log('Reviewed ' + entries.length + ' staged files, including ' + art.size + ' WebP images.')
}
