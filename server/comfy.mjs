import { randomUUID, randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
export function comfy({ port, model }, call) {
  const get = (path, opts) => call('http://127.0.0.1:' + port + path, opts)
  async function checkpoints() {
    const schema = await (await get('/object_info/CheckpointLoaderSimple')).json()
    const list = schema.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0]
    if (!Array.isArray(list)) throw Error('Checkpoint loader unavailable')
    return list
      .filter((name) => typeof name === 'string' && name.length > 0 && name.length <= 512)
      .slice(0, 2000)
  }
  async function edit(png, task, signal) {
    if (!(await checkpoints()).includes(model)) throw Error('Unknown checkpoint')
    const name = 'myshelf-' + randomUUID() + '.png'
    const form = new FormData()
    form.set('image', new Blob([png], { type: 'image/png' }), name)
    form.set('type', 'input')
    const uploaded = await (await get('/upload/image', { method: 'POST', body: form })).json()
    if (uploaded.name !== name) throw Error('Upload failed')
    const room = task === 'finish'
    const node = (class_type, inputs) => ({ class_type, inputs })
    const prompt = {
      1: node('CheckpointLoaderSimple', { ckpt_name: model }),
      2: node('LoadImage', { image: name }),
      3: node('ImageScale', {
        image: ['2', 0],
        upscale_method: 'lanczos',
        width: room ? 1280 : 1024,
        height: room ? 720 : 1024,
        crop: 'disabled'
      }),
      4: node('VAEEncode', { pixels: ['3', 0], vae: ['1', 2] }),
      5: node('CLIPTextEncode', {
        clip: ['1', 1],
        text: room
          ? 'realistic home bookshelf photograph, straight-on webcam view, soft indirect light, natural contact shadows, detailed textures'
          : 'isolated single object on a pure white backdrop, front view product photograph, level base, full object, soft window light, faithful natural colours, sharp texture'
      }),
      6: node('CLIPTextEncode', {
        clip: ['1', 1],
        text: 'illustration, distorted perspective, duplicate, watermark, extra objects, cropped, blurry, person'
      }),
      7: node('KSampler', {
        model: ['1', 0],
        positive: ['5', 0],
        negative: ['6', 0],
        latent_image: ['4', 0],
        seed: randomInt(2147483647),
        steps: 22,
        cfg: 5,
        sampler_name: 'euler',
        scheduler: 'normal',
        denoise: room ? 0.17 : task === 'enhance' ? 0.24 : 0.52
      }),
      8: node('VAEDecode', { samples: ['7', 0], vae: ['1', 2] }),
      9: node('PreviewImage', { images: ['8', 0] })
    }
    const { prompt_id: id } = await (
      await get('/prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt })
      })
    ).json()
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) throw Error('Queue failed')
    for (;;) {
      const job = (await (await get('/history/' + id)).json())[id]
      if (job) {
        const result = job.outputs?.['9']?.images?.[0]
        if (
          !result ||
          result.type !== 'temp' ||
          result.subfolder ||
          !/^[\w .-]+\.png$/i.test(result.filename)
        )
          throw Error('No preview')
        const response = await get(
          '/view?' + new URLSearchParams({ filename: result.filename, type: 'temp' })
        )
        return Buffer.from(await response.arrayBuffer())
      }
      await delay(1100, undefined, { signal })
    }
  }
  return { checkpoints, edit }
}
