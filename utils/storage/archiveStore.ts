import type { NormalizedArchive } from '../adapters/types'

const DB_NAME = 'spotify-vinyl-art-db'
const DB_VERSION = 1
const STORE_NAME = 'archives'
const ACTIVE_KEY = 'active-archive'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'))
      return
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'))
    request.onblocked = () => reject(new Error('IndexedDB connection is blocked.'))
  })
}

export async function saveArchiveToCache(archive: NormalizedArchive): Promise<void> {
  if (archive.isDemo || typeof indexedDB === 'undefined') return

  try {
    const db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.put(archive, ACTIVE_KEY)
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        reject(tx.error)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error ?? new Error('IndexedDB write aborted.'))
      }
    })
  } catch {
    // Non-fatal in private browsing / quota restricted modes
  }
}

export async function loadArchiveFromCache(): Promise<NormalizedArchive | null> {
  if (typeof indexedDB === 'undefined') return null

  try {
    const db = await openDatabase()
    return await new Promise<NormalizedArchive | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const req = store.get(ACTIVE_KEY)
      req.onsuccess = () => {
        db.close()
        const result = req.result as NormalizedArchive | undefined
        if (result && Array.isArray(result.plays) && result.plays.length > 0) {
          resolve(result)
        } else {
          resolve(null)
        }
      }
      req.onerror = () => {
        db.close()
        reject(req.error)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error ?? new Error('IndexedDB read aborted.'))
      }
    })
  } catch {
    return null
  }
}

export async function clearArchiveCache(): Promise<void> {
  if (typeof indexedDB === 'undefined') return

  try {
    const db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.delete(ACTIVE_KEY)
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        reject(tx.error)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error ?? new Error('IndexedDB delete aborted.'))
      }
    })
  } catch {
    // Non-fatal
  }
}
