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
  innerR: number
  outerR: number
  startAngleFrac?: number
  endAngleFrac?: number
  anchorAngleFrac?: number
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
  hint?: string
  centerTitle?: string
  centerMetric?: string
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

/** Split gaps between adjacent groove bands so every radius in the zone maps to one groove. */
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

function formatHour12(hour: number): string {
  const h = ((hour % 24) + 24) % 24
  if (h === 0) return '12 AM'
  if (h < 12) return `${h} AM`
  if (h === 12) return '12 PM'
  return `${h - 12} PM`
}

function periodUnitSingular(resolution: AggregatedPosterData['resolution']): string {
  if (resolution === 'monthly') return 'month'
  if (resolution === 'biweekly') return 'fortnight'
  return 'week'
}

function periodUnitPlural(resolution: AggregatedPosterData['resolution']): string {
  if (resolution === 'monthly') return 'months'
  if (resolution === 'biweekly') return 'fortnights'
  return 'weeks'
}

function computeStreakAt(
  buckets: AggregatedPosterData['buckets'],
  col: number,
  rankIdx: number,
): { length: number; position: number } {
  if (rankIdx < 0 || buckets[col]?.dominantTopIndex !== rankIdx) {
    return { length: 0, position: 0 }
  }
  let start = col
  while (start > 0 && buckets[start - 1]?.dominantTopIndex === rankIdx) {
    start--
  }
  let end = col
  while (end < buckets.length - 1 && buckets[end + 1]?.dominantTopIndex === rankIdx) {
    end++
  }
  return { length: end - start + 1, position: col - start + 1 }
}

function formatRatio(val: number, avg: number): string {
  if (avg <= 0) return ''
  const ratio = val / avg
  return `${ratio.toFixed(1)}×`
}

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

  if (u > 1.125) return null

  const rawRad = Math.atan2(dy, dx)
  const angleFrac = radToFrac(rawRad)

  const numCols = Math.max(1, data.numColumns)
  const col = Math.min(numCols - 1, Math.floor(angleFrac * numCols))
  const bucket = data.buckets[col]
  const periodLabel = formatBucketPeriodLabel(data, col)
  const bucketCenterFrac = bucket
    ? (bucket.startAngleFrac + bucket.endAngleFrac) / 2
    : angleFrac
  const unitSing = periodUnitSingular(data.resolution)
  const unitPlur = periodUnitPlural(data.resolution)

  const activeBuckets = data.buckets.filter((b) => b.totalMinutes > 0)
  const avgBucketMins =
    activeBuckets.length > 0
      ? activeBuckets.reduce((sum, b) => sum + b.totalMinutes, 0) / activeBuckets.length
      : 0

  if (u < 0.314) {
    const yearsLabel =
      data.yearsCovered.length > 1
        ? `${data.yearsCovered[0]}–${data.yearsCovered[data.yearsCovered.length - 1]}`
        : String(data.yearsCovered[0] ?? '')
    const nocturnalPct = Math.round(data.fingerprintMetrics.nocturnalShare * 100)
    const peakHour = data.peakHour
    const peakHourMins = peakHour !== undefined ? (data.hourlyMinutes?.[peakHour] ?? 0) : 0
    const timeCharacter =
      nocturnalPct >= 45
        ? 'distinctly nocturnal'
        : nocturnalPct >= 28
          ? 'evening-leaning'
          : 'daytime-focused'
    const story =
      peakHour !== undefined && peakHourMins > 0
        ? `Peak listening hour is ${formatHour12(peakHour)} (${formatMinutesReadable(peakHourMins)}). ${nocturnalPct}% of plays landed after 8 PM — a ${timeCharacter} pressing.`
        : `${nocturnalPct}% of plays landed after 8 PM across ${data.distinctArtistsCount.toLocaleString('en-US')} distinct artists.`

    return {
      zone: 'spindle',
      zoneTag: 'Center Label',
      title: `${yearsLabel} Pressing Core`,
      metric: `${formatMinutesReadable(data.totalMinutes)} · ${data.totalPlays.toLocaleString('en-US')} plays · ${data.distinctArtistsCount.toLocaleString('en-US')} artists`,
      explanation: story,
      hint: 'Switch between 24h Clock and Pressing Label in the ledger.',
      centerTitle: `${yearsLabel} CORE`,
      centerMetric: formatMinutesReadable(data.totalMinutes),
      accentColor: palette.inkPrimary,
      highlight: {
        innerR: R * DISC_RINGS.spindle,
        outerR: R * DISC_RINGS.labelCore,
      },
    }
  }

  if (u < 0.404) {
    const distinctCount = bucket?.distinctEntities ?? 0
    const otherMins = bucket?.otherMinutes ?? 0
    const totalBucketMins = bucket?.totalMinutes ?? 0
    const otherPct = totalBucketMins > 0 ? Math.round((otherMins / totalBucketMins) * 100) : 0
    const plural = groupingPluralNoun(data.effectiveGrouping)

    let story: string
    if (totalBucketMins <= 0 || otherMins <= 0) {
      story =
        totalBucketMins <= 0
          ? `Quiet ${unitSing} — no listening recorded in this window.`
          : `All listening in this ${unitSing} stayed inside your Top 5.`
    } else if (otherPct >= 65) {
      story = `High-exploration ${unitSing} — ${otherPct}% of listening wandered outside your Top 5 across ${distinctCount} distinct ${plural}.`
    } else if (otherPct >= 35) {
      story = `Balanced mix — ${otherPct}% long-tail discovery alongside your Top-5 regulars.`
    } else {
      story = `Comfort rotation — only ${otherPct}% outside your Top 5 while you leaned on favorites.`
    }

    return {
      zone: 'discovery',
      zoneTag: 'Discovery Band',
      title: `Long-Tail Grain · ${periodLabel}`,
      metric: `${distinctCount} distinct ${plural} · ${formatMinutesReadable(otherMins)} outside Top 5`,
      explanation: story,
      hint: 'Denser stippled grain marks broader exploration beyond your Top 5.',
      centerTitle: periodLabel,
      centerMetric: `${otherPct}% discovery`,
      accentColor: palette.ochre,
      highlight: {
        innerR: R * DISC_RINGS.stippleInner,
        outerR: R * DISC_RINGS.stippleOuter,
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
        anchorAngleFrac: bucketCenterFrac,
      },
    }
  }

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
        explanation: `No #${groove.rankIdx + 1} ${noun} recorded in this scope yet.`,
        hint: `Grooves map #1 (outer) to #5 (inner) by listening minutes.`,
        centerTitle: `GROOVE #${groove.rankIdx + 1}`,
        centerMetric: 'Unassigned',
        accentColor: topFiveInks[groove.rankIdx]!.hex,
        highlight: {
          innerR: R * groove.inner,
          outerR: R * groove.outer,
        },
      }
    }

    const bucketMins = bucket?.topEntityMinutes[groove.rankIdx] ?? 0
    const totalBucketMins = bucket?.totalMinutes ?? 0
    const sharePct = Math.max(1, Math.round(entity.share * 100))
    const titleSuffix = entity.sublabel ? `${entity.label} — ${entity.sublabel}` : entity.label

    const entityActiveBuckets = data.buckets.filter(
      (b) => (b.topEntityMinutes[groove.rankIdx] ?? 0) > 0,
    )
    const entityAvgMins =
      entityActiveBuckets.length > 0
        ? entityActiveBuckets.reduce(
            (s, b) => s + (b.topEntityMinutes[groove.rankIdx] ?? 0),
            0,
          ) / entityActiveBuckets.length
        : 0
    const entityPeakMins = data.buckets.reduce(
      (max, b) => Math.max(max, b.topEntityMinutes[groove.rankIdx] ?? 0),
      0,
    )
    const debut = data.topEntityDebuts.find((d) => d.rankIdx === groove.rankIdx)
    const isDebutBucket =
      debut !== undefined &&
      bucket !== undefined &&
      debut.angleFrac >= bucket.startAngleFrac &&
      debut.angleFrac <= bucket.endAngleFrac
    const streak = computeStreakAt(data.buckets, col, groove.rankIdx)

    let story: string
    if (bucketMins <= 0) {
      story = `Quiet stretch for ${entity.label} — no plays in ${periodLabel}.`
    } else if (isDebutBucket) {
      story = `First appearance in this period — ${entity.label} debuted here with ${formatMinutesReadable(bucketMins)}.`
    } else if (entityPeakMins > 0 && bucketMins >= entityPeakMins) {
      const ratioStr = entityAvgMins > 0 ? ` (${formatRatio(bucketMins, entityAvgMins)} their active average)` : ''
      story = `Peak rotation for ${entity.label} — highest-volume ${unitSing} of the pressing${ratioStr}.`
    } else if (streak.length >= 2) {
      story = `Dominant streak — ${entity.label} led your listening for ${streak.length} consecutive ${unitPlur} here (${unitSing} ${streak.position} of ${streak.length}).`
    } else if (entityAvgMins > 0 && bucketMins >= entityAvgMins * 1.35) {
      story = `Heavy rotation — ${formatRatio(bucketMins, entityAvgMins)} your usual ${entity.label} ${unitSing}.`
    } else {
      const sliceShare =
        totalBucketMins > 0 ? Math.round((bucketMins / totalBucketMins) * 100) : 0
      story = `Steady presence — accounted for ${sliceShare}% of your listening during ${periodLabel}.`
    }

    return {
      zone: 'groove',
      zoneTag: `Groove #${entity.rank} · ${entity.inkName} Ink`,
      title: titleSuffix,
      metric: `${formatMinutesReadable(entity.minutes)} total (${sharePct}%) · ${formatMinutesReadable(bucketMins)} in ${periodLabel}`,
      explanation: story,
      hint: `Band width & micro-grooves swell with ${noun} listening intensity.`,
      centerTitle: entity.label,
      centerMetric: bucketMins > 0 ? `${formatMinutesReadable(bucketMins)} · ${periodLabel}` : periodLabel,
      accentColor: entity.colorHex,
      highlight: {
        innerR: R * groove.inner,
        outerR: R * groove.outer,
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
        anchorAngleFrac: bucketCenterFrac,
      },
    }
  }

  if (u < 0.762) {
    const numPulses = Math.max(1, data.barcodePulses.length)
    const pIdx = Math.min(numPulses - 1, Math.floor(angleFrac * numPulses))
    const pulse = data.barcodePulses[pIdx]
    const pct = Math.round((pulse?.intensity ?? 0) * 100)
    const totalBucketMins = bucket?.totalMinutes ?? 0
    const levelLabel =
      pct >= 75
        ? 'Heavy session peak'
        : pct >= 35
          ? 'Steady rotation'
          : pct > 0
            ? 'Light listening'
            : 'Quiet stretch'

    const nearbyTransition = (data.eraTransitions ?? []).find(
      (t) => Math.abs(t.col - col) <= 1,
    )
    const fromEntity = nearbyTransition ? data.topEntities[nearbyTransition.fromRankIdx] : null
    const toEntity = nearbyTransition ? data.topEntities[nearbyTransition.toRankIdx] : null

    let story: string
    if (fromEntity && toEntity) {
      story = `Era shift: ${toEntity.label} overtook ${fromEntity.label} as your dominant rotation around this window.`
    } else if (
      data.fingerprintMetrics.peakBucketMinutes > 0 &&
      totalBucketMins >= data.fingerprintMetrics.peakBucketMinutes
    ) {
      story = `Highest-volume ${unitSing} of the entire pressing — ${formatMinutesReadable(totalBucketMins)} logged.`
    } else if (avgBucketMins > 0 && totalBucketMins >= avgBucketMins * 1.4) {
      story = `Concentrated burst — ${formatRatio(totalBucketMins, avgBucketMins)} your typical ${unitSing}ly volume.`
    } else if (totalBucketMins <= 0) {
      story = `Silent stretch — no qualifying plays recorded during ${periodLabel}.`
    } else if (avgBucketMins > 0 && totalBucketMins <= avgBucketMins * 0.6) {
      story = `Quieter than usual — ${formatMinutesReadable(totalBucketMins)} vs. ${formatMinutesReadable(Math.round(avgBucketMins))} average.`
    } else {
      story = `Near your typical pace (${formatMinutesReadable(totalBucketMins)} across ${bucket?.distinctEntities ?? 0} ${groupingPluralNoun(data.effectiveGrouping)}).`
    }

    return {
      zone: 'barcode',
      zoneTag: 'Peak Waveform',
      title: `Session Volume · ${periodLabel}`,
      metric: `${levelLabel} (${pct}% of peak intensity)`,
      explanation: story,
      hint: 'Taller radial needles mark bursts of listening; hatched wedges mark era shifts.',
      centerTitle: periodLabel,
      centerMetric: `${pct}% peak vol`,
      accentColor:
        pulse?.dominantTopIndex === 0 ? palette.ochre : palette.inkPrimary,
      highlight: {
        innerR: R * DISC_RINGS.barcodeBase,
        outerR: R * (DISC_RINGS.barcodeBase + DISC_RINGS.barcodeMaxLen),
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
        anchorAngleFrac: bucketCenterFrac,
      },
    }
  }

  if (u < 0.824) {
    const domIdx = bucket?.dominantTopIndex ?? -1
    const domEntity = domIdx >= 0 ? data.topEntities[domIdx] : null
    const totalBucketMins = bucket?.totalMinutes ?? 0
    const domMins = domIdx >= 0 ? (bucket?.topEntityMinutes[domIdx] ?? 0) : 0
    const domSharePct = totalBucketMins > 0 ? Math.round((domMins / totalBucketMins) * 100) : 0
    const streak = computeStreakAt(data.buckets, col, domIdx)

    const leaderCopy =
      totalBucketMins <= 0
        ? 'No qualifying plays recorded'
        : domEntity
          ? `Led by ${domEntity.label} (${formatMinutesReadable(totalBucketMins)} total)`
          : `Led outside Top 5 (${formatMinutesReadable(totalBucketMins)} total)`

    let story: string
    if (totalBucketMins <= 0) {
      story = `No single favorite held the crown during ${periodLabel}.`
    } else if (domEntity && streak.length >= 2) {
      story = `${domEntity.label} claimed ${domSharePct}% of this ${unitSing} — ${unitSing} ${streak.position} of a ${streak.length}-${unitSing} run at #1.`
    } else if (domEntity) {
      story = `${domEntity.label} took the crown with ${formatMinutesReadable(domMins)} (${domSharePct}% of ${periodLabel}).`
    } else {
      story = `No Top-5 favorite dominated — listening spread across ${bucket?.distinctEntities ?? 0} ${groupingPluralNoun(data.effectiveGrouping)}.`
    }

    return {
      zone: 'crown',
      zoneTag: 'Dominant Crown',
      title: `Period Leader · ${periodLabel}`,
      metric: leaderCopy,
      explanation: story,
      hint: 'Crown blocks mark whichever Top-5 favorite led each slice.',
      centerTitle: domEntity ? domEntity.label : periodLabel,
      centerMetric: domEntity ? `${domSharePct}% share` : formatMinutesReadable(totalBucketMins),
      accentColor: domEntity ? domEntity.colorHex : palette.inkMuted,
      highlight: {
        innerR: R * (DISC_RINGS.crownMid - DISC_RINGS.crownThickness / 2),
        outerR: R * (DISC_RINGS.crownMid + DISC_RINGS.crownThickness / 2),
        startAngleFrac: bucket?.startAngleFrac,
        endAngleFrac: bucket?.endAngleFrac,
        anchorAngleFrac: bucketCenterFrac,
      },
    }
  }

  if (u < 0.988) {
    const dotOuterFrac = DISC_RINGS.dotOuter
    const dotInnerFrac = DISC_RINGS.dotInner
    const ringStepFrac = (dotOuterFrac - dotInnerFrac) / 6
    const weekday = Math.max(0, Math.min(6, Math.round((dotOuterFrac - u) / ringStepFrac)))
    const cell = data.dotMatrix[col * 7 + weekday]

    const ringRadius = R * (dotOuterFrac - weekday * ringStepFrac)
    const colCenterFrac = (col + 0.5) / numCols
    const colCenterAngle = fracToRad(colCenterFrac)
    const dotX = cx + Math.cos(colCenterAngle) * ringRadius
    const dotY = cy + Math.sin(colCenterAngle) * ringRadius

    let dayTitle: string
    let shortDayTitle: string
    if (data.resolution === 'weekly') {
      const exactDate = addLocalDays(data.alignedStartMondayMs, col * 7 + weekday)
      dayTitle = `${WEEKDAY_FULL[weekday]}, ${formatShortDate(exactDate, true)}`
      shortDayTitle = formatShortDate(exactDate, false)
    } else {
      dayTitle = `${WEEKDAY_PLURAL[weekday]} · ${periodLabel}`
      shortDayTitle = `${(WEEKDAY_FULL[weekday] ?? '').slice(0, 3)} · ${periodLabel}`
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

    let story: string
    if (!cell?.inRange) {
      story = 'Falls outside the selected pressing dates.'
    } else if (mins <= 0) {
      story = `Quiet ${(WEEKDAY_FULL[weekday] ?? 'day')} — no tracks over 30 seconds logged.`
    } else if (cell.isPeakDay) {
      const rankStr = cell.peakRank ? `#${cell.peakRank}` : 'Top 3'
      const domPart =
        domEntity && cell.dominantTopMinutes
          ? ` ${domEntity.label} drove ${Math.round((cell.dominantTopMinutes / mins) * 100)}% of the session.`
          : ''
      story = `Peak day (${rankStr} of the pressing) — ringed on the record as one of your heaviest sessions.${domPart}`
    } else {
      const activeDayMins = data.dotMatrix.filter((c) => c.inRange && c.minutes > 0)
      const higherCount = activeDayMins.filter((c) => c.minutes > mins).length
      const topPct =
        activeDayMins.length > 0
          ? Math.max(1, Math.round(((higherCount + 1) / activeDayMins.length) * 100))
          : 50
      const domShare =
        domEntity && cell.dominantTopMinutes && mins > 0
          ? Math.round((cell.dominantTopMinutes / mins) * 100)
          : 0
      if (topPct <= 10) {
        story =
          domEntity && domShare > 0
            ? `Top ${topPct}% listening day — ${domEntity.label} accounted for ${domShare}% of your plays.`
            : `Top ${topPct}% listening day of this pressing.`
      } else if (domEntity && domShare >= 60) {
        story = `Focused on ${domEntity.label} (${domShare}% of the day's ${formatMinutesReadable(mins)}).`
      } else if (topPct >= 75) {
        story = `Light session — quieter than most active days in this pressing.`
      } else {
        story = `Typical ${WEEKDAY_FULL[weekday]} session — ${formatMinutesReadable(mins)} across your rotation.`
      }
    }

    return {
      zone: 'dots',
      zoneTag: `7-Ring Calendar · Ring ${weekday + 1}/7 (${(WEEKDAY_FULL[weekday] ?? '').slice(0, 3)})`,
      title: dayTitle,
      metric,
      explanation: story,
      hint: 'Seven rings (Mon outer → Sun inner) size each dot by minutes played.',
      centerTitle: shortDayTitle,
      centerMetric: mins > 0 ? formatMinutesReadable(mins) : '0 min',
      accentColor: cell && cell.minutes > 0 ? cell.colorHex : palette.inkMuted,
      highlight: {
        innerR: ringRadius,
        outerR: ringRadius,
        anchorAngleFrac: colCenterFrac,
        dotTarget: {
          x: dotX,
          y: dotY,
          r: Math.max(6.5, R * ringStepFrac * 0.62),
        },
      },
    }
  }

  const bucketMins = bucket?.totalMinutes ?? 0
  const domIdx = bucket?.dominantTopIndex ?? -1
  const domEntity = domIdx >= 0 ? data.topEntities[domIdx] : null
  const perimeterStory =
    bucketMins <= 0
      ? `No qualifying plays recorded during ${periodLabel}.`
      : avgBucketMins > 0 && bucketMins >= avgBucketMins * 1.25
        ? `${formatRatio(bucketMins, avgBucketMins)} your average ${unitSing}${domEntity ? `, led by ${domEntity.label}` : ''}.`
        : `${bucket?.distinctEntities ?? 0} distinct ${groupingPluralNoun(data.effectiveGrouping)} played${domEntity ? `, led by ${domEntity.label}` : ''}.`

  return {
    zone: 'perimeter',
    zoneTag: 'Calendar Axis',
    title: periodLabel,
    metric: `${formatMinutesReadable(bucketMins)} played in this window`,
    explanation: perimeterStory,
    hint: 'Time advances clockwise from 12 o’clock.',
    centerTitle: periodLabel,
    centerMetric: formatMinutesReadable(bucketMins),
    accentColor: palette.inkPrimary,
    highlight: {
      innerR: R,
      outerR: R * 1.058,
      startAngleFrac: bucket?.startAngleFrac,
      endAngleFrac: bucket?.endAngleFrac,
      anchorAngleFrac: bucketCenterFrac,
    },
  }
}
