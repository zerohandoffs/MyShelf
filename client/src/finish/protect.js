import { framing, W } from '../core/model.js'
import { distort } from '../renderer/physical.js'
import { projectBounds } from '../depth/camera.js'
import { surface, bounds, imageFor } from '../renderer/scene.js'

export const personalDetail = (o) =>
  !o.hidden && !!(o.inset || o.key.startsWith('upload-') || o.text !== undefined)

// The edit is already flattened. Recover the original pixels at their screen
// positions, including the camera crop, rotation and radial lens correction.
export function preserveDetails(doc, original, enhanced) {
  const { width, height } = original
  const output = surface(width, height)
  const ctx = output.getContext('2d')
  const view = framing(doc.room)
  const scale = (width / W) * view.zoom
  ctx.save()
  ctx.scale(scale, scale)
  ctx.translate(-view.x, -view.y)
  for (const item of doc.objects.filter(personalDetail)) {
    const b = projectBounds(item, bounds(item, doc.room), doc.room)
    const image = imageFor(item.key, doc.room)
    ctx.save()
    ctx.translate(b.cx, b.cy)
    ctx.rotate(((item.rotate + (b.angle || 0)) * Math.PI) / 180)
    if (item.flip) ctx.scale(-1, 1)
    if (image && item.frame === 'none') ctx.drawImage(image, -b.w / 2, -b.h / 2, b.w, b.h)
    else ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h)
    ctx.restore()
  }
  ctx.restore()
  distort(ctx, doc.room.distortion, true)
  ctx.globalCompositeOperation = 'source-in'
  ctx.drawImage(original, 0, 0)
  ctx.globalCompositeOperation = 'destination-over'
  ctx.drawImage(enhanced, 0, 0, width, height)
  return output
}
