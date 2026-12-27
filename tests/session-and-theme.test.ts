import { afterEach, describe, expect, it, vi } from 'vitest'
import { strToU8 } from 'fflate'
import { triggerBlobDownload } from '../app/utils/poster/download'
import { useArchiveSession } from '../app/composables/useArchiveSession'
import { useThemeMode } from '../app/composables/useThemeMode'
import type { NormalizedArchive } from '../app/utils/adapters/types'

describe('useArchiveSession & race guards', () => {
  const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const origIdb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')

  afterEach(async () => {
    if (origWin) Object.defineProperty(globalThis, 'window', origWin)
    else delete (globalThis as { window?: unknown }).window
    if (origIdb) Object.defineProperty(globalThis, 'indexedDB', origIdb)
    else delete (globalThis as { indexedDB?: unknown }).indexedDB

    const session = useArchiveSession()
    await session.clearSessionData()
    session.customTitle.value = ''
  })

  it('prevents slow hydrateFromIndexedDB from overwriting an active demo or uploaded archive', async () => {
    let triggerIdbOpen: (() => void) | null = null

    const delayedIdb = {
      open() {
        const req: {
          result: unknown
          error: null
          onupgradeneeded: (() => void) | null
          onsuccess: (() => void) | null
          onerror: (() => void) | null
          onblocked: (() => void) | null
        } = {
          result: null,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        }
        req.result = {
          objectStoreNames: { contains: () => true },
          transaction: () => ({
            onerror: null,
            onabort: null,
            oncomplete: null,
            objectStore: () => ({
              get: () => {
                const getReq: { result: NormalizedArchive; onsuccess: (() => void) | null } = {
                  result: {
                    id: 'stale-cached',
                    platformId: 'spotify',
                    platformName: 'Spotify',
                    importedAt: 1,
                    sourceLabel: 'Stale Cached Archive',
                    hasAlbumMetadata: true,
                    availableYears: [2024],
                    plays: [
                      {
                        ts: Date.UTC(2024, 5, 1, 12, 0, 0),
                        msPlayed: 180_000,
                        artistName: 'Cached Artist',
                        trackName: 'Cached Song',
                        albumName: 'Cached Album',
                      },
                    ],
                    stats: {
                      totalPlays: 1,
                      totalMinutes: 3,
                      skippedFilteredCount: 0,
                      nonMusicFilteredCount: 0,
                    },
                  },
                  onsuccess: null,
                }
                queueMicrotask(() => getReq.onsuccess?.())
                return getReq
              },
              delete: () => ({}),
            }),
          }),
          close() {},
        }
        triggerIdbOpen = () => req.onsuccess?.()
        return req
      },
    } as unknown as IDBFactory

    Object.defineProperty(globalThis, 'window', { value: {}, configurable: true })
    Object.defineProperty(globalThis, 'indexedDB', { value: delayedIdb, configurable: true })

    const session = useArchiveSession()
    const hydratePromise = session.hydrateFromIndexedDB()

    session.loadDemoData()
    expect(session.activeArchive.value?.isDemo).toBe(true)

    triggerIdbOpen!()
    await hydratePromise

    expect(session.activeArchive.value?.isDemo).toBe(true)
    expect(session.activeArchive.value?.sourceLabel).toContain('Demo')
  })

  it('tracks isHydratingArchive when a cached archive hint is present and clears it on finish', async () => {
    const storage = new Map<string, string>([['vinyl-has-cached-archive', '1']])
    const dataset: Record<string, string> = { hasArchive: 'true' }
    let resolveGet: (() => void) | null = null

    const mockIdb = {
      open() {
        const req: {
          result: unknown
          error: null
          onupgradeneeded: (() => void) | null
          onsuccess: (() => void) | null
          onerror: (() => void) | null
          onblocked: (() => void) | null
        } = {
          result: null,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        }
        req.result = {
          objectStoreNames: { contains: () => true },
          transaction: () => ({
            onerror: null,
            onabort: null,
            oncomplete: null,
            objectStore: () => ({
              get: () => {
                const getReq: { result: undefined; onsuccess: (() => void) | null } = {
                  result: undefined,
                  onsuccess: null,
                }
                resolveGet = () => getReq.onsuccess?.()
                return getReq
              },
              delete: () => ({}),
            }),
          }),
          close() {},
        }
        queueMicrotask(() => req.onsuccess?.())
        return req
      },
    } as unknown as IDBFactory

    const origDoc = Object.getOwnPropertyDescriptor(globalThis, 'document')
    Object.defineProperty(globalThis, 'document', {
      value: { documentElement: { dataset } },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => storage.set(k, v),
          removeItem: (k: string) => storage.delete(k),
        },
      },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'indexedDB', { value: mockIdb, configurable: true })

    try {
      const session = useArchiveSession()
      const hydratePromise = session.hydrateFromIndexedDB()
      expect(session.isHydratingArchive.value).toBe(true)

      await Promise.resolve()
      await Promise.resolve()
      resolveGet?.()
      await hydratePromise

      expect(session.isHydratingArchive.value).toBe(false)
      expect(storage.has('vinyl-has-cached-archive')).toBe(false)
      expect(dataset.hasArchive).toBeUndefined()
    } finally {
      if (origDoc) Object.defineProperty(globalThis, 'document', origDoc)
      else delete (globalThis as { document?: unknown }).document
    }
  })

  it('parses uploaded JSON files via main-thread fallback and applies title presentation cleanly', async () => {
    const session = useArchiveSession()
    const payload = JSON.stringify([
      {
        ts: '2026-04-12T19:00:00Z',
        ms_played: 240_000,
        master_metadata_track_name: 'May Ninth',
        master_metadata_album_artist_name: 'Khruangbin',
        master_metadata_album_album_name: 'A LA SALA',
      },
    ])
    const file = new File([strToU8(payload)], 'Streaming_History_Audio_2026_0.json', {
      type: 'application/json',
    })

    await session.parseUploadedFiles([file])

    expect(session.isParsing.value).toBe(false)
    expect(session.parseErrorMessage.value).toBe('')
    expect(session.activeArchive.value?.plays).toHaveLength(1)
    expect(session.defaultPosterTitle.value).toBe('HOW 2026 SOUNDED')
    expect(session.posterData.value?.theme).toBe('light')

    session.customTitle.value = 'Spring Rotation'
    expect(session.posterData.value?.headerTitle).toBe('Spring Rotation')
  })
})

describe('useThemeMode & triggerBlobDownload', () => {
  it('toggles theme preference and updates DOM dataset and meta theme-color', () => {
    const origDoc = Object.getOwnPropertyDescriptor(globalThis, 'document')
    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window')
    const metaAttrs = new Map<string, string>()
    const dataset: Record<string, string> = {}
    const storage = new Map<string, string>()

    Object.defineProperty(globalThis, 'document', {
      value: {
        documentElement: { dataset },
        querySelector: () => ({
          setAttribute: (k: string, v: string) => metaAttrs.set(k, v),
        }),
      },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => storage.set(k, v),
        },
        matchMedia: () => ({
          matches: false,
          addEventListener: () => {},
        }),
      },
      configurable: true,
    })

    try {
      const theme = useThemeMode()
      theme.setThemePreference('dark')
      expect(theme.resolvedTheme.value).toBe('dark')
      expect(dataset.theme).toBe('dark')
      expect(storage.get('vinyl-theme-preference')).toBe('dark')

      theme.toggleTheme()
      expect(theme.resolvedTheme.value).toBe('light')
      expect(dataset.theme).toBe('light')
    } finally {
      if (origDoc) Object.defineProperty(globalThis, 'document', origDoc)
      else delete (globalThis as { document?: unknown }).document
      if (origWin) Object.defineProperty(globalThis, 'window', origWin)
      else delete (globalThis as { window?: unknown }).window
    }
  })

  it('triggers anchor download and revokes blob URL after timeout', () => {
    vi.useFakeTimers()
    const origDoc = Object.getOwnPropertyDescriptor(globalThis, 'document')
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-poster')
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    let clicked = false
    const linkObj = {
      href: '',
      download: '',
      click: () => {
        clicked = true
      },
    }

    Object.defineProperty(globalThis, 'document', {
      value: {
        createElement: () => linkObj,
        body: {
          appendChild: vi.fn(),
          removeChild: vi.fn(),
        },
      },
      configurable: true,
    })

    try {
      triggerBlobDownload(new Blob(['svg']), 'how-2026-sounded-vector.svg')
      expect(clicked).toBe(true)
      expect(linkObj.download).toBe('how-2026-sounded-vector.svg')
      expect(revokeSpy).not.toHaveBeenCalled()
      vi.advanceTimersByTime(5000)
      expect(revokeSpy).toHaveBeenCalledWith('blob:test-poster')
    } finally {
      vi.useRealTimers()
      createSpy.mockRestore()
      revokeSpy.mockRestore()
      if (origDoc) Object.defineProperty(globalThis, 'document', origDoc)
      else delete (globalThis as { document?: unknown }).document
    }
  })
})
