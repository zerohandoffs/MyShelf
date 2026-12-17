import { overlay } from '../ai/settings.js'
import { bindImageControls, imageControls } from '../ai/images.js'
import { workspace, choices, tool } from '../ui/dialogs.js'
import { surface } from '../renderer/scene.js'
import { improve } from '../finish/improve.js'

// Flatten only the retained pixels. Hidden RGB and photo metadata must not leave the editor.
export function objectReference(crop) {
  const out = surface(1024, 1024),
    ctx = out.getContext('2d')
  const scale = 900 / Math.max(crop.width, crop.height)
  const w = Math.round(crop.width * scale),
    h = Math.round(crop.height * scale)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(crop, (1024 - w) / 2, (1024 - h) / 2, w, h)
  return out
}
export function prepareObject({ root, popup, signal, close }, crop, review) {
  const reference = objectReference(crop)
  const note = close ? 'Check the reference. Close this window to adjust the selection.' : 'Check the image before processing.'
  popup(
    'object-ai',
    'Enhance with AI',
    workspace(
      '<div class="object-reference"></div><div role="status" class="status">' + note + '</div>',
      imageControls(
        choices(
          'Object treatment',
          'object-mode',
          [
            ['enhance', 'Enhance'],
            ['recreate', 'Recreate']
          ],
          'enhance'
        ) + '<small id="mode-hint"></small>'
      ) +
        tool('process', 'Enhance') +
        (close ? tool('back-to-mask', 'Back to selection', 'ArrowLeft', 'link') : '')
    ),
    'studio-dialog object-dialog'
  )
  root.querySelector('.object-reference').append(reference)
  if (close) root.querySelector('#back-to-mask').onclick = close
  const status = root.querySelector('.status')
  bindImageControls({
    root,
    signal,
    status,
    source: () => reference,
    local: () => improve(crop, signal),
    reset: () => {
      status.textContent = note
    },
    ready: (image, id) => {
      status.textContent = 'Review the result before placing it.'
      overlay(signal, (next) => review(next, image, id))
    }
  })
}
