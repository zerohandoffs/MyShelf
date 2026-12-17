import { localArt } from '../client/src/core/edition.js'
import { promptFor } from '../client/src/ai/catalog.js'
import { catalog, lookup } from '../client/src/core/model.js'
import { photoKeys } from '../client/src/core/interiors.js'
import { ProviderError, requestProvider } from './provider-error.mjs'

const choices = localArt ? photoKeys : ['kew']
export function createProvider({
  key,
  textModel = 'gpt-4.1-mini',
  imageModel = 'gpt-image-2',
  request = fetch
}) {
  async function call(path, body, signal) {
    const json = !(body instanceof FormData)
    const result = await requestProvider(request, 'https://api.openai.com/v1/' + path, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, ...(json ? { 'Content-Type': 'application/json' } : {}) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(240000)]),
      body: json ? JSON.stringify(body) : body
    })
    try {
      return await result.json()
    } catch (error) {
      if (error instanceof SyntaxError) throw new ProviderError('invalid-result')
      throw error
    }
  }
  async function design(prompt, signal) {
    const props = {
      room: { type: 'string', enum: choices },
      items: { type: 'array', items: { type: 'string' } }
    }
    const set = catalog.map(([k, en]) => k + ' ' + en).join('\n')
    const response = await call(
      'responses',
      {
        model: textModel,
        store: false,
        instructions:
          (localArt ? 'Design a realistic bookshelf for a video call. Room choices: window oak, sunset warm floating shelves, dusk dark walnut, paper bright library. Select 18-28 unique IDs from the following catalog, most personally relevant first. Mix book groups, decor and plants. Respect exclusions. Return IDs only in items.\n' : 'Choose 5 to 12 distinct items for a Kew shelf. Use only these IDs and follow exclusions.\n') +
          set,
        input: prompt,
        text: {
          format: {
            type: 'json_schema',
            name: 'arrangement',
            strict: true,
            schema: {
              type: 'object',
              properties: props,
              required: ['room', 'items'],
              additionalProperties: false
            }
          }
        }
      },
      signal
    )
    const raw = response.output.flatMap((o) => o.content || []).find((c) => c.type === 'output_text')
    const plan = JSON.parse(raw.text)
    const items = [...new Set(plan.items.filter((k) => lookup.has(k)))].slice(0, 36)
    if (items.length < 4 || !choices.includes(plan.room)) throw Error('Invalid plan')
    return { room: plan.room, items }
  }
  async function edit(png, task, signal) {
    const form = new FormData()
    form.set('model', imageModel)
    form.set('image', new Blob([png], { type: 'image/png' }), 'shelf.png')
    form.set('size', task === 'finish' ? '1536x864' : '1024x1024')
    form.set('quality', 'high')
    form.set('output_format', 'png')
    form.set('prompt', promptFor(task))
    const result = await call('images/edits', form, signal)
    const encoded = result?.data?.[0]?.b64_json
    if (typeof encoded !== 'string') throw new ProviderError('invalid-result')
    const data = Buffer.from(encoded, 'base64')
    if (data.length < 32 || data.toString('ascii', 1, 4) !== 'PNG') throw new ProviderError('invalid-result')
    return data
  }
  return { design, edit, finish: (png, signal) => edit(png, 'finish', signal) }
}
