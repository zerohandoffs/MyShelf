import { activeRoom, projectBounds, pointerAt, profiles, rigDefaults, placement } from './depth/camera.js'
import { updateBackend } from './ui/perspective.js'
import { rowsAt } from './core/compartments.js'
import { settings } from './ai/settings.js'
import { showBoards } from './ui/boards.js'
import { editPanel, insertBoard, removeBoard } from './editor/boards.js'
import { mountObject, opening, suspend, dropLength } from './editor/mounts.js'
import { bindGestures } from './editor/gestures.js'
import { cutout } from './vision/cutout.js'
import { previewRoom } from './vision/frame.js'
import { parallaxPanel, bindParallax } from './vision/parallax.js'
import { seat, photoRoom } from './core/interiors.js'
import {
  W, H, framing, nearestRow, emptyRoom, geometry, newDesign, presets, clamp, uid, packTemplates, packDefaults
} from './core/model.js'
import { pageSize } from './core/catalogue.js'
import {
  ready,
  objectReady,
  ensureObject,
  ensureDesign,
  prepareOutput,
  snapshot,
  surface,
  bounds,
  render,
  hit
} from './renderer/scene.js'
import { validate, importImage, download, projectSizeLimit } from './editor/storage.js'
import { openScenes, uniqueName, changed, editedLegacy } from './editor/scenes.js'
import { packRequest, registerPacks } from './editor/packs.js'
import { showPacks } from './ui/packs.js'
import { copy, addToScene, adapt, changeStructure, fitObject } from './editor/editor.js'
import {
  esc,
  icon,
  btn,
  toggle,
  range,
  segment,
  heading,
  shell,
  panelHeader,
  sceneTabs,
  searchUI,
  bodyUI,
  actionStrip,
  person
} from './ui/ui.js'
import { sources } from './renderer/assets.js'

const $ = (q) => document.querySelector(q),
  $$ = (q) => [...document.querySelectorAll(q)]
const act = (a) => $('[data-act="' + a + '"]')
const local = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem('ms-open:' + key)) ?? fallback
  } catch {
    return fallback
  }
}
const remember = (key, value) => {
  try {
    localStorage.setItem('ms-open:' + key, JSON.stringify(value))
  } catch {}
}
const s = {
  doc: newDesign('kew', 'Kew · Walnut'),
  sceneTab: 'rooms',
  sceneId: null,
  scenes: [],
  panel: 'objects',
  shelfScope: 'part',
  category: 'all',
  group: '',
  limit: pageSize,
  query: '',
  favs: local('favs', []),
  favOnly: false,
  selected: null,
  prevPanel: 'objects',
  tool: 'select',
  snap: true,
  keep: false,
  grid: false,
  guide: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  collapsed: false,
  personX: 50,
  personSize: 77,
  mirror: false,
  previewGuide: true,
  resolution: 1920,
  extension: 'png',
  blur: 0
}
const past = [],
  future = [],
  thumbs = {}
const interaction = { drag: null, spaceHeld: false, ignoreClick: false }
let sceneRequest = 0,
  slider,
  actionKey = '',
  saved = 'ok',
  library,
  pending,
  writing = Promise.resolve(true),
  saveRevision = 0,
  toastTimer,
  screen,
  scale,
  renderFrame,
  dialogType,
  previewImage
const modal = $('#modal'),
  fly = $('#flyout')
const current = () => s.doc.objects.find((o) => o.id === s.selected)
const small = () => matchMedia('(max-width:760px)').matches
function notify(message) {
  clearTimeout(toastTimer)
  const el = $('#toast')
  el.textContent = message
  el.classList.add('show')
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400)
}
function saveStatus() {
  $('#saved').innerHTML =
    icon(saved === 'ok' ? 'CloudCheck' : saved === 'pending' ? 'RotateCw' : 'FileDown', 16) +
    (saved === 'ok'
      ? 'Saved'
      : saved === 'pending'
        ? 'Saving'
        : 'Save a copy')
  $('#saved').title = saved === 'error' ? 'Download a project copy to keep your changes.'
    : saved === 'pending' ? 'Saving in this browser…'
    : s.sceneId ? 'My Scenes · Saved in this browser' : 'Your first edit creates a copy in My Scenes.'
  act('undo').disabled = !past.length
  act('redo').disabled = !future.length
  $('#title').textContent = s.doc.name
}
function trackSave(write, created = false) {
  const rev = ++saveRevision
  saved = 'pending'
  saveStatus()
  writing = write.then(() => {
    if (rev === saveRevision) {
      saved = 'ok'
      if (created) notify('Saved to My Scenes')
      saveStatus()
    }
    return true
  }, () => {
    if (rev === saveRevision) {
      saved = 'error'
      notify('Auto-save unavailable. Download a project copy.')
      saveStatus()
    }
    return false
  })
  return writing
}
function updateCard(card) {
  s.scenes = [card, ...s.scenes.filter(c => c.id !== card.id)]
  if (s.panel === 'scenes' && s.sceneTab === 'mine') panel(true)
}
function queueEdit() {
  const created = !s.sceneId
  if (created) {
    s.sceneId = uid()
    s.doc.name = uniqueName(s.doc.name, s.scenes)
  }
  pending = { doc: copy(s.doc), id: s.sceneId, created: created || pending?.created }
  saved = 'pending'
  saveRevision++
  saveStatus()
  draw()
}
// Save the same frame the editor displays, without guides or selection handles.
// If the user changes scenes before the next frame, render the outgoing copy.
function flush(canvas) {
  if (!pending) return writing
  const { doc, id, created } = pending
  pending = null
  const card = { id, name: doc.name, updated: Date.now() }
  try {
    const thumb = surface(416, 234)
    thumb.getContext('2d').drawImage(canvas || snapshot(doc, 416), 0, 0, 416, 234)
    card.preview = thumb.toDataURL('image/jpeg', 0.82)
  } catch {
    // A thumbnail failure should never prevent the editable project from saving.
    card.preview = s.scenes.find(c => c.id === id)?.preview || sources['thumb-' + doc.room.arrangement]
  }
  const result = trackSave(library.save(doc, card), created)
  result.then(ok => { if (ok) updateCard(card) })
  return result
}
function rememberUndo(before, id) {
  past.push({ doc: before, id })
  if (past.length > 65) past.shift()
  future.length = 0
}
function commit(before) {
  if (!changed(before, s.doc)) return
  sceneRequest++
  const oldName = s.doc.name
  queueEdit()
  if (before.name === oldName) before.name = s.doc.name
  rememberUndo(before, s.sceneId)
  saveStatus()
}
function setDocument(doc, id) {
  s.doc = doc
  s.sceneId = id
  s.selected = null
  slider = null
  s.tool = 'select'
  tools()
  zoom(1)
  panel()
  draw()
}
function switchScene(doc, id = null) {
  rememberUndo(copy(s.doc), s.sceneId)
  setDocument(doc, id)
  trackSave(library.select(doc, id))
}
function mutate(fn, refresh = true) {
  const before = copy(s.doc)
  fn(before)
  commit(before)
  draw()
  if (refresh) panel(true)
}
function history(redo) {
  const from = redo ? future : past,
    to = redo ? past : future
  if (!from.length) return
  sceneRequest++
  flush()
  to.push({ doc: copy(s.doc), id: s.sceneId })
  const previous = from.pop()
  s.doc = previous.doc
  s.sceneId = previous.id
  if (!current() || current().hidden) {
    s.selected = null
    if (s.panel === 'edit') s.panel = s.prevPanel
  }
  if (s.sceneId) queueEdit()
  else trackSave(library.select(s.doc, null))
  panel(true)
  draw()
}
function draw() {
  if (!renderFrame)
    renderFrame = requestAnimationFrame(() => {
      renderFrame = 0
      render($('#art').getContext('2d'), s.doc, interaction.drag?.kind === 'board' && interaction.drag.moved)
      if (pending) flush($('#art'))
      updateBackend(activeRoom(s.doc.room))
      selection()
    })
}
function panel(keep = false) {
  const side = $('#side'),
    old = keep ? $('#body')?.scrollTop || 0 : 0
  if (s.panel === 'edit' && !current()) s.panel = s.prevPanel
  $('#app').classList.toggle('closed', s.collapsed)
  $$('.navbtn').forEach((el) =>
    el.classList.toggle(
      'active',
      el.dataset.act === 'panel:' + (s.panel === 'edit' ? s.prevPanel : s.panel) && !s.collapsed
    )
  )
  act('panel:layers')?.classList.toggle('on', s.panel === 'layers' && !s.collapsed)
  side.innerHTML =
    panelHeader(s) + (s.panel === 'objects' ? searchUI(s) : s.panel === 'scenes' ? sceneTabs(s) : '') +
    '<div id="body">' + bodyUI(s) + '</div>' +
    (['objects', 'scenes'].includes(s.panel) ? btn('check-packs', 'Box', 'Check for updates', 'pack-dock', 17,
      '<span>Content Packs</span><b>Check for updates</b>') : '')
  $('#body').scrollTop = old
  if (s.panel === 'scenes') {
    for (const el of $$('[data-preset]')) {
      const k = el.dataset.preset
      if (!thumbs[k])
        thumbs[k] = sources['thumb-' + k] || snapshot(newDesign(k), 512).toDataURL('image/jpeg', 0.9)
      el.src = thumbs[k]
    }
  }
  requestAnimationFrame(position)
}
function openPanel(key) {
  if (key === 'edit') {
    if (!current() || current().locked) return
    if (s.panel !== 'edit') s.prevPanel = s.panel
  }
  if (key === 'shelves') {
    s.tool = 'select'
    s.selected = null
    tools()
  }
  s.panel = key
  s.collapsed = false
  panel()
}
function mount() {
  $('#app').innerHTML = shell(s.doc)
  document.documentElement.style.setProperty('--wood', 'url("' + sources.oak + '")')
  panel()
  saveStatus()
  tools()
  position()
  draw()
  screen?.disconnect()
  screen = new ResizeObserver(position)
  screen.observe($('#stage'))
}
function position() {
  const st = $('#stage')
  if (!st) return
  const availW = st.clientWidth,
    availH = st.clientHeight
  if (!availH || !availW) return
  const pad = small() ? 14 : Math.max(22, Math.min(48, availW * 0.042))
  const base = Math.min((availW - pad * 2) / W, (availH - (small() ? 14 : 34)) / H)
  scale = base * s.zoom
  s.panX = clamp(
    s.panX,
    -Math.max(0, (W * scale - availW + 2 * pad) * 0.5),
    Math.max(0, (W * scale - availW + 2 * pad) * 0.5)
  )
  s.panY = clamp(
    s.panY,
    -Math.max(0, (H * scale - availH + 2 * pad) * 0.5),
    Math.max(0, (H * scale - availH + 2 * pad) * 0.5)
  )
  Object.assign($('#scene').style, {
    width: W * scale + 'px',
    height: H * scale + 'px',
    left: availW / 2 + s.panX + 'px',
    top: availH / 2 + s.panY + 'px'
  })
  $('#zoom').textContent = Math.round(s.zoom * 100) + '%'
  act('zoomin').disabled = s.zoom >= 3
  act('zoomout').disabled = s.zoom <= 0.4
  selection()
}
function tools() {
  for (const key of ['select', 'pan', 'snap', 'grid']) {
    const enabled =
      key === 'select'
        ? s.tool === 'select' && !interaction.spaceHeld
        : key === 'pan'
          ? s.tool === 'pan' || interaction.spaceHeld
          : s[key]
    act(key).classList.toggle('on', enabled)
    act(key).setAttribute('aria-pressed', enabled)
  }
  $('#stage').classList.toggle('hand', s.tool === 'pan' || interaction.spaceHeld)
  $('#grid').hidden = !s.grid
  $('#person').hidden = !s.guide
  act('guide').setAttribute('aria-checked', s.guide)
  updateGuide()
}
function updateGuide() {
  for (const el of $$('#person,.prev-person')) {
    el.style.left = s.personX + '%'
    el.style.height = s.personSize + '%'
  }
}
function select(id) {
  const old = s.selected
  s.selected = id
  if (old !== id && (s.panel === 'edit' || s.panel === 'layers')) {
    if (s.panel === 'edit' && (!current() || current().locked)) s.panel = s.prevPanel
    panel(true)
  }
  selection()
}
function selection() {
  const o = current(),
    box = $('#selection'),
    bar = $('#actions')
  if (!box) return
  showBoards(s, interaction)
  box.hidden = !o || o.hidden || s.tool === 'pan' || interaction.spaceHeld
  bar.hidden = box.hidden || !!interaction.drag
  if (box.hidden) return
  const b = projectBounds(o, bounds(o, s.doc.room), s.doc.room),
    v = framing(s.doc.room),
    scl = scale * v.zoom
  if (b.x + b.w < v.x || b.y + b.h < v.y || b.x > v.x + v.w || b.y > v.y + v.h) {
    box.hidden = true
    if (s.panel !== 'layers') {
      bar.hidden = true
      return
    }
  }
  Object.assign(box.style, {
    left: (b.x - v.x) * scl + 'px',
    top: (b.y - v.y) * scl + 'px',
    width: b.w * scl + 'px',
    height: b.h * scl + 'px',
    transform: 'rotate(' + (o.rotate + (b.angle || 0)) + 'deg)'
  })
  box.classList.toggle('locked', o.locked)
  if (bar.hidden) return
  const key = o.id + o.flip + o.locked + (o.mount || '')
  if (actionKey !== key || !bar.children.length) {
    bar.innerHTML = actionStrip(o)
    actionKey = key
  }
  const area = $('#stage').getBoundingClientRect(),
    rect = box.getBoundingClientRect()
  bar.style.left =
    clamp(rect.left + rect.width / 2 - area.left - bar.offsetWidth / 2, 5, area.width - bar.offsetWidth - 5) +
    'px'
  const top = rect.top - area.top - bar.offsetHeight - 13
  bar.style.top =
    clamp(top > 4 ? top : rect.bottom - area.top + 41, 4, area.height - 4 - bar.offsetHeight) + 'px'
}
function toPoint(e) {
  const r = $('#scene').getBoundingClientRect()
  const v = framing(s.doc.room)
  return { x: v.x + ((e.clientX - r.left) / r.width) * v.w, y: v.y + ((e.clientY - r.top) / r.height) * v.h }
}
const inside = (p) => {
  const v = framing(s.doc.room)
  return p && p.x >= v.x && p.x <= v.x + v.w && p.y >= v.y && p.y <= v.y + v.h
}
const under = (p) => {
  const { room, objects } = s.doc
  const targets = objects.filter((o) => !o.hidden && !o.locked).reverse()
  if (activeRoom(room)) {
    const rows = geometry(room).sections
    targets.sort((a, b) => placement(a, room, rows).z - placement(b, room, rows).z)
  }
  for (const strict of [true, false]) {
    const found = targets.find((o) => hit(o, pointerAt(room, p, o), strict, room))
    if (found) return found
  }
}
function add(key, p, dup = false, free = false) {
  if (!objectReady(key, s.doc.room)) {
    const doc = s.doc
    ensureObject(key, doc.room)
      .then(() => {
        if (s.doc === doc) add(key, p, dup, free)
      })
      .catch(() => notify('Object unavailable'))
    return
  }
  const before = copy(s.doc)
  const obj = addToScene(
    s.doc,
    key,
    p ? pointerAt(s.doc.room, p) : p,
    s.snap && !free,
    dup ? current() : null
  )
  commit(before)
  s.tool = 'select'
  tools()
  select(obj.id)
  draw()
  if ((key.startsWith('upload-') || obj.color) && !dup) openPanel('edit')
}
function zoom(level) {
  s.zoom = clamp(Math.round(level * 100) / 100, 0.4, 3)
  if (s.zoom === 1) s.panX = s.panY = 0
  position()
}
function flyout(node, entries) {
  const rect = node.getBoundingClientRect()
  fly.innerHTML = entries
    .map(([key, ico, label]) => (key === 'hr' ? '<hr>' : btn(key, ico, label, '', 17, esc(label))))
    .join('')
  fly.hidden = false
  fly.style.left = clamp(rect.left, 8, innerWidth - fly.offsetWidth - 8) + 'px'
  fly.style.top = Math.min(innerHeight - fly.offsetHeight - 8, rect.bottom + 9) + 'px'
}
let activeDialog
function endDialog() {
  activeDialog?.abort()
  activeDialog = null
}
modal.addEventListener('cancel', endDialog)
modal.addEventListener('close', () => {
  if (!modal.open) endDialog()
})
function session() {
  endDialog()
  activeDialog = new AbortController()
  return { root: modal, popup, doc: s.doc, signal: activeDialog.signal }
}
function popup(type, title, html, cls = '') {
  dialogType = type
  modal.className = cls
  modal.innerHTML =
    '<div class="modal-title"><h2>' +
    title +
    '</h2>' +
    btn('dismiss', 'X', 'Close') +
    '</div>' +
    html
  if (!modal.open) modal.showModal()
}
function talk(type, startCamera = false) {
  const setup = session()
  const exp = 'Export background'
  if (type === 'help') {
    const lines = [
      ['Select / Pan', 'V / H'],
      ['Snap to shelf', 'S'],
      ['Grid', 'G'],
      ['Move / Move faster', '← ↑ ↓ → / Shift'],
      ['Duplicate', '⌘ / Ctrl + D'],
      ['Undo / Redo', '⌘ / Ctrl + Z / ⇧ Z'],
      ['Delete', '⌫ / Del'],
      ['Fit to screen', '0']
    ]
    popup(
      type,
      'Using MyShelf',
      '<p>' +
        'Click an object to place it or drag it to a shelf. Drag a corner to resize. Double-click to adjust colours and frames. Hold Alt while dragging for free placement.' +
        '</p><p>' +
        'Export your background as an image, then choose it in the background settings of your video call app. The person guide is only visible in MyShelf.' +
        '</p>' +
        lines.map(([a, b]) => '<div class="shortcut">' + a + '<kbd>' + b + '</kbd></div>').join('') +
        '<p><a class="link" href="/notices.txt" target="_blank" rel="noopener noreferrer">Licenses and notices ↗</a></p>' +
        '<p>Contact <a class="link" href="mailto:zerohandoffs@gmail.com">zerohandoffs@gmail.com</a></p>'
    )
  } else if (type === 'rename') {
    popup(
      type,
      'Rename project',
      '<form id="rename-form"><input autofocus maxlength="72" id="newname" required value="' +
        esc(s.doc.name) +
        '"><div class="modalfoot"><button type="submit" class="primary">' +
        'Save' +
        '</button></div></form>'
    )
    $('#newname').select()
  } else if (type === 'preview') {
    s.previewGuide = false
    popup(
      type,
      'Background preview',
      '<div id="preview"><div id="mirror"><div class="prev-person" hidden>' +
        person +
        '</div></div></div><div class="prev-tools">' +
        toggle('preview-guide', 'Person guide', s.previewGuide, 'UserRound') +
        range('personSize', 'Size', s.personSize, 45, 96, '%') +
        toggle('mirror', 'Mirror', s.mirror, 'FlipHorizontal2') +
        btn('export', 'Download', exp, 'primary', 17, 'Export') +
        '</div>' +
        parallaxPanel(s.doc.room),
      'preview-dialog'
    )
    $('#mirror').prepend(previewRoom(snapshot(s.doc), $('#art')))
    $('#mirror').classList.toggle('flipped', s.mirror)
    updateGuide()
    bindParallax({
      ...setup,
      startCamera,
      onLight: (settings) => {
        mutate(() => Object.assign(s.doc.room, settings))
        endDialog()
        modal.close()
        notify(
          'Lighting applied. Undo to restore.'
        )
      }
    })
  } else if (type === 'export') {
    previewImage = snapshot(s.doc, 960)
    popup(
      type,
      exp,
      '<div class="sample"></div>' +
        heading('Resolution') +
        segment(
          'res',
          [
            [1920, 'HD · 1920 × 1080'],
            [3840, '4K · 3840 × 2160']
          ],
          s.resolution
        ) +
        heading('File format') +
        segment(
          'ext',
          [
            ['png', 'PNG'],
            ['jpeg', 'JPG']
          ],
          s.extension
        ) +
        range('blur', 'Extra blur', s.blur, 0, 20, ' px') +
        btn('download', 'Download', exp, 'primary wide', 18, 'Download image'),
      'export-dialog'
    )
    $('.sample').append(previewImage)
    updateBlur()
  }
}
function updateBlur() {
  if (!previewImage) return
  previewImage.style.filter = 'blur(' + (s.blur * previewImage.getBoundingClientRect().width) / W + 'px)'
  previewImage.style.transform = 'scale(' + (1 + s.blur * 0.005) + ')'
}
async function exportImage() {
  const { signal } = activeDialog
  const button = act('download')
  const label = button.innerHTML
  button.disabled = true
  button.textContent = 'Preparing image…'
  const { resolution: width, extension, blur } = s
  try {
    const { output: doc, fallback } = await prepareOutput(s.doc)
    if (signal.aborted) return
    const warning = 'Some HD files were unavailable. Their SD versions were used.'
    await new Promise(requestAnimationFrame)
    if (signal.aborted) return
    let img = snapshot(doc, width)
    if (blur) {
      const can = surface(width, img.height),
        ctx = can.getContext('2d')
      const radius = (blur * width) / W,
        extra = radius * 4.8
      ctx.filter = 'blur(' + radius + 'px)'
      ctx.drawImage(img, -extra, -extra * 0.5625, can.width + extra * 2, can.height + extra * 1.125)
      img = can
    }
    const blob = await new Promise(resolve => img.toBlob(resolve, 'image/' + extension, 0.96))
    if (signal.aborted) return
    if (!blob) throw Error('Empty image')
    download(blob, doc.name + '.' + (extension === 'jpeg' ? 'jpg' : 'png'))
    modal.close()
    notify(fallback ? warning : 'Background exported')
  } catch {
    if (!signal.aborted) notify('Could not prepare the image')
  } finally {
    button.innerHTML = label
    button.disabled = false
  }
}
function mirrorRoom(doc) {
  const m = doc.room
  m.mirrored = !m.mirrored
  m.direction = { left: 'right', right: 'left', front: 'front' }[m.direction]
  m.viewX = 100 - m.viewX
  if (m.splitWarmth) m.splitWarmth = -m.splitWarmth
  for (const item of doc.objects) item.x = W - item.x
}
function changeLayout(key, val) {
  mutate((before) => {
    changeStructure(s.doc, key, val)
    adapt(s.doc, before)
  })
}
function order(id, way) {
  const a = s.doc.objects,
    index = a.findIndex((o) => o.id === id),
    dest = clamp(index + way, 0, a.length - 1)
  if (dest !== index) mutate(() => a.splice(dest, 0, a.splice(index, 1)[0]))
}
function sceneDialog(id, remove) {
  const card = s.scenes.find(c => c.id === id)
  if (!card) return
  session()
  if (remove) {
    popup('scene-delete', 'Delete scene?',
      '<p>Delete “' + esc(card.name) + '” from My Scenes? This cannot be undone.</p>' +
      '<div class="modalfoot">' + btn('dismiss', '', 'Cancel', 'outline', 16, 'Cancel') +
      btn('scene-remove:' + id, '', 'Delete scene', 'scene-delete', 16, 'Delete scene') + '</div>')
  } else {
    popup('scene-rename', 'Rename scene',
      '<form id="rename-form" data-scene="' + id + '"><input autofocus required aria-label="Scene name" ' +
      'maxlength="72" id="newname" value="' + esc(card.name) + '">' +
      '<div class="modalfoot"><button type="submit" class="primary">Save</button></div></form>')
    $('#newname').select()
  }
}
async function manageScene(id, operation, name) {
  try {
    if (!await flush()) return
    const card = s.scenes.find(c => c.id === id)
    if (!card) return
    const active = s.sceneId === id
    if (operation === 'delete') {
      let replacement
      if (active) {
        const key = s.doc.room.arrangement || s.doc.room.photo || 'empty'
        const preset = presets.find(([k]) => k === key) ||
          (packTemplates.has(key) ? [key, packTemplates.get(key).name] : ['empty', 'Empty shelves'])
        replacement = newDesign(preset[0], preset[1])
        replacement.uploads = s.doc.uploads.slice()
        await ensureDesign(replacement)
      }
      await library.remove(id, replacement)
      s.scenes = s.scenes.filter(c => c.id !== id)
      for (const stack of [past, future]) {
        for (let i = stack.length - 1; i >= 0; i--) if (stack[i].id === id) stack.splice(i, 1)
      }
      if (active) setDocument(replacement, null)
      else panel(true)
      saveStatus()
      notify('Scene deleted')
    } else if (operation === 'rename' && active) {
      mutate(() => { s.doc.name = name })
    } else {
      const doc = await library.get(id)
      const duplicate = operation === 'duplicate'
      doc.name = duplicate ? uniqueName(doc.name, s.scenes) : name
      const next = { ...card, name: doc.name, id: duplicate ? uid() : id, updated: Date.now() }
      await library.save(doc, next, false)
      if (!duplicate) {
        for (const state of [...past, ...future]) if (state.id === id) state.doc.name = name
      }
      updateCard(next)
      if (duplicate) notify('Scene duplicated')
    }
    if (modal.open) modal.close()
  } catch {
    notify('Could not update My Scenes. Check your browser storage.')
  }
}
function roomDefaults(room) {
  const template = packTemplates.get(room.arrangement)
  if (template) return { ...emptyRoom(), ...packDefaults(template) }
  return { ...emptyRoom(), ...(room.photo ? photoRoom(room.photo) : {}),
    ...(activeRoom(room) ? { direction: 'right', ...rigDefaults } : {}) }
}
function resetRig(room) {
  const defaults = roomDefaults(room)
  for (const key of Object.keys(rigDefaults)) room[key] = defaults[key]
}
async function action(command, node) {
  const [a, k, amount] = command.split(':'),
    o = current(),
    doc = s.doc,
    m = doc.room
  const item = doc.objects.find((a) => a.id === k)
  switch (a) {
    case 'rig':
      if (activeRoom(m)) mutate(() => k === 'reset' ? resetRig(m) : Object.assign(m, profiles[k]))
      break
    case 'project':
      return flyout(node, [
        ['rename', 'Pencil', 'Rename'],
        ['template:empty', 'FilePlus2', 'New project'],
        ['hr'],
        ['save-copy', 'FileDown', 'Save project file'],
        ['import', 'FolderOpen', 'Open project file']
      ])
    case 'settings':
      settings(session())
      break
    case 'check-packs':
      showPacks(session(), library => {
        applyPacks(library)
        panel(true)
      }, (id, kind) => {
        endDialog()
        modal.close()
        if (kind === 'rooms' || kind === 'custom') {
          s.sceneTab = kind
          openPanel('scenes')
          const first = $$('[data-preset]').find(el => {
            const template = packTemplates.get(el.dataset.preset)
            return template && (!id || template.pack === id)
          })
          first?.closest('button')?.focus()
          return
        }
        s.group = id ? 'pack-' + id : 'packs'
        s.category = 'all'
        s.query = ''
        s.favOnly = false
        s.limit = pageSize
        openPanel('objects')
      })
      break
    case 'match-camera':
      talk('preview', true)
      break
    case 'help':
    case 'preview':
    case 'export':
    case 'rename':
      talk(a)
      break
    case 'download':
      await exportImage()
      break
    case 'trim':
    case 'enhance': {
      const source = doc.uploads.find(u => u.key === (k || o?.key))
      const target = o && o.key === source?.key && !o.locked ? o : null
      if (source && (k || target)) editUpload(source, target, a === 'enhance')
      break
    }
    case 'dismiss':
      endDialog()
      modal.close()
      break
    case 'preview-guide':
      s.previewGuide = !s.previewGuide
      node.setAttribute('aria-checked', s.previewGuide)
      $('.prev-person').hidden = !s.previewGuide
      break
    case 'mirror':
      s.mirror = !s.mirror
      node.setAttribute('aria-checked', s.mirror)
      $('#mirror').classList.toggle('flipped', s.mirror)
      break
    case 'res':
    case 'ext':
      if (a === 'res') s.resolution = +k
      else s.extension = k
      for (const el of node.parentElement.children) el.classList.toggle('chosen', el === node)
      break
    case 'undo':
    case 'redo':
      history(a === 'redo')
      break
    case 'save-copy': {
      const project = new Blob([JSON.stringify({ ...doc, schemaVersion: 5 })], { type: 'application/json' })
      download(project, doc.name + '.myshelf')
      if (project.size > projectSizeLimit)
        notify('Backup downloaded. Remove unused uploads to fit the 128 MiB import limit.')
      else if (doc.uploads.length) notify('This project includes all uploaded pictures. Share an exported image instead.')
      if (saved === 'error') writing = Promise.resolve(true)
      break
    }
    case 'import':
      $('#projectfile').click()
      break
    case 'panel':
      openPanel(k)
      break
    case 'collapse':
      s.collapsed = true
      panel()
      break
    case 'edit':
      openPanel('edit')
      break
    case 'back':
      openPanel(s.prevPanel)
      break
    case 'more-objects':
      s.limit += pageSize
      panel(true)
      break

    case 'fav':
      s.favs = s.favs.includes(k) ? s.favs.filter((f) => f !== k) : [...s.favs, k]
      remember('favs', s.favs)
      panel(true)
      break
    case 'favorites':
      s.favOnly = !s.favOnly
      s.limit = pageSize
      panel()
      break
    case 'reset-filter':
      s.favOnly = false
      s.query = ''
      s.category = 'all'
      s.group = ''
      s.limit = pageSize
      panel()
      break
    case 'add':
      add(k)
      break
    case 'upload':
      $('#files').click()
      break
    case 'set-print':
      if (o && !o.locked) {
        if (!k) $('#inset').click()
        else
          mutate(() => {
            o.inset = k
            o.printX = 50
            o.printY = 50
          })
      }
      break
    case 'reset-print':
      if (o)
        mutate(() => {
          delete o.inset
          delete o.printX
          delete o.printY
        })
      break
    case 'forget':
      mutate(() => {
        for (const obj of doc.objects) if (obj.inset === k) delete obj.inset
        doc.uploads = doc.uploads.filter((u) => u.key !== k)
        doc.objects = doc.objects.filter((o) => o.key !== k)
        if (o?.key === k) s.selected = null
      })
      break
    case 'keep':
      s.keep = !s.keep
      node.setAttribute('aria-checked', s.keep)
      break
    case 'scene-tab':
      s.sceneTab = k
      panel()
      $('#tab-' + k).focus({ preventScroll: true })
      break
    case 'scene-menu':
      return flyout(node, [
        ['scene-rename:' + k, 'Pencil', 'Rename'],
        ['scene-duplicate:' + k, 'Copy', 'Duplicate'],
        ['hr'],
        ['scene-delete:' + k, 'Trash2', 'Delete']
      ])
    case 'scene-rename':
    case 'scene-delete':
      sceneDialog(k, a === 'scene-delete')
      break
    case 'scene-duplicate':
      await manageScene(k, 'duplicate')
      break
    case 'scene-remove':
      node.disabled = true
      await manageScene(k, 'delete')
      node.disabled = false
      break
    case 'scene-open': {
      if (k === s.sceneId) break
      const ticket = ++sceneRequest
      try {
        if (!await flush()) return notify('Save a project file before switching scenes.')
        const design = await validate(await library.get(k))
        if (ticket === sceneRequest && doc === s.doc) switchScene(design, k)
      } catch (err) {
        notify(openError(err, 'Could not open this scene.'))
      }
      break
    }
    case 'template': {
      const entry = presets.find((p) => p[0] === k)
      if (!entry) break
      let design
      try { design = newDesign(k, entry[1]) }
      catch (err) { return notify(openError(err, 'Scene unavailable')) }
      const ticket = ++sceneRequest
      const keep = s.keep && k !== 'empty'
      design.uploads = doc.uploads.slice()
      if (keep) design.objects = doc.objects.map(o => ({ ...o }))
      try {
        if (!await flush()) return notify('Save a project file before switching scenes.')
        await ensureDesign(design)
      } catch {
        notify('Scene unavailable')
        return
      }
      if (ticket !== sceneRequest || doc !== s.doc) return
      if (keep) adapt(design, doc)
      switchScene(design)
      if (activeRoom(design.room)) openPanel('camera')
      if (k === 'empty') openPanel('objects')
      break
    }
    case 'select':
    case 'pan':
      s.tool = a
      tools()
      selection()
      break
    case 'grid':
    case 'snap':
    case 'guide':
      s[a] = !s[a]
      tools()
      break
    case 'fit':
      zoom(1)
      break
    case 'zoomin':
      zoom(s.zoom + 0.15)
      break
    case 'zoomout':
      zoom(s.zoom - 0.15)
      break
    case 'type':
      changeLayout('type', k)
      break
    case 'base':
      changeLayout('base', !m.base)
      break
    case 'align-columns':
      mutate((before) => {
        m.cols = m.divisions[0] || m.cols
        m.divisions = []
        m.splits = Array.from({ length: m.rows }, () => before.room.splits[0]?.slice())
        s.shelfScope = 'part'
        adapt(doc, before)
      })
      break
    case 'scope':
      s.shelfScope = k
      s.tool = 'select'
      tools()
      panel(true)
      selection()
      break
    case 'restore-panel':
      mutate((before) => editPanel(doc, before, k + ':' + amount, 'restore'))
      break
    case 'insert-board':
      mutate((before) => insertBoard(doc, before, +k))
      break
    case 'step':
      if (k === 'rows' && +amount === 1 && !m.photo) {
        mutate((before) => insertBoard(doc, before))
        break
      }
      changeLayout(
        k,
        (k.startsWith('row') && k !== 'rows' ? m.divisions[+k.slice(3)] || m.cols : m[k]) + +amount
      )
      break
    case 'finish':
    case 'wall':
      mutate(() => (m[a] = k))
      break
    case 'direction':
      mutate(() => {
        m.autoLight = k === 'auto'
        if (!m.autoLight) m.direction = k
        else {
          const base = roomDefaults(m).direction
          m.direction = m.mirrored ? { left: 'right', right: 'left', front: 'front' }[base] : base
        }
      })
      break
    case 'backing':
      mutate(() => (m.woodBack = k === 'wood'))
      break
    case 'reset-light':
      mutate(() => {
        const defaults = roomDefaults(m)
        for (const prop of [
          'light',
          'warmth',
          'falloff',
          'direction',
          'autoLight',
          'cameraLight',
          'tintShift',
          'splitWarmth',
          'grounding',
          'led',
          'shadow',
          'match',
          'specular',
          'wear',
          'contact'
        ])
          m[prop] = defaults[prop]
        if (m.photo && m.mirrored) m.direction = { left: 'right', right: 'left', front: 'front' }[m.direction]
      })
      break
    case 'mirror-room':
      if (m.photo) mutate(() => mirrorRoom(doc))
      break
    case 'reset-camera':
      mutate(() => {
        const defaults = roomDefaults(m)
        if (m.photo && m.mirrored) mirrorRoom(doc)
        if (activeRoom(m)) resetRig(m)
        Object.assign(m, {
          focus: defaults.focus,
          grain: defaults.grain,
          cameraOptics: false,
          aperture: defaults.aperture ?? 32,
          distortion: defaults.distortion ?? 14,
          viewX: 50,
          viewY: 50,
          crop: 100
        })
      })
      break
    case 'lens':
      mutate(() => {
        const [focus, grain] = { sharp: [0, 0], natural: [14, 19], soft: [51, 24] }[k]
        Object.assign(m, { focus, grain, cameraOptics: false })
      })
      break
    case 'clear-items':
      if (doc.objects.length)
        mutate(() => {
          s.selected = null
          doc.objects = []
        })
      break
    case 'mount':
      if (o && !o.locked && k !== (o.mount || 'shelf')) mutate(() => mountObject(o, m, k))
      break
    case 'remove-board':
      mutate((before) => removeBoard(doc, before, command.slice('remove-board:'.length)))
      break
    case 'reset-heights':
      mutate((before) => {
        m.heights = []
        m.splits = []
        delete m.parts
        if (m.photo) {
          delete m.boards
          m.rows = photoRoom(m.photo).rows
        }
        adapt(doc, before)
      })
      break
    case 'free-layout':
      mutate((before) => {
        Object.assign(m, {
          photo: null,
          splits: [],
          arrangement: null,
          mirrored: false,
          heights: [],
          divisions: [],
          woodBack: before.room.photo === 'window'
        })
        delete m.boards
        delete m.parts
        adapt(doc, before)
      })
      break
    case 'layer':
      s.tool = 'select'
      tools()
      select(k)
      break
    case 'lock':
    case 'hide':
      if (item)
        mutate(() => {
          const prop = a === 'lock' ? 'locked' : 'hidden'
          item[prop] = !item[prop]
          if (item.hidden && item === o) s.selected = null
        })
      break
    case 'moveup':
    case 'movedown':
      order(k, a === 'moveup' ? 1 : -1)
      break
    default: {
      if (!o || o.locked) return
      if (a === 'duplicate') add(o.key, null, true)
      if (a === 'remove')
        mutate(() => {
          doc.objects.splice(doc.objects.indexOf(o), 1)
          s.selected = null
        })
      if (a === 'flip' || a === 'glow') mutate(() => (o[a] = !o[a]))
      if (a === 'frame')
        mutate(() => {
          const row = opening(o, rowsAt(geometry(m), o.x))
          o.frame = k
          if (o.mount === 'hang') suspend(o, row, undefined, m)
          fitObject(o, m)
        })
      if (a === 'forward' || a === 'backward') order(o.id, a === 'forward' ? 10000 : -10000)
    }
  }
}
async function upload(files, p) {
  const added = []
  for (const file of Array.from(files)) {
    try {
      added.push(await importImage(file))
    } catch {
      notify('Use a JPG, PNG, WebP or AVIF image.')
    }
  }
  if (!added.length) return
  mutate(() => {
    s.doc.uploads.push(...added)
    const o = addToScene(s.doc, added[0].key, p, s.snap)
    s.selected = o.id
    s.tool = 'select'
    tools()
  })
  s.prevPanel = 'uploads'
  s.panel = added.length === 1 ? 'edit' : 'uploads'
  s.collapsed = false
  panel()
}
function editUpload(upload, replace, enhance) {
  cutout({
    ...session(),
    upload,
    enhance,
    apply: (u) => {
      mutate(() => {
        s.doc.uploads.push(u)
        if (replace) {
          replace.key = u.key
          replace.frame = 'none'
          if (replace.mount === 'hang')
            suspend(replace, opening(replace, rowsAt(geometry(s.doc.room), replace.x)), undefined, s.doc.room)
          fitObject(replace, s.doc.room)
        } else {
          const obj = addToScene(s.doc, u.key, null, s.snap)
          s.selected = obj.id
        }
        s.prevPanel = 'uploads'
        s.panel = 'edit'
        s.collapsed = false
        s.tool = 'select'
        tools()
      })
      endDialog()
      modal.close()
    }
  })
}
function startEvents() {
  document.addEventListener('keydown', e => {
    if (!e.target.matches('.scene-tabs [role="tab"]')) return
    const tabs = $$('.scene-tabs [role="tab"]')
    const i = tabs.indexOf(e.target)
    const index = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1 }[e.key]
    if (index === undefined) return
    e.preventDefault()
    e.stopImmediatePropagation()
    tabs[index].click()
  })
  document.addEventListener('click', (e) => {
    if (interaction.ignoreClick) {
      interaction.ignoreClick = false
      return
    }
    const el = e.target.closest('[data-act]')
    if (!fly.hidden) fly.hidden = true
    if (el && !el.disabled) action(el.dataset.act, el)
    if (e.target === modal) {
      const r = modal.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        modal.close()
    }
  })
  document.addEventListener('submit', (e) => {
    e.preventDefault()
    if (e.target.id === 'rename-form') {
      const n = $('#newname').value.trim()
      if (!n) return
      if (e.target.dataset.scene) return manageScene(e.target.dataset.scene, 'rename', n)
      mutate(() => (s.doc.name = n), false)
      modal.close()
    }
  })
  document.addEventListener('input', (e) => {
    const target = e.target
    if (target.id === 'query') {
      s.query = target.value
      s.limit = pageSize
      $('#body').innerHTML = bodyUI(s)
      $('#body').scrollTop = 0
      return
    }
    const k = target.dataset.prop
    if (!k) return
    const isColor = target.type === 'color'
    if (k === 'text' || k === 'author') {
      if (!slider) slider = copy(s.doc)
      current()[k] = target.value
      draw()
      return
    }
    const value = isColor ? target.value : +target.value
    if (!isColor) {
      target.style.setProperty(
        '--fill',
        (100 * (value - target.min)) / Math.max(1, target.max - target.min) + '%'
      )
      target.parentElement.querySelector('output').textContent = value + target.dataset.suffix
    } else target.nextElementSibling.textContent = value.toUpperCase()
    if (k === 'personSize') {
      s.personSize = value
      updateGuide()
      return
    }
    if (k === 'blur') {
      s.blur = value
      updateBlur()
      return
    }
    if (!slider) slider = copy(s.doc)
    if (
      ['drop', 'h', 'rotate', 'hue', 'brightness', 'color', 'stretch', 'recess', 'printX', 'printY'].includes(
        k
      )
    ) {
      const o = current()
      if (!o) return
      const original = slider.objects.find((item) => item.id === o.id)
      const support = o.mount === 'hang' ? opening(original, rowsAt(geometry(s.doc.room), original.x)) : null
      if (k === 'recess' && !o.mount) {
        const row = nearestRow(rowsAt(geometry(s.doc.room), o.x), o.y)
        const y = seat(row, o.x, o.recess)
        if (Math.abs(o.y - y) < 9) o.y = seat(row, o.x, value)
      }
      if (k !== 'drop') o[k] = value
      if (support) {
        if (k !== 'h') o.h = original.h
        suspend(o, support, k === 'drop' ? value : dropLength(original, support, s.doc.room), s.doc.room)
      }
      fitObject(o, s.doc.room)
    } else if (k.startsWith('part-')) {
      editPanel(s.doc, slider, k.slice(5), value)
    } else if (k === 'thickness' || k === 'depth' || k.startsWith('height')) {
      changeStructure(s.doc, k, value)
      adapt(s.doc, slider)
    } else {
      s.doc.room[k] = value
      if (k === 'custom') s.doc.room.finish = 'custom'
    }
    draw()
  })
  document.addEventListener('change', async (e) => {
    if (e.target.id === 'material' && current() && !current().locked) {
      mutate(() => (current().material = e.target.value))
      return
    }
    if (e.target.id === 'category' || e.target.id === 'collection') {
      if (e.target.id === 'category') {
        s.category = e.target.value
        s.group = ''
      } else s.group = e.target.value
      s.limit = pageSize
      panel()
      return
    }
    if (e.target.dataset.prop && slider) {
      commit(slider)
      slider = null
      if (
        (current()?.mount === 'hang' && ['h', 'stretch', 'rotate', 'drop'].includes(e.target.dataset.prop)) ||
        e.target.type === 'color' ||
        ['focus', 'grain', 'crop'].includes(e.target.dataset.prop) ||
        Object.hasOwn(rigDefaults, e.target.dataset.prop) ||
        e.target.dataset.prop.startsWith('part-') ||
        e.target.dataset.prop.startsWith('height')
      )
        panel(true)
    }
    if (e.target.id === 'inset' && e.target.files[0]) {
      const id = current()?.id,
        src = e.target.files[0]
      e.target.value = ''
      try {
        const u = await importImage(src),
          o = s.doc.objects.find((o) => o.id === id)
        if (o && !o.locked)
          mutate(() => {
            s.doc.uploads.push(u)
            o.inset = u.key
            o.printX = 50
            o.printY = 50
          })
      } catch {
        notify('Use a JPG, PNG, WebP or AVIF image.')
      }
    }
    if (e.target.id === 'files') {
      const files = Array.from(e.target.files)
      e.target.value = ''
      await upload(files)
    }
    if (e.target.id === 'projectfile' && e.target.files[0]) {
      try {
        const ticket = ++sceneRequest
        if (e.target.files[0].size > projectSizeLimit) throw Error('project-size')
        const project = await validate(JSON.parse(await e.target.files[0].text()))
        if (!await flush()) return notify('Save a project file before opening another project.')
        if (ticket !== sceneRequest) return
        s.panel = 'objects'
        switchScene(project)
      } catch (err) {
        notify(err.message === 'project-size' ? 'Project files must be 128 MiB or smaller.'
          : openError(err, 'Choose a valid MyShelf project.'))
      }
      e.target.value = ''
    }
  })
  document.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    if (!modal.open) $('#app').classList.add('dropping')
  })
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $('#app').classList.remove('dropping')
  })
  document.addEventListener('drop', (e) => {
    e.preventDefault()
    $('#app').classList.remove('dropping')
    if (modal.open || !e.dataTransfer?.files.length) return
    const p = toPoint(e)
    upload(e.dataTransfer.files, inside(p) ? p : null)
  })
  document.addEventListener('paste', (e) => {
    if (!modal.open && e.clipboardData?.files.length) upload(e.clipboardData.files)
  })
  bindGestures({
    s,
    interaction,
    viewportScale: () => scale,
    current,
    toPoint,
    inside,
    under,
    select,
    selection,
    position,
    tools,
    updateGuide,
    history,
    action,
    add,
    commit,
    mutate,
    draw,
    panel,
    openPanel,
    zoom
  })
  window.addEventListener('resize', () => {
    fly.hidden = true
    position()
  })
  window.addEventListener('pagehide', () => flush())
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
}
function openError(err, fallback) {
  return err.message === 'missing-pack'
    ? 'Missing content pack. Check for updates in Scenes, then reopen your scene.' : fallback
}
function applyPacks(library) {
  if (!Array.isArray(library?.objects) || !Array.isArray(library.packs)) return
  const favs = registerPacks(library, s.favs)
  if (favs.some((key, i) => key !== s.favs[i]) || favs.length !== s.favs.length) {
    s.favs = favs
    remember('favs', favs)
  }
}
async function boot() {
  // Read the local registry before validating saved scenes. No remote check at startup.
  const [storage] = await Promise.all([openScenes(), ready(), packRequest().then(applyPacks).catch(() => {})])
  library = storage
  const [cards, current] = await Promise.all([library.cards().catch(() => []), library.current().catch(() => null)])
  s.scenes = cards.filter(card => /^[a-z0-9]+$/.test(card?.id) && typeof card.name === 'string')
    .sort((a, b) => b.updated - a.updated)
  let migrate = false
  if (current?.doc) {
    try {
      s.doc = await validate(current.doc)
      s.sceneId = current.id
      if (current.id) s.sceneTab = 'mine'
      migrate = current.legacy && editedLegacy(current.doc)
    } catch (err) {
      notify(openError(err, 'Could not open the last project.'))
    }
  }
  await ensureDesign(s.doc)
  mount()
  startEvents()
  if (migrate) queueEdit()
}
boot().catch((e) => {
  console.error(e)
  $('#app').textContent = 'Unable to start MyShelf. Please reload.'
})
