import { images, snapshot } from '../renderer/scene.js'
import { rooms } from '../core/interiors.js'
import { lookup } from '../core/model.js'

// Scene assets arrive once per camera session. This worker only handles the
// bookshelf and numeric rendering parameters. No camera images enter this worker.
let scene
self.onmessage = ({ data }) => {
  try {
    if (data.scene) {
      scene = data.scene
      if (data.calibration) rooms[scene.room.photo] = data.calibration
      for (const row of data.items || []) lookup.set(row[0], row)
      for (const [key, image] of data.assets) images.set(key, image)
      return
    }
    const output = snapshot({ ...scene, room: { ...scene.room, ...data.settings } }, 1280)
    const bitmap = output.transferToImageBitmap()
    self.postMessage({ bitmap }, [bitmap])
  } catch {
    self.postMessage({ failed: true })
  }
}
