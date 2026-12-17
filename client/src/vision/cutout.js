import { overlay } from '../ai/settings.js'
import { prepareObject } from './object-ai.js'
import { matteStage, bindMatteView } from './matte-view.js'
import { edgeMatte, clearPatch, cropBounds } from './matte.js'
import { segmenter, copyMask } from './segment.js'
import { surface, loadImage, images } from '../renderer/scene.js'
import { uid } from '../core/model.js'
import { workspace, tool } from '../ui/dialogs.js'

export function cutout({ root, popup, signal, upload, apply, result, preserveMask, close, enhance }) {
  const review = (dialog, image, id) =>
    cutout({ ...dialog, upload, apply, result: image, preserveMask: id === 'local' })
  // Direct enhancement keeps the original background until the user chooses a cutout.
  if (enhance) {
    const source = images.get(upload.key)
    const canvas = surface(source.width, source.height)
    canvas.getContext('2d').drawImage(source, 0, 0)
    return prepareObject({ root, popup, signal }, canvas, review)
  }
  const control = (id) => (result ? 'review-' + id : id)
  const $ = (q) => root.querySelector(q.startsWith('#') ? '#' + control(q.slice(1)) : q)
  popup(
    'cutout',
    result ? 'Review the object' : 'Cut out an object',
    workspace(
      matteStage() + '<div role="status" class="status"></div>',
      '<div class="brush-group mask-modes">' +
        [
          ['pick', 'Select object'],
          ['gap', 'Clear gap'],
          ['erase', 'Erase'],
          ['restore', 'Fill']
        ]
          .map(([id, en]) => '<button type="button" data-brush="' + id + '">' + en + '</button>')
          .join('') +
        '</div>' +
        '<small class="mask-hint"></small>' +
        '<label class="studio-label" data-mask-option="gap">' +
        'Colour tolerance' +
        '<output class="gap-value">32</output><input id="' +
        control('gap-tolerance') +
        '" type="range" min="0" max="110" value="32"></label>' +
        '<label class="studio-label" data-mask-option="brush">' +
        'Brush size' +
        '<output class="brush-value"></output>' +
        '<input id="' +
        control('brush-size') +
        '" type="range" min="1" max="180" value="20"></label>' +
        '<label class="studio-label" data-mask-option="pick">' +
        'Edge colour tolerance' +
        '<input id="' +
        control('tolerance') +
        '" type="range" min="2" max="110" value="32"></label>' +
        tool(control('edge-remove'), 'Remove plain backdrop', 'Scissors', 'outline') +
        '<div class="brush-group">' +
        tool(control('mask-undo'), 'Undo', 'Undo2', 'link') +
        tool(control('mask-original'), 'Original', 'RotateCcw', 'link') +
        '</div>' +
        (result
          ? tool(control('back-to-ai'), 'Back to reference', 'ArrowLeft', 'outline')
          : tool(
              'object-ai',
              'Enhance with AI',
              'Sparkles',
              'outline'
            )) +
        tool(control('place-cut'), 'Place on shelf', 'Check')
    ),
    'studio-dialog'
  )
  const img = result || images.get(upload.key),
    ratio = Math.min(1, 1280 / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * ratio)),
    h = Math.max(1, Math.round(img.height * ratio))
  const canvas = surface(w, h),
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, w, h)
  const source = ctx.getImageData(0, 0, w, h),
    pixels = ctx.createImageData(w, h)
  const original = Uint8ClampedArray.from({ length: w * h }, (_, i) => source.data[4 * i + 3])
  const history = []
  const note = $('.status'),
    place = $('#place-cut')
  let alpha = original.slice(),
    mode = 'pick',
    busy = false,
    previous = null,
    adjustment = null,
    model
  const size = $('#brush-size'),
    tolerance = $('#gap-tolerance')
  size.value = Math.max(1, Math.round(Math.max(w, h) * 0.02))
  size.oninput = () => {
    $('.brush-value').textContent = size.value + ' px'
  }
  size.oninput()
  const brushDiameter = () => (mode === 'erase' || mode === 'restore' ? Number(size.value) : 0)
  const stopPan = bindMatteView(root, canvas, brushDiameter, signal)
  const record = (edit = null) => {
    adjustment = edit
    history.push(alpha.slice())
    if (history.length > 12) history.shift()
  }
  function paint() {
    pixels.data.set(source.data)
    for (let i = 0; i < alpha.length; i++) pixels.data[4 * i + 3] = Math.min(alpha[i], original[i])
    ctx.putImageData(pixels, 0, 0)
    $('#mask-undo').disabled = !history.length
    place.disabled = !cropBounds(alpha, w, h)
    if (!result) $('#object-ai').disabled = place.disabled
  }
  // Re-evaluate a slider from the mask before the click. Lowering tolerance
  // restores over-selected pixels without bringing back earlier removals.
  function refine() {
    const base = history.at(-1)
    const gap = adjustment.kind === 'gap'
    if (gap) {
      alpha = clearPatch(source.data, base, w, h, adjustment.x, adjustment.y, +tolerance.value)
    } else {
      const outer = edgeMatte(source.data, w, h, +$('#tolerance').value)
      alpha = outer.map((a, i) => Math.min(a, base[i]))
    }
    if (!cropBounds(alpha, w, h)) {
      alpha = base.slice()
      note.textContent = 'This would remove the entire object. Lower the tolerance.'
    } else if (gap) {
      note.textContent = 'Adjust tolerance to refine this gap, or click another area.'
    } else {
      note.textContent = 'Use Clear gap to remove background inside the object.'
    }
    paint()
  }
  function edge() {
    if (adjustment?.kind !== 'edge') record({ kind: 'edge' })
    refine()
  }
  $('#edge-remove').onclick = edge
  $('#tolerance').onchange = edge
  tolerance.oninput = () => {
    $('.gap-value').textContent = tolerance.value
    if (adjustment?.kind === 'gap') refine()
  }
  const hints = {
    pick: 'Click the object to select it locally. The model may download from Google.',
    gap: 'Click the background inside a gap. Only touching pixels of similar colour are cleared.',
    erase: 'Brush away leftover pixels. Zoom in for a precise edge.',
    restore: 'Brush over erased areas to fill them with the original image.'
  }
  function brush(id) {
    mode = id
    stopPan()
    $('.mask-hint').textContent = hints[id]
    const option = brushDiameter() ? 'brush' : id
    for (const el of root.querySelectorAll('[data-mask-option]')) el.hidden = el.dataset.maskOption !== option
    $('#edge-remove').hidden = id !== 'pick'
    for (const b of root.querySelectorAll('[data-brush]'))
      b.setAttribute('aria-pressed', b.dataset.brush === id)
  }
  for (const b of root.querySelectorAll('[data-brush]')) b.onclick = () => brush(b.dataset.brush)
  const transparent = original.some((a) => a < 64)
  $('#mask-undo').onclick = () => {
    if (history.length) {
      adjustment = null
      alpha = history.pop()
      note.textContent = 'Last change undone.'
      paint()
    }
  }
  root.addEventListener(
    'keydown',
    (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        $('#mask-undo').click()
      }
    },
    { signal }
  )
  $('#mask-original').onclick = () => {
    record()
    alpha = original.slice()
    note.textContent = 'Original image restored.'
    paint()
  }
  function point(e) {
    const rect = canvas.getBoundingClientRect()
    return [((e.clientX - rect.left) * w) / rect.width, ((e.clientY - rect.top) * h) / rect.height]
  }
  function stroke([X, Y]) {
    const radius = brushDiameter() / 2
    const [px, py] = previous || [X, Y]
    const n = Math.max(1, Math.ceil(Math.hypot(X - px, Y - py) / Math.max(0.7, radius * 0.35)))
    for (let s = 1; s <= n; s++) {
      const cx = px + ((X - px) * s) / n,
        cy = py + ((Y - py) * s) / n
      for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(h - 1, cy + radius); y++) {
        for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(w - 1, cx + radius); x++) {
          const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
          if (distance > radius + 0.5) continue
          const i = y * w + x,
            k = x === Math.floor(cx) && y === Math.floor(cy) ? 1 : Math.min(1, radius + 0.5 - distance)
          alpha[i] = alpha[i] * (1 - k) + (mode === 'restore' ? original[i] * k : 0)
        }
      }
    }
    previous = [X, Y]
    paint()
  }
  canvas.addEventListener('pointerdown', async (e) => {
    if (busy || e.button !== 0 || e.isPrimary === false) return
    const [x, y] = point(e)
    if (x < 0 || x >= w || y < 0 || y >= h) return
    if (mode === 'gap') {
      if (!alpha[Math.floor(y) * w + Math.floor(x)]) {
        note.textContent = 'Already transparent. Click a remaining patch of background.'
        return
      }
      record({ kind: 'gap', x, y })
      refine()
      return
    }
    if (mode !== 'pick') {
      canvas.setPointerCapture?.(e.pointerId)
      record()
      stroke([x, y])
      return
    }
    busy = true
    const controls = [...root.querySelectorAll('.studio-controls button,input')]
    controls.forEach((e) => (e.disabled = true))
    note.textContent = 'Selecting your object…'
    try {
      model ??= await segmenter('object', signal)
      if (signal.aborted) return
      const full = surface(w, h)
      full.getContext('2d').putImageData(source, 0, 0)
      model.segment(full, { keypoint: { x: x / w, y: y / h } }, (result) => {
        const mask = copyMask(result, w, h)
        const invert = mask[Math.floor(y) * w + Math.floor(x)] < 0.5
        const next = original.map(
          (v, i) => v * Math.max(0, Math.min(1, ((invert ? 1 - mask[i] : mask[i]) - 0.32) * 2.78))
        )
        if (!cropBounds(next, w, h)) throw Error('empty')
        record()
        alpha = next
      })
      note.textContent = 'Refine with the brush if needed.'
    } catch {
      note.textContent = 'Selection unavailable. Use plain backdrop removal or the brushes.'
    } finally {
      controls.forEach((e) => (e.disabled = false))
      busy = false
      paint()
    }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (previous && e.isPrimary !== false) stroke(point(e))
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, () => {
      previous = null
    })
  }
  function crop() {
    const box = cropBounds(alpha, w, h)
    if (!box || busy) return
    const { x, y, width, height } = box,
      out = surface(width, height)
    out.getContext('2d').drawImage(canvas, x, y, width, height, 0, 0, width, height)
    return out
  }
  if (result) $('#back-to-ai').onclick = close
  else
    $('#object-ai').onclick = () => {
      const out = crop()
      if (!out) return
      overlay(signal, dialog => prepareObject(dialog, out, review))
    }
  place.onclick = async () => {
    const out = crop()
    if (!out) return
    place.disabled = true
    try {
      const u = {
        key: 'upload-' + uid(),
        name: upload.name + (result ? ' · refined' : ' · cutout'),
        src: out.toDataURL('image/png')
      }
      await loadImage(u.key, u.src)
      if (!signal.aborted) apply(u)
    } catch {
      note.textContent = 'Could not add object.'
      place.disabled = false
    }
  }
  brush(result || transparent ? 'gap' : 'pick')
  if (preserveMask) {
    paint()
    note.textContent = 'Detail restored. The original cutout is preserved.'
  } else if (transparent) {
    paint()
    note.textContent = 'Transparent image detected.'
  } else edge()
  if (mode === 'gap')
    note.textContent = 'Click a gap to clear it, or place the object as shown.'
}
