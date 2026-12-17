import { icon, esc } from '../ui/ui.js'
import { tool } from '../ui/dialogs.js'
import { surface } from '../renderer/scene.js'
import { download } from '../editor/storage.js'
import { toBlob } from '../finish/improve.js'
import { label, modelName, overlay, preferences, price, settings } from './settings.js'
import { services, promptFor } from './catalog.js'
import { ApiFailure, apiFailure } from './errors.js'

export function imageControls(options = '') {
  return (
    '<div class="image-service"><div class="service-head"><label class="studio-label" for="engine">' +
    'Processing' +
    '</label><button type="button" class="link" id="edit-settings">' +
    icon('Settings2', 15) +
    'Settings' +
    '</button></div>' +
    '<select id="engine"><option value="local">' +
    label('local') +
    '</option><option value="manual">' +
    label('manual') +
    '</option></select>' +
    '<small id="disclosure"></small></div>' +
    options +
    '<div class="manual-flow" hidden>' +
    tool('reference-download', '1. Download reference', 'Download', 'outline') +
    tool('prompt-copy', '2. Copy prompt', 'Copy', 'outline') +
    '<details><summary>' +
    'View prompt' +
    '</summary><textarea id="manual-prompt" readonly rows="5" aria-label="' +
    'Prompt' +
    '"></textarea></details>' +
    '<small>' +
    'Send both to ' +
    '<a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT ↗</a>' +
    ' using your own account.' +
    '</small>' +
    '<input type="file" hidden id="manual-file" accept="image/jpeg,image/png,image/webp,image/avif">' +
    '<button id="manual-import" type="button">' +
    icon('ImageUp', 20) +
    '3. Upload, drop or paste result' +
    '</button></div>'
  )
}

async function decode(blob) {
  if (!/^image\/(png|jpe?g|webp|avif)$/.test(blob.type) || blob.size > 24 * 1024 * 1024) throw Error('file')
  const url = URL.createObjectURL(blob)
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(Error('file'))
      img.src = url
    })
    if (!image.width || !image.height || image.width * image.height > 32 * 1024 * 1024) throw Error('file')
    const scale = Math.min(1, 3840 / Math.max(image.width, image.height))
    const result = surface(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale))
    )
    result.getContext('2d').drawImage(image, 0, 0, result.width, result.height)
    return result
  } finally {
    URL.revokeObjectURL(url)
  }
}
export function bindImageControls({ root, signal, status, source, local, ready, reset }) {
  const $ = (q) => root.querySelector(q)
  const engine = $('#engine'),
    info = $('#disclosure'),
    go = $('#process'),
    panel = $('.manual-flow'),
    file = $('#manual-file'),
    mode = $('#object-mode'),
    prompt = $('#manual-prompt')
  const task = () => mode?.value || 'finish'
  let state = { providers: {} },
    busy = false,
    changed = false
  function refresh() {
    status.classList.remove('failed')
    const id = engine.value
    const manual = id === 'manual'
    panel.hidden = !manual
    go.hidden = manual
    if (mode) {
      mode.querySelector('[value="recreate"]').disabled = id === 'local'
      if (id === 'local') mode.value = 'enhance'
    }
    prompt.value = promptFor(task())
    const treatment = mode?.selectedOptions[0]?.textContent || 'Process'
    const action = id === 'local' ? 'Restore detail' : treatment + ' with ' + label(id)
    go.innerHTML = icon('Sparkles', 16) + esc(action)
    if (manual)
      info.textContent = 'No API key. Nothing is sent automatically. Your account limits apply.'
    else if (id === 'local')
      info.textContent = 'Free local detail restoration. No upload or perspective change.'
    else {
      const { model } = state.providers[id]
      const warning = mode
        ? 'Only the preview shown here will be sent.'
        : 'The room image includes any personal photos on display.'
      info.innerHTML =
        '<strong>' +
        esc(modelName(id, model)) +
        '</strong> · ' +
        price(id, model, task()) +
        '<br>' +
        warning +
        ' ' +
        'Details and text may change.'
    }
    if (mode)
      $('#mode-hint').textContent =
        task() === 'recreate'
          ? 'Rebuild a frontal view. Missing parts may be invented.'
          : id === 'local'
            ? 'To recreate the object, choose ChatGPT · manual or a connected provider.'
            : 'Correct glare and perspective while keeping the object recognisable.'
  }
  function load(next) {
    state = next
    const available = services.filter((id) => ['local', 'manual'].includes(id) || state.providers[id])
    engine.replaceChildren(...available.map((id) => new Option(label(id), id, false, id === state.active)))
    refresh()
  }
  refresh()
  preferences(signal).then((next) => {
    if (!signal.aborted && !busy && !changed) load(next)
  })
  engine.onchange = () => {
    changed = true
    reset()
    refresh()
  }
  if (mode) mode.onchange = engine.onchange
  $('#edit-settings').onclick = () => {
    overlay(signal, (dialog) =>
      settings(dialog, (next) => {
        changed = true
        dialog.close()
        reset()
        load(next)
      })
    )
  }
  $('#reference-download').onclick = async () => {
    try {
      const png = await toBlob(source())
      if (!signal.aborted) download(png, mode ? 'MyShelf-object.png' : 'MyShelf-room.png')
    } catch {
      status.textContent = 'Could not prepare the image.'
    }
  }
  $('#prompt-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(prompt.value)
      status.textContent = 'Prompt copied. Attach the reference in ChatGPT.'
    } catch {
      $('details').open = true
      prompt.focus()
      prompt.select()
      status.textContent = 'Copy the selected text.'
    }
  }
  async function run(input) {
    if (busy || signal.aborted) return
    changed = busy = true
    const id = engine.value
    reset()
    status.classList.remove('failed')
    const controls = [...root.querySelectorAll('.studio-controls :is(button,select,input)')].filter(
      (el) => !el.disabled
    )
    controls.forEach((el) => (el.disabled = true))
    status.textContent = 'Processing image…'
    try {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      if (signal.aborted) return
      let result
      if (id === 'manual') result = await decode(input)
      else if (id === 'local') result = await local()
      else {
        const response = await fetch('/api/image', {
          method: 'POST',
          headers: {
            'X-MyShelf': '4',
            'X-Provider': id,
            'X-Task': task(),
            'X-Revision': state.revision,
            'Content-Type': 'image/png'
          },
          body: await toBlob(source()),
          signal,
          redirect: 'error'
        })
        if (!response.ok) throw await apiFailure(response, id)
        result = await decode(await response.blob())
      }
      if (!signal.aborted) ready(result, id)
    } catch (error) {
      if (signal.aborted) return
      status.classList.add('failed')
      if (error instanceof ApiFailure) status.textContent = error.message
      else if (error.message === 'ratio') status.textContent = 'Choose a 16:9 room image.'
      else if (id === 'manual') status.textContent = 'Choose a JPG, PNG, WebP or AVIF up to 24 MB.'
      else if (id === 'local') status.textContent = 'Could not process the image on this device.'
      else if (error.message === 'file') status.textContent = 'Could not open the image returned by ' + label(id) + '.'
      else if (error instanceof TypeError) status.textContent = 'Connection lost. Check that the MyShelf server is running.'
      else status.textContent = 'MyShelf could not prepare or read the image.'
    } finally {
      busy = false
      controls.forEach((el) => (el.disabled = false))
    }
  }
  go.onclick = () => run()
  $('#manual-import').onclick = () => file.click()
  file.onchange = () => {
    const image = file.files[0]
    file.value = ''
    if (image) run(image)
  }
  root.ondragover = (e) => {
    if (!panel.hidden) e.preventDefault()
  }
  root.ondrop = (e) => {
    if (panel.hidden) return
    e.preventDefault()
    e.stopPropagation()
    const image = e.dataTransfer?.files?.[0]
    if (image) run(image)
  }
  root.onpaste = (e) => {
    const image = e.clipboardData?.files?.[0]
    if (!panel.hidden && image) {
      e.preventDefault()
      run(image)
    }
  }
  signal.addEventListener(
    'abort',
    () => {
      root.ondrop = root.ondragover = root.onpaste = null
    },
    { once: true }
  )
}
