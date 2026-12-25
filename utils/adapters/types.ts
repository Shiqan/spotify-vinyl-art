export interface NormalizedPlay {
  /** Unix epoch timestamp in milliseconds (UTC instant; bucketed in local browser time) */
  ts: number
  /** Playback duration in milliseconds (filtered to >= 30,000 ms) */
  msPlayed: number
  /** Primary artist name */
  artistName: string
  /** Track title */
  trackName: string
  /** Album title, or null if the source export omits album metadata */
  albumName: string | null
  /** Optional skip indicator derived from Spotify Extended Streaming History (`skipped` / `reason_end`) */
  skipped?: boolean
}

export interface ArchiveImportStats {
  totalPlays: number
  totalMinutes: number
  skippedFilteredCount: number
  nonMusicFilteredCount: number
}

export interface NormalizedArchive {
  id: string
  platformId: string
  platformName: string
  importedAt: number
  sourceLabel: string
  /** True when album metadata is available; false switches 'Top Albums' UI to 'Top Tracks' */
  hasAlbumMetadata: boolean
  /** Distinct calendar years present in local browser time, sorted ascending */
  availableYears: number[]
  /** Chronologically sorted music plays */
  plays: NormalizedPlay[]
  stats: ArchiveImportStats
  /** True only for the built-in synthetic demo dataset (not persisted to IndexedDB) */
  isDemo?: boolean
}

export interface AdapterInputFile {
  name: string
  data: Uint8Array
}

export interface AdapterParseProgress {
  phase: 'extracting' | 'parsing' | 'normalizing'
  playsRead: number
  filesProcessed: number
  totalFiles: number
  message: string
}

export type AdapterProgressCallback = (progress: AdapterParseProgress) => void

/** Default format hint shown when uploaded files do not match a supported music history export */
export const DEFAULT_EXPECTED_FORMAT_HINT =
  'Expected Streaming_History_Audio_*.json or your Spotify ZIP.'

export class AdapterParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdapterParseError'
  }
}

/**
 * Generic contract for any music streaming platform history importer
 * (e.g. Spotify, Apple Music, YouTube/Google Music, Last.fm).
 */
export interface MusicHistoryAdapter {
  /** Stable machine identifier, e.g. 'spotify', 'apple-music', 'youtube-music' */
  readonly id: string
  /** Human-readable platform name */
  readonly name: string
  /** File extensions accepted by the file picker, e.g. ['.json', '.zip'] */
  readonly acceptedExtensions: readonly string[]
  /** Short format hint used in inline validation errors */
  readonly expectedFormatHint: string

  /**
   * Fast filename/header inspection to determine whether this adapter can parse the dropped files.
   */
  canHandle(files: readonly { name: string }[]): boolean

  /**
   * Parse one or more raw user files into a canonical `NormalizedArchive`.
   * Implementations must be pure (Worker-safe, no DOM dependencies).
   */
  parse(
    files: readonly AdapterInputFile[],
    onProgress?: AdapterProgressCallback,
  ): Promise<NormalizedArchive> | NormalizedArchive
}
