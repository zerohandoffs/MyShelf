import { Readable, Writable } from 'node:stream'
import { handler } from '../server/index.mjs'
import { serverPort } from '../scripts/edition.mjs'
import { localArt } from '../client/src/core/edition.js'

export const port = serverPort(localArt)
const host = 'localhost:' + port,
  origin = 'http://' + host
const server = handler({ port })
export function request(url, { method = 'GET', body = '', headers = {}, serve = server } = {}) {
  return new Promise((resolve, reject) => {
    const data = [],
      result = { headers: {} }
    const output = new Writable({
      write(buf, enc, cb) {
        data.push(buf)
        cb()
      }
    })
    output.setHeader = (name, v) => (result.headers[name] = v)
    output.writeHead = (status, headers) => {
      result.status = status
      Object.assign(result.headers, headers)
    }
    output.once('finish', () => resolve({ ...result, data: Buffer.concat(data) }))
    output.once('error', reject)
    const input = Readable.from([Buffer.from(body)])
    Object.assign(input, { url, method, headers: { host, origin, 'x-myshelf': '4', ...headers } })
    serve(input, output).catch(reject)
  })
}
