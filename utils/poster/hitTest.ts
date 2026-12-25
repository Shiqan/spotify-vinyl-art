import type { AggregatedPosterData } from './aggregate'
import {
  DISC_RINGS,
  TOP_GROOVE_BANDS,
  computePosterGeometry,
  fracToRad,
  radToFrac,
  type LegendMode,
  type PosterFormat,
} from './layout'
import { getPosterPalette, getTopFiveInks } from './palette'

export type PosterZoneId =
  | 'spindle'
  | 'discovery'
  | 'groove'
  | 'barcode'
  | 'crown'
  | 'dots'
  | 'perimeter'

export interface PosterHoverHighlight {
  /** Inner radius in viewBox units */
  innerR: number
  /** Outer radius in viewBox units */
  outerR: number
  /** Optional angular slice [0..1] clockwise from 12 o'clock */
  startAngleFrac?: number
  endAngleFrac?: number
  /** Optional focused dot target in viewBox coordinates */
  dotTarget?: {
    x: number
    y: number
    r: number
  }
}

export interface PosterHoverInspection {
  zone: PosterZoneId
  zoneTag: string
  title: string
  metric: string
  explanation: string
  accentColor: string
  highlight: PosterHoverHighlight
}

const WEEKDAY_FULL = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

const WEEKDAY_PLURAL = [
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
  'Sundays',
] as const

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

/** Groove hit zones split the gap between neighbouring bands so every pixel maps to one groove */
const GROOVE_ZONE_INNER = 0.404
const GROOVE_ZONE_OUTER = 0.723

const GROOVE_BANDS = TOP_GROOVE_BANDS.map((band, i, all) => {
  const outerNeighbour = all[i - 1]
  const innerNeighbour = all[i + 1]
  return {
    ...band,
    hitOuter: outerNeighbour ? (band.outer + outerNeighbour.inner) / 2 : GROOVE_ZONE_OUTER,
    hitInner: innerNeighbour ? (band.inner + innerNeighbour.outer) / 2 : GROOVE_ZONE_INNER,
  }
})

function addLocalDays(baseMs: number, days: number): Date {
  const base = new Date(baseMs)
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 12, 0, 0)
}

function formatShortDate(d: Date, includeYear: boolean): string {
  const m = SHORT_MONTHS[d.getMonth()]
  return includeYear ? `${m} ${d.getDate()}, ${d.getFullYear()}` : `${m} ${d.getDate()}`
}

function formatMinutesReadable(mins: number): string {
  if (mins <= 0) return '0 min'
  if (mins >= 180) {
    return `${(mins / 60).toFixed(1)} hrs`
  }
  return `${mins.toLocaleString('en-US')} min`
}

function formatBucketPeriodLabel(data: AggregatedPosterData, col: number): string {
  const multiYear =
    data.yearsCovered.length > 1 ||
    new Date(data.rangeStartMs).getFullYear() !== new Date(data.rangeEndMs).getFullYear()
  const firstYear = data.yearsCovered[0]!

  if (data.resolution === 'monthly') {
    const year = firstYear + Math.floor(col / 12)
    const month = col % 12
    return `${SHORT_MONTHS[month]} ${year}`
  }

  const daysPerCol = data.resolution === 'biweekly' ? 14 : 7
  const startDate = addLocalDays(data.alignedStartMondayMs, col * daysPerCol)
  const endDate = addLocalDays(data.alignedStartMondayMs, col * daysPerCol + daysPerCol - 1)

  // Clamp displayed dates to the actual archive range boundaries
  const clampedStart =
    startDate.getTime() < data.rangeStartMs ? new Date(data.rangeStartMs) : startDate
  const clampedEnd =
    endDate.getTime() > data.rangeEndMs ? new Date(data.rangeEndMs) : endDate

  if (clampedStart.getMonth() === clampedEnd.getMonth() && clampedStart.getFullYear() === clampedEnd.getFullYear()) {
    const suffix = multiYear ? `, ${clampedStart.getFullYear()}` : ''
    return `${SHORT_MONTHS[clampedStart.getMonth()]} ${clampedStart.getDate()}–${clampedEnd.getDate()}${suffix}`
  }

  return `${formatShortDate(clampedStart, false)} – ${formatShortDate(clampedEnd, multiYear)}`
}

function groupingSingularNoun(grouping: AggregatedPosterData['effectiveGrouping']): string {
  if (grouping === 'artists') return 'artist'
  if (grouping === 'albums') return 'album'
  return 'track'
}

function groupingPluralNoun(grouping: AggregatedPosterData['effectiveGrouping']): string {
  if (grouping === 'artists') return 'artists'
  if (grouping === 'albums') return 'albums'
  return 'tracks'
}

/**
 * Inspect a pointer coordinate `(viewX, viewY)` in `1200 x 1600` poster viewBox space
 * and return structured explanation + SVG highlight geometry for the hovered vinyl zone.
 */
export function hitTestPosterPoint(
  viewX: number,
  viewY: number,
  data: AggregatedPosterData,
  legend: boolean | LegendMode,
  viewBoxWidth = 1200,
  format: PosterFormat = 'poster-3-4',
): PosterHoverInspection | null {
  const { cx, cy, discRadius: R } = computePosterGeometry(
    viewBoxWidth,
    'poster',
    legend,
    format,
  )
  const palette = getPosterPalette(data.theme)
  const topFiveInks = getTopFiveInks(data.theme)
  const dx = viewX - cx
  const dy = viewY - cy
  const dist = Math.hypot(dx, dy)
  const u = dist / R

  // Outside the perimeter calendar labels -> no disc hover active
  if (u > 1.125) return null

  // Angle clockwise from 12 o'clock seam normalized to [0, 1)
  const rawRad = Math.atan2(dy, dx)
  const angleFrac = radToFrac(rawRad)

  const numCols = Math.max(1, data.numColumns)
  const col = Math.min(numCols - 1, Math.floor(angleFrac * numCols))
  const bucket = data.buckets[col]
  const periodLabel = formatBucketPeriodLabel(data, col)

  // 1. Center Spindle & Label Core (u < 0.314)
  if (u < 0.314) {
    const yearsLabel =
      data.yearsCovered.length > 1
        ? `${data.yearsCovered[0]}–${data.yearsCovered[data.yearsCovered.length - 1]}`
        : String(data.yearsCovered[0] ?? '')
    return {
      zone: 'spindle',
      zoneTag: 'Center Label',
      title: `${yearsLabel} Pressing Core`,
      metric: `${formatMinutesReadable(data.totalMinutes)} · ${data.totalPlays.toLocaleString('en-US')} plays · ${data.distinctArtistsCount.toLocaleString('en-US')} artists`,
      explanation:
        'Anchors the record. Move outward from the spindle to inspect long-tail discovery, Top-5 grooves, session peaks, and daily listening.',
      accentColor: palette.inkPrimary,
      highlight: {
        innerR: R * DISC_RINGS.spindle,
        outerR: R * DISC_RINGS.labelCore,
      },
    }
  }

  // 2. Stippled Discovery & Long-Tail Grain Band (0.314 <= u < 0.404)
  if (u < 0.404) {
    const distinctCount = bucket?.distinctEntities ?? 0
    const otherMins = bucket?.otherMinutes ?? 0
    const plural = groupingPluralNoun(data.effectiveGrouping)
    return {
      zone: 'discovery',
      zoneTag: 'Discovery Band',
      title: `Long-Tail Grain · ${periodLabel}`,
      metric: `${distinctCount} distinct ${plural} · ${formatMinutesReadable(otherMins)} outside Top 5`,
      explanation:
        'Stippled ink grain encodes variety beyond your Top 5—denser speckling marks stretches of broad exploration and new discoveries.',
      accentColor: palette.ochre,
      highlight: {
        innerR: R * DISC_RINGS.stippleInner,
        outerR: R * DISC_RINGS.stippleOuter,
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
      },
    }
  }

  // 3. Top-5 Concentric Vinyl Groove Bands (0.404 <= u < 0.723)
  if (u < GROOVE_ZONE_OUTER) {
    const groove =
      GROOVE_BANDS.find((g) => u >= g.hitInner && u < g.hitOuter) ?? GROOVE_BANDS[0]!
    const entity = data.topEntities[groove.rankIdx]
    const noun = groupingSingularNoun(data.effectiveGrouping)

    if (!entity) {
      return {
        zone: 'groove',
        zoneTag: `Groove #${groove.rankIdx + 1}`,
        title: `Unassigned Groove #${groove.rankIdx + 1}`,
        metric: 'Fewer than 5 favorites in this period',
        explanation: `Reserved for your #${groove.rankIdx + 1} most-played ${noun} weighted by total listening minutes.`,
        accentColor: topFiveInks[groove.rankIdx]!.hex,
        highlight: {
          innerR: R * groove.inner,
          outerR: R * groove.outer,
        },
      }
    }

    const bucketMins = bucket?.topEntityMinutes[groove.rankIdx] ?? 0
    const sharePct = Math.max(1, Math.round(entity.share * 100))
    const titleSuffix = entity.sublabel ? `${entity.label} — ${entity.sublabel}` : entity.label

    return {
      zone: 'groove',
      zoneTag: `Groove #${entity.rank} · ${entity.inkName} Ink`,
      title: titleSuffix,
      metric: `${formatMinutesReadable(entity.minutes)} total (${sharePct}%) · ${formatMinutesReadable(bucketMins)} in ${periodLabel}`,
      explanation: `Each Top-5 ${noun} owns a concentric vinyl band (#1 outer ${topFiveInks[0]!.name} → #5 inner ${topFiveInks[4]!.name}). Band width and etched micro-grooves rise with listening time.`,
      accentColor: entity.colorHex,
      highlight: {
        innerR: R * groove.inner,
        outerR: R * groove.outer,
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
      },
    }
  }

  // 4. Radial Peak Barcode / Waveform Ring (0.723 <= u < 0.762)
  if (u < 0.762) {
    const numPulses = Math.max(1, data.barcodePulses.length)
    const pIdx = Math.min(numPulses - 1, Math.floor(angleFrac * numPulses))
    const pulse = data.barcodePulses[pIdx]
    const pct = Math.round((pulse?.intensity ?? 0) * 100)
    const levelLabel =
      pct >= 75
        ? 'Heavy session peak'
        : pct >= 35
          ? 'Steady rotation'
          : pct > 0
            ? 'Light listening'
            : 'Quiet stretch'

    return {
      zone: 'barcode',
      zoneTag: 'Peak Waveform',
      title: `Session Volume · ${periodLabel}`,
      metric: `${levelLabel} (${pct}% of peak intensity)`,
      explanation:
        'Fine radial hairline strokes act like a circular seismograph—taller needles mark days and bursts of concentrated listening.',
      accentColor:
        pulse?.dominantTopIndex === 0 ? palette.ochre : palette.inkPrimary,
      highlight: {
        innerR: R * DISC_RINGS.barcodeBase,
        outerR: R * (DISC_RINGS.barcodeBase + DISC_RINGS.barcodeMaxLen),
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
      },
    }
  }

  // 5. Architectural Ruler & Dominant Rotation Crown (0.762 <= u < 0.824)
  if (u < 0.824) {
    const domIdx = bucket?.dominantTopIndex ?? -1
    const domEntity = domIdx >= 0 ? data.topEntities[domIdx] : null
    const totalBucketMins = bucket?.totalMinutes ?? 0

    const leaderCopy =
      totalBucketMins <= 0
        ? 'No qualifying plays recorded'
        : domEntity
          ? `Led by ${domEntity.label} (${formatMinutesReadable(totalBucketMins)} total)`
          : `Led outside Top 5 (${formatMinutesReadable(totalBucketMins)} total)`

    return {
      zone: 'crown',
      zoneTag: 'Dominant Crown',
      title: `Period Leader · ${periodLabel}`,
      metric: leaderCopy,
      explanation:
        'Segmented outer blocks crown whichever Top-5 favorite claimed the most listening time during that slice of the timeline.',
      accentColor: domEntity ? domEntity.colorHex : palette.inkMuted,
      highlight: {
        innerR: R * (DISC_RINGS.crownMid - DISC_RINGS.crownThickness / 2),
        outerR: R * (DISC_RINGS.crownMid + DISC_RINGS.crownThickness / 2),
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
      },
    }
  }

  // 6. 7-Ring Radial Contribution Dot Matrix (0.824 <= u < 0.988)
  if (u < 0.988) {
    const dotOuterFrac = DISC_RINGS.dotOuter
    const dotInnerFrac = DISC_RINGS.dotInner
    const ringStepFrac = (dotOuterFrac - dotInnerFrac) / 6
    const weekday = Math.max(0, Math.min(6, Math.round((dotOuterFrac - u) / ringStepFrac)))
    const cell = data.dotMatrix[col * 7 + weekday]

    const ringRadius = R * (dotOuterFrac - weekday * ringStepFrac)
    const colCenterAngle = fracToRad((col + 0.5) / numCols)
    const dotX = cx + Math.cos(colCenterAngle) * ringRadius
    const dotY = cy + Math.sin(colCenterAngle) * ringRadius

    let dayTitle: string
    if (data.resolution === 'weekly') {
      const exactDate = addLocalDays(data.alignedStartMondayMs, col * 7 + weekday)
      dayTitle = `${WEEKDAY_FULL[weekday]}, ${formatShortDate(exactDate, true)}`
    } else {
      dayTitle = `${WEEKDAY_PLURAL[weekday]} · ${periodLabel}`
    }

    const domIdx = cell?.dominantTopRankIndex ?? -1
    const domEntity = domIdx >= 0 ? data.topEntities[domIdx] : null
    const mins = cell?.minutes ?? 0

    let metric: string
    if (!cell?.inRange) {
      metric = 'Outside selected calendar boundary'
    } else if (mins <= 0) {
      metric = 'Unplugged — 0 min recorded'
    } else if (domEntity) {
      metric = `${formatMinutesReadable(mins)} · Top: ${domEntity.label}`
    } else {
      metric = `${formatMinutesReadable(mins)} · Outside overall Top 5`
    }

    return {
      zone: 'dots',
      zoneTag: `7-Ring Calendar · Ring ${weekday + 1}/7 (${WEEKDAY_FULL[weekday].slice(0, 3)})`,
      title: dayTitle,
      metric,
      explanation:
        'Seven concentric dot rings (Mon outer → Sun inner) work like a radial contribution calendar: dot size scales with minutes played and ink shows the day’s Top-5 leader.',
      accentColor: cell && cell.minutes > 0 ? cell.colorHex : palette.inkMuted,
      highlight: {
        innerR: ringRadius,
        outerR: ringRadius,
        dotTarget: {
          x: dotX,
          y: dotY,
          r: Math.max(6.5, R * ringStepFrac * 0.62),
        },
      },
    }
  }

  // 7. Perimeter Calendar Axis (0.988 <= u <= 1.125)
  const bucketMins = bucket?.totalMinutes ?? 0
  return {
    zone: 'perimeter',
    zoneTag: 'Calendar Axis',
    title: periodLabel,
    metric: `${formatMinutesReadable(bucketMins)} played in this window`,
    explanation:
      'Time advances clockwise from 12 o’clock around a crisp geometric perimeter marked with minor period ticks, month dividers, and year anchors.',
    accentColor: palette.inkPrimary,
    highlight: {
      innerR: R,
      outerR: R * 1.058,
      startAngleFrac: bucket?.startAngleFrac,
      endAngleFrac: bucket?.endAngleFrac,
    },
  }
}
