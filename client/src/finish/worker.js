import { restoreDetail } from './restoration.js'
self.onmessage = ({ data: { pixels, width, height } }) => {
  restoreDetail(pixels, width, height)
  self.postMessage(pixels, [pixels.buffer])
}
