import { AdapterParseError, DEFAULT_EXPECTED_FORMAT_HINT } from './types'

/** Maximum combined raw file size accepted in a single browser drop (500 MB) */
export const MAX_UPLOAD_TOTAL_BYTES = 500 * 1024 * 1024

/** Maximum cumulative uncompressed JSON size unpacked from ZIP archives (500 MB zip-bomb guard) */
export const MAX_UNZIPPED_JSON_BYTES = 500 * 1024 * 1024

/** Default inactivity timeout if parsing stalls without emitting progress (45 seconds) */
export const DEFAULT_PARSE_INACTIVITY_TIMEOUT_MS = 45_000

/** Hard upper ceiling for any single parse operation (2 minutes) */
export const DEFAULT_PARSE_MAX_TOTAL_TIMEOUT_MS = 120_000

/** Timeout for reading raw bytes from disk / cloud-synced file handles (30 seconds) */
export const DEFAULT_FILE_READ_TIMEOUT_MS = 30_000

export interface CandidateFileMeta {
  name: string
  size: number
}

/**
 * Filter file-like items by case-insensitive suffix match against accepted extensions.
 */
export function filterAcceptedFiles<T extends { name: string }>(
  files: readonly T[],
  acceptedExtensions: readonly string[],
): T[] {
  if (files.length === 0 || acceptedExtensions.length === 0) return []
  const normalizedExts = acceptedExtensions.map((ext) => ext.toLowerCase())
  return files.filter((file) => {
    const lower = file.name.toLowerCase()
    return normalizedExts.some((ext) => lower.endsWith(ext))
  })
}

/**
 * Validate file extensions, empty/folder drops, and memory bounds before allocating ArrayBuffers.
 */
export function validateCandidateFiles(
  files: readonly CandidateFileMeta[],
  acceptedExtensions: readonly string[],
): void {
  if (files.length === 0) return

  const matchingFiles = filterAcceptedFiles(files, acceptedExtensions)

  if (matchingFiles.length === 0) {
    const sample = files[0]!.name || 'selected item'
    // Folders dropped from OS file managers often have no extension and size 0
    if (!sample.includes('.') && files[0]!.size === 0) {
      throw new AdapterParseError(
        `“${sample}” looks like a folder. Drop your Spotify .zip archive or select the Streaming_History_Audio_*.json files inside the folder.`,
      )
    }
    throw new AdapterParseError(
      `Unsupported file “${sample}”. ${DEFAULT_EXPECTED_FORMAT_HINT}`,
    )
  }

  const nonEmptyMatching = matchingFiles.filter((f) => f.size > 0)
  if (nonEmptyMatching.length === 0) {
    const label = matchingFiles.length === 1 ? `“${matchingFiles[0]!.name}” is` : 'The selected files are'
    throw new AdapterParseError(
      `${label} empty (0 bytes). Drop a valid Streaming_History_Audio_*.json or your Spotify ZIP.`,
    )
  }

  const totalBytes = nonEmptyMatching.reduce((sum, f) => sum + f.size, 0)
  if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
    const sizeMb = Math.round(totalBytes / (1024 * 1024))
    throw new AdapterParseError(
      `Selected archive (${sizeMb} MB) exceeds the 500 MB browser memory limit. Unzip it and drop a few Streaming_History_Audio_*.json files at a time.`,
    )
  }
}

export interface ParseWatchdogOptions {
  inactivityMs?: number
  maxTotalMs?: number
  timeoutMessage?: string
  onTimeout?: () => void
}

/**
 * Execute an async task under both an inactivity heartbeat timer and a hard total deadline.
 * Calling `heartbeat()` resets the inactivity timer while steady progress is being made.
 */
export function withParseTimeout<T>(
  task: (heartbeat: () => void) => Promise<T>,
  options: ParseWatchdogOptions = {},
): Promise<T> {
  const inactivityMs = options.inactivityMs ?? DEFAULT_PARSE_INACTIVITY_TIMEOUT_MS
  const maxTotalMs = options.maxTotalMs ?? DEFAULT_PARSE_MAX_TOTAL_TIMEOUT_MS
  const timeoutMessage =
    options.timeoutMessage ??
    'Parsing timed out—the archive took too long to process. Try dropping individual Streaming_History_Audio_*.json files instead.'

  return new Promise<T>((resolve, reject) => {
    let settled = false
    let inactivityTimer: ReturnType<typeof setTimeout> | null = null
    let maxTimer: ReturnType<typeof setTimeout> | null = null

    const clearTimers = () => {
      if (inactivityTimer !== null) {
        clearTimeout(inactivityTimer)
        inactivityTimer = null
      }
      if (maxTimer !== null) {
        clearTimeout(maxTimer)
        maxTimer = null
      }
    }

    const triggerTimeout = () => {
      if (settled) return
      settled = true
      clearTimers()
      options.onTimeout?.()
      reject(new AdapterParseError(timeoutMessage))
    }

    const resetInactivity = () => {
      if (settled) return
      if (inactivityTimer !== null) clearTimeout(inactivityTimer)
      inactivityTimer = setTimeout(triggerTimeout, inactivityMs)
    }

    resetInactivity()
    maxTimer = setTimeout(triggerTimeout, maxTotalMs)

    task(resetInactivity).then(
      (result) => {
        if (settled) return
        settled = true
        clearTimers()
        resolve(result)
      },
      (err) => {
        if (settled) return
        settled = true
        clearTimers()
        reject(err)
      },
    )
  })
}
