import type { NormalizedArchive } from '../adapters/types'

const DB_NAME = 'spotify-vinyl-art-db'
const DB_VERSION = 1
const STORE_NAME = 'archives'
const ACTIVE_KEY = 'active-archive'
export const HAS_ARCHIVE_STORAGE_KEY = 'vinyl-has-cached-archive'

export function hasCachedArchiveHint(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage?.getItem(HAS_ARCHIVE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function setCachedArchiveHint(present: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      if (present) {
        window.localStorage?.setItem(HAS_ARCHIVE_STORAGE_KEY, '1')
      } else {
        window.localStorage?.removeItem(HAS_ARCHIVE_STORAGE_KEY)
      }
    } catch {
      // Ignore storage errors when private mode blocks localStorage.
    }
  }
  if (typeof document !== 'undefined') {
    if (present) {
      document.documentElement.dataset.hasArchive = 'true'
    } else {
      delete document.documentElement.dataset.hasArchive
    }
  }
}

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

async function withArchiveStore<T = void>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, tx: IDBTransaction) => Promise<T> | void,
): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode)
      const store = tx.objectStore(STORE_NAME)
      let settled = false

      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        fn()
      }

      tx.onerror = () => finish(() => reject(tx.error ?? new Error('IndexedDB transaction failed.')))
      tx.onabort = () => finish(() => reject(tx.error ?? new Error('IndexedDB transaction aborted.')))

      const result = run(store, tx)
      if (result) {
        result.then(
          (value) => finish(() => resolve(value)),
          (err) => finish(() => reject(err)),
        )
      } else {
        tx.oncomplete = () => finish(() => resolve(undefined as T))
      }
    })
  } finally {
    db.close()
  }
}

export async function saveArchiveToCache(archive: NormalizedArchive): Promise<void> {
  if (archive.isDemo || typeof indexedDB === 'undefined') return

  try {
    await withArchiveStore('readwrite', (store) => {
      store.put(archive, ACTIVE_KEY)
    })
    setCachedArchiveHint(true)
  } catch {
    // Ignore IndexedDB errors when private mode blocks storage or when storage is full.
  }
}

export async function loadArchiveFromCache(): Promise<NormalizedArchive | null> {
  if (typeof indexedDB === 'undefined') return null

  try {
    const archive = await withArchiveStore<NormalizedArchive | null>('readonly', (store) => {
      return new Promise((resolve, reject) => {
        const req = store.get(ACTIVE_KEY)
        req.onsuccess = () => {
          const result = req.result as NormalizedArchive | undefined
          resolve(result && Array.isArray(result.plays) && result.plays.length > 0 ? result : null)
        }
        req.onerror = () => reject(req.error)
      })
    })
    setCachedArchiveHint(Boolean(archive))
    return archive
  } catch {
    setCachedArchiveHint(false)
    return null
  }
}

export async function clearArchiveCache(): Promise<void> {
  setCachedArchiveHint(false)
  if (typeof indexedDB === 'undefined') return

  try {
    await withArchiveStore('readwrite', (store) => {
      store.delete(ACTIVE_KEY)
    })
  } catch {
    // Ignore IndexedDB errors when storage access fails.
  }
}
