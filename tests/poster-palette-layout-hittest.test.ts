import { describe, expect, it } from 'vitest'
import type { NormalizedArchive, NormalizedPlay } from '../app/utils/adapters/types'
import { aggregatePosterData, type AngularBucket } from '../app/utils/poster/aggregate'
import { hitTestPosterPoint } from '../app/utils/poster/hitTest'
import {
  DISC_RINGS,
  buildAnnotatedGaugeRows,
  buildOpenDiscArcPath,
  buildPosterExportFilename,
  catmullRomValue,
  computeCircadianClock,
  computeColophonLayout,
  computeDotMatrixMetrics,
  computeEraTransitionHatchLines,
  computeGrooveRuns,
  computeLinerNotesLayout,
  computePosterGeometry,
  computePosterLayout,
  computePressingLabel,
  computeTrackedTextScale,
  deterministicHash,
  fracToRad,
  truncateLabel,
} from '../app/utils/poster/layout'
import { buildPosterSvgString } from '../app/utils/poster/exportPosterSvg'
import {
  DARK_POSTER_COLORS,
  DARK_TOP_FIVE_INKS,
  LIGHT_POSTER_COLORS,
  LIGHT_TOP_FIVE_INKS,
  adjustHexLuminance,
  getPosterPalette,
  getTopFiveInks,
  hexToRgba,
} from '../app/utils/poster/palette'

function makeArchive(plays: NormalizedPlay[], availableYears: number[]): NormalizedArchive {
  const totalMinutes = Math.round(plays.reduce((sum, p) => sum + p.msPlayed, 0) / 60_000)
  return {
    id: 'test-archive',
    platformId: 'spotify',
    platformName: 'Spotify',
    importedAt: Date.UTC(2026, 11, 31),
    sourceLabel: 'Synthetic Test Archive',
    hasAlbumMetadata: plays.some((p) => Boolean(p.albumName)),
    availableYears,
    plays,
    stats: {
      totalPlays: plays.length,
      totalMinutes,
      skippedFilteredCount: 0,
      nonMusicFilteredCount: 0,
    },
  }
}

function makePlay(
  year: number,
  monthZeroBased: number,
  day: number,
  minutes: number,
  artistName: string,
  albumName = `${artistName} LP`,
  trackName = `${artistName} Track`,
): NormalizedPlay {
  return {
    ts: new Date(year, monthZeroBased, day, 12, 0, 0).getTime(),
    msPlayed: minutes * 60_000,
    artistName,
    albumName,
    trackName,
  }
}

function bucketCenterPoint(
  cx: number,
  cy: number,
  R: number,
  u: number,
  col: number,
  numColumns: number,
): { x: number; y: number } {
  const theta = fracToRad((col + 0.5) / numColumns)
  return {
    x: cx + Math.cos(theta) * R * u,
    y: cy + Math.sin(theta) * R * u,
  }
}

describe('utils/poster/palette.ts', () => {
  it('returns calibrated light and dark palettes and Top-5 ink sets', () => {
    expect(getPosterPalette()).toBe(LIGHT_POSTER_COLORS)
    expect(getPosterPalette('light')).toBe(LIGHT_POSTER_COLORS)
    expect(getPosterPalette('dark')).toBe(DARK_POSTER_COLORS)

    expect(getTopFiveInks()).toBe(LIGHT_TOP_FIVE_INKS)
    expect(getTopFiveInks('light')).toBe(LIGHT_TOP_FIVE_INKS)
    expect(getTopFiveInks('dark')).toBe(DARK_TOP_FIVE_INKS)
    expect(getTopFiveInks('light')[4]?.name).toBe('Charcoal')
    expect(getTopFiveInks('dark')[4]?.name).toBe('Bone')
  })

  it('converts hex to rgba with or without leading # and clamps alpha to [0, 1]', () => {
    expect(hexToRgba('#B55D4C', 0.5)).toBe('rgba(181, 93, 76, 0.5000)')
    expect(hexToRgba('B55D4C', 0.25)).toBe('rgba(181, 93, 76, 0.2500)')
    expect(hexToRgba('#2A2622', -0.4)).toBe('rgba(42, 38, 34, 0.0000)')
    expect(hexToRgba('2A2622', 1.8)).toBe('rgba(42, 38, 34, 1.0000)')
  })

  it('adjusts hex luminance by factor and clamps channels to #000000 and #ffffff', () => {
    expect(adjustHexLuminance('#804020', 0.5)).toBe('#402010')
    expect(adjustHexLuminance('#402010', 2)).toBe('#804020')
    expect(adjustHexLuminance('804020', 0.5)).toBe('#402010')
    expect(adjustHexLuminance('#804020', 0)).toBe('#000000')
    expect(adjustHexLuminance('#804020', -2)).toBe('#000000')
    expect(adjustHexLuminance('#808080', 3)).toBe('#ffffff')
  })
})

describe('utils/poster/layout.ts', () => {
  it('truncates labels only when exceeding maxChars and trims trailing whitespace before ellipsis', () => {
    expect(truncateLabel('Radiohead', 12)).toBe('Radiohead')
    expect(truncateLabel('Radiohead', 9)).toBe('Radiohead')
    expect(truncateLabel('Khruangbin & Leon Bridges', 10)).toBe('Khruangbi…')
    expect(truncateLabel('Miles Davis Quintet', 6)).toBe('Miles…')
  })

  it('builds a valid SVG open disc arc path leaving the 12 o’clock seam', () => {
    const cx = 600
    const cy = 800
    const radius = 450
    const path = buildOpenDiscArcPath(cx, cy, radius)

    expect(path.startsWith('M ')).toBe(true)
    expect(path).toContain(` A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 `)

    const match = /^M ([\d.-]+) ([\d.-]+) A [\d.-]+ [\d.-]+ 0 1 1 ([\d.-]+) ([\d.-]+)$/.exec(
      path,
    )
    expect(match).not.toBeNull()

    const x0 = Number(match![1])
    const y0 = Number(match![2])
    const x1 = Number(match![3])
    const y1 = Number(match![4])

    expect(Math.hypot(x0 - cx, y0 - cy)).toBeCloseTo(radius, 1)
    expect(Math.hypot(x1 - cx, y1 - cy)).toBeCloseTo(radius, 1)
    expect(x0).toBeGreaterThan(cx)
    expect(x1).toBeLessThan(cx)
    expect(y0).toBeLessThan(cy)
    expect(y1).toBeLessThan(cy)
  })

  it('builds annotated gauge rows with 0, minimum 1 for tiny positive values, and 18 for 100%', () => {
    const zeroRows = buildAnnotatedGaugeRows({
      replayLoyalty: 0,
      discoveryBreadth: 0.01,
      trackCompletion: 0.5,
      nocturnalShare: 1.0,
      volumeSparkline: [],
      peakBucketMinutes: 0,
      peakBucketLabel: '',
    })

    expect(zeroRows).toHaveLength(4)
    expect(zeroRows[0]).toMatchObject({
      key: 'loyalty',
      activeHatches: 0,
      totalHatches: 18,
      pctLabel: '0%',
    })
    expect(zeroRows[1]).toMatchObject({
      key: 'discovery',
      activeHatches: 1,
      totalHatches: 18,
      pctLabel: '1%',
    })
    expect(zeroRows[2]).toMatchObject({
      key: 'completion',
      activeHatches: 9,
      totalHatches: 18,
      pctLabel: '50%',
    })
    expect(zeroRows[3]).toMatchObject({
      key: 'nocturnal',
      activeHatches: 18,
      totalHatches: 18,
      pctLabel: '100%',
    })
  })

  it('computes groove runs across empty buckets, contiguous runs, zero-gaps, and clamped samples', () => {
    expect(computeGrooveRuns([], 0)).toEqual([])

    const makeBucket = (index: number, total: number, intensity: number): AngularBucket => ({
      index,
      startAngleFrac: index / total,
      endAngleFrac: (index + 1) / total,
      totalMinutes: intensity > 0 ? 60 : 0,
      totalIntensity: intensity,
      topEntityMinutes: [intensity > 0 ? 60 : 0, 0, 0, 0, 0],
      topEntityIntensities: [intensity, 0, 0, 0, 0],
      dominantTopIndex: intensity > 0 ? 0 : -1,
      otherMinutes: 0,
      distinctEntities: intensity > 0 ? 1 : 0,
      discoveryIntensity: 0,
    })

    const contiguous = [
      makeBucket(0, 3, 0.4),
      makeBucket(1, 3, 1.0),
      makeBucket(2, 3, 0.6),
    ]
    const contiguousRuns = computeGrooveRuns(contiguous, 0)
    expect(contiguousRuns).toHaveLength(1)
    expect(contiguousRuns[0]!.avgIntensity).toBeCloseTo((0.4 + 1.0 + 0.6) / 3, 5)
    expect(contiguousRuns[0]!.samples.length).toBeGreaterThanOrEqual(2)
    for (const s of contiguousRuns[0]!.samples) {
      expect(s.intensity).toBeGreaterThanOrEqual(0)
      expect(s.intensity).toBeLessThanOrEqual(1)
    }

    const splitBuckets = [
      makeBucket(0, 5, 1.0),
      makeBucket(1, 5, 1.5),
      makeBucket(2, 5, 0),
      makeBucket(3, 5, 0.01),
      makeBucket(4, 5, 0.8),
    ]
    const splitRuns = computeGrooveRuns(splitBuckets, 0)
    expect(splitRuns).toHaveLength(2)
    for (const run of splitRuns) {
      for (const s of run.samples) {
        expect(s.intensity).toBeGreaterThanOrEqual(0)
        expect(s.intensity).toBeLessThanOrEqual(1)
      }
    }
  })

  it('computes dot matrix metrics and 11 era transition hatch segments per transition frac', () => {
    const metrics = computeDotMatrixMetrics(450, 53, 1)
    expect(metrics.dotOuterR).toBeCloseTo(450 * DISC_RINGS.dotOuter, 5)
    expect(metrics.dotInnerR).toBeCloseTo(450 * DISC_RINGS.dotInner, 5)
    expect(metrics.ringStep).toBeCloseTo((metrics.dotOuterR - metrics.dotInnerR) / 6, 5)
    expect(metrics.emptyPinRadius).toBeGreaterThan(0)
    expect(metrics.minActiveRadius).toBeGreaterThan(metrics.emptyPinRadius)
    expect(metrics.maxDotRadius).toBeGreaterThanOrEqual(metrics.minActiveRadius)

    expect(computeEraTransitionHatchLines([], 600, 800, 450)).toEqual([])

    const oneTransition = computeEraTransitionHatchLines([0.25], 600, 800, 450)
    expect(oneTransition).toHaveLength(11)
    for (const seg of oneTransition) {
      const r1 = Math.hypot(seg.x1 - 600, seg.y1 - 800)
      const r2 = Math.hypot(seg.x2 - 600, seg.y2 - 800)
      expect(r1).toBeGreaterThanOrEqual(450 * (DISC_RINGS.barcodeBase - 0.004) - 0.01)
      expect(r2).toBeLessThanOrEqual(450 * 0.774 + 0.01)
    }

    const threeTransitions = computeEraTransitionHatchLines([0.1, 0.5, 0.85], 600, 800, 450)
    expect(threeTransitions).toHaveLength(33)
  })

  it('evaluates Catmull-Rom endpoints accurately and produces deterministic hash sequences', () => {
    expect(catmullRomValue(0.1, 0.42, 0.87, 0.3, 0)).toBeCloseTo(0.42, 10)
    expect(catmullRomValue(0.1, 0.42, 0.87, 0.3, 1)).toBeCloseTo(0.87, 10)

    const rngA = deterministicHash(123456)
    const rngB = deterministicHash(123456)
    const rngC = deterministicHash(654321)

    const seqA = Array.from({ length: 8 }, () => rngA())
    const seqB = Array.from({ length: 8 }, () => rngB())
    const seqC = Array.from({ length: 8 }, () => rngC())

    expect(seqA).toEqual(seqB)
    expect(seqA).not.toEqual(seqC)
    for (const val of seqA) {
      expect(val).toBeGreaterThanOrEqual(0)
      expect(val).toBeLessThan(1)
    }
  })

  it('builds poster export filenames for dark theme, multi-year all, and single-year scopes', () => {
    expect(
      buildPosterExportFilename(
        { scope: 2026, yearsCovered: [2026], theme: 'dark' },
        'poster-3-4',
        'png',
      ),
    ).toBe('how-2026-sounded-dark-300dpi.png')

    expect(
      buildPosterExportFilename(
        { scope: 'all', yearsCovered: [2023, 2024, 2025, 2026], theme: 'light' },
        'vinyl-1-1',
        'png',
      ),
    ).toBe('the-years-in-sound-sleeve-300dpi.png')

    expect(
      buildPosterExportFilename(
        { scope: 'all', yearsCovered: [2026], theme: 'dark' },
        'poster-3-4',
        'svg',
      ),
    ).toBe('how-2026-sounded-dark-vector.svg')
  })

  it('clamps wide colophon rows and long custom titles in both layout helper and standalone SVG export', () => {
    const plays: NormalizedPlay[] = [
      makePlay(2026, 0, 5, 600, 'Extremely Long Progressive Rock Band Name Alpha'),
      makePlay(2026, 1, 5, 500, 'Another Very Long Ambient Electronic Duo Beta'),
      makePlay(2026, 2, 5, 450, 'Third Remarkably Long Shoegaze Collective Gamma'),
      makePlay(2026, 3, 5, 400, 'Fourth Artist'),
      makePlay(2026, 4, 5, 350, 'Fifth Artist'),
    ]
    const agg = aggregatePosterData(makeArchive(plays, [2026]), 2026, 'artists', 'light')
    const longTitled = {
      ...agg,
      headerTitle: 'A VERY LONG CUSTOM POSTER TITLE FOR TESTING CLAMPING',
    }
    const layout = computePosterLayout(1200, 'poster', 'colophon', 'poster-3-4')

    const rows = computeColophonLayout(longTitled.topEntities, layout, (t) => t.length * 14)
    expect(rows).toHaveLength(2)
    expect(rows[0]!.scale).toBeLessThan(1)

    const titleScale = computeTrackedTextScale(
      longTitled.headerTitle,
      layout.header.fontPx,
      layout.header.trackingEm,
      layout.width * 0.84,
    )
    expect(titleScale).toBeLessThan(1)

    const fakeFontCss =
      '@font-face { font-family: "Cormorant Garamond"; src: url("data:font/woff2;base64,AAAA") format("woff2"); }'
    const svg = buildPosterSvgString(longTitled, {
      format: 'poster-3-4',
      legendMode: 'colophon',
      embeddedFontCss: fakeFontCss,
      measureTextWidth: (t) => t.length * 14,
    })

    expect(svg).toContain(fakeFontCss)
    expect(svg).toContain('scale(')
    expect(svg).not.toContain('<foreignObject')
  })
})

describe('utils/poster/hitTest.ts', () => {
  it('returns Unassigned Groove #5 when archive has fewer than 5 top entities', () => {
    const archive = makeArchive([makePlay(2026, 3, 15, 45, 'Radiohead', 'In Rainbows')], [2026])
    const agg = aggregatePosterData(archive, 2026, 'artists', 'light')
    expect(agg.topEntities).toHaveLength(1)

    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)
    const hit = hitTestPosterPoint(cx + R * 0.435, cy, agg, false, 1200)

    expect(hit).not.toBeNull()
    expect(hit?.zone).toBe('groove')
    expect(hit?.title).toBe('Unassigned Groove #5')
    expect(hit?.metric).toBe('Fewer than 5 favorites in this period')
    expect(hit?.accentColor).toBe(LIGHT_TOP_FIVE_INKS[4]!.hex)
  })

  it('displays "Album — Artist" title on groove hit when grouped by albums', () => {
    const archive = makeArchive(
      [makePlay(2026, 4, 10, 90, 'Radiohead', 'In Rainbows', 'Reckoner')],
      [2026],
    )
    const agg = aggregatePosterData(archive, 2026, 'albums', 'light')
    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)
    const hit = hitTestPosterPoint(cx + R * 0.694, cy, agg, false, 1200)

    expect(hit?.zone).toBe('groove')
    expect(hit?.title).toBe('In Rainbows — Radiohead')
  })

  it('hit-tests unplugged days, outside-Top-5 days, and plural weekday titles in biweekly/monthly modes', () => {
    const plays: NormalizedPlay[] = [
      makePlay(2026, 2, 2, 300, 'Artist One'),
      makePlay(2026, 2, 9, 280, 'Artist Two'),
      makePlay(2026, 2, 16, 260, 'Artist Three'),
      makePlay(2026, 2, 23, 240, 'Artist Four'),
      makePlay(2026, 2, 30, 220, 'Artist Five'),
      makePlay(2026, 4, 13, 55, 'Long Tail Six'),
    ]
    const singleArchive = makeArchive(plays, [2026])
    const weeklyAgg = aggregatePosterData(singleArchive, 2026, 'artists', 'light')
    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)

    const may13Col = Math.floor(
      weeklyAgg.dotMatrix.findIndex(
        (c) => c.inRange && c.weekday === 2 && c.minutes === 55 && c.dominantTopRankIndex === -1,
      ) / 7,
    )
    expect(may13Col).toBeGreaterThanOrEqual(0)

    const ringStep = (DISC_RINGS.dotOuter - DISC_RINGS.dotInner) / 6

    const unpluggedPt = bucketCenterPoint(
      cx,
      cy,
      R,
      DISC_RINGS.dotOuter - 1 * ringStep,
      may13Col,
      weeklyAgg.numColumns,
    )
    const unpluggedHit = hitTestPosterPoint(
      unpluggedPt.x,
      unpluggedPt.y,
      weeklyAgg,
      false,
      1200,
    )
    expect(unpluggedHit?.zone).toBe('dots')
    expect(unpluggedHit?.metric).toBe('Unplugged — 0 min recorded')

    const outsidePt = bucketCenterPoint(
      cx,
      cy,
      R,
      DISC_RINGS.dotOuter - 2 * ringStep,
      may13Col,
      weeklyAgg.numColumns,
    )
    const outsideHit = hitTestPosterPoint(outsidePt.x, outsidePt.y, weeklyAgg, false, 1200)
    expect(outsideHit?.zone).toBe('dots')
    expect(outsideHit?.metric).toBe('55 min · Outside overall Top 5')

    const biweeklyYears = [2023, 2024, 2025, 2026]
    const biweeklyArchive = makeArchive(
      biweeklyYears.map((y) => makePlay(y, 5, 15, 60, 'Artist One')),
      biweeklyYears,
    )
    const biweeklyAgg = aggregatePosterData(biweeklyArchive, 'all', 'artists', 'light')
    expect(biweeklyAgg.resolution).toBe('biweekly')

    const biweeklyMonPt = bucketCenterPoint(
      cx,
      cy,
      R,
      DISC_RINGS.dotOuter,
      2,
      biweeklyAgg.numColumns,
    )
    const biweeklyHit = hitTestPosterPoint(
      biweeklyMonPt.x,
      biweeklyMonPt.y,
      biweeklyAgg,
      false,
      1200,
    )
    expect(biweeklyHit?.zone).toBe('dots')
    expect(biweeklyHit?.title).toMatch(/^Mondays · /)

    const monthlyYears = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]
    const monthlyArchive = makeArchive(
      monthlyYears.map((y) => makePlay(y, 5, 15, 60, 'Artist One')),
      monthlyYears,
    )
    const monthlyAgg = aggregatePosterData(monthlyArchive, 'all', 'artists', 'light')
    expect(monthlyAgg.resolution).toBe('monthly')

    const monthlyThuPt = bucketCenterPoint(
      cx,
      cy,
      R,
      DISC_RINGS.dotOuter - 3 * ringStep,
      5,
      monthlyAgg.numColumns,
    )
    const monthlyHit = hitTestPosterPoint(
      monthlyThuPt.x,
      monthlyThuPt.y,
      monthlyAgg,
      false,
      1200,
    )
    expect(monthlyHit?.zone).toBe('dots')
    expect(monthlyHit?.title).toMatch(/^Thursdays · /)
  })

  it('hit-tests dominant crown for empty buckets and buckets led outside the Top 5', () => {
    const plays: NormalizedPlay[] = [
      makePlay(2026, 2, 2, 300, 'Artist One'),
      makePlay(2026, 2, 9, 280, 'Artist Two'),
      makePlay(2026, 2, 16, 260, 'Artist Three'),
      makePlay(2026, 2, 23, 240, 'Artist Four'),
      makePlay(2026, 2, 30, 220, 'Artist Five'),
      makePlay(2026, 7, 12, 75, 'Long Tail Six'),
    ]
    const archive = makeArchive(plays, [2026])
    const agg = aggregatePosterData(archive, 2026, 'artists', 'light')
    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)

    const emptyCol = agg.buckets.findIndex((b) => b.totalMinutes === 0)
    const outsideCol = agg.buckets.findIndex(
      (b) => b.totalMinutes > 0 && b.dominantTopIndex === -1,
    )
    expect(emptyCol).toBeGreaterThanOrEqual(0)
    expect(outsideCol).toBeGreaterThanOrEqual(0)

    const emptyPt = bucketCenterPoint(cx, cy, R, DISC_RINGS.crownMid, emptyCol, agg.numColumns)
    const emptyHit = hitTestPosterPoint(emptyPt.x, emptyPt.y, agg, false, 1200)
    expect(emptyHit?.zone).toBe('crown')
    expect(emptyHit?.metric).toBe('No qualifying plays recorded')

    const outsidePt = bucketCenterPoint(cx, cy, R, DISC_RINGS.crownMid, outsideCol, agg.numColumns)
    const outsideHit = hitTestPosterPoint(outsidePt.x, outsidePt.y, agg, false, 1200)
    expect(outsideHit?.zone).toBe('crown')
    expect(outsideHit?.metric).toBe('Led outside Top 5 (75 min total)')
    expect(outsideHit?.hint).toBeTruthy()
    expect(outsideHit?.centerTitle).toBeTruthy()
    expect(outsideHit?.highlight.anchorAngleFrac).toBeGreaterThanOrEqual(0)
  })

  it('computes 24h circadian clock and pressing label layouts and renders both in SVG export', () => {
    const plays: NormalizedPlay[] = [
      {
        ts: new Date(2026, 2, 10, 22, 15, 0).getTime(),
        msPlayed: 120 * 60_000,
        trackName: 'Midnight Track',
        artistName: 'Night Artist',
        albumName: 'Night Album',
      },
      {
        ts: new Date(2026, 2, 11, 14, 0, 0).getTime(),
        msPlayed: 45 * 60_000,
        trackName: 'Afternoon Track',
        artistName: 'Day Artist',
        albumName: 'Day Album',
      },
    ]
    const archive = makeArchive(plays, [2026])
    const agg = aggregatePosterData(archive, 2026, 'artists', 'light')

    expect(agg.hourlyMinutes).toHaveLength(24)
    expect(agg.hourlyMinutes?.[22]).toBe(120)
    expect(agg.peakHour).toBe(22)

    const clock = computeCircadianClock(agg, 600, 800, 450, 1)
    expect(clock.needles).toHaveLength(24)
    expect(clock.cardinals.map((c) => c.text)).toEqual(['00', '06', '12', '18'])
    const peakNeedles = clock.needles.filter((n) => n.isPeak)
    expect(peakNeedles).toHaveLength(1)
    expect(peakNeedles[0]?.hour).toBe(22)
    expect(peakNeedles[0]?.isNocturnal).toBe(true)

    const label = computePressingLabel(agg, 600, 800, 450, 1)
    expect(label.topGlyphs.map((g) => g.char).join('')).toContain('2026 PRESSING')
    expect(label.bottomGlyphs.map((g) => g.char).join('')).toContain('MIDNIGHT TRACK')
    expect(label.leftStamp.caption).toBe('TOP SONG')
    expect(label.leftStamp.value).toBe('1×')
    expect(label.rightStamp.caption).toBe('ARTISTS')

    const clockSvg = buildPosterSvgString(agg, { centerStyle: 'clock' })
    expect(clockSvg).toContain('>00<')
    expect(clockSvg).toContain('>18<')

    const labelSvg = buildPosterSvgString(agg, { centerStyle: 'label' })
    expect(labelSvg).toContain('TOP SONG')
    expect(labelSvg).toContain('ARTISTS')

    const linerLayout = computePosterLayout(1200, 'poster', 'liner', 'poster-3-4')
    expect(linerLayout.liner.visible).toBe(true)
    expect(linerLayout.colophon.visible).toBe(false)
    const linerEntries = computeLinerNotesLayout(agg.topTracks, linerLayout)
    expect(linerEntries.length).toBeGreaterThan(0)
    expect(linerEntries[0]?.indexText).toBe('01')

    const linerSvg = buildPosterSvgString(agg, { legendMode: 'liner' })
    expect(linerSvg).toContain('id="liner-notes-tracklist"')
    expect(linerSvg).toContain('MOST PLAYED SONGS')
  })

  it('ranks topTracks primarily by playCount and caps at 6 entries', () => {
    const plays: NormalizedPlay[] = [
      // Long song played once (60m total)
      makePlay(2026, 0, 1, 60, 'Long Artist', 'LP', 'Epic Suite'),
      // Short song played 3 times (9m total) — should rank #1 by play count
      makePlay(2026, 0, 2, 3, 'Pop Artist', 'Single', 'Loop Hit'),
      makePlay(2026, 0, 3, 3, 'Pop Artist', 'Single', 'Loop Hit'),
      makePlay(2026, 0, 4, 3, 'Pop Artist', 'Single', 'Loop Hit'),
      // Extra tracks to verify cap of 6
      makePlay(2026, 0, 5, 5, 'A3', 'LP', 'Track 3'),
      makePlay(2026, 0, 6, 4, 'A4', 'LP', 'Track 4'),
      makePlay(2026, 0, 7, 3, 'A5', 'LP', 'Track 5'),
      makePlay(2026, 0, 8, 2, 'A6', 'LP', 'Track 6'),
      makePlay(2026, 0, 9, 1, 'A7', 'LP', 'Track 7'),
    ]
    const agg = aggregatePosterData(makeArchive(plays, [2026]), 2026, 'artists', 'light')
    expect(agg.topTracks).toHaveLength(6)
    expect(agg.topTracks?.[0]?.label).toBe('Loop Hit')
    expect(agg.topTracks?.[0]?.playCount).toBe(3)
    expect(agg.topTracks?.[1]?.label).toBe('Epic Suite')
  })

  it('produces dynamic contextual stories for peak days, debuts, and spindle circadian summary', () => {
    const plays: NormalizedPlay[] = [
      {
        ts: new Date(2026, 0, 5, 22, 0, 0).getTime(),
        msPlayed: 240 * 60_000,
        trackName: 'Opener',
        artistName: 'Alpha',
        albumName: 'First',
      },
      {
        ts: new Date(2026, 5, 10, 22, 0, 0).getTime(),
        msPlayed: 60 * 60_000,
        trackName: 'Mid',
        artistName: 'Alpha',
        albumName: 'First',
      },
    ]
    const archive = makeArchive(plays, [2026])
    const agg = aggregatePosterData(archive, 2026, 'artists', 'light')
    const { cx, cy, discRadius: R } = computePosterGeometry(1200, 'poster', false)

    const spindleHit = hitTestPosterPoint(cx, cy, agg, false, 1200)
    expect(spindleHit?.zone).toBe('spindle')
    expect(spindleHit?.explanation).toContain('10 PM')
    expect(spindleHit?.explanation).toContain('nocturnal')
    expect(spindleHit?.hint).toContain('24h Clock')

    const peakCell = agg.dotMatrix.find((c) => c.isPeakDay)
    expect(peakCell).toBeDefined()
    expect(peakCell?.peakRank).toBe(1)
    const ringStep = (DISC_RINGS.dotOuter - DISC_RINGS.dotInner) / 6
    const peakPt = bucketCenterPoint(
      cx,
      cy,
      R,
      DISC_RINGS.dotOuter - peakCell!.weekday * ringStep,
      peakCell!.col,
      agg.numColumns,
    )
    const peakHit = hitTestPosterPoint(peakPt.x, peakPt.y, agg, false, 1200)
    expect(peakHit?.zone).toBe('dots')
    expect(peakHit?.explanation).toContain('Peak day (#1 of the pressing)')
  })
})
