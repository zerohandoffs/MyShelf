import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { localArt } from '../client/src/core/edition.js'
import { newDesign, presets } from '../client/src/core/model.js'
import { openScenes, editedLegacy } from '../client/src/editor/scenes.js'

function fallbackSession(t) {
  const { window } = new JSDOM('', { url: 'https://myshelf.test/', storageQuota: 100000 })
  for (const [key, value] of [['localStorage', window.localStorage], ['indexedDB', undefined]]) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    })
  }
  t.after(() => window.close())
  return window.localStorage
}

test('Legacy autosaves distinguish edits from fresh templates with random object IDs', async t => {
  const storage = fallbackSession(t)
  const key = (localArt ? 'myshelf-open-local-editor' : 'myshelf-open-editor') + '-backup'
  for (const [id, name] of presets) {
    storage.setItem(key, JSON.stringify(newDesign(id, name)))
    const library = await openScenes()
    const current = await library.current()
    assert.equal(current.legacy, true)
    assert.equal(editedLegacy(current.doc), false, name)
    if (current.doc.objects.length) current.doc.objects.pop()
    else current.doc.name = 'Changed'
    assert.equal(editedLegacy(current.doc), true, name)
  }
})

test('Reopening restores the active scene and a failed write preserves the last saved version', async t => {
  fallbackSession(t)
  const library = await openScenes()
  const doc = newDesign()
  await library.select(doc, null)
  assert.deepEqual(await library.cards(), [])
  assert.equal((await library.current()).legacy, false)
  doc.objects.pop()
  const card = { id: 'a', name: doc.name, preview: 'saved' }
  await library.save(doc, card)
  await library.save({ ...doc, name: 'Copy' }, { ...card, id: 'b', name: 'Copy' }, false)
  const reopened = await openScenes()
  assert.equal((await reopened.current()).id, 'a')
  assert.equal((await reopened.cards()).length, 2)
  await assert.rejects(
    reopened.save({ ...doc, objects: [] }, { ...card, preview: 'x'.repeat(110000) }),
    { name: 'QuotaExceededError' }
  )
  const restored = await openScenes()
  assert.deepEqual(await restored.current(), { id: 'a', doc: JSON.parse(JSON.stringify(doc)) })
  assert.deepEqual((await restored.cards()).find(c => c.id === 'a'), card)
})
