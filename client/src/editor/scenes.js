import { localArt } from '../core/edition.js'
import { newDesign, presets } from '../core/model.js'

const namespace = localArt ? 'myshelf-open-local-editor' : 'myshelf-open-editor'
const backup = namespace + '-backup'
const prefix = namespace + '-'

// Keep thumbnails separate so listing scenes never decodes every uploaded photo.
// The existing 'current' key holds either an unedited project or a scene ID.
function indexedStore(db) {
  const read = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const table = () => db.transaction('projects').objectStore('projects')
  return {
    get: key => read(table().get(key)),
    cards: () => read(table().getAll(IDBKeyRange.bound('card:', 'card:\uffff'))),
    write: changes => new Promise((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite')
      const store = tx.objectStore('projects')
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
      try {
        for (const [key, value] of changes) {
          if (value === null) store.delete(key)
          else store.put(value, key)
        }
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  }
}

function browserStore() {
  const name = key => key === 'current' ? backup : prefix + key
  return {
    get: async key => JSON.parse(localStorage.getItem(name(key))),
    cards: async () => Object.keys(localStorage)
      .filter(key => key.startsWith(prefix + 'card:'))
      .map(key => JSON.parse(localStorage.getItem(key))),
    async write(changes) {
      const previous = []
      try {
        for (const [key, value] of changes) {
          const k = name(key)
          const old = localStorage.getItem(k)
          if (value === null) localStorage.removeItem(k)
          else localStorage.setItem(k, JSON.stringify(value))
          previous.push([k, old])
        }
      } catch (error) {
        // Quota failure must not leave a card pointing to a half-saved scene.
        for (const [k, old] of previous.reverse()) {
          if (old === null) localStorage.removeItem(k)
          else localStorage.setItem(k, old)
        }
        throw error
      }
    }
  }
}

export async function openScenes() {
  let storage
  try {
    const db = await new Promise((resolve, reject) => {
      const q = indexedDB.open(namespace, 1)
      q.onupgradeneeded = () => q.result.createObjectStore('projects')
      q.onsuccess = () => resolve(q.result)
      q.onerror = () => reject(q.error)
    })
    storage = indexedStore(db)
  } catch {}
  // Recover a previous fallback session if IndexedDB has become available.
  // Migrate the cards and their documents in the same transaction as the pointer.
  let fallbackKeys = []
  if (storage) {
    try {
      fallbackKeys = Object.keys(localStorage).filter(key =>
        key === backup || key.startsWith(prefix + 'card:') || key.startsWith(prefix + 'scene:'))
    } catch {}
  }
  if (fallbackKeys.length) {
    try {
      await storage.write(fallbackKeys.map(key => [
        key === backup ? 'current' : key.slice(prefix.length), JSON.parse(localStorage.getItem(key))
      ]))
      for (const key of fallbackKeys) localStorage.removeItem(key)
    } catch {
      storage = null
    }
  }
  storage ??= browserStore()
  const get = id => storage.get('scene:' + id)
  const template = doc => ({ ...doc, template: true })
  return {
    cards: storage.cards,
    get,
    async current() {
      const current = await storage.get('current')
      if (!current) return null
      if (typeof current === 'string') return { id: current, doc: await get(current) }
      return { id: null, doc: current, legacy: !current.template }
    },
    select: (doc, id) => storage.write([['current', id || template(doc)]]),
    save(doc, card, select = true) {
      const changes = [['scene:' + card.id, doc], ['card:' + card.id, card]]
      if (select) changes.push(['current', card.id])
      return storage.write(changes)
    },
    remove(id, replacement) {
      const changes = [['card:' + id, null], ['scene:' + id, null]]
      if (replacement) changes.push(['current', template(replacement)])
      return storage.write(changes)
    }
  }
}

export function uniqueName(name, scenes) {
  const used = new Set(scenes.map(s => s.name.toLowerCase()))
  let choice = name
  for (let n = 2; used.has(choice.toLowerCase()); n++) {
    const suffix = ' ' + n
    choice = name.slice(0, 72 - suffix.length) + suffix
  }
  return choice
}

// Only the design itself counts as an edit. IDs, selection and camera preview
// are not part of the visual content of a fresh template.
export function changed(a, b) {
  if (a.name !== b.name || a.uploads.length !== b.uploads.length ||
      a.uploads.some((u, i) => u.key !== b.uploads[i].key)) return true
  return JSON.stringify(a.room) !== JSON.stringify(b.room) ||
    JSON.stringify(a.objects) !== JSON.stringify(b.objects)
}

export function editedLegacy(doc) {
  const key = doc.room.arrangement || doc.room.photo || 'empty'
  const entry = presets.find(([id]) => id === key)
  if (!entry || doc.uploads.length) return true
  const original = newDesign(key, entry[1])
  original.objects.forEach((object, i) => { object.id = doc.objects[i]?.id })
  return changed(doc, original)
}
