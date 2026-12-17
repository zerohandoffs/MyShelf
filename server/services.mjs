import { createProvider } from './openai.mjs'
import { ProviderError, requestProvider } from './provider-error.mjs'
import { comfy } from './comfy.mjs'
import { promptFor } from '../client/src/ai/catalog.js'

const api = {
  openai: 'https://api.openai.com/v1/models/',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models/',
  fal: 'https://api.fal.ai/v1/models/pricing?endpoint_id='
}

export function service(id, config, request = fetch) {
  const { key, model, textModel } = config
  const headers =
    id === 'gemini'
      ? { 'x-goog-api-key': key }
      : { Authorization: (id === 'openai' ? 'Bearer ' : 'Key ') + key }
  function transport(signal, timeout) {
    const limit = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
    async function call(url, options = {}) {
      return requestProvider(request, url, { ...options, redirect: 'error', signal: limit })
    }
    return { call, limit }
  }
  async function test(signal) {
    const { call } = transport(signal, 15000)
    if (id === 'comfy') return { checkpoints: await comfy(config, call).checkpoints() }
    const json = await (await call(api[id] + encodeURIComponent(model), { headers })).json()
    const valid =
      id === 'openai'
        ? json.id === model
        : id === 'gemini'
          ? json.name === 'models/' + model
          : json.prices?.some((p) => p.endpoint_id === model)
    if (!valid) throw Error('Model unavailable')
    return { ok: true }
  }
  const openai = id === 'openai' ? createProvider({ key, imageModel: model, textModel, request }) : null
  async function edit(png, task, signal) {
    if (openai) return openai.edit(png, task, signal)
    const { call, limit } = transport(signal, 240000)
    if (id === 'comfy') return comfy(config, call).edit(png, task, limit)
    const data = png.toString('base64')
    const prompt = promptFor(task)
    const ratio = task === 'finish' ? '16:9' : '1:1'
    const gemini = id === 'gemini'
    const body = gemini
      ? {
          contents: [{ parts: [{ inlineData: { mimeType: 'image/png', data } }, { text: prompt }] }],
          generationConfig: {
            responseModalities: ['IMAGE'],
            imageConfig: { aspectRatio: ratio, imageSize: '1K' }
          }
        }
      : {
          image_urls: ['data:image/png;base64,' + data],
          prompt,
          aspect_ratio: ratio,
          output_format: 'png',
          num_images: 1,
          sync_mode: true,
          ...(model.includes('banana-2') ? { resolution: '1K' } : {})
        }
    const url = gemini ? api.gemini + model + ':generateContent' : 'https://fal.run/' + model
    const response = await (
      await call(url, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
    ).json()
    if (gemini) {
      if (response.promptFeedback?.blockReason === 'SAFETY' ||
          ['SAFETY', 'IMAGE_SAFETY'].includes(response.candidates?.[0]?.finishReason))
        throw new ProviderError('policy')
      const parts = response.candidates?.[0]?.content?.parts ?? []
      const pic = parts.find((p) => p.inlineData && !p.thought)
      return Buffer.from(pic?.inlineData?.data || '', 'base64')
    }
    const src = response.images?.[0]?.url
    if (typeof src !== 'string') throw Error('No result')
    if (/^data:image\/(png|jpeg|webp);base64,/.test(src))
      return Buffer.from(src.slice(src.indexOf(',') + 1), 'base64')
    const target = new URL(src)
    if (
      target.protocol !== 'https:' ||
      target.username ||
      target.password ||
      target.port ||
      !/(^|\.)fal\.media$/.test(target.hostname)
    )
      throw Error('Unexpected host')
    // Signed image URLs never receive the API key.
    return Buffer.from(await (await call(target.href)).arrayBuffer())
  }
  return { test, edit, design: openai?.design, finish: (png, signal) => edit(png, 'finish', signal) }
}
