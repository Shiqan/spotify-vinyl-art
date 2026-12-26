import { describe, expect, it, vi } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import {
  isCandidateSpotifyJsonName,
  parseSpotifyTimestamp,
  spotifyAdapter,
} from '../app/utils/adapters/spotify'
import {
  getRegisteredAdapters,
  parseFilesWithAdapters,
  registerAdapter,
  unregisterAdapter,
} from '../app/utils/adapters/registry'
import {
  AdapterParseError,
  DEFAULT_EXPECTED_FORMAT_HINT,
  type AdapterParseProgress,
  type MusicHistoryAdapter,
  type NormalizedArchive,
} from '../app/utils/adapters/types'
import { validateCandidateFiles, withParseTimeout } from '../app/utils/adapters/uploadGuard'

function makeDummyArchive(overrides: Partial<NormalizedArchive> = {}): NormalizedArchive {
  return {
    id: 'test-archive',
    platformId: 'test',
    platformName: 'Test Platform',
    importedAt: 1_700_000_000_000,
    sourceLabel: 'test.dat',
    hasAlbumMetadata: true,
    availableYears: [2026],
    plays: [],
    stats: {
      totalPlays: 0,
      totalMinutes: 0,
      skippedFilteredCount: 0,
      nonMusicFilteredCount: 0,
    },
    ...overrides,
  }
}

describe('parseSpotifyTimestamp', () => {
  it('parses basic Account Data format with seconds as UTC', () => {
    expect(parseSpotifyTimestamp('2026-03-14 22:45:19')).toBe(Date.UTC(2026, 2, 14, 22, 45, 19))
  })

  it('parses ISO-8601 timestamps with Z and with timezone offsets', () => {
    expect(parseSpotifyTimestamp('2026-03-14T22:45:19Z')).toBe(Date.parse('2026-03-14T22:45:19Z'))
    expect(parseSpotifyTimestamp('2026-03-14T22:45:19+02:00')).toBe(
      Date.parse('2026-03-14T20:45:19Z'),
    )
    expect(parseSpotifyTimestamp('2026-03-14T22:45:19-05:00')).toBe(
      Date.parse('2026-03-15T03:45:19Z'),
    )
  })

  it('returns null for empty, whitespace-only, out-of-range calendar dates, and non-ISO strings', () => {
    expect(parseSpotifyTimestamp('')).toBeNull()
    expect(parseSpotifyTimestamp('   \t\n  ')).toBeNull()
    expect(parseSpotifyTimestamp('not-a-timestamp')).toBeNull()
    expect(parseSpotifyTimestamp('2026-99-99T99:99:99Z')).toBeNull()
    expect(parseSpotifyTimestamp('2026-99-99 99:99')).toBeNull()
    expect(parseSpotifyTimestamp('2026-02-30 12:00')).toBeNull()
    expect(parseSpotifyTimestamp('2026-13-01 00:00')).toBeNull()
    expect(parseSpotifyTimestamp('2026-03-14 24:00')).toBeNull()
    expect(parseSpotifyTimestamp('2026-03-14 12:60')).toBeNull()
    expect(parseSpotifyTimestamp('Track 1')).toBeNull()
    expect(parseSpotifyTimestamp('1')).toBeNull()
    expect(parseSpotifyTimestamp('2026')).toBeNull()
  })
})

describe('isCandidateSpotifyJsonName', () => {
  it('accepts valid Spotify music history JSON filenames', () => {
    expect(isCandidateSpotifyJsonName('endsong_0.json')).toBe(true)
    expect(isCandidateSpotifyJsonName('StreamingHistory0.json')).toBe(true)
    expect(isCandidateSpotifyJsonName('StreamingHistory_music_1.json')).toBe(true)
  })

  it('rejects non-music exports, __MACOSX Windows paths, dotfiles, and non-JSON files', () => {
    expect(isCandidateSpotifyJsonName('StreamingHistory_podcast_0.json')).toBe(false)
    expect(isCandidateSpotifyJsonName('StreamingHistory_audiobook_0.json')).toBe(false)
    expect(isCandidateSpotifyJsonName('Streaming_History_Video_2025.json')).toBe(false)
    expect(isCandidateSpotifyJsonName('__MACOSX\\foo\\Streaming_History_Audio_0.json')).toBe(false)
    expect(isCandidateSpotifyJsonName('.Streaming_History_Audio_0.json')).toBe(false)
    expect(isCandidateSpotifyJsonName('Spotify Account Data/.endsong_0.json')).toBe(false)
    expect(isCandidateSpotifyJsonName('Streaming_History_Audio_0.txt')).toBe(false)
    expect(isCandidateSpotifyJsonName('endsong_0.csv')).toBe(false)
  })
})

describe('spotifyAdapter.parse', () => {
  it('preserves skip signal from skipped boolean and reason_end values', async () => {
    const records = [
      {
        ts: '2026-03-14T10:00:00Z',
        ms_played: 60_000,
        master_metadata_track_name: 'Track Skipped Bool',
        master_metadata_album_artist_name: 'Artist A',
        master_metadata_album_album_name: 'Album A',
        skipped: true,
      },
      {
        ts: '2026-03-14T10:05:00Z',
        ms_played: 60_000,
        master_metadata_track_name: 'Track Fwd',
        master_metadata_album_artist_name: 'Artist A',
        master_metadata_album_album_name: 'Album A',
        reason_end: 'fwdbtn',
      },
      {
        ts: '2026-03-14T10:10:00Z',
        ms_played: 60_000,
        master_metadata_track_name: 'Track Back',
        master_metadata_album_artist_name: 'Artist A',
        master_metadata_album_album_name: 'Album A',
        reason_end: 'backbtn',
      },
      {
        ts: '2026-03-14T10:15:00Z',
        ms_played: 60_000,
        master_metadata_track_name: 'Track Done',
        master_metadata_album_artist_name: 'Artist A',
        master_metadata_album_album_name: 'Album A',
        reason_end: 'trackdone',
      },
      {
        ts: '2026-03-14T10:20:00Z',
        ms_played: 60_000,
        master_metadata_track_name: 'Track Neither',
        master_metadata_album_artist_name: 'Artist A',
        master_metadata_album_album_name: 'Album A',
      },
    ]

    const archive = await spotifyAdapter.parse([
      { name: 'Streaming_History_Audio_0.json', data: strToU8(JSON.stringify(records)) },
    ])

    expect(archive.plays).toHaveLength(5)
    expect(archive.plays[0]!.skipped).toBe(true)
    expect(archive.plays[1]!.skipped).toBe(true)
    expect(archive.plays[2]!.skipped).toBe(true)
    expect(archive.plays[3]!.skipped).toBe(false)
    expect(archive.plays[4]!.skipped).toBeUndefined()
    expect('skipped' in archive.plays[4]!).toBe(false)
  })

  it('filters records with empty or whitespace track/artist names as nonMusicFilteredCount', async () => {
    const extendedRecords = [
      {
        ts: '2026-03-14T10:00:00Z',
        ms_played: 90_000,
        master_metadata_track_name: '   ',
        master_metadata_album_artist_name: 'Valid Artist',
      },
      {
        ts: '2026-03-14T10:05:00Z',
        ms_played: 90_000,
        master_metadata_track_name: 'Valid Track',
        master_metadata_album_artist_name: '',
      },
      {
        ts: '2026-03-14T10:10:00Z',
        ms_played: 90_000,
        master_metadata_track_name: 'Kept Track',
        master_metadata_album_artist_name: 'Kept Artist',
        master_metadata_album_album_name: 'Kept Album',
      },
    ]

    const basicRecords = [
      {
        endTime: '2026-03-14 11:00',
        msPlayed: 90_000,
        trackName: '   ',
        artistName: 'Basic Artist',
      },
      {
        endTime: '2026-03-14 11:05',
        msPlayed: 90_000,
        trackName: 'Basic Track',
        artistName: '  ',
      },
    ]

    const archive = await spotifyAdapter.parse([
      { name: 'Streaming_History_Audio_0.json', data: strToU8(JSON.stringify(extendedRecords)) },
      { name: 'StreamingHistory_music_0.json', data: strToU8(JSON.stringify(basicRecords)) },
    ])

    expect(archive.plays).toHaveLength(1)
    expect(archive.plays[0]!.trackName).toBe('Kept Track')
    expect(archive.stats.nonMusicFilteredCount).toBe(4)
  })

  it('ignores non-array JSON files and succeeds when one file is malformed JSON and another is valid', async () => {
    const validRecords = [
      {
        ts: '2026-03-14T12:00:00Z',
        ms_played: 180_000,
        master_metadata_track_name: 'Valid Song',
        master_metadata_album_artist_name: 'Valid Artist',
        master_metadata_album_album_name: 'Valid Album',
      },
    ]

    const archive = await spotifyAdapter.parse([
      { name: 'metadata.json', data: strToU8(JSON.stringify({ exportedAt: '2026-03-14' })) },
      { name: 'Streaming_History_Audio_0.json', data: strToU8('{not valid json') },
      { name: 'Streaming_History_Audio_1.json', data: strToU8(JSON.stringify(validRecords)) },
    ])

    expect(archive.plays).toHaveLength(1)
    expect(archive.plays[0]!.trackName).toBe('Valid Song')
  })

  it('invokes onProgress callback during extraction and normalization', async () => {
    const validRecords = [
      {
        ts: '2026-03-14T12:00:00Z',
        ms_played: 180_000,
        master_metadata_track_name: 'Progress Song',
        master_metadata_album_artist_name: 'Progress Artist',
        master_metadata_album_album_name: 'Progress Album',
      },
    ]
    const zipped = zipSync({
      'Spotify Extended Streaming History/Streaming_History_Audio_0.json': strToU8(
        JSON.stringify(validRecords),
      ),
    })

    const events: AdapterParseProgress[] = []
    const onProgress = vi.fn((progress: AdapterParseProgress) => {
      events.push(progress)
    })

    await spotifyAdapter.parse([{ name: 'my_spotify_data.zip', data: zipped }], onProgress)

    expect(onProgress).toHaveBeenCalled()
    expect(events.some((e) => e.phase === 'extracting')).toBe(true)
    expect(events.some((e) => e.phase === 'normalizing' && e.playsRead === 1)).toBe(true)
  })

  it('reports empty-archive guidance on an empty Spotify JSON array [] and preserves album metadata on basic+extended dedupe', async () => {
    await expect(
      parseFilesWithAdapters([
        { name: 'Streaming_History_Audio_2026_0.json', data: strToU8('[]') },
      ]),
    ).rejects.toThrow(/No music plays over 30 seconds/i)

    const basicPlay = [
      {
        endTime: '2026-03-14 22:45',
        artistName: 'Radiohead',
        trackName: 'Reckoner',
        msPlayed: 290_000,
      },
    ]
    const extendedPlay = [
      {
        ts: '2026-03-14T22:45:00Z',
        ms_played: 290_000,
        master_metadata_track_name: 'Reckoner',
        master_metadata_album_artist_name: 'Radiohead',
        master_metadata_album_album_name: 'In Rainbows',
        skipped: false,
      },
    ]

    const merged = await spotifyAdapter.parse([
      { name: 'StreamingHistory_music_0.json', data: strToU8(JSON.stringify(basicPlay)) },
      { name: 'Streaming_History_Audio_0.json', data: strToU8(JSON.stringify(extendedPlay)) },
    ])

    expect(merged.plays).toHaveLength(1)
    expect(merged.plays[0]?.albumName).toBe('In Rainbows')
    expect(merged.plays[0]?.skipped).toBe(false)
    expect(merged.hasAlbumMetadata).toBe(true)
  })
})

describe('adapter registry', () => {
  it('registerAdapter replaces an existing adapter with the same id', async () => {
    const adapterId = 'test-replace-adapter'
    const firstAdapter: MusicHistoryAdapter = {
      id: adapterId,
      name: 'First',
      acceptedExtensions: ['.rep'],
      expectedFormatHint: 'Expected .rep',
      canHandle: (files) => files.some((f) => f.name.endsWith('.rep')),
      parse: () => makeDummyArchive({ platformId: adapterId, platformName: 'First' }),
    }
    const replacementAdapter: MusicHistoryAdapter = {
      id: adapterId,
      name: 'Replacement',
      acceptedExtensions: ['.rep'],
      expectedFormatHint: 'Expected .rep',
      canHandle: (files) => files.some((f) => f.name.endsWith('.rep')),
      parse: () => makeDummyArchive({ platformId: adapterId, platformName: 'Replacement' }),
    }

    try {
      registerAdapter(firstAdapter)
      const countAfterFirst = getRegisteredAdapters().length

      registerAdapter(replacementAdapter)
      const adapters = getRegisteredAdapters()

      expect(adapters).toHaveLength(countAfterFirst)
      expect(adapters.filter((a) => a.id === adapterId)).toEqual([replacementAdapter])

      const parsed = await parseFilesWithAdapters([
        { name: 'history.rep', data: new Uint8Array([1]) },
      ])
      expect(parsed.platformName).toBe('Replacement')
    } finally {
      unregisterAdapter(adapterId)
    }
  })

  it('unregisterAdapter returns false for unknown adapter IDs', () => {
    expect(unregisterAdapter('non-existent-adapter-id')).toBe(false)
  })

  it('parseFilesWithAdapters([]) throws DEFAULT_EXPECTED_FORMAT_HINT', async () => {
    await expect(parseFilesWithAdapters([])).rejects.toThrow(
      new AdapterParseError(DEFAULT_EXPECTED_FORMAT_HINT),
    )
  })

  it('falls back to the next matching adapter if the first matching adapter throws', async () => {
    const failingId = 'test-failing-adapter'
    const fallbackId = 'test-fallback-adapter'

    const failingAdapter: MusicHistoryAdapter = {
      id: failingId,
      name: 'Failing Adapter',
      acceptedExtensions: ['.fbk'],
      expectedFormatHint: 'Expected .fbk',
      canHandle: (files) => files.some((f) => f.name.endsWith('.fbk')),
      parse: () => {
        throw new Error('unexpected crash')
      },
    }

    const fallbackAdapter: MusicHistoryAdapter = {
      id: fallbackId,
      name: 'Fallback Adapter',
      acceptedExtensions: ['.fbk'],
      expectedFormatHint: 'Expected .fbk',
      canHandle: (files) => files.some((f) => f.name.endsWith('.fbk')),
      parse: () =>
        makeDummyArchive({
          platformId: fallbackId,
          platformName: 'Fallback Adapter',
        }),
    }

    try {
      registerAdapter(failingAdapter)
      registerAdapter(fallbackAdapter)

      const result = await parseFilesWithAdapters([
        { name: 'export.fbk', data: new Uint8Array([1, 2, 3]) },
      ])
      expect(result.platformId).toBe(fallbackId)
      expect(result.platformName).toBe('Fallback Adapter')
    } finally {
      unregisterAdapter(failingId)
      unregisterAdapter(fallbackId)
    }
  })
})

describe('uploadGuard', () => {
  it('validateCandidateFiles([], [".zip", ".json"]) is a no-op', () => {
    expect(() => validateCandidateFiles([], ['.zip', '.json'])).not.toThrow()
  })

  it('validateCandidateFiles succeeds on mixed valid and invalid files when at least one valid non-empty file is present', () => {
    expect(() =>
      validateCandidateFiles(
        [
          { name: 'readme.txt', size: 128 },
          { name: 'Streaming_History_Audio_empty.json', size: 0 },
          { name: 'Streaming_History_Audio_0.json', size: 4096 },
        ],
        ['.zip', '.json'],
      ),
    ).not.toThrow()
  })

  it('validateCandidateFiles throws plural message when multiple matching files are 0 bytes', () => {
    expect(() =>
      validateCandidateFiles(
        [
          { name: 'Streaming_History_Audio_0.json', size: 0 },
          { name: 'Streaming_History_Audio_1.json', size: 0 },
        ],
        ['.zip', '.json'],
      ),
    ).toThrow('The selected files are empty (0 bytes)')
  })

  it('withParseTimeout enforces maxTotalMs hard deadline even when heartbeat() is called repeatedly', async () => {
    vi.useFakeTimers()
    try {
      const onTimeout = vi.fn()
      let intervalId: ReturnType<typeof setInterval> | null = null

      const promise = withParseTimeout(
        (heartbeat) =>
          new Promise<string>(() => {
            intervalId = setInterval(() => {
              heartbeat()
            }, 40)
          }),
        {
          inactivityMs: 100,
          maxTotalMs: 220,
          timeoutMessage: 'Hard deadline reached',
          onTimeout,
        },
      )

      const rejectionAssertion = expect(promise).rejects.toThrow(
        new AdapterParseError('Hard deadline reached'),
      )

      await vi.advanceTimersByTimeAsync(220)
      await rejectionAssertion

      if (intervalId !== null) clearInterval(intervalId)
      expect(onTimeout).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('withParseTimeout propagates task errors directly', async () => {
    const taskError = new TypeError('Malformed input stream')
    await expect(
      withParseTimeout(async () => {
        throw taskError
      }),
    ).rejects.toBe(taskError)
  })
})
