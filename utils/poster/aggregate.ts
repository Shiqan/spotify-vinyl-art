import type { NormalizedArchive, NormalizedPlay } from '../adapters/types'
import {
  getPosterPalette,
  getTopFiveInks,
  type PosterTheme,
} from './palette'

export type TimeScope = number | 'all' | 'rolling12'
export type GroupingDimension = 'artists' | 'albums'
export type BucketResolution = 'weekly' | 'biweekly' | 'monthly'

export interface RankedEntity {
  rank: number // 1..5
  key: string
  label: string
  sublabel: string | null
  minutes: number
  playCount: number
  share: number // 0..1 of total scoped minutes
  colorHex: string
  inkName: string
}

export interface DotCell {
  /** Angular column index (0 .. numColumns - 1) */
  col: number
  /** Day of week Monday-first: 0 = Mon .. 6 = Sun */
  weekday: number
  /** False when cell falls outside the scoped start/end calendar dates */
  inRange: boolean
  /** Total minutes played in this cell */
  minutes: number
  /** Normalized intensity 0..1 relative to 95th-percentile active cell */
  intensity: number
  /** Rank index 0..4 if a Top-5 entity was played in this cell, or -1 for non-Top-5 / empty */
  dominantTopRankIndex: number
  /** Resolved fill color hex */
  colorHex: string
  /** True for the top 3 highest-minute listening days in the scoped period */
  isPeakDay?: boolean
}

export interface AngularBucket {
  index: number
  startAngleFrac: number // 0..1
  endAngleFrac: number // 0..1
  totalMinutes: number
  /** Normalized total volume 0..1 */
  totalIntensity: number
  /** Minutes per Top-5 entity (length 5) */
  topEntityMinutes: number[]
  /** Normalized intensity 0..1 per Top-5 entity (length 5) */
  topEntityIntensities: number[]
  /** Dominant Top-5 index (0..4) in this bucket, or -1 if none */
  dominantTopIndex: number
  /** Minutes played outside the Top-5 entities */
  otherMinutes: number
  /** Count of distinct entities explored in this bucket */
  distinctEntities: number
  /** Normalized discovery / long-tail score 0..1 for the stippled grain band */
  discoveryIntensity: number
}

export interface FineBarcodePulse {
  angleFrac: number // 0..1
  intensity: number // 0..1
  dominantTopIndex: number // 0..4 or -1
}

export interface PerimeterMarker {
  angleFrac: number // 0..1 clockwise from 12 o'clock
  kind: 'year' | 'month' | 'minor'
  label?: string
  /** For month labels positioned mid-span rather than on the tick divider */
  labelAngleFrac?: number
}

export interface FingerprintMetrics {
  /** Top-5 share of total listening minutes (0..1) */
  replayLoyalty: number
  /** Non-Top-5 & artist variety breadth ratio (0..1) */
  discoveryBreadth: number
  /** Full-listen completion ratio (0..1) */
  trackCompletion: number
  /** Share of plays during evening/night hours 20:00–04:59 local time (0..1) */
  nocturnalShare: number
  /** Normalized [0..1] bucket volume series for the macro sparkline */
  volumeSparkline: number[]
  /** Peak bucket minutes for the sparkline callout */
  peakBucketMinutes: number
  /** Peak bucket date label for the sparkline callout */
  peakBucketLabel: string
}

export interface AggregatedPosterData {
  theme: PosterTheme
  scope: TimeScope
  effectiveGrouping: 'artists' | 'albums' | 'tracks'
  resolution: BucketResolution
  headerTitle: string
  footerSubtitle: string
  yearsCovered: number[]
  rangeStartMs: number
  rangeEndMs: number
  alignedStartMondayMs: number
  totalMinutes: number
  totalPlays: number
  distinctArtistsCount: number
  topEntities: RankedEntity[]
  numColumns: number
  dotMatrix: DotCell[] // length = numColumns * 7
  buckets: AngularBucket[] // length = numColumns
  barcodePulses: FineBarcodePulse[]
  perimeterMarkers: PerimeterMarker[]
  /** Normalized [0..1] angles marking year boundaries and sustained Top-5 crown shifts */
  eraTransitionFracs: number[]
  /** First-ever play angle within the scoped period for each Top-5 entity */
  topEntityDebuts: { rankIdx: number; angleFrac: number; colorHex: string }[]
  /** Local listening fingerprint gauges & macro sparkline for annotated prints */
  fingerprintMetrics: FingerprintMetrics
}

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function mondayFirstWeekday(date: Date): number {
  const d = date.getDay() // 0 = Sun .. 6 = Sat
  return d === 0 ? 6 : d - 1
}

/**
 * Compute exact integer calendar days between two local `Date` values (`b - a`),
 * immune to 23-hour / 25-hour Daylight Saving Time transitions.
 */
export function localCalendarDayDiff(from: Date, to: Date): number {
  const utcFrom = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const utcTo = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((utcTo - utcFrom) / 86_400_000)
}

function percentile95(values: number[]): number {
  const positive = values.filter((v) => v > 0).sort((a, b) => a - b)
  if (positive.length === 0) return 1
  const idx = Math.min(positive.length - 1, Math.floor(positive.length * 0.95))
  return Math.max(1, positive[idx]!)
}

function findDominantTopIndex(topMs: readonly number[]): number {
  let bestIdx = -1
  let bestVal = 0
  for (let t = 0; t < 5; t++) {
    const val = topMs[t] ?? 0
    if (val > bestVal) {
      bestVal = val
      bestIdx = t
    }
  }
  return bestIdx
}

function entityKeyAndLabels(
  play: NormalizedPlay,
  effectiveGrouping: 'artists' | 'albums' | 'tracks',
): { key: string; label: string; sublabel: string | null } {
  if (effectiveGrouping === 'artists') {
    return {
      key: play.artistName.toLowerCase(),
      label: play.artistName,
      sublabel: null,
    }
  }
  if (effectiveGrouping === 'albums' && play.albumName) {
    return {
      key: `${play.artistName.toLowerCase()}::${play.albumName.toLowerCase()}`,
      label: play.albumName,
      sublabel: play.artistName,
    }
  }
  return {
    key: `${play.artistName.toLowerCase()}::${play.trackName.toLowerCase()}`,
    label: play.trackName,
    sublabel: play.artistName,
  }
}

export function pickDefaultYear(archive: NormalizedArchive): TimeScope {
  const years = archive.availableYears
  if (years.length === 0) return new Date().getFullYear()
  if (years.length === 1) return years[0]!

  // Prefer the most recent year that has meaningful listening activity (>= 20 plays)
  const countsByYear = new Map<number, number>()
  for (let i = 0; i < archive.plays.length; i++) {
    const y = new Date(archive.plays[i]!.ts).getFullYear()
    countsByYear.set(y, (countsByYear.get(y) ?? 0) + 1)
  }

  for (let i = years.length - 1; i >= 0; i--) {
    const y = years[i]!
    if ((countsByYear.get(y) ?? 0) >= 20) {
      return y
    }
  }

  return years[years.length - 1]!
}

export function aggregatePosterData(
  archive: NormalizedArchive,
  scope: TimeScope,
  grouping: GroupingDimension,
  theme: PosterTheme = 'light',
): AggregatedPosterData {
  const palette = getPosterPalette(theme)
  const topFiveInks = getTopFiveInks(theme)
  const effectiveGrouping: 'artists' | 'albums' | 'tracks' =
    grouping === 'artists' ? 'artists' : archive.hasAlbumMetadata ? 'albums' : 'tracks'

  // Determine timeline span & adaptive bucket resolution
  let rangeStart: Date = new Date(0)
  let rangeEnd: Date = new Date(0)
  if (scope === 'rolling12') {
    let latestTs = Date.now()
    for (let i = 0; i < archive.plays.length; i++) {
      if (archive.plays[i]!.ts > latestTs || i === 0) {
        latestTs = archive.plays[i]!.ts
      }
    }
    const endD = new Date(latestTs)
    rangeEnd = new Date(endD.getFullYear(), endD.getMonth(), endD.getDate(), 23, 59, 59, 999)
    rangeStart = new Date(
      endD.getFullYear() - 1,
      endD.getMonth(),
      endD.getDate() + 1,
      0,
      0,
      0,
      0,
    )
  }

  // Filter plays to selected scope using browser local calendar year or rolling 12-month window
  const scopedPlays =
    scope === 'all'
      ? archive.plays
      : scope === 'rolling12'
        ? archive.plays.filter(
            (p) => p.ts >= rangeStart.getTime() && p.ts <= rangeEnd.getTime(),
          )
        : archive.plays.filter((p) => new Date(p.ts).getFullYear() === scope)

  const yearsSet = new Set<number>()
  const artistSet = new Set<string>()
  let totalMs = 0

  const entityTotals = new Map<
    string,
    { label: string; sublabel: string | null; ms: number; count: number }
  >()

  let skipSignalTotal = 0
  let skippedCount = 0
  let longListenCount = 0
  let nocturnalCount = 0

  for (let i = 0; i < scopedPlays.length; i++) {
    const p = scopedPlays[i]!
    const d = new Date(p.ts)
    const hour = d.getHours()
    if (hour >= 20 || hour < 5) nocturnalCount++
    if (p.skipped !== undefined) {
      skipSignalTotal++
      if (p.skipped) skippedCount++
    }
    if (p.msPlayed >= 120_000) longListenCount++

    yearsSet.add(d.getFullYear())
    artistSet.add(p.artistName.toLowerCase())
    totalMs += p.msPlayed

    const { key, label, sublabel } = entityKeyAndLabels(p, effectiveGrouping)
    const entry = entityTotals.get(key)
    if (entry) {
      entry.ms += p.msPlayed
      entry.count += 1
    } else {
      entityTotals.set(key, { label, sublabel, ms: p.msPlayed, count: 1 })
    }
  }

  const yearsCovered =
    scope === 'all' || scope === 'rolling12'
      ? yearsSet.size > 0
        ? Array.from(yearsSet).sort((a, b) => a - b)
        : archive.availableYears.length > 0
          ? [...archive.availableYears]
          : [new Date().getFullYear()]
      : [scope]

  const totalMinutes = Math.round(totalMs / 60_000)

  // Rank Top 5 strictly by total listening time (msPlayed), with deterministic tie-breakers
  const sortedEntities = Array.from(entityTotals.entries())
    .sort((a, b) => b[1].ms - a[1].ms || b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, 5)

  const topKeyToIndex = new Map<string, number>()
  const topFirstPlayTs = new Map<number, number>()
  const topEntities: RankedEntity[] = sortedEntities.map(([key, info], idx) => {
    topKeyToIndex.set(key, idx)
    const ink = topFiveInks[idx]!
    const mins = Math.round(info.ms / 60_000)
    return {
      rank: idx + 1,
      key,
      label: info.label,
      sublabel: info.sublabel,
      minutes: mins,
      playCount: info.count,
      share: totalMs > 0 ? info.ms / totalMs : 0,
      colorHex: ink.hex,
      inkName: ink.name,
    }
  })

  // Determine timeline span & adaptive bucket resolution
  const firstYear = yearsCovered[0]!
  const lastYear = yearsCovered[yearsCovered.length - 1]!
  const numYears = Math.max(1, lastYear - firstYear + 1)

  let resolution: BucketResolution = 'weekly'
  if (scope === 'all') {
    if (numYears >= 7) resolution = 'monthly'
    else if (numYears >= 4) resolution = 'biweekly'
    else resolution = 'weekly'
  }

  if (scope !== 'rolling12') {
    rangeStart = new Date(firstYear, 0, 1, 0, 0, 0, 0)
    rangeEnd = new Date(lastYear, 11, 31, 23, 59, 59, 999)
  }
  const rangeSpanMs = Math.max(1, rangeEnd!.getTime() - rangeStart!.getTime())

  let numColumns: number
  const alignedStartMonday = new Date(rangeStart)
  const startWeekday = mondayFirstWeekday(rangeStart)
  alignedStartMonday.setDate(alignedStartMonday.getDate() - startWeekday)
  alignedStartMonday.setHours(0, 0, 0, 0)

  const totalCalendarDaysFromAlignedMonday = localCalendarDayDiff(alignedStartMonday, rangeEnd) + 1
  const totalAlignedWeeks = Math.max(1, Math.ceil(totalCalendarDaysFromAlignedMonday / 7))

  if (resolution === 'monthly') {
    numColumns = numYears * 12
  } else if (resolution === 'biweekly') {
    numColumns = Math.max(1, Math.ceil(totalAlignedWeeks / 2))
  } else {
    numColumns = totalAlignedWeeks
  }

  // Prepare accumulators for 7-ring dot matrix and angular buckets
  interface CellAccum {
    ms: number
    topMs: number[]
    inRange: boolean
  }

  const startDayOffsetMin = localCalendarDayDiff(alignedStartMonday, rangeStart)
  const endDayOffsetMax = localCalendarDayDiff(alignedStartMonday, rangeEnd)

  const cellAccums: CellAccum[] = Array.from({ length: numColumns * 7 }, () => ({
    ms: 0,
    topMs: [0, 0, 0, 0, 0],
    inRange: resolution === 'monthly', // refined below for weekly/biweekly
  }))

  if (resolution !== 'monthly') {
    const daysPerCol = resolution === 'biweekly' ? 14 : 7
    for (let col = 0; col < numColumns; col++) {
      for (let wd = 0; wd < 7; wd++) {
        const d1Offset = col * daysPerCol + wd
        const d2Offset = d1Offset + 7
        const d1In = d1Offset >= startDayOffsetMin && d1Offset <= endDayOffsetMax
        const d2In =
          resolution === 'biweekly' && d2Offset >= startDayOffsetMin && d2Offset <= endDayOffsetMax
        cellAccums[col * 7 + wd]!.inRange = d1In || d2In
      }
    }
  }

  interface BucketAccum {
    totalMs: number
    topMs: number[]
    otherMs: number
    entities: Set<string>
  }

  const bucketAccums: BucketAccum[] = Array.from({ length: numColumns }, () => ({
    totalMs: 0,
    topMs: [0, 0, 0, 0, 0],
    otherMs: 0,
    entities: new Set<string>(),
  }))

  // Fine radial barcode pulses (~365 pulses around the circle)
  const numPulses = Math.min(366, Math.max(180, numColumns * 4))
  const pulseAccums = Array.from({ length: numPulses }, () => ({
    ms: 0,
    topMs: [0, 0, 0, 0, 0],
  }))

  for (let i = 0; i < scopedPlays.length; i++) {
    const p = scopedPlays[i]!
    const d = new Date(p.ts)
    const wd = mondayFirstWeekday(d)

    let col: number
    if (resolution === 'monthly') {
      col = (d.getFullYear() - firstYear) * 12 + d.getMonth()
    } else {
      const calendarDays = localCalendarDayDiff(alignedStartMonday, d)
      const diffWeeks = Math.floor(calendarDays / 7)
      col = resolution === 'biweekly' ? Math.floor(diffWeeks / 2) : diffWeeks
    }
    col = Math.max(0, Math.min(numColumns - 1, col))

    const { key } = entityKeyAndLabels(p, effectiveGrouping)
    const topIdx = topKeyToIndex.get(key) ?? -1
    if (topIdx >= 0) {
      const prevTs = topFirstPlayTs.get(topIdx)
      if (prevTs === undefined || p.ts < prevTs) {
        topFirstPlayTs.set(topIdx, p.ts)
      }
    }

    const cell = cellAccums[col * 7 + wd]!
    cell.ms += p.msPlayed
    cell.inRange = true
    if (topIdx >= 0) {
      cell.topMs[topIdx] = (cell.topMs[topIdx] ?? 0) + p.msPlayed
    }

    const b = bucketAccums[col]!
    b.totalMs += p.msPlayed
    b.entities.add(key)
    if (topIdx >= 0) {
      b.topMs[topIdx] = (b.topMs[topIdx] ?? 0) + p.msPlayed
    } else {
      b.otherMs += p.msPlayed
    }

    const frac = Math.max(0, Math.min(0.999999, (p.ts - rangeStart.getTime()) / rangeSpanMs))
    const pIdx = Math.floor(frac * numPulses)
    const pulse = pulseAccums[pIdx]!
    pulse.ms += p.msPlayed
    if (topIdx >= 0) {
      pulse.topMs[topIdx] = (pulse.topMs[topIdx] ?? 0) + p.msPlayed
    }
  }

  // Normalize 7-ring dot cells
  const cellMinutesList = cellAccums.map((c) => c.ms / 60_000)
  const cellP95 = percentile95(cellMinutesList)

  const dotMatrix: DotCell[] = cellAccums.map((c, idx) => {
    const col = Math.floor(idx / 7)
    const weekday = idx % 7
    const minutes = c.ms > 0 ? Math.max(1, Math.round(c.ms / 60_000)) : 0
    const intensity = c.ms > 0 ? Math.min(1, Math.sqrt(c.ms / 60_000 / cellP95)) : 0

    // Dominant overall Top-5 Artist/Album if played that day; otherwise warm muted ink (#6E665E)
    const bestTopIdx = findDominantTopIndex(c.topMs)

    const colorHex =
      bestTopIdx >= 0 ? topFiveInks[bestTopIdx]!.hex : palette.inkMuted

    return {
      col,
      weekday,
      inRange: c.inRange,
      minutes,
      intensity,
      dominantTopRankIndex: bestTopIdx,
      colorHex,
    }
  })

  // Mark top 3 peak listening days with concentric halo indicators (ranked by exact msPlayed)
  const topPeakIndices = cellAccums
    .map((cell, idx) => ({ idx, ms: cell.ms }))
    .filter((item) => item.ms > 0)
    .sort((a, b) => b.ms - a.ms || a.idx - b.idx)
    .slice(0, 3)
  for (const peak of topPeakIndices) {
    dotMatrix[peak.idx]!.isPeakDay = true
  }

  // Normalize angular buckets
  const bucketTotalP95 = percentile95(bucketAccums.map((b) => b.totalMs / 60_000))
  const perEntityP95 = [0, 1, 2, 3, 4].map((t) =>
    percentile95(bucketAccums.map((b) => (b.topMs[t] ?? 0) / 60_000)),
  )
  const discoveryRawScores = bucketAccums.map(
    (b) => (b.otherMs / 60_000) * 0.7 + b.entities.size * 3.5,
  )
  const discoveryP95 = percentile95(discoveryRawScores)

  const buckets: AngularBucket[] = bucketAccums.map((b, idx) => {
    const domIdx = findDominantTopIndex(b.topMs)

    const topEntityMinutes = b.topMs.map((ms) => Math.round(ms / 60_000))
    const topEntityIntensities = b.topMs.map((ms, t) => {
      if (ms <= 0) return 0
      return Math.min(1, Math.pow(ms / 60_000 / perEntityP95[t]!, 0.65))
    })

    const discRaw = discoveryRawScores[idx]!

    return {
      index: idx,
      startAngleFrac: idx / numColumns,
      endAngleFrac: (idx + 1) / numColumns,
      totalMinutes: Math.round(b.totalMs / 60_000),
      totalIntensity:
        b.totalMs > 0 ? Math.min(1, Math.sqrt(b.totalMs / 60_000 / bucketTotalP95)) : 0,
      topEntityMinutes,
      topEntityIntensities,
      dominantTopIndex: domIdx,
      otherMinutes: Math.round(b.otherMs / 60_000),
      distinctEntities: b.entities.size,
      discoveryIntensity: discRaw > 0 ? Math.min(1, Math.sqrt(discRaw / discoveryP95)) : 0,
    }
  })

  // Apply gentle 3-tap lathe smoothing to inner vinyl groove intensities so sustained rotations
  // read as continuous pressed lacquer arcs while preserving zero- gaps during true hiatuses
  if (buckets.length >= 6) {
    const rawPerBucket = buckets.map((b) => [...b.topEntityIntensities])
    for (let i = 0; i < buckets.length; i++) {
      const prev = rawPerBucket[Math.max(0, i - 1)]!
      const curr = rawPerBucket[i]!
      const next = rawPerBucket[Math.min(buckets.length - 1, i + 1)]!
      buckets[i]!.topEntityIntensities = curr.map((val, t) => {
        const neighborAvg = ((prev[t] ?? 0) + (next[t] ?? 0)) * 0.5
        if (val === 0 && (prev[t] ?? 0) > 0.15 && (next[t] ?? 0) > 0.15) {
          return neighborAvg * 0.48
        }
        if (val === 0) return 0
        return Math.min(1, val * 0.64 + neighborAvg * 0.36)
      })
    }
  }

  // Normalize barcode pulses
  const pulseP95 = percentile95(pulseAccums.map((p) => p.ms / 60_000))
  const barcodePulses: FineBarcodePulse[] = pulseAccums.map((p, idx) => {
    const domIdx = findDominantTopIndex(p.topMs)
    return {
      angleFrac: (idx + 0.5) / numPulses,
      intensity: p.ms > 0 ? Math.min(1, Math.pow(p.ms / 60_000 / pulseP95, 0.7)) : 0,
      dominantTopIndex: domIdx,
    }
  })

  // Build perimeter calendar markers
  const perimeterMarkers: PerimeterMarker[] = []

  // Minor sub-ticks around perimeter
  const minorTickCount = Math.min(180, Math.max(52, numColumns))
  for (let i = 0; i < minorTickCount; i++) {
    perimeterMarkers.push({
      angleFrac: i / minorTickCount,
      kind: 'minor',
    })
  }

  if (scope === 'rolling12') {
    perimeterMarkers.push({
      angleFrac: 0,
      kind: 'year',
      label: String(rangeStart!.getFullYear()),
      labelAngleFrac: 0,
    })

    let cursor = new Date(rangeStart!.getFullYear(), rangeStart!.getMonth(), 1)
    while (cursor.getTime() <= rangeEnd!.getTime()) {
      const mStart = cursor.getTime()
      const mNext = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1).getTime()
      const clampedStart = Math.max(rangeStart!.getTime(), mStart)
      const clampedEnd = Math.min(rangeEnd!.getTime(), mNext)
      const midFrac = ((clampedStart + clampedEnd) / 2 - rangeStart!.getTime()) / rangeSpanMs
      const showLabel = clampedEnd - clampedStart > 10 * 86_400_000
      const labelAngleFrac = Math.max(0.01, Math.min(0.99, midFrac))

      if (mStart > rangeStart!.getTime()) {
        const startFrac = (mStart - rangeStart!.getTime()) / rangeSpanMs
        if (cursor.getMonth() === 0) {
          perimeterMarkers.push({
            angleFrac: startFrac,
            kind: 'year',
            label: String(cursor.getFullYear()),
            labelAngleFrac: startFrac,
          })
          if (showLabel) {
            perimeterMarkers.push({
              angleFrac: 0,
              kind: 'month',
              label: MONTH_NAMES[0],
              labelAngleFrac,
            })
          }
        } else {
          perimeterMarkers.push(
            showLabel
              ? {
                  angleFrac: startFrac,
                  kind: 'month',
                  label: MONTH_NAMES[cursor.getMonth()],
                  labelAngleFrac,
                }
              : {
                  angleFrac: startFrac,
                  kind: 'month',
                },
          )
        }
      } else if (showLabel) {
        perimeterMarkers.push({
          angleFrac: 0,
          kind: 'month',
          label: MONTH_NAMES[cursor.getMonth()],
          labelAngleFrac,
        })
      }

      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    }
  } else if (scope !== 'all' || numYears === 1) {
    const theYear = yearsCovered[0]!
    // 12 o'clock year anchor
    perimeterMarkers.push({
      angleFrac: 0,
      kind: 'year',
      label: String(theYear),
      labelAngleFrac: 0,
    })

    for (let m = 0; m < 12; m++) {
      const mStart = new Date(theYear, m, 1).getTime()
      const mNext = new Date(theYear, m + 1, 1).getTime()
      const startFrac = Math.max(0, (mStart - rangeStart.getTime()) / rangeSpanMs)
      const midFrac = Math.max(
        0,
        Math.min(1, ((mStart + mNext) / 2 - rangeStart.getTime()) / rangeSpanMs),
      )

      if (m > 0) {
        perimeterMarkers.push({
          angleFrac: startFrac,
          kind: 'month',
          label: MONTH_NAMES[m],
          labelAngleFrac: midFrac,
        })
      } else {
        // Month 0 (JAN) label at mid-January without duplicating the 12 o'clock year divider line
        perimeterMarkers.push({
          angleFrac: 0,
          kind: 'month',
          label: MONTH_NAMES[0],
          labelAngleFrac: midFrac,
        })
      }
    }
  } else {
    // Multi-Year perimeter markers (thin out year labels on 17+ year archives so text never crowds)
    const yearLabelStep = numYears > 16 ? 2 : 1
    for (let y = firstYear; y <= lastYear; y++) {
      const yStart = new Date(y, 0, 1).getTime()
      const yFrac = Math.max(0, (yStart - rangeStart.getTime()) / rangeSpanMs)
      const showYearLabel = (y - firstYear) % yearLabelStep === 0
      perimeterMarkers.push({
        angleFrac: yFrac,
        kind: 'year',
        label: showYearLabel ? String(y) : undefined,
        labelAngleFrac: yFrac,
      })

      // Add month or quarter ticks inside each year depending on total span
      const monthStep = numYears <= 2 ? 1 : numYears <= 5 ? 3 : 6
      for (let m = monthStep; m < 12; m += monthStep) {
        const mStart = new Date(y, m, 1).getTime()
        const mFrac = (mStart - rangeStart.getTime()) / rangeSpanMs
        perimeterMarkers.push({
          angleFrac: mFrac,
          kind: 'month',
          label: numYears <= 3 ? MONTH_NAMES[m] : undefined,
          labelAngleFrac: mFrac,
        })
      }
    }
  }

  const headerTitle =
    scope === 'rolling12'
      ? 'THE LAST 12 MONTHS'
      : scope === 'all' && yearsCovered.length > 1
        ? 'THE YEARS IN SOUND'
        : `HOW ${yearsCovered[0]} SOUNDED`

  // Collect era transitions: internal year boundaries + sustained crown leader shifts
  const eraTransitionFracs: number[] = []
  if (scope === 'rolling12') {
    const jan1 = new Date(rangeEnd!.getFullYear(), 0, 1).getTime()
    if (jan1 > rangeStart!.getTime() && jan1 < rangeEnd!.getTime()) {
      eraTransitionFracs.push((jan1 - rangeStart!.getTime()) / rangeSpanMs)
    }
  } else if (scope === 'all' && numYears > 1) {
    for (let y = firstYear + 1; y <= lastYear; y++) {
      const yStart = new Date(y, 0, 1).getTime()
      const yFrac = Math.max(0.01, Math.min(0.99, (yStart - rangeStart.getTime()) / rangeSpanMs))
      eraTransitionFracs.push(yFrac)
    }
  }
  let prevSustainedDom = -1
  for (let i = 0; i < buckets.length - 1; i++) {
    const dom = buckets[i]!.dominantTopIndex
    if (dom < 0) continue
    const nextDom = buckets[i + 1]!.dominantTopIndex
    if (dom === nextDom && dom !== prevSustainedDom) {
      if (prevSustainedDom !== -1) {
        const frac = buckets[i]!.startAngleFrac
        if (eraTransitionFracs.every((existing) => Math.abs(existing - frac) > 0.032)) {
          eraTransitionFracs.push(frac)
        }
      }
      prevSustainedDom = dom
    }
  }
  eraTransitionFracs.sort((a, b) => a - b)

  const songNoun = scopedPlays.length === 1 ? 'SONG' : 'SONGS'
  const minuteNoun = totalMinutes === 1 ? 'MINUTE' : 'MINUTES'
  const footerSubtitle = `${scopedPlays.length.toLocaleString('en-US')} ${songNoun} · ${totalMinutes.toLocaleString('en-US')} ${minuteNoun}`

  const topEntityDebuts = topEntities
    .map((entity, rankIdx) => {
      const firstTs = topFirstPlayTs.get(rankIdx)
      if (firstTs === undefined) return null
      const angleFrac = Math.max(
        0.002,
        Math.min(0.998, (firstTs - rangeStart.getTime()) / rangeSpanMs),
      )
      return { rankIdx, angleFrac, colorHex: entity.colorHex }
    })
    .filter((d): d is { rankIdx: number; angleFrac: number; colorHex: string } => d !== null)

  // Compute local listening fingerprint metrics & weekly/bucket volume sparkline
  const top5Share = topEntities.reduce((acc, e) => acc + e.share, 0)
  const replayLoyalty = Math.max(0, Math.min(1, top5Share))
  const nonTop5Share = scopedPlays.length > 0 ? Math.max(0, 1 - replayLoyalty) : 0
  const artistDiversity =
    scopedPlays.length > 0
      ? Math.min(1, artistSet.size / Math.max(12, scopedPlays.length * 0.1))
      : 0
  const discoveryBreadth = Math.max(
    0,
    Math.min(1, nonTop5Share * 0.7 + artistDiversity * 0.3),
  )
  const trackCompletion =
    scopedPlays.length === 0
      ? 0
      : skipSignalTotal >= scopedPlays.length * 0.2
        ? Math.max(0, Math.min(1, 1 - skippedCount / skipSignalTotal))
        : Math.max(0, Math.min(1, longListenCount / scopedPlays.length))
  const nocturnalShare =
    scopedPlays.length > 0 ? Math.max(0, Math.min(1, nocturnalCount / scopedPlays.length)) : 0

  let peakBucketMinutes = 0
  let peakBucketIdx = 0
  for (let i = 0; i < buckets.length; i++) {
    if (buckets[i]!.totalMinutes > peakBucketMinutes) {
      peakBucketMinutes = buckets[i]!.totalMinutes
      peakBucketIdx = i
    }
  }
  const volumeSparkline = buckets.map((b) =>
    peakBucketMinutes > 0 ? b.totalMinutes / peakBucketMinutes : 0,
  )
  let peakBucketLabel = '—'
  if (buckets.length > 0 && peakBucketMinutes > 0) {
    if (resolution === 'monthly') {
      const yr = firstYear + Math.floor(peakBucketIdx / 12)
      const mo = peakBucketIdx % 12
      peakBucketLabel = `${MONTH_NAMES[mo]} ${yr}`
    } else {
      const daysPerCol = resolution === 'biweekly' ? 14 : 7
      const rawPeakDate = new Date(
        alignedStartMonday.getFullYear(),
        alignedStartMonday.getMonth(),
        alignedStartMonday.getDate() + peakBucketIdx * daysPerCol,
      )
      const peakDate =
        rawPeakDate.getTime() < rangeStart.getTime() ? rangeStart : rawPeakDate
      const multiYear =
        yearsCovered.length > 1 || rangeStart.getFullYear() !== rangeEnd.getFullYear()
      peakBucketLabel = multiYear
        ? `${MONTH_NAMES[peakDate.getMonth()]} ${peakDate.getDate()}, ${peakDate.getFullYear()}`
        : `${MONTH_NAMES[peakDate.getMonth()]} ${peakDate.getDate()}`
    }
  }

  return {
    theme,
    scope,
    effectiveGrouping,
    resolution,
    headerTitle,
    footerSubtitle,
    yearsCovered,
    rangeStartMs: rangeStart.getTime(),
    rangeEndMs: rangeEnd.getTime(),
    alignedStartMondayMs: alignedStartMonday.getTime(),
    totalMinutes,
    totalPlays: scopedPlays.length,
    distinctArtistsCount: artistSet.size,
    topEntities,
    numColumns,
    dotMatrix,
    buckets,
    barcodePulses,
    perimeterMarkers,
    eraTransitionFracs,
    topEntityDebuts,
    fingerprintMetrics: {
      replayLoyalty,
      discoveryBreadth,
      trackCompletion,
      nocturnalShare,
      volumeSparkline,
      peakBucketMinutes,
      peakBucketLabel,
    },
  }
}

/**
 * Lightweight presentation pass that remaps poster palette colors and optional custom header title
 * without re-iterating or re-aggregating the underlying streaming archive plays.
 */
export function applyPosterPresentation(
  data: AggregatedPosterData,
  theme: PosterTheme,
  customTitle?: string,
): AggregatedPosterData {
  const trimmedTitle = customTitle?.trim() ?? ''
  const nextHeaderTitle = trimmedTitle.length > 0 ? trimmedTitle : data.headerTitle
  const needsThemeRemap = data.theme !== theme
  const needsTitleUpdate = nextHeaderTitle !== data.headerTitle

  if (!needsThemeRemap && !needsTitleUpdate) {
    return data
  }

  if (!needsThemeRemap) {
    return {
      ...data,
      headerTitle: nextHeaderTitle,
    }
  }

  const palette = getPosterPalette(theme)
  const topFiveInks = getTopFiveInks(theme)

  const topEntities: RankedEntity[] = data.topEntities.map((entity, idx) => {
    const ink = topFiveInks[idx]!
    return {
      ...entity,
      colorHex: ink.hex,
      inkName: ink.name,
    }
  })

  const dotMatrix: DotCell[] = data.dotMatrix.map((cell) => ({
    ...cell,
    colorHex:
      cell.dominantTopRankIndex >= 0
        ? topFiveInks[cell.dominantTopRankIndex]!.hex
        : palette.inkMuted,
  }))

  const topEntityDebuts = data.topEntityDebuts.map((debut) => ({
    ...debut,
    colorHex: topFiveInks[debut.rankIdx]!.hex,
  }))

  return {
    ...data,
    theme,
    headerTitle: nextHeaderTitle,
    topEntities,
    dotMatrix,
    topEntityDebuts,
  }
}
