import { blankCanvas } from '../renderer/canvas.js'
// Both backends consume the same indexed, textured world-space triangles.
// Painter's order is far to near for translucent edges. Z resolves intersections.
import { W, H } from '../core/model.js'
export function canvas(width, height) {
  const c = blankCanvas()
  c.width = Math.ceil(width)
  c.height = Math.ceil(height)
  return c
}
export function quad(list, image, a, b, c, d, gain = 1) {
  list.push({
    image,
    vertices: [
      [...a, 0, 0, gain],
      [...b, 1, 0, gain],
      [...c, 1, 1, gain],
      [...d, 0, 1, gain]
    ],
    indices: [0, 1, 2, 0, 2, 3]
  })
}
const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 tex;
out vec3 coord;
void main(){
  gl_Position=vec4(point.xy*point.z,point.z-768.,point.z);
  coord=tex;
}`
const fragment = `#version 300 es
precision highp float;
uniform sampler2D surface;
in vec3 coord;
out vec4 outColor;
void main(){
  vec4 c=texture(surface,coord.xy);
  if(c.a<0.0039) discard;
  outColor=vec4(c.rgb*coord.z,c.a);
}`
function pipeline() {
  if (typeof WebGL2RenderingContext === 'undefined') return null
  const c = canvas(2, 2)
  const gl = c.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: true,
    preserveDrawingBuffer: true
  })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment]
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12)
  }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  const textures = new Map()
  gl.clearColor(0.37, 0.31, 0.22, 1)
  return function draw(list, cam, width, height) {
    if (gl.isContextLost() || Math.max(width, height) > gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) return null
    if (c.width !== width || c.height !== height) {
      c.width = width
      c.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const keep = new Set(list.map((p) => p.image))
    for (const [image, tex] of textures)
      if (!keep.has(image)) {
        gl.deleteTexture(tex)
        textures.delete(image)
      }
    for (const { image, vertices, indices } of list) {
      if (!textures.has(image)) {
        const tex = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.generateMipmap(gl.TEXTURE_2D)
        textures.set(image, tex)
      } else gl.bindTexture(gl.TEXTURE_2D, textures.get(image))
      const packed = new Float32Array(vertices.length * 6)
      let i = 0
      for (const [x, y, z, u, v, g] of vertices) {
        const p = cam.project(x, y, z)
        packed[i++] = (p.x * 2) / W - 1
        packed[i++] = 1 - (p.y * 2) / H
        packed[i++] = p.w
        packed[i++] = u
        packed[i++] = v
        packed[i++] = g
      }
      gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STREAM_DRAW)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STREAM_DRAW)
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0)
    }
    if (gl.getError() !== gl.NO_ERROR) throw Error('Texture or framebuffer unavailable')
    return c
  }
}
const readbacks = new WeakMap()
function read(image) {
  if (!readbacks.has(image)) {
    const ctx = image.getContext('2d', { willReadFrequently: true })
    readbacks.set(image, ctx.getImageData(0, 0, image.width, image.height).data)
  }
  return readbacks.get(image)
}

// Perspective-correct barycentric sampling for exports on devices without
// WebGL 2. Work at the requested resolution and sample premultiplied alpha.
function software(list, cam, width, height) {
  const target = canvas(width, height)
  const ctx = target.getContext('2d')
  const frame = ctx.createImageData(width, height),
    rgba = frame.data
  const depth = new Float32Array(width * height)
  for (const { image, vertices, indices } of list) {
    const src = read(image),
      sw = image.width,
      sh = image.height
    const points = vertices.map(([x, y, z, u, v, g]) => {
      const p = cam.project(x, y, z)
      return {
        x: (p.x * width) / W,
        y: (p.y * height) / H,
        r: 1 / p.w,
        u: (u * sw) / p.w,
        v: (v * sh) / p.w,
        g: g / p.w
      }
    })
    for (let j = 0; j < indices.length; j += 3) {
      const a = points[indices[j]],
        b = points[indices[j + 1]],
        c = points[indices[j + 2]]
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
        x1 = Math.min(width, Math.ceil(Math.max(a.x, b.x, c.x)))
      const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
        y1 = Math.min(height, Math.ceil(Math.max(a.y, b.y, c.y)))
      const den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
      if (Math.abs(den) < 1e-7) continue
      const ax = (b.y - c.y) / den,
        ay = (c.x - b.x) / den,
        bx = (c.y - a.y) / den,
        by = (a.x - c.x) / den
      for (let y = y0; y < y1; y++) {
        let l = ax * (x0 + 0.5 - c.x) + ay * (y + 0.5 - c.y),
          m = bx * (x0 + 0.5 - c.x) + by * (y + 0.5 - c.y)
        for (let x = x0; x < x1; x++, l += ax, m += bx) {
          const n = 1 - l - m
          if (l < -1e-8 || m < -1e-8 || n < -1e-8) continue
          const r = a.r * l + b.r * m + c.r * n,
            t = y * width + x
          if (r < depth[t] - 1e-10) continue
          const u = Math.max(0, Math.min(sw - 1, (a.u * l + b.u * m + c.u * n) / r - 0.5))
          const v = Math.max(0, Math.min(sh - 1, (a.v * l + b.v * m + c.v * n) / r - 0.5))
          const ix = u | 0,
            iy = v | 0,
            s = u - ix,
            k = v - iy
          const q = (iy * sw + ix) * 4,
            e = q + (ix < sw - 1 ? 4 : 0),
            f = q + (iy < sh - 1 ? sw * 4 : 0),
            h = f + e - q
          const p0 = (1 - s) * (1 - k) * src[q + 3],
            p1 = s * (1 - k) * src[e + 3],
            p2 = (1 - s) * k * src[f + 3],
            p3 = s * k * src[h + 3]
          const alpha = (p0 + p1 + p2 + p3) / 255
          if (alpha < 0.0039) continue
          const gain = (a.g * l + b.g * m + c.g * n) / (r * 255)
          depth[t] = r
          const dst = t * 4
          for (let ch = 0; ch < 3; ch++) {
            rgba[dst + ch] =
              rgba[dst + ch] * (1 - alpha) +
              gain * (p0 * src[q + ch] + p1 * src[e + ch] + p2 * src[f + ch] + p3 * src[h + ch])
          }
          rgba[dst + 3] = 255
        }
      }
    }
  }
  ctx.putImageData(frame, 0, 0)
  return target
}
let gpu,
  backend = ''
export function engine() {
  return backend
}
export function rasterize(list, cam, width, height) {
  try {
    if (gpu === undefined) gpu = pipeline()
    const output = gpu && gpu(list, cam, width, height)
    if (output) {
      backend = 'WebGL 2'
      return output
    }
  } catch (err) {
    console.warn('MyShelf: falling back to software projection', err)
    gpu = null
  }
  backend = 'CPU'
  return software(list, cam, width, height)
}
