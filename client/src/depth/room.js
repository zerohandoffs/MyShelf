import { W, H, finishes } from '../core/model.js'
import { makeField } from '../renderer/lighting.js'
import { project, shelfShadow } from '../renderer/shadows.js'
import { canvas, quad } from './projector.js'
import { contactDepth } from './objects.js'
import { rigTexture } from './rig.js'
import { rooms } from '../core/interiors.js'

// The room extends past the image gate so a wide lens or an angled camera
// never uncovers an untextured edge. Coordinates here are in layout units.
// Overscan includes the inverse-projected viewport at every allowed lens extreme.
const left = -850,
  right = 1658,
  span = right - left,
  padX = 860,
  padY = 625
const pane = 1695
function paint(w, h, scale, fn) {
  const c = canvas(w * scale, h * scale)
  const g = c.getContext('2d')
  g.scale(c.width / w, c.height / h)
  g.imageSmoothingQuality = 'high'
  fn(g)
  return c
}
function rect(g, color, x, y, w, h) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}
function grad(g, x, y, X, Y, stops) {
  const a = g.createLinearGradient(x, y, X, Y)
  for (const [at, col] of stops) a.addColorStop(at, col)
  return a
}
function pool(g, x, y, w, h, color) {
  g.save()
  g.translate(x, y)
  g.scale(Math.max(0.1, w), Math.max(0.1, h))
  const a = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  a.addColorStop(0, color)
  a.addColorStop(1, 'rgba(0,0,0,0)')
  rect(g, a, -1, -1, 2, 2)
  g.restore()
}
function flip(g, m) {
  if (m.mirrored) {
    g.translate(W, 0)
    g.scale(-1, 1)
  }
}
function wood(g, woodImg, m, w, h, index) {
  // Take different, continuous runs of grain for each solid plank.
  const sy = (index * 137) % 535,
    sh = Math.max(14, Math.min(395, h * 0.97))
  g.drawImage(woodImg, 0, sy, woodImg.width, sh, 0, 0, w, h)
  if (m.finish !== (rooms[m.photo]?.finish || 'walnut')) {
    g.save()
    g.globalCompositeOperation = 'color'
    const col = finishes[m.finish]?.[2] || m.custom
    rect(g, col, 0, 0, w, h)
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 0.38
    rect(g, col, 0, 0, w, h)
    g.restore()
  }
  rect(
    g,
    grad(g, 0, 0, w, 0, [
      [0, '#180b0473'],
      [0.32, '#170d060b'],
      [0.7, '#f8af500c'],
      [1, '#ffda8025']
    ]),
    0,
    0,
    w,
    h
  )
}
export function emptyWall(room, rows, wall) {
  const base = paint(W + 2 * padX, H + 2 * padY, 1, (g) => {
    g.translate(padX, padY)
    flip(g, room)
    const w = 2390,
      h = (w * wall.height) / wall.width,
      x = pane - w * 0.852,
      y = -139
    // Mirror the outside strips of plaster and curtain off the camera gate.
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        g.save()
        g.translate(x + (i > 0 ? 2 * w : 0), y + (j > 0 ? 2 * h : 0))
        g.scale(i ? -1 : 1, j ? -1 : 1)
        g.drawImage(wall, -0.6, -0.6, w + 1.2, h + 1.2)
        g.restore()
      }
    rect(
      g,
      grad(g, 0, 0, pane, 0, [
        [0, '#38251335'],
        [0.65, '#38251309'],
        [1, '#00000000']
      ]),
      -padX,
      -padY,
      pane + padX,
      H + 2 * padY
    )
    // Each board casts a narrow adhesion line and a wider light penumbra.
    // Leave the window unobstructed by the shelf's wall shadow.
    g.save()
    g.beginPath()
    g.rect(left, -padY, span, H + padY * 2)
    g.clip()
    for (const row of rows) {
      const y = row.lower,
        t = room.edgeSize * 0.6
      const h = room.boardDepth * 2.9 + t
      rect(
        g,
        grad(g, 0, y - 22, 0, y + h, [
          [0, '#180b0300'],
          [0.16, '#28130770'],
          [0.32, '#210e09c4'],
          [0.52, '#39190461'],
          [1, '#321b0700']
        ]),
        left,
        y - 22,
        span,
        h + 22
      )
      rect(
        g,
        grad(g, 0, y - 25, 0, y + 3, [
          [0, '#14070100'],
          [1, '#1c0b008c']
        ]),
        left,
        y - 25,
        span,
        28
      )
      if (room.led && row !== rows.at(-1)) {
        g.save()
        g.globalCompositeOperation = 'screen'
        g.globalAlpha = room.led / 100
        rect(
          g,
          grad(g, 0, y + t, 0, y + t + 193, [
            [0, '#ffbb68d8'],
            [0.4, '#ff923453'],
            [1, '#ff962100']
          ]),
          left,
          y + t,
          span,
          193
        )
        g.restore()
      }
    }
    g.restore()
  })
  const field = makeField(paint(W, H, 1, (g) => g.drawImage(base, -padX, -padY)))
  return { base, field }
}
function projectShadows(base, entries, room, depth) {
  const tex = paint(base.width, base.height, 1, (g) => {
    g.drawImage(base, 0, 0)
    g.translate(padX, padY)
    for (const { item: o, light, material, world, box: b, row } of entries) {
      g.save()
      const edge = room.mirrored ? W - pane : -padX
      const start = row.r ? row.y : -padY
      g.beginPath()
      g.rect(edge, start, pane + padX, row.lower - start + 6)
      g.clip()
      const cy = b.cy + world.dy
      if (o.glow) {
        g.globalCompositeOperation = 'screen'
        pool(g, b.cx, cy - b.h * 0.18, b.w * 1.27, b.h * 1.05, '#ffa524b3')
        g.globalCompositeOperation = 'source-over'
      }
      if (room.shadow) {
        const d = depth - world.z
        const opacity = 0.01 * room.shadow * (o.glow ? 0.26 : 0.73)
        project(
          g,
          material.mask,
          b.cx + light.side * d * 0.52,
          cy + d * 0.22,
          b.w,
          b.h,
          o.rotate,
          Math.max(1.1, d * 0.113),
          opacity
        )
        project(
          g,
          material.mask,
          b.cx + light.side * d * 0.12,
          cy + 3,
          b.w,
          b.h,
          o.rotate,
          Math.max(2, d * 0.061),
          opacity * 0.38
        )
      }
      g.restore()
    }
  })
  return tex
}
function cabinet(g, veneer, room) {
  const panelWidth = 412
  rect(g, '#211307', 0, 0, span, 780)
  for (let i = 0; i < Math.ceil(span / panelWidth); i++) {
    const x = span - panelWidth * (i + 1)
    g.save()
    g.translate(x + 2, 5)
    g.beginPath()
    g.rect(0, 0, panelWidth - 4, 515)
    g.clip()
    g.save()
    g.translate(panelWidth, 0)
    g.rotate(Math.PI / 2)
    wood(g, veneer, room, 520, panelWidth, 10 + i)
    g.restore()
    rect(
      g,
      grad(g, 0, 0, 0, 145, [
        [0, '#110602eb'],
        [0.2, '#20110360'],
        [0.8, '#15080018'],
        [1, '#ffba6909']
      ]),
      0,
      0,
      panelWidth,
      515
    )
    rect(g, '#ffe5a339', 1, 0, 2, 515)
    rect(g, '#260d087f', panelWidth - 8, 0, 5, 515)
    const knob = i % 2 ? panelWidth - 47 : 43
    pool(g, knob - 7, 78, 29, 21, '#170603e8')
    pool(g, knob, 70, 19, 17, '#130703fe')
    const brass = g.createRadialGradient(knob + 4, 63, 1, knob, 69, 13)
    for (const [s, c] of [
      [0, '#fff6ba'],
      [0.21, '#e8b363'],
      [0.58, '#966022'],
      [0.82, '#44250d'],
      [1, '#c9965c']
    ])
      brass.addColorStop(s, c)
    g.fillStyle = brass
    g.beginPath()
    g.arc(knob, 69, 12, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
}
function surfaceShadows(g, group, depth, room) {
  g.save()
  g.translate(-left, 0)
  if (room.mirrored) {
    g.translate(W, 0)
    g.scale(-1, 1)
  }
  for (const e of group) {
    const { item: o, box: b, world, light } = e
    if (o.mount || Math.abs(world.lift) > 9) continue
    const x = b.cx,
      z = contactDepth(e, depth)
    if (o.glow) {
      g.save()
      g.globalCompositeOperation = 'screen'
      pool(g, x, z, b.w * 0.97, depth * 0.8, '#ff921793')
      g.restore()
    }
    // The first row of the texture is the front edge. Draw in world space
    // so a camera move foreshortens both the base and the projected shadow.
    g.save()
    g.translate(x, z)
    g.scale(1, -1)
    const reach = b.h * 0.8
    shelfShadow(g, e, reach, light.side * reach * 0.52, 4)
    g.restore()
  }
  g.restore()
}

export function roomMeshes(list, room, rows, entries, images, base, scale) {
  const image = images.get(rigTexture(room, 'grain')),
    depth = room.boardDepth * 6,
    t = room.edgeSize * 0.6
  const X = (x) => (room.mirrored ? W - x : x)
  const P = (x, y, z) => [X(x), y, z]
  const front = (tex, y0, y1, z) =>
    quad(list, tex, P(left, y0, z), P(right, y0, z), P(right, y1, z), P(left, y1, z))
  const side = (tex, y0, y1, z) =>
    quad(list, tex, P(right, y0, z), P(right, y0, depth), P(right, y1, depth), P(right, y1, z))
  const wall = projectShadows(base, entries, room, depth)
  quad(
    list,
    wall,
    [-padX, -padY, depth],
    [W + padX, -padY, depth],
    [W + padX, H + padY, depth],
    [-padX, H + padY, depth]
  )
  const floor = rows.at(-1).lower + t
  const woodScale = Math.min(4000 / span, scale)
  front(
    paint(span, 780, 1, (g) => cabinet(g, image, room)),
    floor - 0.5,
    floor + 780,
    7
  )
  side(
    paint(depth, 525, 1, (g) => wood(g, image, room, depth, 525, 5)),
    floor - 1,
    floor + 525,
    7
  )
  for (const [i, row] of rows.entries()) {
    const y = row.lower,
      group = entries.filter((e) => e.row === row)
    const face = paint(span, t, Math.max(1.54, woodScale), (g) => {
      wood(g, image, room, span, t, i * 2)
      rect(
        g,
        grad(g, 0, 0, 0, t, [
          [0, '#ffdf9d87'],
          [0.07, '#fee2c419'],
          [0.22, '#18090020'],
          [0.75, '#260d0629'],
          [0.9, '#23080645'],
          [1, '#0f0502d6']
        ]),
        0,
        0,
        span,
        t
      )
      rect(g, '#fcdfa54a', 0, 0.2, span, 0.85)
      rect(g, '#1e0b0385', 0, t - 2, span, 0.69)
    })
    const top = paint(span, depth, woodScale, (g) => {
      wood(g, image, room, span, depth, i * 2 + 1)
      rect(
        g,
        grad(g, 0, 0, 0, depth, [
          [0, '#ffc78437'],
          [0.54, '#42211020'],
          [0.9, '#2c140d4d'],
          [1, '#160604ad']
        ]),
        0,
        0,
        span,
        depth
      )
      surfaceShadows(g, group, depth, room)
    })
    const underside = paint(span, depth, 1, (g) => {
      wood(g, image, room, span, depth, i * 2 + 5)
      rect(
        g,
        grad(g, 0, 0, 0, depth, [
          [0, '#160a0469'],
          [1, '#100703c5']
        ]),
        0,
        0,
        span,
        depth
      )
      if (room.led) {
        g.globalAlpha = room.led * 0.01
        rect(g, '#ffe3b4', 16, depth - 25, span - 32, 6)
      }
    })
    const end = paint(depth, t, 1.6, (g) => wood(g, image, room, depth, t, 8))
    for (const [tex, Y] of [
      [top, y],
      [underside, y + t]
    ]) {
      quad(list, tex, P(left, Y, 0), P(right, Y, 0), P(right, Y, depth), P(left, Y, depth))
    }
    side(end, y, y + t, 0)
    front(face, y, y + t, 0)
  }
}
