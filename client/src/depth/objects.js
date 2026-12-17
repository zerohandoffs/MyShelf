import { anchor, clamp } from '../core/model.js'
import { lightSurface } from '../renderer/physical.js'
import { castOnObject } from '../renderer/shadows.js'
import { canvas, quad } from './projector.js'

// Physical estimates relative to height. Flat-sided items get edge sweeps.
// Organic shapes get relief meshes, keeping open spaces in the source alpha.
const block = {
  design: 0.49,
  poetry: 0.48,
  novels: 0.49,
  classics: 0.46,
  stack: 0.87,
  leather: 0.82,
  radio: 0.47,
  camera: 0.38,
  van: 0.39,
  clock: 0.26
}
const forms = {
  globe: ['sphere', 0.16, 0.42],
  'sport-02': ['sphere', 0.18, 0.42],
  helmet: ['sphere', 0.13, 0.46],
  bust: ['figure', 0.105, 0.42],
  astro: ['sphere', 0.095, 0.28],
  robot: ['figure', 0.078, 0.45],
  'wood-04': ['figure', 0.093, 0.43],
  horse: ['figure', 0.063, 0.49],
  monstera: ['plant', 0.084, 0.82],
  pothos: ['plant', 0.085, 0.6],
  orchid: ['plant', 0.071, 0.82],
  bonsai: ['plant', 0.078, 0.84],
  fern: ['plant', 0.084, 0.83],
  cactus: ['plant', 0.131, 0.79],
  lamp: ['shade', 0.11, 0.27],
  orange: ['shade', 0.14, 0.3],
  ring: ['vessel', 0.11, 0.61],
  jug: ['vessel', 0.105, 0.65],
  knot: ['sphere', 0.112, 0.5],
  'hobby-01': ['figure', 0.06, 0.63]
}
function relief([kind, k, level], u, v) {
  const x = (u - 0.5) * 2,
    y = (v - level) * 2
  const edge = 1 - Math.pow(Math.max(0, 1 - x * x * 0.965), 0.65)
  if (kind === 'plant')
    return (
      k *
      (0.07 * Math.sin(u * 13 + v * 6) + edge * (v > level - 0.15 ? 0.85 : 0.37) + 0.18 * Math.sin(10 * v))
    )
  if (kind === 'shade') return k * (edge * (v < 0.52 ? 1 : 0.3) + 0.3 * Math.tanh((v - 0.52) * 15))
  if (kind === 'vessel') return k * (edge + 0.44 * y * y)
  if (kind === 'figure') return k * (edge * 0.69 + 0.33 * y * y - 0.2 * Math.cos(9 * v))
  return k * (1 - Math.sqrt(Math.max(0.06, 1 - 0.86 * (x * x + y * y))))
}
// A curved shell can place its base several centimetres behind its front
// plane. Sample the same relief function used to build its mesh.
export function contactDepth({ item, material, box, world }, depth) {
  const form = item.frame === 'none' && forms[item.key]
  if (!form) return world.z
  let offset = 0, total = 0
  for (const part of material.contacts) {
    offset += part.width * relief(form, part.x, part.y)
    total += part.width
  }
  const dz = total ? offset / total : relief(form, 0.5, anchor(item))
  return Math.min(depth - 1, world.z + dz * box.h)
}
function shell(list, tex, point, volume) {
  const [nx, ny] = volume ? [20, 18] : [1, 1],
    vertices = [],
    indices = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = i / nx,
        v = j / ny,
        offset = volume ? relief(volume, u, v) : 0
      const idx = vertices.length
      vertices.push([...point(u, v, offset), u, v, 1])
      if (i && j) indices.push(idx - nx - 2, idx - nx - 1, idx, idx - nx - 2, idx, idx - 1)
    }
  list.push({ image: tex, vertices, indices })
}

// Sweep only occupied contours. The end of each individual spine or book
// determines its own height, avoiding an opaque box around stacks.
function edges(list, tex, point, key, depth, sideLight, supports) {
  const w = tex.width,
    h = tex.height
  const pix = tex.getContext('2d').getImageData(0, 0, w, h).data
  const page = ['classics', 'design', 'poetry', 'novels', 'stack', 'leather'].includes(key)
  for (const [axis, sign] of [
    ['x', 1],
    ['x', -1],
    ['y', 1],
    ['y', -1]
  ]) {
    const vertical = axis === 'x',
      count = vertical ? h : w,
      len = vertical ? w : h
    const leaves = page && !vertical && sign === -1 && key !== 'stack' && key !== 'leather'
    const cover = leaves ? canvas(w, 48) : tex
    const pageCtx = leaves && cover.getContext('2d')
    const vertices = [],
      indices = []
    const col = leaves
      ? 1
      : vertical
        ? sign === sideLight
          ? 0.55
          : 0.87
        : sign === 1
          ? 0.39
          : page
            ? 1.16
            : 1.08
    let prev
    for (let j = 0; j < count; j++) {
      let p = sign === 1 ? len - 1 : 0
      while (p >= 0 && p < len && pix[4 * (vertical ? j * w + p : p * w + j) + 3] < 171) p -= sign
      if (p < 0 || p >= len) {
        prev = undefined
        continue
      }
      const r = (p + 0.5) / len,
        t = (j + 0.5) / count
      const u = vertical ? r : t,
        v = vertical ? t : r
      const a = vertices.length
      const fibre = page ? 0.94 + 0.045 * Math.sin(j * 4.76) : 1
      if (leaves) {
        const q = (Math.min(h - 1, p + 3) * w + j) * 4
        const spine = 'rgb(' + pix[q] + ',' + pix[q + 1] + ',' + pix[q + 2] + ')'
        const cut = Math.abs(pix[q] + pix[q + 1] + pix[q + 2] - (pix[q - 4] + pix[q - 3] + pix[q - 2]))
        pageCtx.fillStyle = spine
        pageCtx.fillRect(j, 0, 1, 48)
        if (cut < 95 && j > 2 && j < w - 3) {
          const lum = Math.round((key === 'classics' ? 173 : 213) * (0.92 + 0.078 * Math.sin(j * 27.3)))
          pageCtx.fillStyle = 'rgb(' + lum + ',' + (lum - 18) + ',' + (lum - 51) + ')'
          pageCtx.fillRect(j, 3, 1, 44)
        }
      }
      const ao =
        !vertical && sign === -1
          ? supports.reduce((n, [x, r]) => n * (1 - 0.48 * Math.exp(-(((u - x) / r) ** 4))), 1)
          : 1
      for (const k of [0, 1]) {
        const T = clamp(r - sign * (0.012 + k * 0.042), 0, 1)
        vertices.push([
          ...point(u, v, k * depth),
          vertical ? T : u,
          leaves ? k : vertical ? v : T,
          col * fibre * (1 - 0.32 * k) * (k ? 1 : ao)
        ])
      }
      if (prev !== undefined && Math.abs(prev - r) < 0.095) indices.push(a - 2, a - 1, a, a, a - 1, a + 1)
      prev = r
    }
    if (indices.length) list.push({ image: cover, vertices, indices })
  }
}
export function objectMeshes(list, entries, room, rows) {
  // Keep the layer order for equal-depth labels/prints, and let real
  // geometry occlude objects on the far side of a board.
  const sorted = entries.slice().sort((a, b) => b.world.z - a.world.z)
  for (const e of sorted) {
    const { item: o, box: b, material: m, world, light, group } = e
    const casts = castOnObject(e, group)
    let tex = lightSurface(m.can, b, o, e.room, e.near, casts)
    const blur = (Math.abs(o.recess - 34) * room.aperture * 0.00037 * tex.height) / b.h
    if (blur > 0.28) {
      const defocus = canvas(tex.width, tex.height),
        g = defocus.getContext('2d')
      if ('filter' in g) {
        g.filter = 'blur(' + blur + 'px)'
        g.drawImage(tex, 0, 0)
        tex = defocus
      }
    }
    const a = (o.rotate * Math.PI) / 180,
      co = Math.cos(a),
      si = Math.sin(a)
    const z = world.z,
      d = room.boardDepth * 6
    const point = (u, v, dz) => {
      const x = (u - 0.5) * b.w,
        y = (v - 0.5) * b.h
      // The pothos pot sits on the board while its trailing stem passes
      // in front of the lip, even if the pot is pushed toward the wall.
      const drop =
        o.key === 'pothos' && !o.mount
          ? clamp((v - 0.49) * 4.7, 0, 1) * clamp((0.49 - (o.flip ? 1 - u : u)) * 10, 0, 1)
          : 0
      return [
        b.cx + x * co - y * si,
        b.cy + world.dy + x * si + y * co,
        Math.min(d - 1, z + dz * b.h) * (1 - drop) - 7 * drop
      ]
    }
    if (o.mount === 'hang') {
      const top = world.row.r ? rows[world.row.r - 1].lower + room.edgeSize * 0.6 : -200
      const end = b.cy + world.dy
      const cord = canvas(8, 4),
        g = cord.getContext('2d')
      g.fillStyle = '#3c2919'
      g.fillRect(0, 0, 8, 4)
      g.fillStyle = '#b8955d'
      g.fillRect(5, 0, 2, 4)
      quad(
        list,
        cord,
        [b.cx - 1.35, top, z + 1],
        [b.cx + 1.35, top, z + 1],
        [b.cx + 1.35, end, z + 1],
        [b.cx - 1.35, end, z + 1]
      )
    }
    const thick = o.frame !== 'none' ? 0.044 : block[o.key]
    if (thick) {
      const supports = group
        .filter((p) => p !== e && Math.abs(p.item.y - b.y) < 9 && Math.abs(p.box.cx - b.cx) < b.w * 0.54)
        .map((p) => [(p.box.cx - b.x) / b.w, (0.5 * p.box.w) / b.w])
      edges(list, tex, point, o.key, Math.min(thick, (d - z - 2) / b.h), Math.sign(light.side), supports)
    }
    shell(list, tex, point, thick ? null : forms[o.key])
  }
}
