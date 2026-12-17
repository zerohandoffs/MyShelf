import { existsSync } from 'node:fs'

export const artwork = local => local ? 'local' : existsSync('artwork/starter') ? 'starter' : 'sample'

// The optional catalogue must never replace the public editor's files.
export const buildDir = local => local ? '.local/dist' : 'dist'
export function serverPort(local, override) {
  const port = Number(override || (local ? 5219 : 5218))
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT')
  if (local && port === 5218) throw Error('Port 5218 is reserved for the starter catalogue.')
  return port
}
