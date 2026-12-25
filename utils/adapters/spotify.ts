import { unzipSync, strFromU8 } from 'fflate'
import {
  AdapterParseError,
  DEFAULT_EXPECTED_FORMAT_HINT,
  type AdapterInputFile,
  type AdapterProgressCallback,
  type MusicHistoryAdapter,
  type NormalizedArchive,
  type NormalizedPlay,
} from './types'
import { MAX_UNZIPPED_JSON_BYTES } from './uploadGuard'

/** Minimum play duration to count as an intentional listen (30 seconds) */
export const MIN_PLAY_DURATION_MS = 30_000

interface SpotifyExtendedRecord {
  ts?: unknown
  ms_played?: unknown
  master_metadata_track_name?: unknown
  master_metadata_album_artist_name?: unknown
  master_metadata_album_album_name?: unknown
  episode_name?: unknown
  episode_show_name?: unknown
  spotify_episode_uri?: unknown
  audiobook_title?: unknown
  audiobook_uri?: unknown
  skipped?: unknown
  reason_end?: unknown
}

interface SpotifyBasicRecord {
  endTime?: unknown
  artistName?: unknown
  trackName?: unknown
  msPlayed?: unknown
}

type RawSpotifyRecord = SpotifyExtendedRecord & SpotifyBasicRecord

const SPOTIFY_JSON_FILENAME_RE =
  /^(?:streaming_history_audio|streaminghistory_music|streaminghistory\d*|endsong_\d*).*\.json$/i

const SPOTIFY_NON_MUSIC_FILENAME_RE =
  /(?:streaming_history_video|streaminghistory_podcast|streaminghistory_audiobook)/i

export function isCandidateSpotifyJsonName(filename: string): boolean {
  // Ignore macOS AppleDouble resource forks and hidden metadata paths inside ZIP archives
  if (filename.includes('__MACOSX/') || filename.includes('__MACOSX\\')) return false
  const base = filename.split(/[\\/]/).pop() ?? filename
  if (base.startsWith('.')) return false
  if (!base.toLowerCase().endsWith('.json')) return false
  if (SPOTIFY_NON_MUSIC_FILENAME_RE.test(base)) return false
  return SPOTIFY_JSON_FILENAME_RE.test(base)
}

/**
 * Parse Spotify basic Account Data UTC timestamp ("YYYY-MM-DD HH:mm" or "YYYY-MM-DD HH:mm:ss")
 * or ISO-8601 Extended History timestamp ("2026-03-14T22:45:12Z") into epoch ms.
 */
export function parseSpotifyTimestamp(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Basic 1-year Account Data format: "2026-03-14 22:45" (stored in UTC without Z suffix)
  const basicMatch = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed)
  if (basicMatch) {
    const year = Number(basicMatch[1])
    const rawMonth = Number(basicMatch[2])
    const day = Number(basicMatch[3])
    const hour = Number(basicMatch[4])
    const minute = Number(basicMatch[5])
    const second = basicMatch[6] ? Number(basicMatch[6]) : 0
    if (
      rawMonth < 1 ||
      rawMonth > 12 ||
      day < 1 ||
      day > 31 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null
    }
    const month = rawMonth - 1
    const ms = Date.UTC(year, month, day, hour, minute, second)
    if (!Number.isFinite(ms)) return null
    const check = new Date(ms)
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month ||
      check.getUTCDate() !== day
    ) {
      return null
    }
    return ms
  }

  // Require an ISO-8601 calendar prefix so V8 Date.parse never accepts arbitrary strings like "Track 1"
  if (!/^\d{4}-\d{2}-\d{2}[T\s]/.test(trimmed)) return null
  const parsed = Date.parse(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

function isExtendedRecord(rec: RawSpotifyRecord): boolean {
  return (
    'ts' in rec ||
    'ms_played' in rec ||
    'master_metadata_track_name' in rec ||
    'episode_name' in rec ||
    'audiobook_title' in rec
  )
}

function isBasicRecord(rec: RawSpotifyRecord): boolean {
  return 'endTime' in rec && ('msPlayed' in rec || 'trackName' in rec || 'artistName' in rec)
}

/**
 * Yield raw UTF-8 JSON buffers one file/entry at a time so large multi-year ZIP exports
 * do not hold all decoded JSON strings simultaneously in heap memory.
 */
function* iterateSpotifyJsonEntries(
  files: readonly AdapterInputFile[],
  onProgress?: AdapterProgressCallback,
): Generator<{ name: string; bytes: Uint8Array; sawNonMusicFile?: boolean }> {
  let cumulativeHeaderBytes = 0
  let cumulativeActualBytes = 0
  const UNZIP_LIMIT_MESSAGE =
    'Unpacked Spotify history exceeds the 500 MB browser memory limit. Unzip the archive and drop a few Streaming_History_Audio_*.json files at a time.'

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!
    const lower = file.name.toLowerCase()

    if (lower.endsWith('.zip')) {
      onProgress?.({
        phase: 'extracting',
        playsRead: 0,
        filesProcessed: i,
        totalFiles: files.length,
        message: 'Unpacking Spotify archive locally…',
      })

      let entries: Record<string, Uint8Array>
      try {
        entries = unzipSync(file.data, {
          filter(entry) {
            if (!isCandidateSpotifyJsonName(entry.name)) return false
            cumulativeHeaderBytes += Math.max(entry.originalSize || 0, entry.size || 0)
            if (cumulativeHeaderBytes > MAX_UNZIPPED_JSON_BYTES) {
              throw new AdapterParseError(UNZIP_LIMIT_MESSAGE)
            }
            return true
          },
        })
      } catch (err) {
        if (err instanceof AdapterParseError) throw err
        throw new AdapterParseError(
          `Could not unpack “${file.name}”—the ZIP archive appears corrupted or incomplete.`,
        )
      }

      for (const [entryName, bytes] of Object.entries(entries)) {
        if (bytes.byteLength > 0) {
          cumulativeActualBytes += bytes.byteLength
          if (cumulativeActualBytes > MAX_UNZIPPED_JSON_BYTES) {
            throw new AdapterParseError(UNZIP_LIMIT_MESSAGE)
          }
          yield { name: entryName, bytes }
        }
      }
    } else if (lower.endsWith('.json')) {
      const base = file.name.split(/[\\/]/).pop() ?? file.name
      if (base.startsWith('.')) continue
      if (SPOTIFY_NON_MUSIC_FILENAME_RE.test(base)) {
        yield { name: file.name, bytes: new Uint8Array(0), sawNonMusicFile: true }
        continue
      }
      yield { name: file.name, bytes: file.data }
    }
  }
}

export const spotifyAdapter: MusicHistoryAdapter = {
  id: 'spotify',
  name: 'Spotify',
  acceptedExtensions: ['.zip', '.json'],
  expectedFormatHint: DEFAULT_EXPECTED_FORMAT_HINT,

  canHandle(files) {
    if (files.length === 0) return false
    return files.some((f) => {
      const lower = f.name.toLowerCase()
      return lower.endsWith('.zip') || lower.endsWith('.json')
    })
  },

  parse(files, onProgress): NormalizedArchive {
    const plays: NormalizedPlay[] = []
    let skippedFilteredCount = 0
    let nonMusicFilteredCount = 0
    let recognizedAnySpotifySchema = false
    let sawOnlyNonMusicFiles = false
    let jsonFileCount = 0
    const malformedJsonFiles: string[] = []

    for (const entry of iterateSpotifyJsonEntries(files, onProgress)) {
      if (entry.sawNonMusicFile) {
        sawOnlyNonMusicFiles = true
        continue
      }

      jsonFileCount++
      let parsedJson: unknown
      try {
        parsedJson = JSON.parse(strFromU8(entry.bytes))
      } catch {
        const shortName = entry.name.split(/[\\/]/).pop() ?? entry.name
        malformedJsonFiles.push(shortName)
        continue
      }

      if (!Array.isArray(parsedJson)) continue
      if (isCandidateSpotifyJsonName(entry.name)) {
        recognizedAnySpotifySchema = true
      }

      for (let rIdx = 0; rIdx < parsedJson.length; rIdx++) {
        const item = parsedJson[rIdx] as RawSpotifyRecord | null
        if (!item || typeof item !== 'object') continue

        if (isExtendedRecord(item)) {
          recognizedAnySpotifySchema = true

          // Filter out podcasts and audiobooks automatically
          if (
            item.episode_name != null ||
            item.episode_show_name != null ||
            item.spotify_episode_uri != null ||
            item.audiobook_title != null ||
            item.audiobook_uri != null
          ) {
            nonMusicFilteredCount++
            continue
          }

          const msPlayed =
            typeof item.ms_played === 'number' ? item.ms_played : Number(item.ms_played)
          if (!Number.isFinite(msPlayed) || msPlayed < MIN_PLAY_DURATION_MS) {
            skippedFilteredCount++
            continue
          }

          const trackName =
            typeof item.master_metadata_track_name === 'string'
              ? item.master_metadata_track_name.trim()
              : ''
          const artistName =
            typeof item.master_metadata_album_artist_name === 'string'
              ? item.master_metadata_album_artist_name.trim()
              : ''

          if (!trackName || !artistName) {
            nonMusicFilteredCount++
            continue
          }

          const tsRaw = typeof item.ts === 'string' ? item.ts : ''
          const ts = parseSpotifyTimestamp(tsRaw)
          if (ts === null) continue

          const albumRaw =
            typeof item.master_metadata_album_album_name === 'string'
              ? item.master_metadata_album_album_name.trim()
              : ''
          const albumName = albumRaw.length > 0 ? albumRaw : null

          const hasSkipSignal =
            typeof item.skipped === 'boolean' || typeof item.reason_end === 'string'
          const skipped = hasSkipSignal
            ? item.skipped === true ||
              item.reason_end === 'fwdbtn' ||
              item.reason_end === 'backbtn'
            : undefined

          plays.push({
            ts,
            msPlayed,
            artistName,
            trackName,
            albumName,
            ...(skipped !== undefined ? { skipped } : {}),
          })
        } else if (isBasicRecord(item)) {
          recognizedAnySpotifySchema = true

          const msPlayed =
            typeof item.msPlayed === 'number' ? item.msPlayed : Number(item.msPlayed)
          if (!Number.isFinite(msPlayed) || msPlayed < MIN_PLAY_DURATION_MS) {
            skippedFilteredCount++
            continue
          }

          const trackName = typeof item.trackName === 'string' ? item.trackName.trim() : ''
          const artistName = typeof item.artistName === 'string' ? item.artistName.trim() : ''
          if (!trackName || !artistName) {
            nonMusicFilteredCount++
            continue
          }

          const endTimeRaw = typeof item.endTime === 'string' ? item.endTime : ''
          const ts = parseSpotifyTimestamp(endTimeRaw)
          if (ts === null) continue

          plays.push({
            ts,
            msPlayed,
            artistName,
            trackName,
            albumName: null,
          })
        }

        if (plays.length > 0 && plays.length % 4000 === 0) {
          onProgress?.({
            phase: 'parsing',
            playsRead: plays.length,
            filesProcessed: jsonFileCount,
            totalFiles: Math.max(files.length, jsonFileCount),
            message: `Reading ${plays.length.toLocaleString('en-US')} plays locally…`,
          })
        }
      }
    }

    if (plays.length === 0) {
      if (malformedJsonFiles.length > 0 && !recognizedAnySpotifySchema) {
        throw new AdapterParseError(
          `Could not parse JSON in “${malformedJsonFiles[0]}”—the file appears corrupted or truncated.`,
        )
      }
      if (recognizedAnySpotifySchema || sawOnlyNonMusicFiles) {
        throw new AdapterParseError(
          'No music plays over 30 seconds found in this archive (podcasts, audiobooks, and brief skips are excluded). Drop Streaming_History_Audio_*.json or your full Spotify ZIP.',
        )
      }
      throw new AdapterParseError(this.expectedFormatHint)
    }

    onProgress?.({
      phase: 'normalizing',
      playsRead: plays.length,
      filesProcessed: jsonFileCount,
      totalFiles: jsonFileCount,
      message: `Sorting ${plays.length.toLocaleString('en-US')} plays locally…`,
    })

    // Deterministic sort with full tie-breakers so identical plays (including minute-granularity
    // basic Account Data timestamps) always sit adjacent for O(n) deduplication
    plays.sort(
      (a, b) =>
        a.ts - b.ts ||
        a.artistName.localeCompare(b.artistName) ||
        a.trackName.localeCompare(b.trackName) ||
        a.msPlayed - b.msPlayed ||
        (b.albumName ? 1 : 0) - (a.albumName ? 1 : 0) ||
        (b.skipped !== undefined ? 1 : 0) - (a.skipped !== undefined ? 1 : 0),
    )

    // Deduplicate identical entries when overlapping JSON dumps are dropped together
    const deduped: NormalizedPlay[] = []
    for (let i = 0; i < plays.length; i++) {
      const curr = plays[i]!
      const prev = deduped[deduped.length - 1]
      if (
        prev &&
        prev.ts === curr.ts &&
        prev.msPlayed === curr.msPlayed &&
        prev.trackName === curr.trackName &&
        prev.artistName === curr.artistName
      ) {
        continue
      }
      deduped.push(curr)
    }

    const yearsSet = new Set<number>()
    let totalMs = 0
    let dedupedWithAlbum = 0

    for (let i = 0; i < deduped.length; i++) {
      const p = deduped[i]!
      // Convert UTC timestamp to local browser calendar year
      yearsSet.add(new Date(p.ts).getFullYear())
      totalMs += p.msPlayed
      if (p.albumName) dedupedWithAlbum++
    }

    const availableYears = Array.from(yearsSet).sort((a, b) => a - b)
    const hasAlbumMetadata = deduped.length > 0 && dedupedWithAlbum / deduped.length >= 0.15

    const sourceLabel =
      files.length === 1
        ? files[0]!.name
        : `Spotify Archive (${jsonFileCount} history ${jsonFileCount === 1 ? 'file' : 'files'})`

    return {
      id: `spotify-${Date.now()}`,
      platformId: this.id,
      platformName: this.name,
      importedAt: Date.now(),
      sourceLabel,
      hasAlbumMetadata,
      availableYears,
      plays: deduped,
      stats: {
        totalPlays: deduped.length,
        totalMinutes: Math.round(totalMs / 60_000),
        skippedFilteredCount,
        nonMusicFilteredCount,
      },
    }
  },
}
