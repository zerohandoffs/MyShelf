// Shared by the browser and the local server. No credentials belong here.
export const services = ['local', 'manual', 'openai', 'gemini', 'fal']
export const models = {
  openai: [
    ['gpt-image-2', 'GPT Image 2'],
    ['gpt-image-2.5-sunburst', 'GPT Image 2.5 Sunburst']
  ],
  gemini: [
    ['gemini-3.1-flash-image', 'Nano Banana 2'],
    ['gemini-3-pro-image', 'Nano Banana Pro']
  ],
  fal: [
    ['fal-ai/nano-banana/edit', 'Nano Banana'],
    ['fal-ai/nano-banana-2/edit', 'Nano Banana 2']
  ]
}
export const names = { openai: 'OpenAI', gemini: 'Google Gemini', fal: 'fal.ai' }
export const tasks = ['enhance', 'recreate', 'finish']
export const pricing = {
  openai: 'https://developers.openai.com/api/docs/guides/image-generation',
  gemini: 'https://aistudio.google.com/docs/pricing',
  fal: 'https://fal.ai/models/'
}
export function estimate(id, model, task) {
  // Approximate USD per edit, not a billing limit. See docs/architecture.md.
  if (id === 'openai') return task === 'finish' ? '$0.15–0.30' : '$0.10–0.25'
  if (id === 'gemini') return model === 'gemini-3-pro-image' ? '$0.14' : '$0.07'
  if (id === 'fal') return model === 'fal-ai/nano-banana/edit' ? '$0.04' : '$0.08'
  return '$0'
}
export function promptFor(task) {
  if (task === 'finish')
    return 'Photographic refinement only. Keep this exact private home, camera, lens, background layout, shelf positions and every object in place. Make it look like a real, lived-in room photographed on a webcam. Gently unify ambient occlusion, contact shadows, edge softness, reflections and natural light. Preserve personal pictures, faces in frames, art, all letters, titles and text unchanged. Do not add objects, people or text. No crop, no camera movement. Return one 16:9 full frame image.'
  const action =
    task === 'enhance'
      ? 'Carefully retouch the single object in the reference photograph. Keep the original silhouette, proportions, colours, materials, distinctive imperfections, markings and text. Gently correct tilted verticals and perspective, soften glare and restore natural texture. Do not invent missing details.'
      : 'Recreate a photorealistic straight-on product photograph of this exact object. Use the reference to reconstruct hidden or cropped parts plausibly, keeping its identity, proportions, material, colours, markings and distinctive details. Correct strong perspective and lens distortion.'
  return (
    action +
    ' View it at shelf height, with a level camera, square to the front, using a long lens. Level base, soft diffuse window light from upper left. Show the whole subject centered in a square frame with 6% margin, isolated on a perfectly uniform white background. No floor, drop shadow, props, hands, shelf, border or new text. Return one image only.'
  )
}
