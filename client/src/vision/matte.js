// Classify only pixels connected to a frame edge. Colours that also occur
// inside the subject (a white dial, lettering) are preserved by connectivity.
export function edgeMatte(rgba, w, h, tolerance = 38) {
  const size = w * h,
    alpha = new Uint8ClampedArray(size),
    visited = new Uint8Array(size)
  const q = new Int32Array(size),
    samples = []
  for (let i = 0; i < size; i++) alpha[i] = rgba[i * 4 + 3]
  let head = 0,
    tail = 0
  const push = (i) => {
    if (visited[i]) return
    visited[i] = 1
    q[tail++] = i
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + w - 1)
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  const edges = tail
  // Seed from dominant swatches on the outer rim.
  const bins = new Map()
  for (let i = 0; i < edges; i++) {
    const a = q[i] * 4
    if (rgba[a + 3] < 100) continue
    const id = (rgba[a] >> 5) * 64 + (rgba[a + 1] >> 5) * 8 + (rgba[a + 2] >> 5)
    const bin = bins.get(id) || [0, 0, 0, 0]
    for (let c = 0; c < 3; c++) bin[c] += rgba[a + c]
    bin[3]++
    bins.set(id, bin)
  }
  for (const b of [...bins.values()].sort((a, b) => b[3] - a[3]).slice(0, 6)) {
    if (b[3] < edges * 0.028 && samples.length) break
    samples.push(b.map((x) => x / b[3]))
  }
  while (head < tail) {
    const i = q[head++],
      a = i * 4
    if (alpha[i] > 0) {
      let nearest = Infinity
      for (const color of samples) {
        const d =
          ((rgba[a] - color[0]) ** 2 + (rgba[a + 1] - color[1]) ** 2 + (rgba[a + 2] - color[2]) ** 2) / 3
        if (d < nearest) nearest = d
      }
      const diff = Math.sqrt(nearest)
      if (diff > tolerance) continue
      alpha[i] = Math.round(alpha[i] * Math.max(0, (diff / tolerance - 0.78) / 0.22))
    }
    const x = i % w
    if (x) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (i >= w) push(i - w)
    if (i < size - w) push(i + w)
  }
  return alpha
}
export function cropBounds(alpha, w, h) {
  let l = w,
    t = h,
    r = -1,
    b = -1
  for (let i = 0; i < alpha.length; i++)
    if (alpha[i] > 30) {
      const x = i % w,
        y = Math.floor(i / w)
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
    }
  return r < l ? null : { x: l, y: t, width: r - l + 1, height: b - t + 1 }
}

// Erase only the 4-connected patch containing the user's click. Compare to the
// fixed seed, so a gradient cannot walk from the background into the object.
// The caller retains the pre-click mask for undo and live tolerance changes.
export function clearPatch(rgba, mask, width, height, x, y, tolerance) {
  x = Math.floor(x)
  y = Math.floor(y)
  if (x < 0 || x >= width || y < 0 || y >= height) return mask
  const seed = y * width + x
  if (!mask[seed]) return mask
  const offset = seed * 4
  const r = rgba[offset],
    g = rgba[offset + 1],
    b = rgba[offset + 2]
  const next = mask.slice()
  const queue = new Uint32Array(width * height)
  const feather = Math.min(12, tolerance * 0.3)
  const limit = 3 * (tolerance + feather) ** 2
  let head = 0,
    tail = 0
  function visit(i) {
    // Transparent pixels are barriers, including brush strokes and earlier clicks.
    if (!next[i]) return
    const j = i * 4
    const distance2 = (rgba[j] - r) ** 2 + (rgba[j + 1] - g) ** 2 + (rgba[j + 2] - b) ** 2
    if (distance2 > limit) return
    if (distance2 > 3 * tolerance ** 2) {
      // Soften a one-pixel boundary without flooding past it.
      next[i] = Math.round((mask[i] * (Math.sqrt(distance2 / 3) - tolerance)) / feather)
      return
    }
    next[i] = 0
    queue[tail++] = i
  }
  visit(seed)
  while (head < tail) {
    const i = queue[head++]
    const col = i % width
    if (col) visit(i - 1)
    if (col + 1 < width) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i + width < next.length) visit(i + width)
  }
  return next
}
