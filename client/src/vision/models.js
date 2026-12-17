const base = 'https://storage.googleapis.com/mediapipe-models/'
export const models = {
  person: base + 'image_segmenter/selfie_segmenter_landscape/float16/1/selfie_segmenter_landscape.tflite',
  object: base + 'interactive_segmenter/magic_touch/float32/1/magic_touch.tflite'
}
export const modelFile = (key) => key + '.tflite'
export function validModel(key, bytes) {
  return String.fromCharCode(...bytes.slice(4, 8)) === 'TFL3'
}
export async function modelBytes(key, signal) {
  for (const path of ['./models/' + modelFile(key), models[key]]) {
    if (signal.aborted) throw Error('closed')
    try {
      const response = await fetch(path, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal:
          AbortSignal.any && AbortSignal.timeout
            ? AbortSignal.any([signal, AbortSignal.timeout(16000)])
            : signal
      })
      if (!response.ok) continue
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (validModel(key, bytes)) return bytes
    } catch {}
  }
  throw Error('model unavailable')
}
