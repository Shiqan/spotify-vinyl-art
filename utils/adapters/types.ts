export interface NormalizedPlay {
  /** Store the UTC timestamp in milliseconds. Group plays in local browser time. */
  ts: number
  /** Store the play duration in milliseconds. Keep plays of 30,000 ms or more. */
  msPlayed: number
  artistName: string
  trackName: string
  albumName: string | null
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
  /** Set to false to show Top Tracks instead of Top Albums. */
  hasAlbumMetadata: boolean
  availableYears: number[]
  plays: NormalizedPlay[]
  stats: ArchiveImportStats
  /** Set to true for synthetic demo data. Do not save demo data to IndexedDB. */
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

export const DEFAULT_EXPECTED_FORMAT_HINT =
  'Expected Streaming_History_Audio_*.json or your Spotify ZIP.'

export class AdapterParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdapterParseError'
  }
}

export interface MusicHistoryAdapter {
  readonly id: string
  readonly name: string
  readonly acceptedExtensions: readonly string[]
  readonly expectedFormatHint: string

  canHandle(files: readonly { name: string }[]): boolean

  /**
   * Convert raw files into a NormalizedArchive.
   * Do not use DOM APIs because Workers call this method.
   */
  parse(
    files: readonly AdapterInputFile[],
    onProgress?: AdapterProgressCallback,
  ): Promise<NormalizedArchive> | NormalizedArchive
}
