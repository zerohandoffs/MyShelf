import { services, models, names, pricing, estimate } from './catalog.js'
import { ApiFailure, apiFailure } from './errors.js'
import { icon, esc } from '../ui/ui.js'
import { tool, choices } from '../ui/dialogs.js'

export function label(id) {
  if (id === 'manual') return 'ChatGPT · manual'
  if (id === 'local') return 'On this device'
  return names[id]
}
function badge(id) {
  return { local: 'Monitor', manual: 'Copy' }[id] || 'Sparkles'
}
export function modelName(id, model) {
  return models[id]?.find(([k]) => k === model)?.[1] || model
}
export function price(id, model, task) {
  const url = pricing[id] + (id === 'fal' ? model : '')
  return (
    '<span class="cost">' +
    'Estimate' +
    ' <strong>≈ ' +
    estimate(id, model, task) +
    '</strong> ' +
    'per image' +
    ' · <a target="_blank" rel="noopener noreferrer" href="' +
    esc(url) +
    '">' +
    'Rates' +
    ' ↗</a></span>'
  )
}
async function api(path, signal, data) {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'X-MyShelf': '4', ...(data ? { 'Content-Type': 'application/json' } : {}) },
    signal,
    body: data ? JSON.stringify(data) : undefined,
    redirect: 'error'
  })
  if (!response.ok) throw await apiFailure(response, data?.id)
  return response.json()
}
export async function preferences(signal) {
  try {
    const data = await api('settings', signal)
    // An older server would write a session key to disk. Require explicit support.
    if (data.providers && data.revision && data.sessionKeys === true) {
      if (!services.includes(data.active)) data.active = 'local'
      return data
    }
  } catch {}
  return { active: 'local', providers: {} }
}
export function settings({ root, popup, signal }, onSaved) {
  const $ = (q) => root.querySelector(q)
  popup(
    'settings',
    'Settings · AI providers',
    '<div class="provider-grid"><div class="provider-list"></div><div class="studio-controls provider-fields" aria-live="polite">' +
      'Loading…' +
      '</div></div>',
    'provider-dialog'
  )
  let state
  const fields = $('.provider-fields'),
    list = $('.provider-list')
  preferences(signal).then((result) => {
    if (signal.aborted) return
    state = result
    show(state.active)
  })
  function show(id, notice = '') {
    const saved = state.providers[id],
      cloud = !!models[id],
      local = id === 'local',
      manual = id === 'manual'
    list.innerHTML = services
      .map(
        (k) =>
          '<button type="button" data-service="' +
          k +
          '" aria-pressed="' +
          (id === k) +
          '">' +
          icon(badge(k), 18) +
          '<span>' +
          label(k) +
          '<small>' +
          (state.active === k
            ? 'Default'
            : state.providers[k]
              ? state.providers[k].session ? 'This session' : 'Saved'
              : models[k]
                ? 'API key'
                : 'No key') +
          '</small></span>' +
          (state.active === k ? icon('Check', 15) : '') +
          '</button>'
      )
      .join('')
    for (const b of list.querySelectorAll('button')) b.onclick = () => show(b.dataset.service)
    const title = '<div class="provider-title">' + label(id) + '</div>'
    const unavailable =
      '<small class="config-tip">' +
      'Restart MyShelf with the updated server to save preferences. Local and manual options work without a connection.' +
      '</small>'
    if (!state.revision && !local && !manual) {
      fields.innerHTML = title + unavailable
      return
    }
    let content = ''
    if (local || manual) {
      content =
        '<small>' +
        (local
          ? 'Select an object, refine the edges and restore detail directly in your browser. Your pictures stay on this device.'
          : 'Use your existing ChatGPT account. Download the prepared picture, copy the prompt and attach both in ChatGPT. Drop the result back into MyShelf. Your plan’s limits apply.') +
        '</small><div class="provider-note">' +
        icon(local ? 'Lock' : 'Hand', 18) +
        'No API key or API charges' +
        '</div>'
    }
    if (cloud) {
      const options = models[id].map(([k, n]) => [k, n, n])
      if (saved && !options.some(([k]) => k === saved.model))
        options.push([saved.model, saved.model])
      const hint = saved?.environment
        ? 'Using the server environment'
        : saved
          ? (saved.session ? 'This session' : 'Saved') + ' · leave empty to keep'
          : 'Paste your API key'
      content =
        choices('Image model', 'provider-model', options, saved?.model || options[0][0]) +
        '<label class="studio-label">' +
        'API key' +
        '<input id="provider-key" type="password" autocomplete="new-password" spellcheck="false" maxlength="1024" placeholder="' +
        hint +
        '"></label>' +
        '<small id="model-price"></small>' +
        '<label class="remember-key"><input id="remember-key" type="checkbox"' +
        (saved && !saved.session && !saved.environment ? ' checked' : '') +
        '>Remember key on this computer</label><small>' +
        'New keys stay in memory until the server stops. Remembered keys are saved unencrypted outside the project. API billing is separate from chat subscriptions.' +
        '</small>'
    }
    fields.innerHTML =
      title +
      content +
      (state.revision
        ? '<div role="status" id="provider-message" class="provider-message"></div><div class="provider-actions">' +
          (local || manual
            ? ''
            : tool('test-provider', 'Test connection', 'CloudCheck', 'outline')) +
          tool('save-provider', 'Save as default', 'Check') +
          '</div>' +
          (saved && !saved.environment
            ? tool('remove-provider', 'Remove key', 'Trash2', 'link danger')
            : '')
        : unavailable)
    if (!state.revision) return
    const message = $('#provider-message'),
      model = $('#provider-model'),
      key = $('#provider-key'),
      remove = $('#remove-provider')
    const status = (text, failed = false) => {
      message.textContent = text
      message.classList.toggle('failed', failed)
    }
    const updatePrice = () => {
      if (cloud) $('#model-price').innerHTML = price(id, model.value, 'enhance')
    }
    updatePrice()
    status(notice)
    fields.oninput = () => {
      status('')
      updatePrice()
    }
    if (key)
      signal.addEventListener(
        'abort',
        () => {
          key.value = ''
        },
        { once: true }
      )
    async function run(op) {
      const testing = op === 'test',
        deleting = op === 'remove'
      const data = { id, revision: state.revision, remove: deleting }
      if (!deleting) {
        if (key?.value.trim()) data.key = key.value.trim()
        if (cloud && !data.key && !saved) {
          key.focus()
          return status('Enter an API key first.', true)
        }
        if (model) data.model = model.value
        if (cloud) data.remember = $('#remember-key').checked
      }
      const controls = [...root.querySelectorAll('.provider-grid :is(button,input,select)')]
      controls.forEach((el) => (el.disabled = true))
      status(testing ? 'Checking access…' : 'Saving…')
      try {
        const result = await api(testing ? 'test' : 'settings', signal, data)
        if (signal.aborted) return
        if (testing) {
          status('Connected. No image was generated.')
        } else {
          if (key) key.value = ''
          state = result
          if (onSaved) onSaved(state)
          else
            show(
              id,
              deleting
                ? 'Removed.'
                : state.providers[id]?.session
                  ? 'Default until the server stops.'
                  : 'Saved as the default for image edits.'
            )
        }
      } catch (error) {
        if (error instanceof ApiFailure)
          status(error.message, true)
        else
          status(
            testing
              ? 'Connection failed. Check access, model and network.'
              : 'Could not save. Check your settings.',
            true
          )
      } finally {
        controls.forEach((el) => (el.disabled = false))
      }
    }
    if ($('#test-provider')) $('#test-provider').onclick = () => run('test')
    $('#save-provider').onclick = () => run('save')
    if (remove)
      remove.onclick = () => {
        remove.textContent = 'Confirm removal'
        remove.onclick = () => run('remove')
      }
  }
}

// Keep the current mask / composed room and its undo history under the settings window.
export function overlay(signal, render) {
  const root = document.createElement('dialog'),
    controller = new AbortController()
  document.body.append(root)
  function close() {
    if (controller.signal.aborted) return
    controller.abort()
    root.close()
    root.remove()
  }
  root.addEventListener('cancel', close)
  signal.addEventListener('abort', close, { once: true, signal: controller.signal })
  function popup(type, title, html, cls) {
    root.className = cls
    root.setAttribute('aria-label', title)
    root.innerHTML =
      '<div class="modal-title"><h2>' +
      title +
      '</h2><button type="button" class="overlay-close" aria-label="' +
      'Close' +
      '">' +
      icon('X') +
      '</button></div>' +
      html
    root.querySelector('.overlay-close').onclick = close
    root.showModal()
  }
  render({ root, popup, signal: controller.signal, close })
}
