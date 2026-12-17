import { activeRoom } from '../depth/rig.js'
import { clamp } from '../core/model.js'
import { icon } from '../ui/ui.js'
import { cameraPicker } from './devices.js'
import { headMotion } from './motion.js'
import { calibration, meter } from './light.js'
import { copyMask, segmenter } from './segment.js'
import { roomPreview } from './room-preview.js'

export function parallaxPanel(room) {
  const depth = activeRoom(room)
  const title = depth ? '3D parallax' : 'Light matching'
  return `<section class="parallax-panel">
    <div class="motion-intro"><strong>${title}</strong><span role="status" id="tracking-info"></span></div>
    <div class="motion-controls">
      ${depth ? `<button type="button" id="pointer-mode" class="outline">${icon('MousePointer2', 16)}${'Pointer'}</button>` : ''}
      <select id="tracking-input" aria-label="${'Camera'}"></select>
      <button type="button" id="tracking-toggle" class="outline"></button>
      ${depth ? `<button type="button" id="tracking-reset" class="outline" hidden>${'Re-centre'}</button>` : ''}
      <button type="button" id="use-light" class="primary" hidden>${'Apply light'}</button>
    </div>
    <small>Camera frames stay on this device. Tracking may download a model from Google. Export saves a still image.</small>
  </section>`
}

// The worker receives only the room, textures and eye coordinates. The source
// video is never inserted into the preview, exported or sent to a provider.
export function bindParallax({ root, signal, doc, startCamera, onLight }, load = segmenter) {
  const $ = (q) => root.querySelector(q)
  const zone = $('#preview'), original = $('#mirror canvas')
  const pointer = $('#pointer-mode'), toggle = $('#tracking-toggle'), reset = $('#tracking-reset')
  const status = $('#tracking-info'), apply = $('#use-light')
  const depth = activeRoom(doc.room)
  let enabled = depth && !matchMedia('(prefers-reduced-motion: reduce)').matches
  let painter, capture, light, animation, target, image, lastKey
  const head = headMotion()
  const devices = navigator.mediaDevices
  const picker = cameraPicker($('#tracking-input'), devices, signal, () => {
    if (capture) start()
  })
  const info = (text) => {
    if (status.textContent !== text) status.textContent = text
  }
  function controls() {
    pointer?.setAttribute('aria-pressed', String(enabled && !capture))
    if (reset) reset.hidden = !capture
    toggle.textContent = capture ? 'Stop camera'
      : depth ? 'Head tracking' : 'Measure light'
    toggle.setAttribute('aria-pressed', String(!!capture))
    apply.hidden = !light
  }
  function idle() {
    controls()
    info(!depth ? 'Choose a room marked 3D parallax to try motion.'
      : enabled ? 'Move the pointer across the room.'
      : 'Choose pointer or head tracking.')
  }
  function repaint(x, y) {
    if (!depth) return
    const key = x + '/' + y
    if (key === lastKey) return
    lastKey = key
    target = { eyeShiftX: x, eyeShiftY: y }
    if (animation) return
    animation = requestAnimationFrame(() => {
      animation = 0
      if (signal.aborted) return
      painter ??= roomPreview(doc)
      painter.render(target, (frame) => {
        if (!frame || signal.aborted) return
        if (image !== frame) {
          original.hidden = true
          image?.remove()
          original.after(frame)
          image = frame
        }
      }, image)
    })
  }
  function centre() {
    head.reset()
    if (animation) cancelAnimationFrame(animation)
    animation = 0
    painter?.cancel()
    image?.remove()
    original.hidden = false
    image = lastKey = null
  }
  zone.addEventListener('pointermove', (e) => {
    if (!enabled || capture || e.buttons) return
    const r = zone.getBoundingClientRect()
    const sign = $('#mirror').classList.contains('flipped') ? -1 : 1
    repaint(sign * Math.round(24 * (clamp((e.clientX - r.left) / r.width, 0, 1) - 0.5)),
      Math.round(12 * (clamp((e.clientY - r.top) / r.height, 0, 1) - 0.5)))
  }, { signal })
  zone.addEventListener('pointerleave', () => { if (!capture) centre() }, { signal })
  function stop() {
    capture?.abort()
    capture = null
    light = null
    centre()
    if (!signal.aborted) picker.reset()
    idle()
  }
  async function start() {
    stop()
    if (signal.aborted || document.hidden) return
    const session = new AbortController()
    capture = session
    const active = session.signal
    let stream, frame
    const video = document.createElement('video')
    video.muted = video.playsInline = true
    active.addEventListener('abort', () => {
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach((track) => track.stop())
      video.srcObject = null
    }, { once: true })
    controls()
    info('Waiting for camera access…')
    const fail = (error) => {
      if (active.aborted) return
      stop()
      info(error?.name === 'NotAllowedError'
        ? 'Camera access denied.'
        : 'Camera or tracking model unavailable.')
    }
    try {
      stream = await devices.getUserMedia(picker.constraints())
      if (active.aborted) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const track = stream.getVideoTracks()[0]
      if (!picker.connected(track)) throw Error('Select an input')
      track.addEventListener('ended', fail, { signal: active })
      video.srcObject = stream
      info('Loading local analysis…')
      const [model] = await Promise.all([load('person', active), video.play()])
      if (active.aborted) return
      const w = 256, h = 144
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      const meterBurst = calibration()
      let last = -Infinity, stamp = -1
      function tick(now) {
        if (active.aborted) return
        frame = requestAnimationFrame(tick)
        if (video.readyState < 2 || now - last < 50 || stamp === video.currentTime) return
        stamp = video.currentTime
        last = now
        try {
          ctx.drawImage(video, 0, 0, w, h)
          model.segmentForVideo(canvas, now, (result) => {
            const mask = copyMask(result, w, h)
            const pose = head.read(mask, w, h, now)
            if (depth && (pose.x || pose.y || lastKey)) repaint(pose.x, pose.y)
            if (!light) {
              const sample = meter(ctx.getImageData(0, 0, w, h).data, mask, w, h)
              const reading = meterBurst.add(sample, now)
              if (reading.result) {
                light = { ...reading.result, cameraLight: true, autoLight: false }
                controls()
              }
            }
            info(!pose.tracking ? 'Look at the camera and hold still.'
              : !light ? 'Measuring light…'
              : depth ? 'Tracking your head' : 'Light measured')
          })
        } catch (error) { fail(error) }
      }
      frame = requestAnimationFrame(tick)
    } catch (error) { fail(error) }
  }
  pointer?.addEventListener('click', () => {
    enabled = !!capture || !enabled
    stop()
  }, { signal })
  toggle.addEventListener('click', () => capture ? stop() : start(), { signal })
  reset?.addEventListener('click', centre, { signal })
  apply.addEventListener('click', () => { if (light) onLight(light) }, { signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop() }, { signal })
  window.addEventListener('pagehide', stop, { signal })
  signal.addEventListener('abort', () => { stop(); painter?.dispose() }, { once: true })
  idle()
  if (startCamera) start()
}
