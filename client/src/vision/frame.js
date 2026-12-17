import { surface } from '../renderer/scene.js'

// Detect a solid black video input, independently of the person mask.
// A closed privacy shutter or an idle virtual camera can supply valid frames.
export function blackInput(pixels) {
  for (let i = 0; i < pixels.length; i += 4)
    if (pixels[i] > 4 || pixels[i + 1] > 4 || pixels[i + 2] > 4) return false
  return pixels.length > 0
}

// Check only newly rendered room images, never the visible UI or a user's
// camera feed. A failed GPU readback can look like a valid black bitmap.
export function blankRoom(canvas) {
  if (!canvas?.width || !canvas.height) return true
  const probe = surface(32, 18).getContext('2d', { willReadFrequently: true })
  probe.drawImage(canvas, 0, 0, 32, 18)
  return blackInput(probe.getImageData(0, 0, 32, 18).data)
}

export function previewRoom(snapshot, editor) {
  if (blankRoom(snapshot) && editor && !blankRoom(editor))
    snapshot.getContext('2d').drawImage(editor, 0, 0, snapshot.width, snapshot.height)
  return snapshot
}
