
const storageKey = 'myshelf-open.cameraInput'
const isOutput = (label) => /^MyShelf Camera(?:$|\s*\()/i.test((label || '').trim())

// Enumerate only video inputs. Before permission browsers may hide both IDs
// and names. Never open a stream just to populate this list.
export function cameraPicker(select, devices, signal, change) {
  let chosen = '',
    current = '',
    revision = 0
  const win = select.ownerDocument.defaultView
  try {
    chosen = win.localStorage.getItem(storageKey) || ''
  } catch {}
  function render(inputs) {
    const label = 'Default'
    const options = [new win.Option(current && !chosen ? label + ' · ' + current : label, '')]
    for (const device of inputs) {
      if (device.kind !== 'videoinput' || !device.deviceId) continue
      const name = device.label || 'Camera ' + options.length
      const option = new win.Option(name, device.deviceId)
      if (isOutput(device.label)) {
        option.textContent += ' · output only'
        option.disabled = true
      }
      options.push(option)
    }
    if (chosen && !options.some((option) => option.value === chosen)) {
      options.push(new win.Option(current || 'Saved camera', chosen))
    }
    select.replaceChildren(...options)
    select.value = chosen
    select.title = select.selectedOptions[0].textContent
  }
  async function refresh() {
    const request = ++revision
    let inputs = []
    try {
      inputs = await devices.enumerateDevices()
    } catch {}
    if (!signal.aborted && revision === request) render(inputs)
  }
  select.addEventListener(
    'change',
    () => {
      chosen = select.value
      current = ''
      select.title = select.selectedOptions[0].textContent
      if (!chosen) {
        try {
          win.localStorage.removeItem(storageKey)
        } catch {}
      }
      change()
    },
    { signal }
  )
  render([])
  if (devices?.enumerateDevices) {
    refresh()
    devices.addEventListener?.('devicechange', refresh, { signal })
  }
  return {
    constraints() {
      const video = { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20 } }
      if (chosen) video.deviceId = { exact: chosen }
      return { video, audio: false }
    },
    connected(track) {
      // A default or saved device can resolve to our output even if the
      // browser did not expose its name until permission was granted.
      if (isOutput(track.label)) {
        refresh()
        return false
      }
      current = track.label || ''
      if (chosen) {
        try {
          win.localStorage.setItem(storageKey, chosen)
        } catch {}
      }
      refresh()
      return true
    },
    reset() {
      current = ''
      if (!signal.aborted) refresh()
    }
  }
}
