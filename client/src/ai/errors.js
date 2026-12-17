import { names } from './catalog.js'

// Only these locally written messages can be displayed as API errors.
export class ApiFailure extends Error {}

export async function apiFailure(response, id) {
  const name = names[id] || 'The provider'
  let data
  try {
    data = await response.json()
  } catch {
    // Older servers and proxies may return plain text.
  }
  const code = data?.providerStatus
  const http = Number.isInteger(code) && code >= 400 && code <= 599 ? ' (HTTP ' + code + ')' : ''
  const messages = {
    'provider-policy': name + ' blocked this request under its content policy. Try a different image.',
    'provider-billing': name + ' reported a billing or quota limit. Check your API balance and spending limit.',
    'provider-auth': name + ' rejected the API credentials. Check your key in Settings.',
    'provider-access': name + ' denied access. Check your project permissions for this model.',
    'provider-model': name + ' could not use the selected model. Choose another model in Settings.',
    'provider-rate-limit': name + ' received too many requests. Wait a moment before trying again.',
    'provider-image': name + ' rejected the image format or size. Check the preview and source file.',
    'provider-rejected': name + ' rejected this request' + http + '. Check the image and selected model.',
    'provider-timeout': name + ' did not respond in time. Check your usage before retrying.',
    'provider-network': 'MyShelf could not reach ' + name + '. Check the connection.',
    'provider-unavailable': name + ' returned a server error' + http + '. Try again later.',
    'provider-invalid-result': name + ' did not return a usable result. Check your usage before retrying.',
    'not-configured': 'Set up ' + name + ' in Settings first.',
    'invalid-settings': 'Check the provider details in Settings.',
    busy: 'Another request is in progress. Wait for it to finish.',
    image: 'MyShelf could not read the preview. Select the image again.',
    processing: 'No error details were available. If you just updated MyShelf, restart the local server.'
  }
  if (response.status === 409) return new ApiFailure('Settings changed. Reopen Settings and select the provider again.')
  if (response.status === 413) return new ApiFailure('The preview is too large. Use a smaller image.')
  return new ApiFailure(Object.hasOwn(messages, data?.error)
    ? messages[data.error]
    : 'MyShelf could not complete the request (HTTP ' + response.status + ').')
}
