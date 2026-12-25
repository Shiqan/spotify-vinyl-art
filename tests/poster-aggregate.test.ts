import { describe, expect, it } from 'vitest'
import type { NormalizedArchive, NormalizedPlay } from '../utils/adapters/types'
import {
  aggregatePosterData,
  applyPosterPresentation,
  pickDefaultYear,
} from '../utils/poster/aggregate'
import { hitTestPosterPoint } from '../utils/poster/hitTest'
import { computePosterGeometry, fracToRad } from '../utils/poster/layout'

function makePlay(overrides: Partial<NormalizedPlay> = {}): NormalizedPlay {
  return {
    ts: new Date(2026, 4, 15, 12, 0, 0).getTime(),
    msPlayed: 180_000,
    artistName: 'Default Artist',
    trackName: 'Default Track',
    albumName: 'Default Album',
    ...overrides,
  }
}

function makeArchive(
  plays: NormalizedPlay[],
  availableYears?: number[],
): NormalizedArchive {
  const years =
    availableYears ??
    Array.from(new Set(plays.map((p) => new Date(p.ts).getFullYear()))).sort((a, b) => a - b)
  const totalMinutes = Math.round(plays.reduce((sum, p) => sum + p.msPlayed, 0) / 60_000)
  return {
    id: 'test-archive',
    platformId: 'spotify',
    platformName: 'Spotify',
    importedAt: Date.now(),
    sourceLabel: 'test.json',
    hasAlbumMetadata: plays.some((p) => p.albumName !== null),
    availableYears: years,
    plays,
    stats: {
      totalPlays: plays.length,
      totalMinutes,
      skippedFilteredCount: 0,
      nonMusicFilteredCount: 0,
    },
  }
}

describe('aggregatePosterData edge cases', () => {
  it('handles an empty archive and scopes with 0 plays without throwing', () => {
    const emptyArchive = makeArchive([], [])

    for (const scope of [2026, 'all', 'rolling12'] as const) {
      const result = aggregatePosterData(emptyArchive, scope, 'artists')
      expect(result.topEntities).toEqual([])
      expect(result.totalPlays).toBe(0)
      expect(result.totalMinutes).toBe(0)
      expect(result.footerSubtitle).toBe('0 SONGS · 0 MINUTES')
      expect(result.fingerprintMetrics.replayLoyalty).toBe(0)
      expect(result.fingerprintMetrics.discoveryBreadth).toBe(0)
      expect(result.fingerprintMetrics.trackCompletion).toBe(0)
      expect(result.fingerprintMetrics.nocturnalShare).toBe(0)
      expect(result.fingerprintMetrics.peakBucketMinutes).toBe(0)
      expect(result.fingerprintMetrics.volumeSparkline.every((v) => v === 0)).toBe(true)
      expect(result.dotMatrix.some((cell) => cell.isPeakDay)).toBe(false)
    }

    const archiveOtherYear = makeArchive(
      [makePlay({ ts: new Date(2025, 2, 10, 14, 0, 0).getTime() })],
      [2025],
    )
    const zeroYearResult = aggregatePosterData(archiveOtherYear, 2026, 'artists')
    expect(zeroYearResult.topEntities).toEqual([])
    expect(zeroYearResult.totalPlays).toBe(0)
    expect(zeroYearResult.footerSubtitle).toBe('0 SONGS · 0 MINUTES')
    expect(zeroYearResult.fingerprintMetrics.replayLoyalty).toBe(0)
    expect(zeroYearResult.fingerprintMetrics.discoveryBreadth).toBe(0)
    expect(zeroYearResult.fingerprintMetrics.trackCompletion).toBe(0)
    expect(zeroYearResult.fingerprintMetrics.nocturnalShare).toBe(0)
    expect(zeroYearResult.fingerprintMetrics.peakBucketMinutes).toBe(0)
    expect(zeroYearResult.dotMatrix.some((cell) => cell.isPeakDay)).toBe(false)
  })

  it('formats singular grammar for a single 60-second play', () => {
    const archive = makeArchive([
      makePlay({
        ts: new Date(2026, 6, 4, 15, 0, 0).getTime(),
        msPlayed: 60_000,
        artistName: 'Solo Artist',
        trackName: 'One Minute Song',
      }),
    ])

    const result = aggregatePosterData(archive, 2026, 'artists')
    expect(result.totalPlays).toBe(1)
    expect(result.totalMinutes).toBe(1)
    expect(result.footerSubtitle).toBe('1 SONG · 1 MINUTE')
  })

  describe('trackCompletion fingerprint metric', () => {
    it('uses skip signals when >= 20% of plays carry a skipped boolean', () => {
      // 10 plays total: 2 carry `skipped` (exactly 20%), 1 skipped & 1 completed -> 1 - 1/2 = 0.5
      // All plays have msPlayed >= 120_000 so fallback would have yielded 1.0
      const plays: NormalizedPlay[] = [
        makePlay({ msPlayed: 200_000, skipped: true }),
        makePlay({ msPlayed: 200_000, skipped: false }),
        ...Array.from({ length: 8 }, () => makePlay({ msPlayed: 200_000 })),
      ]

      const result = aggregatePosterData(makeArchive(plays, [2026]), 2026, 'artists')
      expect(result.fingerprintMetrics.trackCompletion).toBeCloseTo(0.5, 6)

      // 5 plays, 4 carry `skipped` (80% >= 20%), 1 skipped -> 1 - 1/4 = 0.75
      const mostlySignaled: NormalizedPlay[] = [
        makePlay({ msPlayed: 45_000, skipped: true }),
        makePlay({ msPlayed: 45_000, skipped: false }),
        makePlay({ msPlayed: 45_000, skipped: false }),
        makePlay({ msPlayed: 45_000, skipped: false }),
        makePlay({ msPlayed: 45_000 }),
      ]
      const result2 = aggregatePosterData(makeArchive(mostlySignaled, [2026]), 2026, 'artists')
      expect(result2.fingerprintMetrics.trackCompletion).toBeCloseTo(0.75, 6)
    })

    it('falls back to fraction of plays with msPlayed >= 120_000 when < 20% carry skipped', () => {
      // 10 plays total: 1 carries `skipped: true` (10% < 20%), 7 have msPlayed >= 120_000 -> 0.7
      const plays: NormalizedPlay[] = [
        makePlay({ msPlayed: 60_000, skipped: true }),
        makePlay({ msPlayed: 90_000 }),
        makePlay({ msPlayed: 119_999 }),
        ...Array.from({ length: 7 }, (_, i) =>
          makePlay({ msPlayed: i === 0 ? 120_000 : 180_000 }),
        ),
      ]

      const result = aggregatePosterData(makeArchive(plays, [2026]), 2026, 'artists')
      expect(result.fingerprintMetrics.trackCompletion).toBeCloseTo(0.7, 6)
    })
  })

  it('computes nocturnalShare from local hours (22:00 & 02:00 count; 10:00 & 15:00 do not)', () => {
    const nocturnalOnly = makeArchive([
      makePlay({ ts: new Date(2026, 3, 10, 22, 0, 0).getTime() }),
      makePlay({ ts: new Date(2026, 3, 11, 2, 0, 0).getTime() }),
    ])
    expect(aggregatePosterData(nocturnalOnly, 2026, 'artists').fingerprintMetrics.nocturnalShare).toBe(
      1,
    )

    const daytimeOnly = makeArchive([
      makePlay({ ts: new Date(2026, 3, 10, 10, 0, 0).getTime() }),
      makePlay({ ts: new Date(2026, 3, 10, 15, 0, 0).getTime() }),
    ])
    expect(aggregatePosterData(daytimeOnly, 2026, 'artists').fingerprintMetrics.nocturnalShare).toBe(
      0,
    )

    const mixed = makeArchive([
      makePlay({ ts: new Date(2026, 3, 10, 22, 0, 0).getTime() }),
      makePlay({ ts: new Date(2026, 3, 11, 2, 0, 0).getTime() }),
      makePlay({ ts: new Date(2026, 3, 10, 10, 0, 0).getTime() }),
      makePlay({ ts: new Date(2026, 3, 10, 15, 0, 0).getTime() }),
    ])
    expect(
      aggregatePosterData(mixed, 2026, 'artists').fingerprintMetrics.nocturnalShare,
    ).toBeCloseTo(0.5, 6)
  })

  describe('eraTransitionFracs', () => {
    it('detects sustained (2+ consecutive buckets) crown leader shifts and ignores 1-bucket spikes', () => {
      // Single year 2026 -> weekly buckets (~53 columns).
      // Artist A leads buckets 2 & 3 (initial sustained leader, no transition yet).
      // Artist C leads only bucket 8 (1-bucket spike -> ignored).
      // Artist B leads buckets 15 & 16 (sustained shift -> emits transition at bucket 15).
      const weekPlay = (weekIndex: number, artistName: string, msPlayed: number) =>
        makePlay({
          ts: new Date(2026, 0, 1 + weekIndex * 7, 12, 0, 0).getTime(),
          artistName,
          msPlayed,
        })

      const plays: NormalizedPlay[] = [
        weekPlay(2, 'Artist A', 3_000_000),
        weekPlay(3, 'Artist A', 3_000_000),
        weekPlay(8, 'Artist C', 1_000_000),
        weekPlay(15, 'Artist B', 2_500_000),
        weekPlay(16, 'Artist B', 2_500_000),
      ]

      const result = aggregatePosterData(makeArchive(plays, [2026]), 2026, 'artists')
      expect(result.buckets[2]?.dominantTopIndex).toBe(0)
      expect(result.buckets[3]?.dominantTopIndex).toBe(0)
      expect(result.buckets[8]?.dominantTopIndex).toBe(2)
      expect(result.buckets[15]?.dominantTopIndex).toBe(1)
      expect(result.buckets[16]?.dominantTopIndex).toBe(1)

      expect(result.eraTransitionFracs).toEqual([result.buckets[15]!.startAngleFrac])
    })

    it('deduplicates sustained transitions within 0.032 angle spacing', () => {
      // 2-year 'all' scope (2025-2026) uses weekly resolution (~105 buckets),
      // so 2 buckets span ~2/105 (~0.019) < 0.032.
      const weekPlay = (weekOffset: number, artistName: string, msPlayed: number) =>
        makePlay({
          ts: new Date(2025, 0, 1 + weekOffset * 7, 12, 0, 0).getTime(),
          artistName,
          msPlayed,
        })

      const plays: NormalizedPlay[] = [
        // Initial sustained leader: Artist A at buckets 5, 6
        weekPlay(5, 'Artist A', 2_000_000),
        weekPlay(6, 'Artist A', 2_000_000),
        // Sustained shift to Artist B at buckets 15, 16 (kept)
        weekPlay(15, 'Artist B', 2_000_000),
        weekPlay(16, 'Artist B', 2_000_000),
        // Immediate sustained shift back to Artist A at buckets 17, 18 (~0.019 away -> deduplicated)
        weekPlay(17, 'Artist A', 2_000_000),
        weekPlay(18, 'Artist A', 2_000_000),
        // Later sustained shift to Artist B at buckets 35, 36 (~0.19 away from 15 -> kept)
        weekPlay(35, 'Artist B', 2_000_000),
        weekPlay(36, 'Artist B', 2_000_000),
        // Anchor end of 2026 so scope 'all' covers 2025-2026
        makePlay({
          ts: new Date(2026, 11, 20, 12, 0, 0).getTime(),
          artistName: 'Artist C',
          msPlayed: 120_000,
        }),
      ]

      const result = aggregatePosterData(makeArchive(plays, [2025, 2026]), 'all', 'artists')
      expect(result.numColumns).toBeGreaterThan(90)

      const frac15 = result.buckets[15]!.startAngleFrac
      const frac17 = result.buckets[17]!.startAngleFrac
      const frac35 = result.buckets[35]!.startAngleFrac
      expect(frac17 - frac15).toBeLessThanOrEqual(0.032)

      expect(result.eraTransitionFracs).toContain(frac15)
      expect(result.eraTransitionFracs).not.toContain(frac17)
      expect(result.eraTransitionFracs).toContain(frac35)

      for (let i = 1; i < result.eraTransitionFracs.length; i++) {
        expect(result.eraTransitionFracs[i]! - result.eraTransitionFracs[i - 1]!).toBeGreaterThan(
          0.032,
        )
      }
    })
  })

  it('rolling12 perimeter markers have no duplicate month divider ticks at the same angleFrac', () => {
    const endDates = [
      new Date(2026, 5, 15, 18, 0, 0), // mid-year cross-year window
      new Date(2026, 11, 31, 20, 0, 0), // exact calendar year boundary
      new Date(2026, 0, 5, 12, 0, 0), // short partial January at end
    ]

    for (const endDate of endDates) {
      const startDate = new Date(endDate.getFullYear() - 1, endDate.getMonth(), endDate.getDate() + 2)
      const archive = makeArchive([
        makePlay({ ts: startDate.getTime(), artistName: 'Early Artist' }),
        makePlay({ ts: endDate.getTime(), artistName: 'Late Artist' }),
      ])

      const result = aggregatePosterData(archive, 'rolling12', 'artists')
      const monthDividerFracs = result.perimeterMarkers
        .filter((m) => m.kind === 'month' && m.angleFrac > 0.0001)
        .map((m) => m.angleFrac)

      expect(monthDividerFracs.length).toBeGreaterThanOrEqual(10)
      expect(new Set(monthDividerFracs).size).toBe(monthDividerFracs.length)
    }
  })

  describe('pickDefaultYear', () => {
    it('returns the current year when availableYears is empty', () => {
      const emptyArchive = makeArchive([], [])
      expect(pickDefaultYear(emptyArchive)).toBe(new Date().getFullYear())
    })

    it('returns the sole year when availableYears has a single entry', () => {
      const singleYearArchive = makeArchive(
        [makePlay({ ts: new Date(2019, 4, 1, 12, 0, 0).getTime() })],
        [2019],
      )
      expect(pickDefaultYear(singleYearArchive)).toBe(2019)
    })

    it('returns the most recent year when multiple years all have < 20 plays', () => {
      const sparsePlays: NormalizedPlay[] = [
        ...Array.from({ length: 19 }, (_, i) =>
          makePlay({ ts: new Date(2023, 0, 1 + i, 12, 0, 0).getTime() }),
        ),
        ...Array.from({ length: 5 }, (_, i) =>
          makePlay({ ts: new Date(2024, 0, 1 + i, 12, 0, 0).getTime() }),
        ),
        ...Array.from({ length: 2 }, (_, i) =>
          makePlay({ ts: new Date(2025, 0, 1 + i, 12, 0, 0).getTime() }),
        ),
      ]
      const sparseArchive = makeArchive(sparsePlays, [2023, 2024, 2025])
      expect(pickDefaultYear(sparseArchive)).toBe(2025)
    })
  })

  describe('applyPosterPresentation', () => {
    it('remaps light -> dark colors identically to full aggregation without re-scanning plays', () => {
      const archive = makeArchive(
        [
          makePlay({ ts: new Date(2026, 1, 10, 14, 0, 0).getTime(), artistName: 'Radiohead', msPlayed: 300_000 }),
          makePlay({ ts: new Date(2026, 2, 12, 16, 0, 0).getTime(), artistName: 'Portishead', msPlayed: 240_000 }),
          makePlay({ ts: new Date(2026, 3, 18, 22, 0, 0).getTime(), artistName: 'Long Tail', msPlayed: 180_000 }),
        ],
        [2026],
      )

      const lightBase = aggregatePosterData(archive, 2026, 'artists', 'light')
      const darkDirect = aggregatePosterData(archive, 2026, 'artists', 'dark')
      const darkRemapped = applyPosterPresentation(lightBase, 'dark')

      expect(darkRemapped).toEqual(darkDirect)
      // Unchanged theme + empty custom title returns the same reference
      expect(applyPosterPresentation(lightBase, 'light', '   ')).toBe(lightBase)
    })

    it('overrides headerTitle with trimmed customTitle and falls back when blank', () => {
      const archive = makeArchive([makePlay({ artistName: 'Radiohead' })], [2026])
      const base = aggregatePosterData(archive, 2026, 'artists', 'light')

      const titled = applyPosterPresentation(base, 'light', '  Alice in London  ')
      expect(titled.headerTitle).toBe('Alice in London')
      expect(titled.theme).toBe('light')
      expect(titled.topEntities).toBe(base.topEntities)

      const reset = applyPosterPresentation(base, 'dark', '')
      expect(reset.headerTitle).toBe('HOW 2026 SOUNDED')
      expect(reset.theme).toBe('dark')
    })
  })

  it('clamps week-0 peakBucketLabel to rangeStart (JAN 1, never DEC 29) and includes year on multi-year scopes', () => {
    const jan1Archive = makeArchive(
      [makePlay({ ts: new Date(2026, 0, 2, 14, 0, 0).getTime(), msPlayed: 600_000 })],
      [2026],
    )
    const single = aggregatePosterData(jan1Archive, 2026, 'artists')
    expect(single.fingerprintMetrics.peakBucketLabel).toBe('JAN 1')

    const multiArchive = makeArchive(
      [
        makePlay({ ts: new Date(2025, 0, 2, 14, 0, 0).getTime(), msPlayed: 900_000 }),
        makePlay({ ts: new Date(2026, 6, 10, 14, 0, 0).getTime(), msPlayed: 180_000 }),
      ],
      [2025, 2026],
    )
    const multi = aggregatePosterData(multiArchive, 'all', 'artists')
    expect(multi.fingerprintMetrics.peakBucketLabel).toBe('JAN 1, 2025')

    const empty = aggregatePosterData(makeArchive([], []), 2026, 'artists')
    expect(empty.fingerprintMetrics.peakBucketLabel).toBe('—')
  })

  it('includes calendar year in rolling12 bucket labels even when all plays fell in one calendar year', () => {
    const archive = makeArchive(
      [makePlay({ ts: new Date(2026, 10, 15, 14, 0, 0).getTime(), msPlayed: 240_000 })],
      [2026],
    )
    const agg = aggregatePosterData(archive, 'rolling12', 'artists')
    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)
    const theta0 = fracToRad(0.5 / agg.numColumns)
    const hit = hitTestPosterPoint(
      cx + Math.cos(theta0) * R * 1.03,
      cy + Math.sin(theta0) * R * 1.03,
      agg,
      false,
      1200,
    )
    expect(hit?.zone).toBe('perimeter')
    expect(hit?.title).toContain('2025')
  })
})
