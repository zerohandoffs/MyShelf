// Standalone examples for development checkouts without the local artwork.
import { createCanvas } from '@napi-rs/canvas'
import { hdKeys } from '../client/src/core/hd.js'

function paint(w, h, draw, scale = 1) {
  const c = createCanvas(w * scale, h * scale)
  const g = c.getContext('2d')
  g.scale(scale, scale)
  draw(g)
  return c
}
function rect(g, color, x, y, w, h) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}
function oval(g, color, x, y, a, b, angle = 0) {
  g.beginPath()
  g.ellipse(x, y, a, b, angle, 0, Math.PI * 2)
  g.fillStyle = color
  g.fill()
}
function gradient(g, x, w, ...colors) {
  const fill = g.createLinearGradient(x, 0, x + w, 0)
  colors.forEach((c, i) => fill.addColorStop(i / (colors.length - 1), c))
  return fill
}
function texture(kind) {
  const wall = kind === 'wall', w = 1800, h = 1040
  let seed = 187
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const base = kind === 'walnut' ? [113, 69, 44] : [185, 136, 88]
  return paint(w, h, (g) => {
    const data = g.createImageData(w, h)
    for (let y = 0; y < h; y++) {
      const line = 9 * (noise() - 0.5)
      for (let x = 0; x < w; x++) {
        const k = (y * w + x) * 4
        let light
        if (wall) {
          const curtain = x > 1530 ? 30 + 11 * Math.cos(x / 11) + 10 * Math.sin(x / 21) : 0
          light = 158 + x * 0.044 + 15 * Math.sin(y / 305) + curtain + (noise() - 0.5) * 9
          data.data[k] = light + 7
          data.data[k + 1] = light - 2
          data.data[k + 2] = light - 21
        } else {
          const v = y + 5 * Math.sin(0.006 * x + 0.017 * y) + 2 * Math.cos(x / 103 + y / 52)
          const grain = Math.sin(v * 0.68) + Math.cos(v * 2.3 + x / 200) + 2 * Math.cos(v / 8)
          light = grain * 4 + line + Math.sin(v / 31 + x / 1000) * 8 + (noise() - 0.5) * 19
          for (let i = 0; i < 3; i++) data.data[k + i] = base[i] + light
        }
        data.data[k + 3] = 255
      }
    }
    g.putImageData(data, 0, 0)
  })
}
function books(colors, stack, scale) {
  return paint(stack ? 264 : 180, stack ? 120 : 220, (g) => {
    if (stack) {
      g.translate(0, 120)
      g.rotate(-Math.PI / 2)
    }
    const span = stack ? 120 : 180, end = stack ? 264 : 220
    const w = span / colors.length
    colors.forEach((color, i) => {
      const x = w * i
      const y = (i * 43) % 31
      const h = end - y - (stack ? y * 0.3 : 0)
      rect(g, color, x, y, w, h)
      for (const offset of [14, 18, h - 20, h - 14]) rect(g, '#fae0a5ae', x + 2, y + offset, w - 4, 1.5)
      for (let j = 0; j < 3; j++)
        rect(g, '#fce4beaa', x + w / 2 + 4 * (j - 1), y + 36, 1.8, 30 + (j * 19 + i * 5) % 35)
      oval(g, '#d1af72', x + w / 2, end - 38 - (stack ? y * 0.3 : 0), 3.5, 4.5)
      rect(g, gradient(g, x, w, '#130b0866', '#0000', '#ffffff20', '#ffffff32', '#1d130a7a'), x, y, w, h)
    })
  }, scale)
}
function botanical(cactus, scale) {
  return paint(224, 248, (g) => {
    if (cactus) {
      const body = gradient(g, 74, 88, '#314737', '#577253', '#88a17b', '#41674e')
      oval(g, body, 115, 115, 45, 114)
      oval(g, '#4f6d50', 64, 115, 21, 50, -0.6)
      oval(g, '#749361', 167, 99, 23, 46, 0.56)
      for (let y = 18; y < 160; y += 12)
        for (let i = -2; i < 3; i++) oval(g, '#f3d992', 115 + i * Math.sqrt(y) * 1.58, y + i % 2 * 4, 1.5, 1.8)
    } else {
      for (let i = 0; i < 18; i++) {
        const x = 111 + 75 * Math.sin(i * 2.4), y = 38 + i * 6.7
        g.strokeStyle = '#4b5a2e'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(110, 196)
        g.quadraticCurveTo((x + 111) / 2, y, x, y)
        g.stroke()
        g.save()
        g.translate(x, y)
        g.rotate(Math.sin(i * 2.4) * 1.4)
        oval(g, gradient(g, -20, 40, '#223b28', i % 2 ? '#4a642a' : '#345333', '#74904b'), 0, 0, 20, 38)
        rect(g, '#9fa97092', -0.6, -34, 1.1, 67)
        g.restore()
      }
    }
    const clay = cactus ? ['#663929', '#ba6943', '#e2976a'] : ['#7f725e', '#dacbad', '#fcf6dc']
    rect(g, gradient(g, 62, 100, ...clay), 62, 171, 100, 73)
    oval(g, gradient(g, 62, 100, ...clay), 112, 244, 50, 4)
    oval(g, '#96775c', 112, 171, 50, 6)
    oval(g, '#34251a', 112, 171, 44, 4)
    rect(g, gradient(g, 58, 108, ...clay), 58, 172, 108, 8)
  }, scale)
}
function smallObject(id, scale) {
  return paint(250, 250, (g) => {
    const gold = gradient(g, 0, 250, '#68391f', '#b48248', '#fbe1a7', '#886036')
    if (id === 'mountain') {
      rect(g, '#513427', 0, 0, 250, 250)
      rect(g, '#f5eeda', 9, 9, 232, 232)
      rect(g, '#b5c4bd', 30, 42, 192, 170)
      oval(g, '#eab377', 171, 92, 29, 29)
      for (let i = 0; i < 3; i++)
        for (let x = 30; x < 222; x++) {
          const y = 131 + i * 26 + 12 * Math.cos(x / 25 + 2 * i) + 6 * Math.sin(x / 16 + i)
          rect(g, ['#869a89', '#426862', '#233e40'][i], x, y, 1, 212 - y)
        }
    } else if (id === 'clock') {
      rect(g, gold, 58, 222, 134, 28)
      oval(g, '#1a3834', 125, 120, 119, 119)
      oval(g, gold, 125, 120, 108, 108)
      oval(g, '#f7ebd5', 125, 120, 100, 100)
      g.translate(125, 120)
      for (let i = 0; i < 12; i++) {
        g.rotate(Math.PI / 6)
        rect(g, '#3b3026', -2, 81, 4, 12)
      }
      g.rotate(1.16)
      rect(g, '#352e22', -3, -73, 6, 77)
      g.rotate(-2.25)
      rect(g, '#352e22', -4, -58, 8, 64)
      oval(g, '#a97837', 0, 0, 8, 8)
    } else if (id === 'orange') {
      rect(g, gold, 114, 93, 22, 147)
      oval(g, gold, 125, 238, 80, 12)
      oval(g, gold, 125, 232, 77, 10)
      g.beginPath()
      g.arc(125, 124, 123, Math.PI, Math.PI * 2)
      g.fillStyle = gradient(g, 0, 250, '#803b19', '#d85e23', '#ffb052', '#e97825')
      g.fill()
      oval(g, '#ffd596', 125, 124, 123, 7)
    } else {
      const ring = id === 'ring'
      const clay = ring ? gradient(g, 5, 240, '#76644e', '#c5ad90', '#fcecc9', '#c2a680')
        : gradient(g, 30, 190, '#26332d', '#42675e', '#96a897', '#394f45')
      rect(g, clay, 88, 5, 74, 100)
      oval(g, '#493a29', 125, 5, 37, 5)
      rect(g, clay, 80, 212, 90, 38)
      oval(g, clay, 125, 138, ring ? 117 : 92, 109)
      if (ring) {
        g.globalCompositeOperation = 'destination-out'
        oval(g, '#000', 125, 138, 53, 55)
      }
    }
  }, scale)
}
export function sampleArt(write) {
  const bookshelves = {
    design: ['#9d4a2f', '#e7c48b', '#e0d2bf', '#22494b', '#557473', '#ecd1ab'],
    poetry: ['#996757', '#b58f7d', '#cbaf8c', '#644340', '#cc8461'],
    classics: ['#404436', '#3d4245', '#3b3426', '#473128', '#5e3c28', '#813c2a', '#484733'],
    leather: ['#572e21', '#7e4426', '#6b4533', '#674734', '#543329'],
    nordic: ['#dcd4c2', '#eee9da', '#b6ad94', '#e6cfad', '#daced1', '#d8d9d0'],
    stack: ['#382c29', '#ccac80', '#416562', '#bc6d3e']
  }
  for (const key of ['walnut', 'wall']) write('kew/' + key, texture(key))
  write('oak', texture('oak'))
  function object(id, draw) {
    write('objects/' + id, draw(1))
    if (hdKeys.has(id)) write('hd/' + id, draw(5))
  }
  for (const [key, colors] of Object.entries(bookshelves))
    object(key, scale => books(colors, key === 'stack', scale))
  for (const id of ['monstera', 'cactus']) object(id, scale => botanical(id === 'cactus', scale))
  for (const id of ['mountain', 'ring', 'jug', 'orange', 'clock']) object(id, scale => smallObject(id, scale))
}
