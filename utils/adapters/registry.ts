import { spotifyAdapter } from './spotify'
import {
  AdapterParseError,
  type AdapterInputFile,
  type AdapterProgressCallback,
  type MusicHistoryAdapter,
  type NormalizedArchive,
} from './types'

const registeredAdapters: MusicHistoryAdapter[] = [spotifyAdapter]

/**
 * Register an additional platform adapter (e.g. Apple Music, YouTube Music, Last.fm).
 * Adapters registered later are evaluated after earlier ones unless prepended.
 */
export function registerAdapter(adapter: MusicHistoryAdapter): void {
  const existingIdx = registeredAdapters.findIndex((a) => a.id === adapter.id)
  if (existingIdx >= 0) {
    registeredAdapters[existingIdx] = adapter
  } else {
    registeredAdapters.push(adapter)
  }
}

export function unregisterAdapter(adapterId: string): boolean {
  const idx = registeredAdapters.findIndex((a) => a.id === adapterId)
  if (idx < 0) return false
  registeredAdapters.splice(idx, 1)
  return true
}

export function getRegisteredAdapters(): readonly MusicHistoryAdapter[] {
  return registeredAdapters
}

export function getAcceptedFileExtensions(): string {
  const set = new Set<string>()
  for (const adapter of registeredAdapters) {
    for (const ext of adapter.acceptedExtensions) {
      set.add(ext)
    }
  }
  return Array.from(set).join(',')
}

/**
 * Inspect and parse dropped/selected files using the first matching platform adapter.
 */
export async function parseFilesWithAdapters(
  files: readonly AdapterInputFile[],
  onProgress?: AdapterProgressCallback,
): Promise<NormalizedArchive> {
  if (files.length === 0) {
    throw new AdapterParseError('Expected Streaming_History_Audio_*.json or your Spotify ZIP.')
  }

  const matching = registeredAdapters.filter((adapter) => adapter.canHandle(files))
  if (matching.length === 0) {
    throw new AdapterParseError('Expected Streaming_History_Audio_*.json or your Spotify ZIP.')
  }

  let lastError: unknown = null
  for (const adapter of matching) {
    try {
      return await adapter.parse(files, onProgress)
    } catch (err) {
      lastError = err
    }
  }

  if (lastError instanceof AdapterParseError) {
    throw lastError
  }
  throw new AdapterParseError('Expected Streaming_History_Audio_*.json or your Spotify ZIP.')
}
