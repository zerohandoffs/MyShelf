import { localArt } from '../core/edition.js'
import { copy } from '../editor/editor.js'
import { makePlan, fitPlan } from './plan.js'
import { ensureDesign, snapshot, bounds } from '../renderer/scene.js'
import { esc } from '../ui/ui.js'
import { workspace, tool, engine, showEngines, choices, ask } from '../ui/dialogs.js'
import { rooms } from '../core/interiors.js'

const samples = [
  'Warm library with plants',
  'Ceramics, art and books',
  'Minimal shelves with a clock'
]
export function designer({ root, popup, doc, apply, signal }) {
  let pending = null,
    variation = 0
  const $ = (q) => root.querySelector(q)
  const text = 'Describe your shelf'
  popup(
    'designer',
    'Shelf designer',
    workspace(
      '<div class="studio-picture"></div><div class="status" role="status"></div>',
      '<label class="studio-label">' +
        text +
        '<textarea id="brief" maxlength="480" rows="3">' +
        samples[0] +
        '</textarea></label>' +
        '<div class="pills">' +
        samples
          .map(
            (en, i) =>
              '<button data-brief="' + i + '">' + esc(en.split(/,| and /)[0]) + '</button>'
          )
          .join('') +
        '</div>' +
        choices(
          'Room',
          'setting',
          [
            ['auto', 'Automatic'],
            ['current', 'Keep my shelves'],
            ...(localArt ? Object.entries(rooms).map(([id, m]) => [id, ...m.label]) : [['kew', 'Kew · Walnut']])
          ],
          doc.room.parts ||
            doc.room.boards ||
            doc.room.heights.some(Boolean) ||
            doc.room.splits?.some(Boolean) ||
            doc.objects.some((o) => o.mount)
            ? 'current'
            : 'auto'
        ) +
        '<small id="retain-hint">' +
        'Keeps the furniture, lighting, locked and mounted items, uploads and custom text. Replaces other objects.' +
        '</small>' +
        choices(
          'Density',
          'density',
          [
            ['auto', 'Automatic'],
            ['sparse', 'Minimal'],
            ['normal', 'Balanced'],
            ['rich', 'Full']
          ],
          'auto'
        ) +
        engine(
          'Local · catalogue',
          'For cloud design, add an OpenAI key in Settings.'
        ) +
        tool('generate', 'Create layout') +
        tool('apply-plan', 'Use this design', 'Check', 'outline')
    ),
    'studio-dialog'
  )
  $('.studio-picture').append(snapshot(doc, 960))
  const status = $('.status'),
    generate = $('#generate'),
    accept = $('#apply-plan'),
    brief = $('#brief')
  const initial = 'Current layout · all changes can be undone'
  const showHint = () => ($('#retain-hint').hidden = $('#setting').value !== 'current')
  $('#setting').onchange = showHint
  showHint()
  status.textContent = initial
  accept.disabled = true
  showEngines(
    root,
    'A local search arranges matching objects.',
    'OpenAI receives your brief and the stock catalogue. Estimated cost ≈ $0.01 per layout with the default model.'
  )
  function reset() {
    variation = 0
    pending = null
    accept.disabled = true
    status.textContent = 'Create a layout to preview your changes.'
  }
  for (const button of root.querySelectorAll('[data-brief]'))
    button.onclick = () => {
      brief.value = samples[button.dataset.brief]
      reset()
    }
  for (const el of root.querySelectorAll('textarea,select')) el.addEventListener('input', reset)
  generate.onclick = async () => {
    const prompt = brief.value.trim()
    if (!prompt) {
      brief.focus()
      return
    }
    const controls = [...root.querySelectorAll('.studio-controls button,select,textarea')]
    controls.forEach((c) => (c.disabled = true))
    pending = null
    status.textContent = 'Choosing objects…'
    try {
      const proposal =
        $('#engine').value === 'cloud' ? await (await ask('design', prompt, signal)).json() : null
      if (signal.aborted) return
      const plan = makePlan({
        prompt,
        proposal,
        room: $('#setting').value,
        current: $('#setting').value === 'current' ? copy(doc) : null,
        measure: bounds,
        density: $('#density').value,
        seed: variation++
      })
      await ensureDesign(plan.doc)
      if (signal.aborted) return
      pending = fitPlan(plan, bounds)
      pending.uploads = doc.uploads.slice()
      $('.studio-picture').replaceChildren(snapshot(pending, 1280))
      status.textContent =
        (pending.room.arrangement === 'kew' ? 'Kew' : pending.room.photo ? rooms[pending.room.photo].label[0] : 'Custom layout') +
        ' · ' +
        (pending.objects.length - plan.retained) +
        ' new objects' +
        (plan.retained ? ' · ' + plan.retained + ' kept' : '')
      generate.lastChild.textContent = 'Try another layout'
    } catch {
      status.textContent = 'Could not create this layout. Try local processing.'
    } finally {
      controls.forEach((c) => (c.disabled = false))
      accept.disabled = !pending
    }
  }
  accept.onclick = () => {
    if (pending && !signal.aborted) apply(pending)
  }
}
