import { personalDetail, preserveDetails } from './protect.js'
import { snapshot, surface } from '../renderer/scene.js'
import { download } from '../editor/storage.js'
import { tool, choices, workspace } from '../ui/dialogs.js'

import { toBlob, improve } from './improve.js'
import { imageControls, bindImageControls } from '../ai/images.js'
export function finish({ root, popup, signal, doc, warning }) {
  const $ = (q) => root.querySelector(q)
  let original = snapshot(doc, 1920),
    enhanced,
    result
  const info = warning || 'Your editable project stays unchanged.'
  popup(
    'final',
    'AI final render',
    workspace(
      '<div class="studio-picture comparison"><div class="base"></div><div class="after"></div><b hidden></b></div>' +
        '<div class="compare-row" hidden><span>' +
        'Before' +
        '</span><input type="range" aria-label="' +
        'Compare' +
        '" id="compare" min="0" max="100" value="50"><span>' +
        'After' +
        '</span></div><div class="status" role="status">' +
        info +
        '</div>',
      imageControls() +
        choices(
          'Output',
          'final-resolution',
          [
            ['1920', 'Full HD · 1920 × 1080'],
            ['3840', '4K · 3840 × 2160']
          ],
          '1920'
        ) +
        (doc.objects.some(personalDetail)
          ? '<label class="protect-details"><input type="checkbox" id="protect-details" checked><span>' +
            'Keep my pictures and lettering' +
            '<small>' +
            'Restores these areas after processing. The full image is still sent when using a provider.' +
            '</small></span></label>'
          : '') +
        '<label class="studio-label">' +
        'Effect strength' +
        ' <output id="strength-text">85%</output><input id="strength" type="range" min="0" max="100" value="85"></label>' +
        tool('process', 'Process image') +
        tool('save-final', 'Download PNG', 'Download', 'outline')
    ),
    'studio-dialog'
  )
  const status = $('.status'),
    save = $('#save-final'),
    compare = $('#compare'),
    strength = $('#strength')
  const after = $('.after'),
    before = $('.base'),
    bar = $('.comparison b'),
    row = $('.compare-row')
  before.append(original)
  save.disabled = true
  const refresh = () => {
    after.style.clipPath = 'inset(0 0 0 ' + compare.value + '%)'
    bar.style.left = compare.value + '%'
    after.style.opacity = strength.value / 100
    $('#strength-text').textContent = strength.value + '%'
  }
  const protect = $('#protect-details')
  const compose = () => {
    if (!enhanced) return
    result = protect?.checked ? preserveDetails(doc, original, enhanced) : enhanced
    after.replaceChildren(result)
    refresh()
  }
  if (protect) protect.onchange = compose
  compare.oninput = refresh
  strength.oninput = refresh
  const reset = () => {
    save.disabled = true
    result = enhanced = null
    after.replaceChildren()
    row.hidden = bar.hidden = true
    status.textContent = info
  }
  const resolution = $('#final-resolution')
  function sizeOriginal() {
    if (original.width !== Number(resolution.value)) {
      original = snapshot(doc, Number(resolution.value))
      before.replaceChildren(original)
    }
  }
  resolution.onchange = () => {
    sizeOriginal()
    if ($('#engine').value === 'local') reset()
    else compose()
  }
  bindImageControls({
    root,
    signal,
    status,
    reset,
    source: () => (original.width === 1920 ? original : snapshot(doc, 1920)),
    local: () => {
      sizeOriginal()
      return improve(original, signal)
    },
    ready: (image) => {
      sizeOriginal()
      if (Math.abs(image.width / image.height - 16 / 9) > 0.05) throw Error('ratio')
      enhanced = image
      compose()
      row.hidden = bar.hidden = false
      save.disabled = false
      refresh()
      status.textContent = 'Drag to compare. The complete result will be saved.'
    }
  })
  save.onclick = async () => {
    if (!result) return
    const output = surface(original.width, original.height),
      c = output.getContext('2d')
    c.drawImage(original, 0, 0)
    c.globalAlpha = strength.value / 100
    c.drawImage(result, 0, 0, original.width, original.height)
    try {
      const png = await toBlob(output)
      if (!signal.aborted) download(png, doc.name + '-final.png')
    } catch {
      status.textContent = 'Unable to save.'
    }
  }
}
