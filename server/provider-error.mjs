// Provider messages may quote the prompt, the URL or the key. Only pass fixed codes to the UI.
export class ProviderError extends Error {
  constructor(reason, status) {
    super('provider-' + reason)
    this.status = status
  }
}

function classify(status, error) {
  const tags = [error?.code, error?.type, error?.status].filter(v => typeof v === 'string')
  const has = (...values) => tags.some(tag => values.includes(tag.toLowerCase()))
  const message = typeof error?.message === 'string' ? error.message : ''
  if (has('content_policy_violation', 'moderation_blocked', 'content_filter', 'safety_violations') ||
      /(?:rejected|blocked) by (?:our |the )?safety system|(?:violates?|violated) (?:our |the )?content polic(?:y|ies)/i.test(message))
    return 'policy'
  if (has('insufficient_quota', 'billing_hard_limit_reached', 'billing_not_active') || status === 402)
    return 'billing'
  if (has('invalid_api_key', 'authentication_error') || status === 401) return 'auth'
  if (has('model_not_found', 'unsupported_model')) return 'model'
  if (has('permission_denied') || status === 403) return 'access'
  if (has('rate_limit_exceeded') || status === 429) return 'rate-limit'
  if (has('invalid_image', 'invalid_image_format', 'image_too_large', 'invalid_image_size') || status === 413)
    return 'image'
  if (status === 408 || status === 504) return 'timeout'
  if (status >= 500) return 'unavailable'
  return 'rejected'
}

// Bound the decoded stream too. Compression or chunked transfer can make
// Content-Length absent or smaller than the bytes received by the editor.
async function boundedResponse(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel().catch(() => {})
    throw new ProviderError('invalid-result')
  }
  if (!response.body) return response
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > limit) throw new ProviderError('invalid-result')
    chunks.push(chunk)
  }
  return new Response(Buffer.concat(chunks), { status: response.status })
}

export async function requestProvider(request, url, options) {
  let response
  try {
    response = await request(url, options)
  } catch (error) {
    if (error.name === 'TimeoutError' || options.signal?.reason?.name === 'TimeoutError')
      throw new ProviderError('timeout')
    if (error instanceof TypeError) throw new ProviderError('network')
    throw error
  }
  if (response.ok) return boundedResponse(response, 36 * 1024 * 1024)
  let detail
  try {
    detail = (await (await boundedResponse(response, 128 * 1024)).json())?.error
  } catch {
    // A proxy may return an empty body or HTML. The status still helps.
  }
  throw new ProviderError(classify(response.status, detail), response.status)
}
