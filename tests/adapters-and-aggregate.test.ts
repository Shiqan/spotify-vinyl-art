import { describe, expect, it } from 'vitest'
import { strFromU8, strToU8, zipSync } from 'fflate'
import {
  isCandidateSpotifyJsonName,
  parseSpotifyTimestamp,
  spotifyAdapter,
} from '../utils/adapters/spotify'
import {
  getAcceptedFileExtensions,
  parseFilesWithAdapters,
  registerAdapter,
  unregisterAdapter,
} from '../utils/adapters/registry'
import type { MusicHistoryAdapter, NormalizedArchive } from '../utils/adapters/types'
import { createDemoArchive } from '../utils/adapters/demo'
import { aggregatePosterData, localCalendarDayDiff } from '../utils/poster/aggregate'
import {
  POSTER_FORMATS,
  POSTER_FORMAT_LIST,
  buildAnnotatedGaugeRows,
  buildPosterExportFilename,
  computeAnnotatedCallouts,
  computePerimeterElements,
  computePosterGeometry,
  computePosterLayout,
  computeSeamMicroLabels,
  formatColophonRows,
  fracToRad,
  radToFrac,
  type LegendMode,
} from '../utils/poster/layout'
import { buildPosterSvgString } from '../utils/poster/exportPosterSvg'
import { hitTestPosterPoint } from '../utils/poster/hitTest'
import {
  DARK_POSTER_COLORS,
  DARK_TOP_FIVE_INKS,
  POSTER_COLORS,
  TOP_FIVE_INKS,
} from '../utils/poster/palette'
import {
  MAX_UPLOAD_TOTAL_BYTES,
  filterAcceptedFiles,
  validateCandidateFiles,
  withParseTimeout,
} from '../utils/adapters/uploadGuard'
import { pickDefaultYear } from '../composables/useArchiveSession'

describe('Spotify Adapter', () => {
  it('parses Extended Streaming History JSON and filters podcasts, audiobooks, and <30s skips', async () => {
    const rawRecords = [
      {
        ts: '2026-03-14T18:30:00Z',
        ms_played: 245_000,
        master_metadata_track_name: 'Weird Fishes/Arpeggi',
        master_metadata_album_artist_name: 'Radiohead',
        master_metadata_album_album_name: 'In Rainbows',
        episode_name: null,
        audiobook_title: null,
      },
      {
        ts: '2026-03-14T18:35:00Z',
        ms_played: 12_500,
        master_metadata_track_name: '15 Step',
        master_metadata_album_artist_name: 'Radiohead',
        master_metadata_album_album_name: 'In Rainbows',
      },
      {
        ts: '2026-03-15T09:00:00Z',
        ms_played: 1_800_000,
        master_metadata_track_name: null,
        master_metadata_album_artist_name: null,
        episode_name: 'Design Matters Episode 42',
        episode_show_name: 'Design Matters',
      },
      {
        ts: '2026-03-16T21:00:00Z',
        ms_played: 900_000,
        audiobook_title: 'The Creative Act',
      },
      {
        ts: '2026-06-20T14:10:00Z',
        ms_played: 310_000,
        master_metadata_track_name: 'May Ninth',
        master_metadata_album_artist_name: 'Khruangbin',
        master_metadata_album_album_name: 'A LA SALA',
      },
    ]

    const archive = await spotifyAdapter.parse([
      {
        name: 'Streaming_History_Audio_2026_0.json',
        data: strToU8(JSON.stringify(rawRecords)),
      },
    ])

    expect(archive.plays).toHaveLength(2)
    expect(archive.hasAlbumMetadata).toBe(true)
    expect(archive.stats.skippedFilteredCount).toBe(1)
    expect(archive.stats.nonMusicFilteredCount).toBe(2)
    expect(archive.plays[0]?.artistName).toBe('Radiohead')
    expect(archive.plays[1]?.artistName).toBe('Khruangbin')
  })

  it('extracts Spotify history from .zip while ignoring macOS __MACOSX/._ forks and video JSON', async () => {
    expect(
      isCandidateSpotifyJsonName(
        '__MACOSX/Spotify Extended Streaming History/._Streaming_History_Audio_2025_0.json',
      ),
    ).toBe(false)
    expect(isCandidateSpotifyJsonName('._Streaming_History_Audio_2025_0.json')).toBe(false)
    expect(
      isCandidateSpotifyJsonName(
        'Spotify Extended Streaming History/Streaming_History_Audio_2025_0.json',
      ),
    ).toBe(true)

    const musicRecords = [
      {
        ts: '2025-11-02T12:00:00Z',
        ms_played: 195_000,
        master_metadata_track_name: 'Vocoder',
        master_metadata_album_artist_name: 'Floating Points',
        master_metadata_album_album_name: 'Cascade',
      },
    ]

    const zipped = zipSync({
      'Spotify Extended Streaming History/Streaming_History_Audio_2025_0.json': strToU8(
        JSON.stringify(musicRecords),
      ),
      '__MACOSX/Spotify Extended Streaming History/._Streaming_History_Audio_2025_0.json':
        strToU8('\x00\x05\x16\x07appledouble-binary-fork'),
      'Spotify Extended Streaming History/Streaming_History_Video_2025.json': strToU8(
        JSON.stringify([{ ts: '2025-11-02T12:00:00Z', ms_played: 500_000 }]),
      ),
      'Spotify Extended Streaming History/ReadMeFirst.pdf': strToU8('ignored'),
    })

    const archive = await spotifyAdapter.parse([{ name: 'my_spotify_data.zip', data: zipped }])
    expect(archive.plays).toHaveLength(1)
    expect(archive.plays[0]?.albumName).toBe('Cascade')
  })

  it('deduplicates overlapping basic exports even when two tracks share the same minute timestamp', async () => {
    const dumpA = [
      {
        endTime: '2026-03-14 22:45',
        artistName: 'Radiohead',
        trackName: 'Fitter Happier',
        msPlayed: 35_000,
      },
      {
        endTime: '2026-03-14 22:45',
        artistName: 'Boards of Canada',
        trackName: 'Olson',
        msPlayed: 42_000,
      },
    ]
    // Reversed order in overlapping second file
    const dumpB = [dumpA[1]!, dumpA[0]!]

    const archive = await spotifyAdapter.parse([
      { name: 'StreamingHistory_music_0.json', data: strToU8(JSON.stringify(dumpA)) },
      { name: 'StreamingHistory_music_1.json', data: strToU8(JSON.stringify(dumpB)) },
    ])

    expect(archive.plays).toHaveLength(2)
  })

  it('handles basic 1-year Account Data without album names and switches album grouping to tracks', async () => {
    const basicRecords = [
      {
        endTime: '2026-05-10 20:15',
        artistName: 'Beth Gibbons',
        trackName: 'Floating On A Moment',
        msPlayed: 326_000,
      },
      {
        endTime: '2026-05-11 08:45',
        artistName: 'Nala Sinephro',
        trackName: 'Continuum 1',
        msPlayed: 280_000,
      },
    ]

    const archive = await spotifyAdapter.parse([
      {
        name: 'StreamingHistory_music_0.json',
        data: strToU8(JSON.stringify(basicRecords)),
      },
    ])

    expect(archive.hasAlbumMetadata).toBe(false)
    const agg = aggregatePosterData(archive, 2026, 'albums')
    expect(agg.effectiveGrouping).toBe('tracks')
    expect(agg.topEntities[0]?.label).toBe('Floating On A Moment')
  })

  it('differentiates podcast/skip-only Spotify files from unrelated non-Spotify files', async () => {
    const onlySkips = [
      {
        ts: '2026-03-14T18:35:00Z',
        ms_played: 8_000,
        master_metadata_track_name: '15 Step',
        master_metadata_album_artist_name: 'Radiohead',
      },
    ]

    await expect(
      parseFilesWithAdapters([
        { name: 'Streaming_History_Audio_0.json', data: strToU8(JSON.stringify(onlySkips)) },
      ]),
    ).rejects.toThrow(/No music plays over 30 seconds/i)

    await expect(
      parseFilesWithAdapters([
        { name: 'package.json', data: strToU8(JSON.stringify({ name: 'not-spotify' })) },
      ]),
    ).rejects.toThrow(/Expected Streaming_History_Audio_\*\.json or your Spotify ZIP/)
  })

  it('parses basic Spotify UTC timestamps consistently as UTC epoch ms', () => {
    const ts = parseSpotifyTimestamp('2026-03-14 22:45')
    expect(ts).toBe(Date.UTC(2026, 2, 14, 22, 45, 0))
  })

  it('reports clear errors for corrupted ZIP archives and truncated JSON files', async () => {
    await expect(
      parseFilesWithAdapters([
        { name: 'my_spotify_data.zip', data: strToU8('not-a-valid-zip-header') },
      ]),
    ).rejects.toThrow(/corrupted or incomplete/i)

    await expect(
      parseFilesWithAdapters([
        {
          name: 'Streaming_History_Audio_2026_0.json',
          data: strToU8('[{"ts":"2026-03-14T18:30:00Z", "truncated": '),
        },
      ]),
    ).rejects.toThrow(/corrupted or truncated/i)
  })

  it('uses singular and plural history file labels in sourceLabel for multi-file drops', async () => {
    const validRecord = [
      {
        ts: '2026-03-14T18:30:00Z',
        ms_played: 245_000,
        master_metadata_track_name: 'Weird Fishes/Arpeggi',
        master_metadata_album_artist_name: 'Radiohead',
        master_metadata_album_album_name: 'In Rainbows',
      },
    ]
    const videoRecord = [{ ts: '2026-03-14T19:00:00Z', ms_played: 500_000 }]

    const singularArchive = await spotifyAdapter.parse([
      { name: 'Streaming_History_Audio_2026_0.json', data: strToU8(JSON.stringify(validRecord)) },
      { name: 'Streaming_History_Video_2026.json', data: strToU8(JSON.stringify(videoRecord)) },
    ])
    expect(singularArchive.sourceLabel).toBe('Spotify Archive (1 history file)')

    const pluralArchive = await spotifyAdapter.parse([
      { name: 'Streaming_History_Audio_2026_0.json', data: strToU8(JSON.stringify(validRecord)) },
      {
        name: 'Streaming_History_Audio_2026_1.json',
        data: strToU8(
          JSON.stringify([
            {
              ...validRecord[0],
              ts: '2026-03-15T18:30:00Z',
            },
          ]),
        ),
      },
    ])
    expect(pluralArchive.sourceLabel).toBe('Spotify Archive (2 history files)')
  })
})

describe('Upload Guards & Timeout Watchdog', () => {
  it('filters accepted files by case-insensitive suffix match', () => {
    const candidates = [
      { name: 'Streaming_History_Audio_0.JSON', size: 10 },
      { name: 'spotify_data.Zip', size: 20 },
      { name: 'notes.txt', size: 5 },
    ]
    expect(filterAcceptedFiles(candidates, ['.zip', '.json'])).toEqual([
      { name: 'Streaming_History_Audio_0.JSON', size: 10 },
      { name: 'spotify_data.Zip', size: 20 },
    ])
    expect(filterAcceptedFiles(candidates, [])).toEqual([])
  })

  it('rejects unsupported extensions, dropped folders, empty files, and >500 MB uploads', () => {
    expect(() =>
      validateCandidateFiles([{ name: 'receipt.pdf', size: 1024 }], ['.zip', '.json']),
    ).toThrow(/Unsupported file/i)

    expect(() =>
      validateCandidateFiles([{ name: 'Spotify Extended History', size: 0 }], ['.zip', '.json']),
    ).toThrow(/looks like a folder/i)

    expect(() =>
      validateCandidateFiles(
        [{ name: 'Streaming_History_Audio_0.json', size: 0 }],
        ['.zip', '.json'],
      ),
    ).toThrow(/empty \(0 bytes\)/i)

    expect(() =>
      validateCandidateFiles(
        [{ name: 'huge_spotify.zip', size: MAX_UPLOAD_TOTAL_BYTES + 1024 }],
        ['.zip', '.json'],
      ),
    ).toThrow(/500 MB browser memory limit/i)
  })

  it('times out stalled tasks and invokes onTimeout cleanup, while allowing heartbeating tasks', async () => {
    let cleanedUp = false

    await expect(
      withParseTimeout(
        () => new Promise<string>(() => {}), // never resolves
        {
          inactivityMs: 25,
          maxTotalMs: 200,
          timeoutMessage: 'Custom parse timeout hit',
          onTimeout: () => {
            cleanedUp = true
          },
        },
      ),
    ).rejects.toThrow('Custom parse timeout hit')
    expect(cleanedUp).toBe(true)

    const okResult = await withParseTimeout(
      async (heartbeat) => {
        await new Promise((r) => setTimeout(r, 15))
        heartbeat()
        await new Promise((r) => setTimeout(r, 15))
        return 'parsed-ok'
      },
      { inactivityMs: 35, maxTotalMs: 200 },
    )
    expect(okResult).toBe('parsed-ok')
  })
})

describe('Generic Platform Adapter Registry', () => {
  it('supports registering and dispatching a custom platform adapter (e.g. Apple Music CSV)', async () => {
    const mockAppleAdapter: MusicHistoryAdapter = {
      id: 'apple-music-test',
      name: 'Apple Music',
      acceptedExtensions: ['.csv'],
      expectedFormatHint: 'Expected Apple Music CSV.',
      canHandle: (files) => files.some((f) => f.name.endsWith('.csv')),
      parse: (files) => {
        const text = strFromU8(files[0]!.data)
        const [artistName = 'Unknown', trackName = 'Unknown', albumName = 'Unknown'] =
          text.trim().split(',')
        return {
          id: 'apple-1',
          platformId: 'apple-music-test',
          platformName: 'Apple Music',
          importedAt: Date.now(),
          sourceLabel: files[0]!.name,
          hasAlbumMetadata: true,
          availableYears: [2026],
          plays: [
            {
              ts: Date.UTC(2026, 6, 12, 15, 0, 0),
              msPlayed: 240_000,
              artistName,
              trackName,
              albumName,
            },
          ],
          stats: {
            totalPlays: 1,
            totalMinutes: 4,
            skippedFilteredCount: 0,
            nonMusicFilteredCount: 0,
          },
        }
      },
    }

    registerAdapter(mockAppleAdapter)
    try {
      expect(getAcceptedFileExtensions()).toContain('.csv')
      const archive = await parseFilesWithAdapters([
        {
          name: 'Apple Music Play Activity.csv',
          data: strToU8('Khruangbin,May Ninth,A LA SALA'),
        },
      ])
      expect(archive.platformId).toBe('apple-music-test')
      expect(archive.plays[0]?.albumName).toBe('A LA SALA')
    } finally {
      unregisterAdapter('apple-music-test')
    }
  })
})

describe('Radial Poster Aggregation & Shared Layout Geometry', () => {
  it('computes exact integer calendar day offsets across DST transitions', () => {
    const jan1 = new Date(2026, 0, 1, 0, 0, 0)
    // After spring-forward DST in late March at 00:15 local time
    const apr6MondayEarly = new Date(2026, 3, 6, 0, 15, 0)
    const alignedMon = new Date(2025, 11, 29, 0, 0, 0) // Monday Dec 29, 2025

    expect(localCalendarDayDiff(alignedMon, jan1)).toBe(3)
    expect(localCalendarDayDiff(alignedMon, apr6MondayEarly)).toBe(98) // exact 14 * 7 days!
    expect(Math.floor(localCalendarDayDiff(alignedMon, apr6MondayEarly) / 7)).toBe(14)
  })

  it('assigns deterministic DESIGN.md inks and weights rankings by minutes played', () => {
    const demo = createDemoArchive()
    const single = aggregatePosterData(demo, 2026, 'artists')

    expect(single.headerTitle).toBe('HOW 2026 SOUNDED')
    expect(single.footerSubtitle).toMatch(/^\d[\d,]* SONGS · \d[\d,]* MINUTES$/)
    expect(single.resolution).toBe('weekly')
    expect(single.topEntities).toHaveLength(5)
    expect(single.topEntities.map((e) => e.colorHex)).toEqual(
      TOP_FIVE_INKS.map((i) => i.hex),
    )

    for (let i = 1; i < single.topEntities.length; i++) {
      expect(single.topEntities[i - 1]!.minutes).toBeGreaterThanOrEqual(
        single.topEntities[i]!.minutes,
      )
    }

    expect(single.dotMatrix).toHaveLength(single.numColumns * 7)
    expect(Array.isArray(single.eraTransitionFracs)).toBe(true)
    expect(single.dotMatrix.filter((c) => c.isPeakDay)).toHaveLength(3)
    expect(single.topEntityDebuts).toHaveLength(5)
    expect(single.fingerprintMetrics.replayLoyalty).toBeGreaterThan(0)
    expect(single.fingerprintMetrics.replayLoyalty).toBeLessThanOrEqual(1)
    expect(single.fingerprintMetrics.volumeSparkline).toHaveLength(single.numColumns)
    expect(single.fingerprintMetrics.peakBucketMinutes).toBeGreaterThan(0)
  })

  it('adapts multi-year resolution to biweekly (4–6 yrs) and monthly (7+ yrs), and thins 17+ yr labels', () => {
    const demo = createDemoArchive() // 2023–2026 (4 years)
    const multi4 = aggregatePosterData(demo, 'all', 'artists')
    expect(multi4.headerTitle).toBe('THE YEARS IN SOUND')
    expect(multi4.resolution).toBe('biweekly')

    for (const cell of multi4.dotMatrix) {
      if (cell.minutes > 0 && cell.dominantTopRankIndex === -1) {
        expect(cell.colorHex).toBe(POSTER_COLORS.inkMuted)
      }
    }

    // Build synthetic 18-year archive (2009–2026) -> monthly resolution + thinned year labels
    const years18 = Array.from({ length: 18 }, (_, i) => 2009 + i)
    const longArchive: NormalizedArchive = {
      id: 'long-18',
      platformId: 'spotify',
      platformName: 'Spotify',
      importedAt: Date.now(),
      sourceLabel: '18-Year Archive',
      hasAlbumMetadata: true,
      availableYears: years18,
      plays: years18.map((y) => ({
        ts: new Date(y, 5, 15, 12, 0, 0).getTime(),
        msPlayed: 240_000,
        artistName: 'Radiohead',
        trackName: 'Reckoner',
        albumName: 'In Rainbows',
      })),
      stats: {
        totalPlays: 18,
        totalMinutes: 72,
        skippedFilteredCount: 0,
        nonMusicFilteredCount: 0,
      },
    }

    const multi18 = aggregatePosterData(longArchive, 'all', 'artists')
    expect(multi18.resolution).toBe('monthly')
    expect(multi18.numColumns).toBe(18 * 12)
    const labeledYears = multi18.perimeterMarkers.filter(
      (m) => m.kind === 'year' && Boolean(m.label),
    )
    expect(labeledYears).toHaveLength(9)

    // Verify Rolling 12 Months scope spans across year boundary cleanly
    const rolling = aggregatePosterData(demo, 'rolling12', 'artists')
    expect(rolling.headerTitle).toBe('THE LAST 12 MONTHS')
    expect(rolling.resolution).toBe('weekly')
    expect(rolling.yearsCovered).toEqual([2025, 2026])
    expect(rolling.numColumns).toBeGreaterThanOrEqual(52)
  })

  it('picks the most recent active year (>= 20 plays) when a trailing new year only has a few plays', () => {
    const plays = [
      ...Array.from({ length: 30 }, (_, i) => ({
        ts: new Date(2026, 6, (i % 28) + 1, 14, 0, 0).getTime(),
        msPlayed: 200_000,
        artistName: 'Khruangbin',
        trackName: 'May Ninth',
        albumName: 'A LA SALA',
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        ts: new Date(2027, 0, i + 1, 10, 0, 0).getTime(),
        msPlayed: 200_000,
        artistName: 'Khruangbin',
        trackName: 'Ada Jean',
        albumName: 'A LA SALA',
      })),
    ]

    const archive: NormalizedArchive = {
      id: 'year-pick',
      platformId: 'spotify',
      platformName: 'Spotify',
      importedAt: Date.now(),
      sourceLabel: 'Test',
      hasAlbumMetadata: true,
      availableYears: [2026, 2027],
      plays,
      stats: { totalPlays: 33, totalMinutes: 110, skippedFilteredCount: 0, nonMusicFilteredCount: 0 },
    }

    expect(pickDefaultYear(archive)).toBe(2026)
  })

  it('flips bottom-semicircle perimeter labels upright and formats 3+2 colophon rows cleanly', () => {
    const demo = createDemoArchive()
    const agg = aggregatePosterData(demo, 2026, 'albums')
    const geom = computePosterGeometry(1200, 'poster', true)
    const { labels } = computePerimeterElements(agg, geom.cx, geom.cy, geom.discRadius, 1)

    const topYear = labels.find((l) => l.text === '2026')
    const bottomJul = labels.find((l) => l.text === 'JUL')
    expect(topYear).toBeDefined()
    expect(Math.abs(topYear!.rotateDeg)).toBeLessThan(1)
    expect(bottomJul).toBeDefined()

    const rows = formatColophonRows(agg.topEntities)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveLength(3)
    expect(rows[1]).toHaveLength(2)

    // Verify 12 o'clock seam round-trip mapping and micro-labels
    expect(radToFrac(fracToRad(0.25))).toBeCloseTo(0.25, 5)
    expect(radToFrac(fracToRad(0.75))).toBeCloseTo(0.75, 5)
    expect(radToFrac(-Math.PI / 2)).toBe(0)
    expect(computeSeamMicroLabels(geom.cx, geom.cy, geom.discRadius)).toHaveLength(4)

    // Verify Annotated mode geometry, corner callouts, and hatched fingerprint gauges
    const annGeom = computePosterGeometry(1200, 'poster', 'annotated')
    expect(annGeom.discRadius).toBeLessThan(geom.discRadius)
    expect(computeAnnotatedCallouts(annGeom.cx, annGeom.cy, annGeom.discRadius, 1200)).toHaveLength(4)
    expect(buildAnnotatedGaugeRows(agg.fingerprintMetrics)).toHaveLength(4)
  })

  it('hit-tests all 7 concentric vinyl zones accurately and returns null outside the disc', () => {
    const demo = createDemoArchive()
    const agg = aggregatePosterData(demo, 2026, 'artists')
    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)

    // Probe horizontally to the right (3 o'clock = ~April) across normalized radii u
    const probeAt = (u: number) => hitTestPosterPoint(cx + R * u, cy, agg, false, 1200)

    expect(probeAt(0.1)?.zone).toBe('spindle')
    expect(probeAt(0.35)?.zone).toBe('discovery')

    const groove1 = probeAt(0.69)
    expect(groove1?.zone).toBe('groove')
    expect(groove1?.accentColor).toBe(TOP_FIVE_INKS[0].hex)
    expect(groove1?.title).toBe(agg.topEntities[0]?.label)

    const groove5 = probeAt(0.43)
    expect(groove5?.zone).toBe('groove')
    expect(groove5?.accentColor).toBe(TOP_FIVE_INKS[4].hex)

    expect(probeAt(0.74)?.zone).toBe('barcode')
    expect(probeAt(0.79)?.zone).toBe('crown')

    const mondayDot = probeAt(0.97)
    expect(mondayDot?.zone).toBe('dots')
    expect(mondayDot?.title).toMatch(/^Monday,/)
    expect(mondayDot?.highlight.dotTarget).toBeDefined()

    const sundayDot = probeAt(0.84)
    expect(sundayDot?.zone).toBe('dots')
    expect(sundayDot?.title).toMatch(/^Sunday,/)

    expect(probeAt(1.04)?.zone).toBe('perimeter')
    expect(probeAt(1.25)).toBeNull()
  })

  it('resolves calibrated dark-stock archival inks (#5 Bone ink) in dark theme aggregation and hit-testing', () => {
    const demo = createDemoArchive()
    const darkAgg = aggregatePosterData(demo, 2026, 'artists', 'dark')

    expect(darkAgg.theme).toBe('dark')
    expect(darkAgg.topEntities.map((e) => e.colorHex)).toEqual(
      DARK_TOP_FIVE_INKS.map((i) => i.hex),
    )
    expect(darkAgg.topEntities[4]?.inkName).toBe('Bone')

    for (const cell of darkAgg.dotMatrix) {
      if (cell.minutes > 0 && cell.dominantTopRankIndex === -1) {
        expect(cell.colorHex).toBe(DARK_POSTER_COLORS.inkMuted)
      }
    }

    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)
    const groove5Hit = hitTestPosterPoint(cx + R * 0.43, cy, darkAgg, false, 1200)
    expect(groove5Hit?.accentColor).toBe(DARK_TOP_FIVE_INKS[4]!.hex)
  })

  it('computes non-overlapping consolidated layout geometry and hit-testing across all format presets and legend modes', () => {
    const demo = createDemoArchive()
    const agg = aggregatePosterData(demo, 2026, 'artists', 'light')
    const modes: LegendMode[] = ['minimal', 'colophon', 'annotated']

    for (const fmt of POSTER_FORMAT_LIST) {
      for (const mode of modes) {
        const layout = computePosterLayout(fmt.viewBoxWidth, 'poster', mode, fmt.id)
        expect(layout.width).toBe(fmt.viewBoxWidth)
        expect(layout.height).toBe(fmt.viewBoxHeight)
        // Disc and year labels fit inside the horizontal frame
        expect(layout.cx - layout.discRadius * 1.09).toBeGreaterThan(layout.frame.x)
        expect(layout.cx + layout.discRadius * 1.09).toBeLessThan(
          layout.frame.x + layout.frame.width,
        )
        // Header sits above the disc and footer sits below the disc
        expect(layout.header.y).toBeLessThan(layout.cy - layout.discRadius)
        expect(layout.footer.y).toBeGreaterThan(layout.cy + layout.discRadius)

        // Format-aware hit-testing locates the center spindle cleanly
        const spindleHit = hitTestPosterPoint(
          layout.cx,
          layout.cy,
          agg,
          mode,
          layout.width,
          fmt.id,
        )
        expect(spindleHit?.zone).toBe('spindle')
      }
    }

    expect(buildPosterExportFilename(agg, 'poster-3-4', 'png')).toBe('how-2026-sounded-300dpi.png')
    expect(buildPosterExportFilename(agg, 'vinyl-1-1', 'png')).toBe(
      'how-2026-sounded-sleeve-300dpi.png',
    )
    expect(buildPosterExportFilename(agg, 'wallpaper-9-16', 'png')).toBe(
      'how-2026-sounded-wallpaper-4k.png',
    )
    expect(buildPosterExportFilename(agg, 'vinyl-1-1', 'svg')).toBe(
      'how-2026-sounded-sleeve-vector.svg',
    )
  })

  it('generates valid standalone vector SVG posters across formats, legend modes, themes, and XML-escaped labels', () => {
    const demo = createDemoArchive()
    const agg = aggregatePosterData(demo, 2026, 'artists', 'dark')
    // Inject special XML characters to verify safe escaping
    if (agg.topEntities[0]) {
      agg.topEntities[0] = { ...agg.topEntities[0], label: 'Simon & Garfunkel <Live>' }
    }

    for (const fmt of POSTER_FORMAT_LIST) {
      const svg = buildPosterSvgString(agg, {
        format: fmt.id,
        legendMode: 'annotated',
        theme: 'dark',
      })
      expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
      expect(svg).toContain(`viewBox="0 0 ${fmt.viewBoxWidth} ${fmt.viewBoxHeight}"`)
      expect(svg).toContain(`width="${POSTER_FORMATS[fmt.id].svgPhysicalWidth}"`)
      expect(svg).toContain(`height="${POSTER_FORMATS[fmt.id].svgPhysicalHeight}"`)
      expect(svg).toContain(`fill="${DARK_POSTER_COLORS.paper}"`)
      expect(svg).toContain('id="top-five-grooves"')
      expect(svg).toContain('id="contribution-dot-matrix"')
      expect(svg).toContain('id="annotated-extras"')
      expect(svg).toContain('id="colophon-legend"')
      expect(svg).toContain('Simon &amp; Garfunkel &lt;Live&gt;')
      expect(svg).not.toContain('<foreignObject')
      expect(svg.trim().endsWith('</svg>')).toBe(true)
    }
  })
})
