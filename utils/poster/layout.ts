import type { AggregatedPosterData, FingerprintMetrics, RankedEntity } from './aggregate'

export type LegendMode = 'minimal' | 'colophon' | 'annotated'

export const POSTER_VIEWBOX = {
  width: 1200,
  height: 1600,
} as const

export const POSTER_LAYOUT = {
  frameInset: 38,
  frameStrokeOpacity: 0.58,
  frameStrokeWidth: 1.1,

  headerYFrac: 0.118,
  headerFontPx: 52,
  headerTrackingEm: 0.06,

  footerYWithLegendFrac: 0.888,
  footerYMinimalFrac: 0.924,
  footerFontPx: 19.5,
  footerTrackingEm: 0.08,

  legendTopYFrac: 0.916,
  legendRuleOffsetPx: 12,
  legendRuleHalfWidthPx: 72,
  legendFontPx: 14.5,
  legendDotRadiusPx: 4.6,
  legendItemGapPx: 32,
  legendSwatchGapPx: 8,
  legendRowGapPx: 24,

  perimeterStrokeOpacity: 0.72,
  perimeterStrokeWidth: 1.05,
  minorTickOuterFrac: 1.026,
  minorTickOpacity: 0.38,
  minorTickWidth: 0.75,
  monthTickOuterFrac: 1.058,
  monthTickOpacity: 0.74,
  monthTickWidth: 0.95,
  monthLabelRadiusFrac: 1.056,
  monthLabelFontPx: 14.5,
  yearTickOuterFrac: 1.056,
  yearTickOpacity: 0.92,
  yearTickWidth: 1.2,
  yearLabelRadiusFrac: 1.088,
  yearLabelFontPx: 16,
} as const

/**
 * Concentric ring radii as fractions of the disc radius `R`.
 * Single source of truth for the canvas renderer, the SVG overlay, and pointer hit-testing.
 */
export const DISC_RINGS = {
  spindle: 0.028,
  labelCore: 0.304,
  stippleInner: 0.324,
  stippleOuter: 0.378,
  barcodeBase: 0.726,
  barcodeMaxLen: 0.033,
  crownMid: 0.798,
  crownThickness: 0.021,
  dotInner: 0.838,
  dotOuter: 0.97,
} as const

/** Top-5 groove bands, ranked #1 (outermost) to #5 (innermost) */
export const TOP_GROOVE_BANDS = [
  { rankIdx: 0, inner: 0.668, outer: 0.72, microGrooves: 7 },
  { rankIdx: 1, inner: 0.602, outer: 0.648, microGrooves: 6 },
  { rankIdx: 2, inner: 0.538, outer: 0.582, microGrooves: 5 },
  { rankIdx: 3, inner: 0.476, outer: 0.518, microGrooves: 5 },
  { rankIdx: 4, inner: 0.416, outer: 0.454, microGrooves: 4 },
] as const

export interface PosterDiscGeometry {
  width: number
  height: number
  cx: number
  cy: number
  discRadius: number
}

export interface ComputedTickLine {
  key: string
  x1: number
  y1: number
  x2: number
  y2: number
  strokeOpacity: number
  strokeWidth: number
}

export interface ComputedPerimeterLabel {
  key: string
  text: string
  x: number
  y: number
  /** Rotation in radians for Canvas `ctx.rotate(...)` */
  rotateRad: number
  /** Rotation in degrees for SVG `transform="rotate(...)"` */
  rotateDeg: number
  isYear: boolean
}

export interface FormattedColophonItem {
  rank: number
  colorHex: string
  text: string
}

export const DISC_SEAM_DEG = 5.5
const DISC_SEAM_RAD = (DISC_SEAM_DEG * Math.PI) / 180
const HALF_SEAM_RAD = DISC_SEAM_RAD / 2
const USABLE_SPAN_RAD = Math.PI * 2 - DISC_SEAM_RAD

/**
 * Convert normalized fraction [0..1] to radians with 0 just after 12 o'clock
 * and 1 just before 12 o'clock, leaving a clean radial index seam at 12 o'clock.
 */
export function fracToRad(frac: number): number {
  return frac * USABLE_SPAN_RAD - Math.PI / 2 + HALF_SEAM_RAD
}

/**
 * Inverse of `fracToRad`: convert `Math.atan2(dy, dx)` into normalized [0..1) fraction,
 * clamping points inside the 12 o'clock seam to the nearest boundary.
 */
export function radToFrac(rawRad: number): number {
  const twoPi = Math.PI * 2
  const cwFromTop = (((rawRad + Math.PI / 2) % twoPi) + twoPi) % twoPi
  if (cwFromTop <= HALF_SEAM_RAD) return 0
  if (cwFromTop >= twoPi - HALF_SEAM_RAD) return 0.999999
  return (cwFromTop - HALF_SEAM_RAD) / USABLE_SPAN_RAD
}

/**
 * Build an SVG arc path from `fracToRad(0)` to `fracToRad(1)` leaving the 12 o'clock seam open.
 */
export function buildOpenDiscArcPath(cx: number, cy: number, radius: number): string {
  const a0 = fracToRad(0)
  const a1 = fracToRad(1)
  const x0 = cx + Math.cos(a0) * radius
  const y0 = cy + Math.sin(a0) * radius
  const x1 = cx + Math.cos(a1) * radius
  const y1 = cy + Math.sin(a1) * radius
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

export interface SeamMicroLabel {
  key: string
  text: string
  x: number
  y: number
}

/**
 * Compute whisper-quiet radial scale micro-labels tucked inside the 12 o'clock seam.
 */
export function computeSeamMicroLabels(cx: number, cy: number, R: number): SeamMicroLabel[] {
  return [
    { key: 'seam-mon', text: 'M', x: cx, y: cy - R * DISC_RINGS.dotOuter },
    { key: 'seam-sun', text: 'S', x: cx, y: cy - R * DISC_RINGS.dotInner },
    {
      key: 'seam-g1',
      text: '#1',
      x: cx,
      y: cy - R * ((TOP_GROOVE_BANDS[0].inner + TOP_GROOVE_BANDS[0].outer) / 2),
    },
    {
      key: 'seam-g5',
      text: '#5',
      x: cx,
      y: cy - R * ((TOP_GROOVE_BANDS[4].inner + TOP_GROOVE_BANDS[4].outer) / 2),
    },
  ]
}

export function computePosterGeometry(
  width: number,
  mode: 'poster' | 'disc-only',
  legend: boolean | LegendMode = false,
): PosterDiscGeometry {
  const legendMode: LegendMode =
    typeof legend === 'boolean' ? (legend ? 'colophon' : 'minimal') : legend
  const height = mode === 'poster' ? Math.round((width * 4) / 3) : width
  const cx = width / 2
  const cy =
    mode === 'poster'
      ? legendMode === 'annotated'
        ? height * 0.454
        : legendMode === 'colophon'
          ? height * 0.502
          : height * 0.526
      : height / 2
  const discRadius =
    mode === 'poster'
      ? width * (legendMode === 'annotated' ? 0.336 : legendMode === 'colophon' ? 0.376 : 0.392)
      : width * 0.432

  return { width, height, cx, cy, discRadius }
}

export function computePerimeterElements(
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit = 1,
): { ticks: ComputedTickLine[]; labels: ComputedPerimeterLabel[] } {
  const ticks: ComputedTickLine[] = []
  const labels: ComputedPerimeterLabel[] = []
  const hairline = Math.max(0.75, 0.9 * unit)

  data.perimeterMarkers.forEach((m, idx) => {
    const theta = fracToRad(m.angleFrac)
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)

    if (m.kind === 'minor') {
      ticks.push({
        key: `min-${idx}`,
        x1: cx + cos * R,
        y1: cy + sin * R,
        x2: cx + cos * R * POSTER_LAYOUT.minorTickOuterFrac,
        y2: cy + sin * R * POSTER_LAYOUT.minorTickOuterFrac,
        strokeOpacity: POSTER_LAYOUT.minorTickOpacity,
        strokeWidth: hairline * POSTER_LAYOUT.minorTickWidth,
      })
      return
    }

    if (m.kind === 'month') {
      if (m.angleFrac > 0.0001) {
        ticks.push({
          key: `mon-t-${idx}`,
          x1: cx + cos * R,
          y1: cy + sin * R,
          x2: cx + cos * R * POSTER_LAYOUT.monthTickOuterFrac,
          y2: cy + sin * R * POSTER_LAYOUT.monthTickOuterFrac,
          strokeOpacity: POSTER_LAYOUT.monthTickOpacity,
          strokeWidth: hairline * POSTER_LAYOUT.monthTickWidth,
        })
      }

      if (m.label) {
        const lFrac = m.labelAngleFrac ?? m.angleFrac
        labels.push(
          buildPerimeterLabel(
            `mon-l-${idx}`,
            m.label,
            cx,
            cy,
            R * POSTER_LAYOUT.monthLabelRadiusFrac,
            lFrac,
            false,
          ),
        )
      }
      return
    }

    if (m.kind === 'year') {
      const isTopAnchor = m.angleFrac <= 0.0001
      if (isTopAnchor) {
        // Frame the 12 o'clock seam with flanking start/end ticks
        for (const [suffix, edgeFrac] of [
          ['s', 0],
          ['e', 1],
        ] as const) {
          const edgeTheta = fracToRad(edgeFrac)
          const ec = Math.cos(edgeTheta)
          const es = Math.sin(edgeTheta)
          ticks.push({
            key: `yr-t-${idx}-${suffix}`,
            x1: cx + ec * R,
            y1: cy + es * R,
            x2: cx + ec * R * POSTER_LAYOUT.yearTickOuterFrac,
            y2: cy + es * R * POSTER_LAYOUT.yearTickOuterFrac,
            strokeOpacity: POSTER_LAYOUT.yearTickOpacity,
            strokeWidth: Math.max(1, POSTER_LAYOUT.yearTickWidth * unit),
          })
        }
      } else {
        ticks.push({
          key: `yr-t-${idx}`,
          x1: cx + cos * R,
          y1: cy + sin * R,
          x2: cx + cos * R * POSTER_LAYOUT.yearTickOuterFrac,
          y2: cy + sin * R * POSTER_LAYOUT.yearTickOuterFrac,
          strokeOpacity: POSTER_LAYOUT.yearTickOpacity,
          strokeWidth: Math.max(1, POSTER_LAYOUT.yearTickWidth * unit),
        })
      }

      if (m.label) {
        const lFrac = m.labelAngleFrac ?? m.angleFrac
        labels.push(
          buildPerimeterLabel(
            `yr-l-${idx}`,
            m.label,
            cx,
            cy,
            R * POSTER_LAYOUT.yearLabelRadiusFrac,
            lFrac,
            true,
            isTopAnchor && lFrac <= 0.0001,
          ),
        )
      }
    }
  })

  return { ticks, labels }
}

function buildPerimeterLabel(
  key: string,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  angleFrac: number,
  isYear: boolean,
  centerAtTwelve = false,
): ComputedPerimeterLabel {
  const theta = centerAtTwelve ? -Math.PI / 2 : fracToRad(angleFrac)
  const x = cx + Math.cos(theta) * radius
  const y = cy + Math.sin(theta) * radius
  const degFromTop = centerAtTwelve ? 0 : (((angleFrac % 1) + 1) % 1) * 360
  const flipUpright = degFromTop > 95 && degFromTop < 265
  const rotateRad = theta + Math.PI / 2 + (flipUpright ? Math.PI : 0)
  const rotateDeg = (rotateRad * 180) / Math.PI
  return { key, text, x, y, rotateRad, rotateDeg, isYear }
}

export function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars - 1).trimEnd()}…`
}

export function formatColophonRows(topEntities: readonly RankedEntity[]): FormattedColophonItem[][] {
  if (topEntities.length === 0) return []

  const formatOne = (item: RankedEntity, maxChars: number): FormattedColophonItem => {
    const duration =
      item.minutes >= 600
        ? `${(item.minutes / 60).toFixed(0)}h`
        : `${item.minutes.toLocaleString('en-US')}m`
    const name = truncateLabel(item.label, maxChars)
    return {
      rank: item.rank,
      colorHex: item.colorHex,
      text: `${name} · ${duration}`,
    }
  }

  const row1 = topEntities.slice(0, 3).map((item) => formatOne(item, 24))
  const row2 = topEntities.slice(3, 5).map((item) => formatOne(item, 32))
  return [row1, row2].filter((r) => r.length > 0)
}

export interface AnnotatedCallout {
  key: string
  align: 'left' | 'right'
  title: string
  lines: [string, string]
  anchorX: number
  anchorY: number
  elbowX: number
  elbowY: number
  textX: number
  textY: number
}

/**
 * Compute 4 minimal corner callout hints with hairline leaders for Annotated print mode.
 */
export function computeAnnotatedCallouts(
  cx: number,
  cy: number,
  R: number,
  posterWidth: number,
): AnnotatedCallout[] {
  const leftX = posterWidth * 0.068
  const rightX = posterWidth * 0.932
  const specs: {
    key: string
    align: 'left' | 'right'
    angleDeg: number
    radiusFrac: number
    title: string
    lines: [string, string]
    dxOut: number
    dyOut: number
  }[] = [
    {
      key: 'cal',
      align: 'left',
      angleDeg: 226,
      radiusFrac: 0.93,
      title: '7-RING CALENDAR',
      lines: ['dot size / minutes', 'color / top-5 leader'],
      dxOut: -42,
      dyOut: -36,
    },
    {
      key: 'wave',
      align: 'right',
      angleDeg: 314,
      radiusFrac: 0.76,
      title: 'PEAK WAVEFORM',
      lines: ['needles / volume', 'crown / period leader'],
      dxOut: 46,
      dyOut: -42,
    },
    {
      key: 'grooves',
      align: 'left',
      angleDeg: 136,
      radiusFrac: 0.62,
      title: 'TOP-5 GROOVES',
      lines: ['width / rotation', 'diamond / first play'],
      dxOut: -46,
      dyOut: 38,
    },
    {
      key: 'disc',
      align: 'right',
      angleDeg: 44,
      radiusFrac: 0.36,
      title: 'DISCOVERY BAND',
      lines: ['stipple / long-tail', 'hatches / era shift'],
      dxOut: 58,
      dyOut: 44,
    },
  ]

  return specs.map((s) => {
    const rad = (s.angleDeg * Math.PI) / 180
    const anchorX = cx + Math.cos(rad) * R * s.radiusFrac
    const anchorY = cy + Math.sin(rad) * R * s.radiusFrac
    const scale = posterWidth / 1200
    const elbowX = s.align === 'left' ? Math.max(leftX + 125 * scale, anchorX + s.dxOut * scale) : Math.min(rightX - 125 * scale, anchorX + s.dxOut * scale)
    const elbowY = anchorY + s.dyOut * scale
    const textX = s.align === 'left' ? leftX : rightX
    return {
      key: s.key,
      align: s.align,
      title: s.title,
      lines: s.lines,
      anchorX,
      anchorY,
      elbowX,
      elbowY,
      textX,
      textY: elbowY,
    }
  })
}

export interface AnnotatedGaugeRow {
  key: string
  label: string
  value: number
  activeHatches: number
  totalHatches: number
  pctLabel: string
}

export function buildAnnotatedGaugeRows(metrics: FingerprintMetrics): AnnotatedGaugeRow[] {
  const totalHatches = 18
  const items: { key: string; label: string; value: number }[] = [
    { key: 'loyalty', label: 'replay loyalty', value: metrics.replayLoyalty },
    { key: 'discovery', label: 'discovery breadth', value: metrics.discoveryBreadth },
    { key: 'completion', label: 'track completion', value: metrics.trackCompletion },
    { key: 'nocturnal', label: 'night listening', value: metrics.nocturnalShare },
  ]
  return items.map((item) => ({
    ...item,
    activeHatches: Math.max(1, Math.round(item.value * totalHatches)),
    totalHatches,
    pctLabel: `${Math.round(item.value * 100)}%`,
  }))
}
