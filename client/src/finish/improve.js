import { surface } from '../renderer/scene.js'
export const toBlob = (canvas) =>
  new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(Error('encode'))), 'image/png'))
export async function improve(original, signal) {
  const { width, height } = original,
    frame = original.getContext('2d').getImageData(0, 0, width, height)
  const output = surface(width, height),
    ctx = output.getContext('2d')
  let pixels = frame.data
  if (typeof Worker === 'function') {
    const worker = new Worker('./enhance.js', { type: 'module' })
    try {
      pixels = await new Promise((ok, fail) => {
        signal.addEventListener('abort', () => fail(Error('cancel')), { once: true })
        worker.onmessage = (e) => ok(e.data)
        worker.onerror = fail
        worker.postMessage({ pixels, width, height }, [pixels.buffer])
      })
    } finally {
      worker.terminate()
    }
  } else {
    const { restoreDetail } = await import('./restoration.js')
    restoreDetail(pixels, width, height)
  }
  const result = ctx.createImageData(width, height)
  result.data.set(pixels)
  ctx.putImageData(result, 0, 0)
  return output
}
