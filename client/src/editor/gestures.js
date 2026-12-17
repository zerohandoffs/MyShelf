import { activeRoom, camera, pointerAt } from '../depth/camera.js'
import { rowsAt } from '../core/compartments.js'
import { moveBoard } from './boards.js'
import { opening, suspend, dropLength } from './mounts.js'
import { clamp, framing, geometry, lookup } from '../core/model.js'
import { ensureObject, imageFor, bounds } from '../renderer/scene.js'
import { sources } from '../renderer/assets.js'
import { copy, snap, fitObject } from './editor.js'

export function bindGestures({
  s,
  interaction,
  viewportScale,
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
}) {
  const $ = (selector) => document.querySelector(selector)
  const modal = $('#modal'),
    fly = $('#flyout')
  document.addEventListener('pointerdown', (e) => {
    if ((e.button !== 0 && e.button !== 1) || interaction.drag) return
    interaction.ignoreClick = false
    if (!fly.hidden && !fly.contains(e.target) && !e.target.closest('[data-act="project"]')) fly.hidden = true
    const start = { x: e.clientX, y: e.clientY, pointer: e.pointerId }
    if (e.target.closest('.prev-person')) {
      interaction.drag = { ...start, kind: 'guide', orig: s.personX }
      e.preventDefault()
      return
    }
    if (modal.open) return
    const grip = e.target.closest('[data-board]')
    if (grip && e.button === 0 && !interaction.spaceHeld) {
      e.preventDefault()
      grip.focus({ preventScroll: true })
      grip.setPointerCapture?.(e.pointerId)
      interaction.drag = {
        ...start,
        kind: 'board',
        board: grip.dataset.board,
        p: activeRoom(s.doc.room) ? camera(s.doc.room).unproject(toPoint(e)) : toPoint(e),
        before: copy(s.doc)
      }
      select(null)
      return
    }
    const source = e.target.closest('[data-key]')
    if (source) {
      ensureObject(source.dataset.key, s.doc.room).catch(() => {})
      interaction.drag = { ...start, kind: 'new', key: source.dataset.key, source }
      return
    }
    if (!e.target.closest('#stage') || e.target.closest('button,#actions')) return
    if (document.activeElement?.matches('input,button')) document.activeElement.blur()
    e.preventDefault()
    let p = toPoint(e)
    const corner = e.target.dataset.corner
    if (s.tool === 'pan' || interaction.spaceHeld || e.button === 1) {
      interaction.drag = { ...start, kind: 'pan', px: s.panX, py: s.panY }
      $('#stage').classList.add('grabbing')
      return
    }
    const o = corner ? current() : inside(p) ? under(p) : null
    if (!o || o.locked) {
      select(null)
      return
    }
    select(o.id)
    p = pointerAt(s.doc.room, p, o)
    const b = bounds(o, s.doc.room)
    interaction.drag = {
      ...start,
      kind: corner || 'move',
      before: copy(s.doc),
      o,
      orig: { ...o },
      p,
      b,
      dist: Math.max(1, Math.hypot(p.x - b.cx, p.y - b.cy)),
      rad: Math.atan2(p.y - b.cy, p.x - b.cx)
    }
  })
  document.addEventListener('pointermove', (e) => {
    if (!interaction.drag) {
      if (e.target.closest('#scene') && s.tool === 'select' && !interaction.spaceHeld)
        $('#art').style.cursor = under(toPoint(e)) ? 'grab' : 'default'
      return
    }
    if (interaction.drag.pointer !== e.pointerId) return
    const d = interaction.drag,
      dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    let p = toPoint(e)
    if (d.o) p = pointerAt(s.doc.room, p, d.orig)
    if (d.kind === 'guide') {
      s.personX = clamp(d.orig + ((100 * dx) / $('#preview').clientWidth) * (s.mirror ? -1 : 1), 15, 85)
      updateGuide()
      return
    }
    if (d.kind === 'new') {
      if (!d.ghost) {
        d.ghost = document.createElement('img')
        d.ghost.src = imageFor(d.key, s.doc.room)?.src || sources[d.key]
        d.ghost.id = 'ghost'
        document.body.append(d.ghost)
      }
      d.ghost.style.left = e.clientX + 'px'
      d.ghost.style.top = e.clientY + 'px'
      d.ghost.style.height = Math.min(180, (lookup.get(d.key)?.[4] || 190) * viewportScale()) + 'px'
      $('#scene').classList.toggle('hover', inside(p))
      return
    }
    if (d.kind === 'pan') {
      s.panX = d.px + dx
      s.panY = d.py + dy
      position()
      return
    }
    if (d.kind === 'board') {
      s.doc = copy(d.before)
      if (activeRoom(s.doc.room)) p = camera(s.doc.room).unproject(p)
      moveBoard(s.doc, d.before, d.board, p.x - d.p.x, p.y - d.p.y)
      selection()
      draw()
      return
    }
    const { o, orig, b } = d
    if (o.mount === 'hang') Object.assign(o, orig)
    if (d.kind === 'move') {
      o.x = orig.x + p.x - d.p.x
      o.y = orig.y + p.y - d.p.y
      const y = snap(
        o,
        s.doc,
        Math.min(52, 15 / viewportScale() / framing(s.doc.room).zoom),
        s.snap && !e.altKey
      )
      $('#snapline').hidden = y === null || activeRoom(s.doc.room)
      if (y !== null) {
        const v = framing(s.doc.room)
        $('#snapline').style.top = (y - v.y) * viewportScale() * v.zoom + 'px'
      }
    } else if (d.kind === 'rotate') {
      const angle = ((Math.atan2(p.y - b.cy, p.x - b.cx) - d.rad) * 180) / Math.PI + orig.rotate
      o.rotate = e.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle)
      o.rotate = ((o.rotate + 540) % 360) - 180
    } else o.h = clamp((orig.h * Math.hypot(p.x - b.cx, p.y - b.cy)) / d.dist, 24, 1000)
    if (o.mount === 'hang') {
      const rows = rowsAt(geometry(s.doc.room), o.x)
      if (d.kind === 'move') suspend(o, opening(o, rows), undefined, s.doc.room)
      else {
        const row = opening(orig, rows)
        suspend(o, row, dropLength(orig, row, s.doc.room), s.doc.room)
      }
    }
    fitObject(o, s.doc.room)
    draw()
  })
  function finish(e, cancel = false) {
    if (!interaction.drag || (e.pointerId !== undefined && interaction.drag.pointer !== e.pointerId)) return
    const d = interaction.drag
    interaction.drag = null
    d.ghost?.remove()
    $('#scene').classList.remove('hover')
    $('#stage').classList.remove('grabbing')
    $('#snapline').hidden = true
    if (d.moved && d.kind === 'new') {
      interaction.ignoreClick = true
      setTimeout(() => (interaction.ignoreClick = false), 70)
      if (!cancel) {
        const p = toPoint(e)
        if (inside(p)) add(d.key, p, false, e.altKey)
      }
    } else if (d.moved && d.before) {
      if (cancel) s.doc = d.before
      else commit(d.before)
      if (s.panel === 'edit' || d.kind === 'board') panel(true)
      draw()
    }
    selection()
  }
  document.addEventListener('pointerup', (e) => finish(e))
  document.addEventListener('pointercancel', (e) => finish(e, true))
  window.addEventListener('blur', (e) => {
    finish(e, true)
    interaction.spaceHeld = false
    tools()
  })
  document.addEventListener('dblclick', (e) => {
    if (!e.target.closest('#board-guides') && e.target.closest('#scene') && current()) openPanel('edit')
  })
  document.addEventListener(
    'wheel',
    (e) => {
      if (!modal.open && e.target.closest('#stage') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        zoom(s.zoom * (1 - e.deltaY * 0.006))
      }
    },
    { passive: false }
  )
  document.addEventListener('keydown', (e) => {
    if (modal.open || e.target.matches('input,textarea,select')) return
    const mod = e.metaKey || e.ctrlKey,
      key = e.key.toLowerCase(),
      o = current()
    if (interaction.drag && key === 'escape') {
      finish(e, true)
      return
    }
    if (interaction.drag) return
    if (key === 'escape') {
      fly.hidden = true
      select(null)
      return
    }
    if (mod && key === 'z') {
      e.preventDefault()
      history(e.shiftKey)
      return
    }
    if (mod && ['d', 's', 'y'].includes(key)) {
      e.preventDefault()
      action({ d: 'duplicate', s: 'save-copy', y: 'redo' }[key])
      return
    }
    if (mod || e.altKey) return
    const grip = e.target.closest('[data-board]')
    if (grip && !$('#board-guides').hidden) {
      const board = grip.dataset.board
      if (['delete', 'backspace'].includes(key)) {
        e.preventDefault()
        action('remove-board:' + board)
      }
      if (key.startsWith('arrow')) {
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1
        const dx = n * ((key === 'arrowright') - (key === 'arrowleft'))
        const dy = n * ((key === 'arrowdown') - (key === 'arrowup'))
        if (board.startsWith('h') ? dy : dx) mutate((before) => moveBoard(s.doc, before, board, dx, dy))
      }
      return
    }
    if (key === ' ' && !e.target.closest('button')) {
      interaction.spaceHeld = true
      e.preventDefault()
      tools()
      selection()
      return
    }
    if (['delete', 'backspace'].includes(key) && o) {
      e.preventDefault()
      action('remove')
      return
    }
    if (key.startsWith('arrow') && o && !o.locked) {
      e.preventDefault()
      const amount = e.shiftKey ? 10 : 1
      mutate(
        () => {
          o.x += amount * ((key === 'arrowright') - (key === 'arrowleft'))
          o.y += amount * ((key === 'arrowdown') - (key === 'arrowup'))
          if (o.mount === 'hang')
            suspend(o, opening(o, rowsAt(geometry(s.doc.room), o.x)), undefined, s.doc.room)
          fitObject(o, s.doc.room)
        },
        o.mount === 'hang' && s.panel === 'edit'
      )
      return
    }
    const shortcut = {
      g: 'grid',
      s: 'snap',
      v: 'select',
      h: 'pan',
      0: 'fit',
      '+': 'zoomin',
      '=': 'zoomin',
      '-': 'zoomout',
      '?': 'help'
    }[key]
    if (shortcut) action(shortcut)
  })
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' && interaction.spaceHeld) {
      interaction.spaceHeld = false
      tools()
      selection()
    }
  })
}
