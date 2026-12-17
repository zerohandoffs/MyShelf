import { profiles, specs } from '../depth/rig.js'
import { engine } from '../depth/projector.js'
import { sources } from '../renderer/assets.js'
import { btn, range, heading, esc } from './ui.js'
import { rooms } from '../core/interiors.js'

const views = [
  ['low', 'Laptop'],
  ['centre', 'Eye level'],
  ['high', 'High'],
  ['corner', 'Side view']
]
function control(room, key, en, unit) {
  const [lo, hi] = specs[key]
  return range(key, en, room[key], lo, hi, unit)
}
export function woodControls(room) {
  return (
    control(room, 'boardDepth', 'Shelf depth', ' cm') +
    control(room, 'edgeSize', 'Shelf thickness', ' mm')
  )
}
export function rigPanel(room) {
  const reset = 'Reset perspective'
  return (
    '<div class="rig"><div class="rig-tag"><b>' +
    (room.arrangement === 'kew' ? 'Kew · Walnut' : esc(rooms[room.photo].label[0])) +
    '</b><span>2.5D</span></div>' +
    heading('Camera position') +
    '<div class="rig-grid">' +
    views
      .map(([id, en]) => {
        const checked = Object.entries(profiles[id]).every(([k, v]) => room[k] === v)
        return (
          '<button type="button" data-act="rig:' +
          id +
          '" aria-pressed="' +
          checked +
          '">' +
          (room.arrangement === 'kew' ? '<img alt="" src="' + sources['view-' + id] + '">' : '') +
          '<span>' +
          en +
          '</span></button>'
        )
      })
      .join('') +
    '</div>' +
    control(room, 'eyeHeight', 'Height', ' cm') +
    control(room, 'azimuth', 'Horizontal angle', '°') +
    control(room, 'fieldAngle', 'Field of view', '°') +
    btn('rig:reset', 'RotateCcw', reset, 'outline wide', 15, reset) +
    '<section>' +
    heading('Solid shelves') +
    woodControls(room) +
    '</section></div>'
  )
}
export function updateBackend(active) {
  const label = document.querySelector('#kew-engine')
  if (label) label.textContent = active ? engine() : ''
}
