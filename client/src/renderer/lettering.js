import { blankCanvas } from './canvas.js'
// Artwork that carries user-entered text is typeset at export scale.
// The generic thumbnail is also the alpha mask for hit-testing.
const cache = new Map()
export const customType = (key) => key === 'book' || key === 'sign'
export function lettering(o, image) {
  const id = JSON.stringify([o.key, o.text, o.color, o.author])
  if (cache.has(id)) return cache.get(id)
  if (image && o.author !== undefined) {
    const c = blankCanvas()
    c.width = image.width * 2
    c.height = image.height * 2
    const w = c.width,
      h = c.height,
      ctx = c.getContext('2d')
    ctx.drawImage(image, 0, 0, w, h)
    ctx.globalCompositeOperation = 'source-atop'
    const old = o.key.startsWith('folio')
    ctx.translate(w * 0.5, h * (old ? 0.5 : 0.45))
    ctx.rotate(Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = o.color
    ctx.shadowOffsetY = 1
    ctx.shadowColor = '#2715064d'
    ctx.font = old ? 'bold 36px Georgia, serif' : 'bold 34px Arial, sans-serif'
    ctx.fillText(o.text, 0, o.author ? -w * 0.1 : 0, h * (old ? 0.72 : 0.68))
    ctx.font = old ? '24px Georgia, serif' : '24px Arial, sans-serif'
    ctx.globalAlpha = 0.9
    ctx.fillText(o.author, 0, w * 0.14, h * 0.65)
    if (cache.size > 65) cache.delete(cache.keys().next().value)
    cache.set(id, c)
    return c
  }
  const book = o.key === 'book'
  const w = book ? 116 : 800,
    h = book ? 696 : 208
  const c = blankCanvas()
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  ctx.fillStyle = o.color || (book ? '#214840' : '#2d3533')
  ctx.fillRect(0, 0, w, h)
  const shine = ctx.createLinearGradient(0, 0, book ? w : 0, book ? 0 : h)
  for (const [at, color] of [
    [0, '#100a0599'],
    [0.03, '#00000020'],
    [0.13, '#fff8d340'],
    [0.27, '#fff9d810'],
    [0.74, '#2305000d'],
    [0.94, '#210f0345'],
    [1, '#120d07aa']
  ])
    shine.addColorStop(at, color)
  ctx.fillStyle = shine
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  let seed = 617
  for (let i = 0; i < 25000; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    ctx.fillStyle = seed & 0x100 ? '#fff4bf12' : '#12070114'
    ctx.fillRect(seed % w, ((seed >> 10) & 0xffff) % h, 2, 2)
  }
  ctx.restore()
  const gold = ctx.createLinearGradient(0, 0, w, h)
  gold.addColorStop(0, '#bc9257')
  gold.addColorStop(0.3, '#ffebad')
  gold.addColorStop(0.7, '#e1bc76')
  gold.addColorStop(1, '#fff5cd')
  ctx.fillStyle = gold
  ctx.strokeStyle = gold
  ctx.lineWidth = 3
  if (book) {
    for (const y of [38, 48, h - 48, h - 38]) ctx.fillRect(5, y, w - 10, 3)
    ctx.save()
    ctx.translate(w / 2, h - 98)
    ctx.rotate(Math.PI / 4)
    ctx.strokeRect(-11, -11, 22, 22)
    ctx.fillRect(-4, -4, 8, 8)
    ctx.restore()
    ctx.translate(w / 2, h * 0.455)
    ctx.rotate(Math.PI / 2)
    ctx.font = 'bold 40px Georgia, serif'
  } else {
    ctx.strokeRect(14, 14, w - 28, h - 28)
    ctx.translate(w / 2, h / 2)
    ctx.font = 'bold 72px Georgia, serif'
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = '#170900a1'
  ctx.shadowOffsetY = 2
  ctx.fillText(o.text || (book ? 'MY STORY' : 'STUDIO'), 0, 2, book ? h * 0.66 : w * 0.86)
  if (cache.size > 45) cache.delete(cache.keys().next().value)
  cache.set(id, c)
  return c
}
