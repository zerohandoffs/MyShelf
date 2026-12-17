import { esc, icon } from './ui.js'
import { packRequest } from '../editor/packs.js'
import { bundledCount } from '../core/catalogue.js'
import { presets } from '../core/model.js'
import { arrangements, photoKeys } from '../core/interiors.js'

const bundledRooms = presets.filter(([k]) => photoKeys.includes(k) || Object.hasOwn(arrangements, k)).length
const bundledCustom = presets.length - 1 - bundledRooms
const size = n => n >= 1000000 ? (n / 1000000).toFixed(1) + ' MB' : Math.ceil(n / 1000) + ' KB'
const kinds = {
  rooms: ['room', 'Rooms', 'LayoutTemplate'],
  custom: ['custom layout', 'Custom', 'Shelves'],
  objects: ['object', 'Objects', 'Box']
}
const count = (n, kind, adj = '') => n + ' ' + adj + kinds[kind][0] + (n === 1 ? '' : 's')
const sum = (items, key) => items.reduce((n, item) => n + item[key], 0)
function totals(packs, field, adj = '') {
  return Object.keys(kinds).map(kind => {
    const n = sum(packs.filter(p => p.kind === kind), field)
    return n ? count(n, kind, adj) : ''
  }).filter(Boolean).join(' · ')
}
function transfer(packs) {
  const files = new Map()
  for (const pack of packs) for (const file of pack.files) files.set(file.hash, file.bytes)
  return [...files.values()].reduce((a, b) => a + b, 0)
}
const message = {
  restart: 'Restart MyShelf Open to enable Content Packs.',
  'source-unavailable': 'Could not reach the pack catalogue. Check your connection and try again.',
  'invalid-source': 'The pack catalogue address is invalid. Use an HTTPS address.',
  'invalid-catalogue': 'This catalogue is incompatible or incomplete.',
  'version-conflict': 'A published version has changed. The publisher needs to release a new version.',
  'missing-objects': 'This update would remove existing content. Your installed version is unchanged.',
  'missing-dependency': 'The catalogue references an unavailable object. Your installed packs are unchanged.',
  'invalid-room': 'A room image has the wrong dimensions.',
  'invalid-preview': 'A scene preview has the wrong dimensions.',
  'size-limit': 'Download size limit reached. Try selecting fewer packs.',
  storage: 'Could not access your packs. Check disk space and folder permissions.',
  stale: 'The available downloads changed. Check for updates again.',
  busy: 'Another download is in progress. Try again in a moment.',
  checksum: 'A file failed verification. Your installed packs are unchanged.',
  'invalid-image': 'A pack contains an invalid image.',
  'invalid-pair': 'The SD and HD images do not match.'
}

export function showPacks({ root, popup, signal }, apply, browse) {
  popup('packs', 'Content Packs', '<div id="pack-status" role="status"></div><div id="pack-content"></div>' +
    '<div id="pack-installed"></div>', 'packs-dialog')
  const status = root.querySelector('#pack-status')
  const content = root.querySelector('#pack-content')
  const installed = root.querySelector('#pack-installed')
  function headline(title, subtitle, kind = 'ok') {
    const glyph = { ok: 'Check', pending: 'RotateCw', found: 'Download', error: 'CircleHelp' }[kind]
    status.className = 'pack-status ' + kind
    status.innerHTML = icon(glyph, 21) + '<div><strong>' + esc(title) + '</strong><small>' +
      esc(subtitle) + '</small></div>'
  }
  function display(library) {
    apply(library)
    installed.innerHTML = '<h3>Installed</h3><div class="pack-line bundled-packs">' + icon('Box', 18) +
      '<span>Included with MyShelf<small>' + [count(bundledRooms, 'rooms'), count(bundledCustom, 'custom'),
        count(bundledCount, 'objects')].join(' · ') + '</small></span></div>' +
      library.packs.map(pack => '<button class="pack-line" data-kind="' + pack.kind + '" data-browse="' + pack.id + '">' +
        icon(kinds[pack.kind][2], 18) + '<span>' + esc(pack.name) + ' <small>v' + pack.version + '</small></span><small>' +
        count(pack.count, pack.kind) + '</small>' + icon('ChevronRight', 15) + '</button>').join('')
  }
  installed.addEventListener('click', e => {
    const button = e.target.closest('[data-browse]')
    if (button) browse(button.dataset.browse, button.dataset.kind)
  }, { signal })
  function failure(err) {
    if (signal.aborted) return
    headline('Could not update packs', message[err.message] || 'Try checking again in a moment.', 'error')
    content.innerHTML = '<button class="outline wide" id="pack-retry">Check again</button>'
    content.querySelector('button').onclick = check
  }
  async function check() {
    headline('Checking for updates…', 'Looking for rooms, custom layouts and objects.', 'pending')
    content.innerHTML = ''
    try {
      const library = await packRequest('', signal)
      if (signal.aborted) return
      display(library)
      const { updates, source, revision } = await packRequest('/check', signal)
      if (signal.aborted) return
      if (!updates.length) {
        headline('No updates available', source + ' · Installed content is available offline.')
        return
      }
      const added = totals(updates, 'added', 'new ')
      const updated = totals(updates, 'updated')
      headline(added ? added + ' found' : 'Pack updates available',
        source + (updated ? ' · ' + updated + ' to update' : '') +
          (updates.some(p => p.requires.length) ? ' · Required object packs are selected automatically.' : ''), 'found')
      content.innerHTML = '<div class="pack-list">' + updates.map(pack =>
        '<label class="pack-line"><input type="checkbox" checked value="' + pack.id + '"><span>' +
        esc(pack.name) + '<small>' + [kinds[pack.kind][1], 'v' + pack.version, pack.added && pack.added + ' new',
          pack.updated && pack.updated + ' updated', pack.parallax && '3D parallax'].filter(Boolean).join(' · ') +
        '</small><small class="pack-required" hidden>Required</small></span><small>' + size(pack.bytes) + '</small></label>').join('') +
        '</div><button id="pack-download" class="primary wide"></button>'
      const download = content.querySelector('#pack-download')
      const boxes = content.querySelectorAll('input')
      const selected = () => updates.filter((_, i) => boxes[i].checked)
      const requested = new Set(updates.map(p => p.id))
      function refresh() {
        const required = new Set(updates.filter(p => requested.has(p.id)).flatMap(p => p.requires))
        for (const box of boxes) {
          box.disabled = required.has(box.value)
          box.checked = box.disabled || requested.has(box.value)
          box.parentElement.querySelector('.pack-required').hidden = !box.disabled
        }
        const choices = selected()
        download.disabled = !choices.length
        download.innerHTML = icon('Download', 17) + (!choices.length ? 'Select a pack'
          : (choices.length === updates.length ? 'Download all' : 'Download selected') +
            ' · ' + size(transfer(choices)))
      }
      content.onchange = e => {
        if (e.target.checked) requested.add(e.target.value)
        else requested.delete(e.target.value)
        refresh()
      }
      refresh()
      download.onclick = async () => {
        const choices = selected()
        content.innerHTML = ''
        headline('Downloading packs…', size(transfer(choices)) +
          ' · Close to cancel. Your scenes will stay intact.', 'pending')
        try {
          const result = await packRequest('/install', signal, { ids: choices.map(p => p.id), revision })
          if (signal.aborted) return
          display(result)
          const added = totals(choices, 'added')
          headline(added ? added + ' added' : 'Packs updated', 'Ready to use offline. Your saved scenes are unchanged.')
          const kind = Object.keys(kinds).find(k => choices.some(p => p.kind === k))
          const group = choices.filter(p => p.kind === kind)
          content.innerHTML = '<button id="pack-view" class="primary wide">View ' +
            (kind === 'custom' ? 'custom layouts' : kind) + '</button>'
          content.querySelector('button').onclick = () => browse(group.length === 1 ? group[0].id : '', kind)
        } catch (err) { failure(err) }
      }
    } catch (err) { failure(err) }
  }
  check()
}
