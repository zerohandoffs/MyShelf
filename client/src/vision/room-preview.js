import { activeRoom, rigTexture } from '../depth/rig.js'
import { rooms } from '../core/interiors.js'
import { lookup } from '../core/model.js'
import { imageFor, images, snapshot, surface } from '../renderer/scene.js'

// Object images are already decoded by the editor. Transfer copies of only
// the used textures. Leave personal image source data and the camera out.
async function textures(doc, active) {
  const used = new Map()
  const take = (key, source = images.get(key)) => {
    if (source) used.set(key, source)
  }
  if (activeRoom(doc.room)) {
    take(rigTexture(doc.room, 'wall'))
    take(rigTexture(doc.room, 'grain'))
  } else if (doc.room.photo) take('room-' + doc.room.photo)
  else take('oak')
  for (const o of doc.objects) {
    if (o.hidden) continue
    take(o.key, imageFor(o.key, doc.room))
    if (o.inset) take(o.inset)
  }
  const assets = []
  try {
    for (const [key, image] of used) {
      if (!active()) break
      assets.push([key, await createImageBitmap(image)])
    }
    return assets
  } catch (error) {
    for (const [, bitmap] of assets) bitmap.close()
    throw error
  }
}

// One in-flight render plus the newest requested update. Discard stale
// bitmaps when switching back to the original or ending a camera session.
export function roomPreview(doc) {
  let worker,
    ready = false,
    running,
    pending,
    watchdog,
    disposed = false
  function stop() {
    clearTimeout(watchdog)
    worker?.terminate()
    worker = null
  }
  function inline(job) {
    if (disposed || !job || job.cancelled) return
    let result
    try {
      result = snapshot({ ...doc, room: { ...doc.room, ...job.settings } }, 1280)
    } catch {
      result = null
    }
    job.done(result)
  }
  function fail() {
    stop()
    const job = pending || running
    running = pending = null
    inline(job)
  }
  function run() {
    if (!pending || running || !ready || !worker || disposed) return
    running = pending
    pending = null
    clearTimeout(watchdog)
    watchdog = setTimeout(fail, 9000)
    try {
      worker.postMessage({ settings: running.settings })
    } catch {
      fail()
    }
  }
  function receive({ data }) {
    if (disposed || !worker) {
      data.bitmap?.close()
      return
    }
    clearTimeout(watchdog)
    const { bitmap } = data
    if (!bitmap || !running) {
      bitmap?.close()
      fail()
      return
    }
    const job = running
    let canvas
    try {
      if (!job.cancelled) {
        canvas = job.target?.width === bitmap.width && job.target.height === bitmap.height
          ? job.target : surface(bitmap.width, bitmap.height)
        canvas.getContext('2d').drawImage(bitmap, 0, 0)
      }
    } catch {
      fail()
      return
    } finally {
      bitmap.close()
    }
    running = null
    if (canvas) job.done(canvas)
    run()
  }
  if (
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap === 'function'
  ) {
    try {
      worker = new Worker('./relight.js', { type: 'module' })
      worker.onerror = worker.onmessageerror = fail
      worker.onmessage = receive
      watchdog = setTimeout(fail, 12000)
      textures(doc, () => !!worker)
        .then((assets) => {
          if (!worker) {
            for (const [, bitmap] of assets) bitmap.close()
            return
          }
          const calibration = doc.room.photo?.startsWith('scene-') ? rooms[doc.room.photo] : null
          const items = doc.objects.filter(o => o.key.startsWith('pack-')).map(o => lookup.get(o.key))
          worker.postMessage(
            { scene: { objects: doc.objects, room: doc.room }, assets, calibration, items },
            assets.map(([, b]) => b)
          )
          ready = true
          clearTimeout(watchdog)
          run()
        })
        .catch(fail)
    } catch {
      fail()
    }
  }
  function cancel() {
    pending = null
    if (running) running.cancelled = true
  }
  return {
    get parallel() { return !!worker },
    render(settings, done, target) {
      if (disposed) return
      const job = { settings, done, target }
      if (!worker) {
        inline(job)
        return
      }
      pending = job
      run()
    },
    cancel,
    dispose() {
      disposed = true
      cancel()
      stop()
    }
  }
}
