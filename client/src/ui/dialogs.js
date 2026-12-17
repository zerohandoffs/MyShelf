import { icon, esc } from './ui.js'

export function choices(label, id, options, value) {
  return (
    '<label class="studio-label">' +
    label +
    '<select id="' +
    id +
    '">' +
    options
      .map(
        ([k, en]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          (value === k ? 'selected' : '') +
          '>' +
          esc(en) +
          '</option>'
      )
      .join('') +
    '</select></label>'
  )
}
export function tool(id, label, ico = 'Sparkles', style = 'primary') {
  return '<button id="' + id + '" type="button" class="' + style + '">' + icon(ico, 17) + label + '</button>'
}
export function workspace(content, controls) {
  return (
    '<div class="studio-layout"><div class="studio-window">' +
    content +
    '</div><div class="studio-controls">' +
    controls +
    '</div></div>'
  )
}
export function engine(local, tip) {
  return (
    '<label class="studio-label">' +
    'Processing' +
    '<select id="engine"><option value="local">' +
    local +
    '</option></select></label><small id="disclosure"></small><small class="config-tip" hidden>' +
    tip +
    '</small>'
  )
}
export async function showEngines(root, local, cloud) {
  const select = root.querySelector('#engine'),
    info = root.querySelector('#disclosure')
  select.onchange = () => {
    info.textContent = select.value === 'local' ? local : cloud
  }
  select.onchange()
  try {
    const r = await fetch('/api/capabilities')
    if (r.ok && (await r.json()).cloud) {
      select.add(new Option('OpenAI', 'cloud'))
      return
    }
  } catch {}
  select.parentElement.parentElement.querySelector('.config-tip').hidden = false
}
export async function ask(path, body, signal) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'X-MyShelf': '4' },
    body,
    signal
  })
  if (!response.ok) throw Error('processing')
  return response
}
