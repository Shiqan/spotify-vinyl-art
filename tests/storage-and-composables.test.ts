import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearArchiveCache,
  loadArchiveFromCache,
  saveArchiveToCache,
} from '../utils/storage/archiveStore'
import type { NormalizedArchive } from '../utils/adapters/types'
import { useFileDrop } from '../composables/useFileDrop'

function createSampleArchive(overrides: Partial<NormalizedArchive> = {}): NormalizedArchive {
  return {
    id: 'archive-1',
    platformId: 'spotify',
    platformName: 'Spotify',
    importedAt: 1_700_000_000_000,
    sourceLabel: 'Spotify Export.zip',
    hasAlbumMetadata: true,
    availableYears: [2025],
    plays: [
      {
        ts: Date.UTC(2025, 4, 10, 14, 0, 0),
        msPlayed: 210_000,
        artistName: 'Radiohead',
        trackName: 'Nude',
        albumName: 'In Rainbows',
      },
    ],
    stats: {
      totalPlays: 1,
      totalMinutes: 4,
      skippedFilteredCount: 0,
      nonMusicFilteredCount: 0,
    },
    ...overrides,
  }
}

function createInMemoryIndexedDB() {
  const stores = new Map<string, Map<unknown, unknown>>()

  const factory = {
    open(_name: string, _version?: number) {
      const request: {
        result: unknown
        error: DOMException | null
        onupgradeneeded: ((ev: Event) => void) | null
        onsuccess: ((ev: Event) => void) | null
        onerror: ((ev: Event) => void) | null
        onblocked: ((ev: Event) => void) | null
      } = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      }

      const db = {
        objectStoreNames: {
          contains: (storeName: string) => stores.has(storeName),
        },
        createObjectStore(storeName: string) {
          if (!stores.has(storeName)) {
            stores.set(storeName, new Map())
          }
          return {}
        },
        transaction(storeName: string, _mode: IDBTransactionMode) {
          let completeScheduled = false
          const tx: {
            error: DOMException | null
            onerror: ((ev: Event) => void) | null
            onabort: ((ev: Event) => void) | null
            oncomplete: ((ev: Event) => void) | null
            objectStore: (name: string) => unknown
          } = {
            error: null,
            onerror: null,
            onabort: null,
            oncomplete: null,
            objectStore(name: string) {
              const targetStoreName = name || storeName
              let data = stores.get(targetStoreName)
              if (!data) {
                data = new Map()
                stores.set(targetStoreName, data)
              }

              const scheduleComplete = () => {
                if (completeScheduled) return
                completeScheduled = true
                queueMicrotask(() => {
                  tx.oncomplete?.({} as Event)
                })
              }

              return {
                put(value: unknown, key: unknown) {
                  data.set(key, value)
                  const putReq: {
                    result: unknown
                    error: DOMException | null
                    onsuccess: ((ev: Event) => void) | null
                    onerror: ((ev: Event) => void) | null
                  } = {
                    result: key,
                    error: null,
                    onsuccess: null,
                    onerror: null,
                  }
                  queueMicrotask(() => {
                    putReq.onsuccess?.({} as Event)
                    scheduleComplete()
                  })
                  return putReq
                },
                get(key: unknown) {
                  const getReq: {
                    result: unknown
                    error: DOMException | null
                    onsuccess: ((ev: Event) => void) | null
                    onerror: ((ev: Event) => void) | null
                  } = {
                    result: data.get(key),
                    error: null,
                    onsuccess: null,
                    onerror: null,
                  }
                  queueMicrotask(() => {
                    getReq.onsuccess?.({} as Event)
                    scheduleComplete()
                  })
                  return getReq
                },
                delete(key: unknown) {
                  data.delete(key)
                  const delReq: {
                    result: undefined
                    error: DOMException | null
                    onsuccess: ((ev: Event) => void) | null
                    onerror: ((ev: Event) => void) | null
                  } = {
                    result: undefined,
                    error: null,
                    onsuccess: null,
                    onerror: null,
                  }
                  queueMicrotask(() => {
                    delReq.onsuccess?.({} as Event)
                    scheduleComplete()
                  })
                  return delReq
                },
              }
            },
          }
          return tx
        },
        close() {},
      }

      request.result = db

      queueMicrotask(() => {
        if (!stores.has('archives')) {
          request.onupgradeneeded?.({} as Event)
        }
        request.onsuccess?.({} as Event)
      })

      return request
    },
  } as unknown as IDBFactory

  return { factory, stores }
}

function createFailingOpenIndexedDB(error: Error = new Error('Open failed')): IDBFactory {
  return {
    open() {
      const request: {
        result: unknown
        error: Error
        onupgradeneeded: ((ev: Event) => void) | null
        onsuccess: ((ev: Event) => void) | null
        onerror: ((ev: Event) => void) | null
        onblocked: ((ev: Event) => void) | null
      } = {
        result: null,
        error,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      }

      queueMicrotask(() => {
        request.onerror?.({} as Event)
      })

      return request
    },
  } as unknown as IDBFactory
}

function createMockDragEvent(options: {
  types?: string[]
  files?: File[]
  hasDataTransfer?: boolean
} = {}): DragEvent {
  if (options.hasDataTransfer === false) {
    return { dataTransfer: null } as unknown as DragEvent
  }

  const fileItems = options.files ?? []
  const fileList = Object.assign([...fileItems], {
    item: (index: number) => fileItems[index] ?? null,
  }) as unknown as FileList

  return {
    dataTransfer: {
      types: options.types ?? ['Files'],
      files: fileList,
    },
  } as unknown as DragEvent
}

describe('archiveStore', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')

  function setGlobalIndexedDB(value: IDBFactory | undefined) {
    Object.defineProperty(globalThis, 'indexedDB', {
      value,
      configurable: true,
      writable: true,
    })
  }

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'indexedDB', originalDescriptor)
    } else {
      delete (globalThis as { indexedDB?: IDBFactory }).indexedDB
    }
  })

  it('persists and loads an archive via saveArchiveToCache and loadArchiveFromCache', async () => {
    const { factory } = createInMemoryIndexedDB()
    setGlobalIndexedDB(factory)

    const archive = createSampleArchive()
    await saveArchiveToCache(archive)

    const loaded = await loadArchiveFromCache()
    expect(loaded).toEqual(archive)
  })

  it('ignores archives with isDemo: true in saveArchiveToCache', async () => {
    const { factory } = createInMemoryIndexedDB()
    setGlobalIndexedDB(factory)

    const demoArchive = createSampleArchive({ isDemo: true })
    await saveArchiveToCache(demoArchive)

    expect(await loadArchiveFromCache()).toBeNull()
  })

  it('returns null from loadArchiveFromCache when nothing is stored or stored plays are empty', async () => {
    const { factory, stores } = createInMemoryIndexedDB()
    setGlobalIndexedDB(factory)

    expect(await loadArchiveFromCache()).toBeNull()

    const emptyArchive = createSampleArchive({ plays: [] })
    await saveArchiveToCache(emptyArchive)
    expect(stores.get('archives')?.get('active-archive')).toEqual(emptyArchive)
    expect(await loadArchiveFromCache()).toBeNull()
  })

  it('removes the stored archive on clearArchiveCache so loadArchiveFromCache returns null', async () => {
    const { factory } = createInMemoryIndexedDB()
    setGlobalIndexedDB(factory)

    const archive = createSampleArchive()
    await saveArchiveToCache(archive)
    expect(await loadArchiveFromCache()).toEqual(archive)

    await clearArchiveCache()
    expect(await loadArchiveFromCache()).toBeNull()
  })

  it('handles undefined indexedDB gracefully without throwing', async () => {
    setGlobalIndexedDB(undefined)

    await expect(saveArchiveToCache(createSampleArchive())).resolves.toBeUndefined()
    await expect(loadArchiveFromCache()).resolves.toBeNull()
    await expect(clearArchiveCache()).resolves.toBeUndefined()
  })

  it('handles indexedDB.open() triggering onerror gracefully without throwing', async () => {
    setGlobalIndexedDB(createFailingOpenIndexedDB())

    await expect(saveArchiveToCache(createSampleArchive())).resolves.toBeUndefined()
    await expect(loadArchiveFromCache()).resolves.toBeNull()
    await expect(clearArchiveCache()).resolves.toBeUndefined()
  })
})

describe('useFileDrop', () => {
  let onDropFiles: ReturnType<typeof vi.fn<(files: FileList) => void>>
  let disabled: boolean

  beforeEach(() => {
    disabled = false
    onDropFiles = vi.fn<(files: FileList) => void>()
  })

  it('tracks nested dragenter/dragleave depth before clearing isDraggingOver', () => {
    const drop = useFileDrop({
      isDisabled: () => disabled,
      onDropFiles,
    })

    const dragEvent = createMockDragEvent({ types: ['Files'] })

    drop.onDragEnter(dragEvent)
    expect(drop.isDraggingOver.value).toBe(true)

    drop.onDragEnter(dragEvent)
    expect(drop.isDraggingOver.value).toBe(true)

    drop.onDragLeave(dragEvent)
    expect(drop.isDraggingOver.value).toBe(true)

    drop.onDragLeave(dragEvent)
    expect(drop.isDraggingOver.value).toBe(false)
  })

  it('ignores non-file drag events where dataTransfer.types excludes Files', () => {
    const drop = useFileDrop({
      isDisabled: () => disabled,
      onDropFiles,
    })

    const textDrag = createMockDragEvent({ types: ['text/plain'] })
    const noDataTransferDrag = createMockDragEvent({ hasDataTransfer: false })

    drop.onDragEnter(textDrag)
    drop.onDragOver(textDrag)
    drop.onDragEnter(noDataTransferDrag)
    expect(drop.isDraggingOver.value).toBe(false)

    // Ensure non-file dragleave does not decrement valid file drag depth
    const fileDrag = createMockDragEvent({ types: ['Files'] })
    drop.onDragEnter(fileDrag)
    drop.onDragLeave(textDrag)
    expect(drop.isDraggingOver.value).toBe(true)
  })

  it('blocks onDragEnter, onDragOver, and onDrop when isDisabled returns true', () => {
    disabled = true
    const drop = useFileDrop({
      isDisabled: () => disabled,
      onDropFiles,
    })

    const file = new File(['{}'], 'Streaming_History_Audio_2025.json', { type: 'application/json' })
    const dragEvent = createMockDragEvent({ types: ['Files'], files: [file] })

    drop.onDragEnter(dragEvent)
    expect(drop.isDraggingOver.value).toBe(false)

    drop.onDragOver(dragEvent)
    expect(drop.isDraggingOver.value).toBe(false)

    drop.onDrop(dragEvent)
    expect(drop.isDraggingOver.value).toBe(false)
    expect(onDropFiles).not.toHaveBeenCalled()
  })

  it('resets isDraggingOver on onDrop and calls onDropFiles only when files.length > 0', () => {
    const drop = useFileDrop({
      isDisabled: () => disabled,
      onDropFiles,
    })

    const file = new File(['{}'], 'Streaming_History_Audio_2025.json', { type: 'application/json' })
    const dropWithFiles = createMockDragEvent({ types: ['Files'], files: [file] })

    drop.onDragEnter(dropWithFiles)
    expect(drop.isDraggingOver.value).toBe(true)

    drop.onDrop(dropWithFiles)
    expect(drop.isDraggingOver.value).toBe(false)
    expect(onDropFiles).toHaveBeenCalledTimes(1)
    expect(onDropFiles).toHaveBeenCalledWith(dropWithFiles.dataTransfer!.files)

    const emptyDrop = createMockDragEvent({ types: ['Files'], files: [] })
    drop.onDragEnter(emptyDrop)
    expect(drop.isDraggingOver.value).toBe(true)

    drop.onDrop(emptyDrop)
    expect(drop.isDraggingOver.value).toBe(false)
    expect(onDropFiles).toHaveBeenCalledTimes(1)
  })

  it('resetDragState resets both dragDepth and isDraggingOver', () => {
    const drop = useFileDrop({
      isDisabled: () => disabled,
      onDropFiles,
    })

    const dragEvent = createMockDragEvent({ types: ['Files'] })

    drop.onDragEnter(dragEvent)
    drop.onDragEnter(dragEvent)
    expect(drop.isDraggingOver.value).toBe(true)

    drop.resetDragState()
    expect(drop.isDraggingOver.value).toBe(false)

    // Verify internal dragDepth was reset to 0: a single enter + single leave returns to false
    drop.onDragEnter(dragEvent)
    expect(drop.isDraggingOver.value).toBe(true)
    drop.onDragLeave(dragEvent)
    expect(drop.isDraggingOver.value).toBe(false)
  })
})
