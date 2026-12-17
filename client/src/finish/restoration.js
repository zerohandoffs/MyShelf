// Bounded luma sharpening. No trained weights or source photos are bundled.
export function restoreDetail(pixels, width, height, amount = 1) {
  const grey = new Float32Array(width * height)
  for (let i = 0, j = 0; i < grey.length; i++, j += 4)
    grey[i] = pixels[j] * 0.27 + pixels[j + 1] * 0.64 + pixels[j + 2] * 0.09
  for (let y = 1; y < height - 1; y++) {
    for (let i = y * width + 1, end = i + width - 2; i < end; i++) {
      const blur = (grey[i - 1] + grey[i + 1] + grey[i - width] + grey[i + width]) * 0.25
      const delta = amount * Math.max(-12, Math.min(12, (grey[i] - blur) * 0.44))
      for (let k = 0; k < 3; k++) pixels[4 * i + k] += delta
    }
  }
  return pixels
}
