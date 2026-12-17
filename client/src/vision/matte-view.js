import { icon } from '../ui/ui.js'

export function matteStage() {
  const button = (action, label, content) =>
    '<button type="button" data-view="' +
    action +
    '" title="' +
    label +
    '" aria-label="' +
    label +
    '">' +
    content +
    '</button>'
  return (
    '<div class="matte-stage"><i class="brush-ring" hidden></i></div>' +
    '<div class="matte-tools">' +
    button('out', 'Zoom out', icon('Minus', 16)) +
    button('fit', 'Fit image', '100%') +
    button('in', 'Zoom in', icon('Plus', 16)) +
    button('pan', 'Drag to move the image', icon('Hand', 16)) +
    '</div>'
  )
}

// Only the on-screen canvas is transformed. Edits and exports stay in image pixels.
export function bindMatteView(root, canvas, diameter, signal) {
  const stage = root.querySelector('.matte-stage'),
    ring = stage.querySelector('.brush-ring')
  const button = (action) => root.querySelector('[data-view="' + action + '"]')
  stage.append(canvas)
  let zoom = 1,
    dx = 0,
    dy = 0,
    hand = false,
    drag = null
  const bound = (value, limit) => Math.min(Math.max(0, limit), Math.max(-Math.max(0, limit), value))
  function setHand(value) {
    hand = value
    ring.hidden = true
    stage.classList.toggle('matte-hand', hand)
    button('pan').setAttribute('aria-pressed', String(hand))
  }
  function draw() {
    const area = stage.getBoundingClientRect()
    dx = bound(dx, (canvas.offsetWidth * zoom - area.width) / 2)
    dy = bound(dy, (canvas.offsetHeight * zoom - area.height) / 2)
    canvas.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + zoom + ')'
    button('fit').textContent = Math.round(zoom * 100) + '%'
    button('out').disabled = button('pan').disabled = zoom === 1
    button('in').disabled = zoom === 8
    if (zoom === 1) setHand(false)
    ring.hidden = true
  }
  function scale(value, x = 0, y = 0) {
    const next = Math.min(8, Math.max(1, value))
    dx = x + ((dx - x) * next) / zoom
    dy = y + ((dy - y) * next) / zoom
    zoom = next
    draw()
  }
  button('out').onclick = () => scale(zoom / 2)
  button('in').onclick = () => scale(zoom * 2)
  button('fit').onclick = () => scale(1)
  button('pan').onclick = () => setHand(!hand)
  stage.onwheel = (e) => {
    if (!e.deltaY || drag || e.buttons || (zoom === 1 && e.deltaY > 0)) return
    e.preventDefault()
    const rect = stage.getBoundingClientRect()
    scale(
      zoom * Math.exp(-Math.sign(e.deltaY) * Math.min(0.45, Math.abs(e.deltaY) * 0.01)),
      e.clientX - rect.left - rect.width / 2,
      e.clientY - rect.top - rect.height / 2
    )
  }
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (!hand && !(zoom > 1 && e.button === 1)) return
      e.stopPropagation()
      e.preventDefault()
      if (drag) return
      drag = { id: e.pointerId, x: e.clientX - dx, y: e.clientY - dy }
      stage.setPointerCapture?.(e.pointerId)
    },
    true
  )
  stage.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) {
      dx = e.clientX - drag.x
      dy = e.clientY - drag.y
      draw()
      return
    }
    const size = diameter()
    ring.hidden = hand || !size || e.target !== canvas || e.pointerType === 'touch'
    if (!ring.hidden) {
      const box = stage.getBoundingClientRect()
      ring.style.width = ring.style.height =
        Math.max(2, (size * canvas.getBoundingClientRect().width) / canvas.width) + 'px'
      ring.style.left = e.clientX - box.left + 'px'
      ring.style.top = e.clientY - box.top + 'px'
    }
  })
  stage.addEventListener('pointerleave', () => {
    ring.hidden = true
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(event, (e) => {
      if (drag && drag.id === e.pointerId) drag = null
    })
  }
  const observer = new ResizeObserver(draw)
  observer.observe(stage)
  signal.addEventListener('abort', () => observer.disconnect?.(), { once: true })
  draw()
  return () => setHand(false)
}
