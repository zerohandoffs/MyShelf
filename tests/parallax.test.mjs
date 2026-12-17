import { test } from 'node:test'
import assert from 'node:assert/strict'
import { camera } from '../client/src/depth/camera.js'
import { rigDefaults } from '../client/src/depth/rig.js'
import { headMotion } from '../client/src/vision/motion.js'
function silhouette(x = 160, y = 20) {
  const a = new Float32Array(320 * 180)
  for (let j = y; j < 180; j++) {
    const r = j < y + 80 ? 32 : 67
    a.fill(1, j * 320 + x - r, j * 320 + x + r)
  }
  return a
}
test('Off-axis camera keeps the anchor still, reveals the back panel and inverts shifted rays', () => {
  const initial = camera(rigDefaults)
  const moved = camera({ ...rigDefaults, eyeShiftX: 8, eyeShiftY: -4 })
  const shift = (z) => {
    const p = initial.project(960, 540, z), q = moved.project(960, 540, z)
    return [q.x - p.x, q.y - p.y]
  }
  assert(Math.hypot(...shift(0)) < 1e-8)
  assert(shift(180)[0] > shift(45)[0] * 3)
  assert(shift(180)[1] < -1)
  const p = moved.unproject(moved.project(111, 775, 210), 210)
  assert(Math.hypot(p.x - 111, p.y - 775) < 1e-7)
})
test('Head motion ignores single-pixel jitter and brief occlusion, recentres on loss or manual reset', () => {
  const tracker = headMotion()
  const read = (mask, now) => tracker.read(mask, 320, 180, now)
  assert(!read(silhouette(), 0).tracking)
  assert(read(silhouette(), 33).tracking)
  assert.equal(read(silhouette(161), 70).x, 0)
  const pose = read(silhouette(215, 51), 103)
  assert(pose.x > 0 && pose.x < 5 && pose.y > 0)
  assert.equal(read(null, 166).x, pose.x)
  for (let i = 200; i < 1800; i += 34) read(silhouette(228, 60), i)
  assert.equal(read(silhouette(228, 60), 1801).x, 9)
  for (let i = 1850; i <= 3000; i += 50) read(null, i)
  assert.equal(Math.abs(read(null, 3100).x), 0)
  tracker.reset()
  assert.equal(read(silhouette(220), 3200).x, 0)
})
