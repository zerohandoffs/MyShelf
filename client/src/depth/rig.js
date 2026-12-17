import { rooms } from '../core/interiors.js'
export const activeRoom = room => (room.arrangement === 'kew' && room.photo === 'sunset') ||
  (room.arrangement === room.photo && rooms[room.photo]?.parallax === true)
export const rigTexture = (room, layer) => room.arrangement + '-' + layer
export const specs = {
  eyeHeight: [85, 190, 143],
  azimuth: [-12, 12, -3],
  fieldAngle: [42, 76, 58],
  boardDepth: [18, 42, 31],
  edgeSize: [26, 65, 45]
}
export const rigDefaults = Object.fromEntries(Object.entries(specs).map(([k, r]) => [k, r[2]]))
export const profiles = {
  low: { eyeHeight: 97, azimuth: 0, fieldAngle: 64 },
  centre: { eyeHeight: 136, azimuth: 0, fieldAngle: 58 },
  high: { eyeHeight: 180, azimuth: 0, fieldAngle: 54 },
  corner: { eyeHeight: 147, azimuth: 11, fieldAngle: 66 }
}
