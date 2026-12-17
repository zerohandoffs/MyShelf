import { spawn, spawnSync } from 'node:child_process'
import { watch } from 'node:fs'
function rebuild() {
  const result = spawnSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' })
  if (result.status === 0) console.log('Built. Reload your browser to see changes.')
}
rebuild()
const server = spawn(process.execPath, ['--watch', 'scripts/start.mjs'], { stdio: 'inherit' })
let timer
const watchers = ['client'].map((dir) =>
  watch(dir, { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(rebuild, 220)
  })
)
server.on('exit', (code) => {
  for (const watcher of watchers) watcher.close()
  process.exitCode = code ?? 0
})
