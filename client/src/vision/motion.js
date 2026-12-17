import { clamp } from '../core/model.js'
import { subject } from './light.js'

// Measure translation in approximate head widths, independently of framing,
// mirror and zoom. Reject a sudden span change (e.g. a hand over the face).
// These values never enter a document, device preference or project history.
export function headMotion() {
  let origin, previous, lastSeen, last
  let x = 0, y = 0
  function reset() {
    origin = previous = lastSeen = last = undefined
    x = y = 0
  }
  function read(mask, w, h, now) {
    const head = mask && subject(mask, w, h)
    const dt = last == null ? 33 : clamp(now - last, 1, 100)
    last = now
    let targetX = 0, targetY = 0
    if (head && (!origin || (head.width > origin.width * 0.55 && head.width < origin.width * 1.75))) {
      lastSeen = now
      if (!origin) {
        if (previous && Math.abs(head.cx - previous.cx) < head.width * 0.1) origin = head
        previous = head
      } else {
        const shift = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.035)
        targetX = clamp(shift((head.cx - origin.cx) / origin.width) * 12, -9, 9)
        targetY = clamp(shift((head.cy - origin.cy) / origin.width) * 12, -5, 5)
      }
    } else if (lastSeen != null && now - lastSeen < 230) {
      targetX = x
      targetY = y
    } else {
      origin = previous = null
    }
    const gain = 1 - Math.exp(-dt / 145)
    x += (targetX - x) * gain
    y += (targetY - y) * gain
    return { x: Math.round(x * 4) / 4, y: Math.round(y * 4) / 4, tracking: !!origin }
  }
  return { read, reset }
}
