import { modelBytes } from './models.js'

async function vision(kind, signal) {
  const [api, bytes] = await Promise.all([import('@mediapipe/tasks-vision'), modelBytes(kind, signal)])
  const wasm = await api.FilesetResolver.forVisionTasks(new URL('./wasm', document.baseURI).href)
  if (signal.aborted) throw Error('closed')
  return { api, wasm, baseOptions: { modelAssetBuffer: bytes, delegate: 'CPU' } }
}

function own(model, signal) {
  if (signal.aborted) {
    model.close()
    throw Error('closed')
  }
  signal.addEventListener('abort', () => model.close(), { once: true })
  return model
}

export async function segmenter(kind, signal) {
  const { api, wasm, baseOptions } = await vision(kind, signal)
  const options = { baseOptions, outputCategoryMask: false, outputConfidenceMasks: true }
  const model =
    kind === 'person'
      ? await api.ImageSegmenter.createFromOptions(wasm, { ...options, runningMode: 'VIDEO' })
      : await api.InteractiveSegmenter.createFromOptions(wasm, options)
  return own(model, signal)
}

// Copy the requested channel while the WASM callback still owns it.
export function copyMask(result, width, height) {
  const mask = result.confidenceMasks.at(-1)
  const data = mask.getAsFloat32Array()
  if (width === mask.width && height === mask.height) return data.slice()
  const out = new Float32Array(width * height)
  // Map pixel centres, including at the last row/column. Nearest-neighbour
  // expansion of a smaller model mask introduces steps along fine hair.
  const w = mask.width, h = mask.height
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, (y + 0.5) * h / height - 0.5)
    const top = Math.floor(sy), bottom = Math.min(h - 1, top + 1), fy = sy - top
    for (let x = 0; x < width; x++) {
      const sx = Math.max(0, (x + 0.5) * w / width - 0.5)
      const l = Math.floor(sx), r = Math.min(w - 1, l + 1), fx = sx - l
      const a = data[top * w + l] * (1 - fx) + data[top * w + r] * fx
      const b = data[bottom * w + l] * (1 - fx) + data[bottom * w + r] * fx
      out[y * width + x] = a + (b - a) * fy
    }
  }
  return out
}
