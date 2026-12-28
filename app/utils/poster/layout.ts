import type {
  AggregatedPosterData,
  AngularBucket,
  FingerprintMetrics,
  MostPlayedTrack,
  RankedEntity,
} from './aggregate'

export type LegendMode = 'minimal' | 'colophon' | 'annotated' | 'liner'

export type CenterLabelStyle = 'clock' | 'label'

export type PosterFormat = 'poster-3-4' | 'vinyl-1-1' | 'wallpaper-9-16'

export interface PosterFormatSpec {
  id: PosterFormat
  label: string
  shortLabel: string
  viewBoxWidth: number
  viewBoxHeight: number
  exportWidth: number
  exportHeight: number
  aspectRatio: number
  svgPhysicalWidth: string
  svgPhysicalHeight: string
  exportSpecLabel: string
  pngButtonLabel: string
  filenameSuffix: string
}

export const POSTER_FORMATS: Record<PosterFormat, PosterFormatSpec> = {
  'poster-3-4': {
    id: 'poster-3-4',
    label: '12×16″ Poster',
    shortLabel: '12×16″',
    viewBoxWidth: 1200,
    viewBoxHeight: 1600,
    exportWidth: 3600,
    exportHeight: 4800,
    aspectRatio: 3 / 4,
    svgPhysicalWidth: '12in',
    svgPhysicalHeight: '16in',
    exportSpecLabel: '3600 × 4800 px · 12 × 16″ archival print',
    pngButtonLabel: 'Download PNG',
    filenameSuffix: '',
  },
  'vinyl-1-1': {
    id: 'vinyl-1-1',
    label: '12×12″ Sleeve',
    shortLabel: '12×12″',
    viewBoxWidth: 1200,
    viewBoxHeight: 1200,
    exportWidth: 3600,
    exportHeight: 3600,
    aspectRatio: 1,
    svgPhysicalWidth: '12in',
    svgPhysicalHeight: '12in',
    exportSpecLabel: '3600 × 3600 px · 12 × 12″ vinyl sleeve',
    pngButtonLabel: 'Download PNG',
    filenameSuffix: '-sleeve',
  },
  'wallpaper-9-16': {
    id: 'wallpaper-9-16',
    label: '9:16 Wallpaper',
    shortLabel: '9:16',
    viewBoxWidth: 1080,
    viewBoxHeight: 1920,
    exportWidth: 2160,
    exportHeight: 3840,
    aspectRatio: 9 / 16,
    svgPhysicalWidth: '1080px',
    svgPhysicalHeight: '1920px',
    exportSpecLabel: '2160 × 3840 px · 9:16 4K wallpaper',
    pngButtonLabel: 'Download PNG',
    filenameSuffix: '-wallpaper',
  },
} as const

export const POSTER_FORMAT_LIST: readonly PosterFormatSpec[] = [
  POSTER_FORMATS['poster-3-4'],
  POSTER_FORMATS['vinyl-1-1'],
  POSTER_FORMATS['wallpaper-9-16'],
]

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

/** Define ring radii as fractions of the disc radius R. */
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

export interface PosterComputedLayout extends PosterDiscGeometry {
  format: PosterFormat
  legendMode: LegendMode
  unit: number
  frame: {
    inset: number
    x: number
    y: number
    width: number
    height: number
    strokeWidth: number
    strokeOpacity: number
  }
  header: {
    x: number
    y: number
    fontPx: number
    trackingEm: number
  }
  footer: {
    x: number
    y: number
    fontPx: number
    trackingEm: number
  }
  colophon: {
    visible: boolean
    topY: number
    ruleY: number
    ruleX1: number
    ruleX2: number
    fontPx: number
    dotRadius: number
    itemGap: number
    swatchGap: number
    rowGap: number
  }
  annotated: {
    visible: boolean
    dividerY: number
    dividerXStart: number
    dividerXEnd: number
    dividerHatchStep: number
    dividerHatchHalfH: number
    dividerHatchDx: number
    gaugeLeftX: number
    gaugeBarX: number
    gaugeStepX: number
    gaugeStartY: number
    gaugeRowH: number
    gaugeLabelFontPx: number
    gaugePctFontPx: number
    sparkLeft: number
    sparkRight: number
    sparkTop: number
    sparkBottom: number
    sparkLabelFontPx: number
    calloutTitleFontPx: number
    calloutLineFontPx: number
  }
  liner: {
    visible: boolean
    dividerY: number
    dividerXStart: number
    dividerXEnd: number
    headingY: number
    headingFontPx: number
    rowsStartY: number
    rowHeight: number
    leftColX: number
    rightColX: number
    colWidth: number
    indexFontPx: number
    titleFontPx: number
    metaFontPx: number
  }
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
  rotateRad: number
  rotateDeg: number
  isYear: boolean
}

export interface FormattedColophonItem {
  rank: number
  colorHex: string
  text: string
}

export interface PositionedColophonItem extends FormattedColophonItem {
  dotX: number
  dotY: number
  dotR: number
  textX: number
  textY: number
}

export interface PositionedColophonRow {
  y: number
  scale: number
  items: PositionedColophonItem[]
}

/** Calculate approximate text width when Canvas measureText is not available. */
export function estimateSerifTextWidth(text: string, fontPx: number, trackingEm = 0): number {
  if (text.length === 0) return 0
  let emSum = 0
  let charCount = 0
  for (const ch of text) {
    charCount++
    if (ch === ' ') emSum += 0.28
    else if (ch === '·' || ch === '.' || ch === ',' || ch === ':' || ch === 'i' || ch === 'l' || ch === 'I' || ch === '1') {
      emSum += 0.3
    } else if (ch === 'm' || ch === 'w' || ch === 'M' || ch === 'W' || ch === '—') {
      emSum += 0.82
    } else if (ch >= 'A' && ch <= 'Z') {
      emSum += 0.66
    } else {
      emSum += 0.52
    }
  }
  const trackingWidth = trackingEm * fontPx * Math.max(0, charCount - 1)
  return emSum * fontPx + trackingWidth
}

/** Calculate a scale factor of 1 or less so wide text stays inside maxWidth. */
export function computeTrackedTextScale(
  text: string,
  fontPx: number,
  trackingEm: number,
  maxWidth: number,
  measureTextWidth?: (text: string) => number,
): number {
  if (!text || maxWidth <= 0) return 1
  const chars = Array.from(text)
  const measured = measureTextWidth
    ? measureTextWidth(text) + fontPx * trackingEm * Math.max(0, chars.length - 1)
    : estimateSerifTextWidth(text, fontPx, trackingEm)
  return measured > maxWidth ? maxWidth / measured : 1
}

export function computeColophonLayout(
  topEntities: readonly RankedEntity[],
  layout: PosterComputedLayout,
  measureTextWidth?: (text: string) => number,
): PositionedColophonRow[] {
  const { cx, width: posterWidth, unit, colophon } = layout
  if (!colophon.visible || topEntities.length === 0) return []

  const rows = formatColophonRows(topEntities)
  const dotR = colophon.dotRadius
  const itemGap = colophon.itemGap
  const swatchGap = colophon.swatchGap
  const rowGap = colophon.rowGap
  const maxContentW = posterWidth * 0.84

  const measure = (text: string) =>
    measureTextWidth
      ? measureTextWidth(text)
      : estimateSerifTextWidth(text, colophon.fontPx, 0)

  return rows.map((row, rIdx) => {
    const y = colophon.topY + 8 * unit + rIdx * rowGap
    const itemWidths = row.map((entry) => dotR * 2 + swatchGap + measure(entry.text))
    const totalRowW =
      itemWidths.reduce((a, b) => a + b, 0) + itemGap * Math.max(0, row.length - 1)
    const scale = totalRowW > maxContentW ? maxContentW / totalRowW : 1

    let cursorX = cx - totalRowW / 2
    const items: PositionedColophonItem[] = row.map((entry, i) => {
      const dotX = cursorX + dotR
      const textX = cursorX + dotR * 2 + swatchGap
      cursorX += itemWidths[i]! + itemGap
      return {
        ...entry,
        dotX,
        dotY: y,
        dotR,
        textX,
        textY: y + 0.5 * unit,
      }
    })

    return { y, scale, items }
  })
}

export const DISC_SEAM_DEG = 5.5
const DISC_SEAM_RAD = (DISC_SEAM_DEG * Math.PI) / 180
const HALF_SEAM_RAD = DISC_SEAM_RAD / 2
const USABLE_SPAN_RAD = Math.PI * 2 - DISC_SEAM_RAD

/** Convert a value from 0 to 1 into radians clockwise from the 12 o'clock gap. */
export function fracToRad(frac: number): number {
  return frac * USABLE_SPAN_RAD - Math.PI / 2 + HALF_SEAM_RAD
}

/** Convert an angle in radians into a clockwise fraction from 0 to 1. */
export function radToFrac(rawRad: number): number {
  const twoPi = Math.PI * 2
  const cwFromTop = (((rawRad + Math.PI / 2) % twoPi) + twoPi) % twoPi
  if (cwFromTop <= HALF_SEAM_RAD) return 0
  if (cwFromTop >= twoPi - HALF_SEAM_RAD) return 0.999999
  return (cwFromTop - HALF_SEAM_RAD) / USABLE_SPAN_RAD
}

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

export function computePosterLayout(
  width: number,
  mode: 'poster' | 'disc-only',
  legend: boolean | LegendMode = false,
  format: PosterFormat = 'poster-3-4',
): PosterComputedLayout {
  const legendMode: LegendMode =
    typeof legend === 'boolean' ? (legend ? 'colophon' : 'minimal') : legend
  const spec = POSTER_FORMATS[format]
  const height = mode === 'poster' ? Math.round(width / spec.aspectRatio) : width
  const unit = width / 1200
  const cx = width / 2

  let cy = height / 2
  let discRadius = width * 0.432
  let frameInsetBase: number = POSTER_LAYOUT.frameInset
  let headerYFrac: number = POSTER_LAYOUT.headerYFrac
  let headerFontBase: number = POSTER_LAYOUT.headerFontPx
  let footerYFrac: number = POSTER_LAYOUT.footerYMinimalFrac
  let colophonTopYFrac: number = POSTER_LAYOUT.legendTopYFrac
  let dividerYFrac = 0.798
  let gaugeStartYFrac = 0.824
  let gaugeRowHBase = 23
  let sparkTopFrac = 0.822
  let sparkBottomFrac = 0.888
  let linerDividerYFrac = 0.808
  let linerHeadingYFrac = 0.832
  let linerRowsStartYFrac = 0.864
  let linerRowHBase = 34

  if (mode === 'poster') {
    if (format === 'vinyl-1-1') {
      frameInsetBase = 34
      headerYFrac = 0.102
      headerFontBase = 44
      cy =
        legendMode === 'annotated'
          ? height * 0.435
          : legendMode === 'liner'
            ? height * 0.452
            : legendMode === 'colophon'
              ? height * 0.494
              : height * 0.515
      discRadius =
        width *
        (legendMode === 'annotated'
          ? 0.258
          : legendMode === 'liner'
            ? 0.278
            : legendMode === 'colophon'
              ? 0.312
              : 0.334)
      footerYFrac =
        legendMode === 'annotated'
          ? 0.752
          : legendMode === 'liner'
            ? 0.782
            : legendMode === 'colophon'
              ? 0.882
              : 0.936
      colophonTopYFrac = 0.912
      dividerYFrac = 0.778
      gaugeStartYFrac = 0.808
      gaugeRowHBase = 20
      sparkTopFrac = 0.804
      sparkBottomFrac = 0.868
      linerDividerYFrac = 0.808
      linerHeadingYFrac = 0.832
      linerRowsStartYFrac = 0.866
      linerRowHBase = 31
    } else if (format === 'wallpaper-9-16') {
      frameInsetBase = 34
      headerYFrac = 0.148
      headerFontBase = 48
      cy =
        legendMode === 'annotated'
          ? height * 0.468
          : legendMode === 'liner'
            ? height * 0.476
            : legendMode === 'colophon'
              ? height * 0.502
              : height * 0.52
      discRadius =
        width *
        (legendMode === 'annotated'
          ? 0.365
          : legendMode === 'liner'
            ? 0.376
            : legendMode === 'colophon'
              ? 0.398
              : 0.408)
      footerYFrac =
        legendMode === 'annotated'
          ? 0.758
          : legendMode === 'liner'
            ? 0.776
            : legendMode === 'colophon'
              ? 0.865
              : 0.905
      colophonTopYFrac = legendMode === 'annotated' ? 0.905 : 0.892
      dividerYFrac = 0.782
      gaugeStartYFrac = 0.808
      gaugeRowHBase = 24
      sparkTopFrac = 0.806
      sparkBottomFrac = 0.866
      linerDividerYFrac = 0.798
      linerHeadingYFrac = 0.822
      linerRowsStartYFrac = 0.854
      linerRowHBase = 40
    } else {
      cy =
        legendMode === 'annotated'
          ? height * 0.454
          : legendMode === 'liner'
            ? height * 0.468
            : legendMode === 'colophon'
              ? height * 0.502
              : height * 0.526
      discRadius =
        width *
        (legendMode === 'annotated'
          ? 0.336
          : legendMode === 'liner'
            ? 0.352
            : legendMode === 'colophon'
              ? 0.376
              : 0.392)
      footerYFrac =
        legendMode === 'annotated'
          ? 0.774
          : legendMode === 'liner'
            ? 0.792
            : legendMode === 'colophon'
              ? POSTER_LAYOUT.footerYWithLegendFrac
              : POSTER_LAYOUT.footerYMinimalFrac
      colophonTopYFrac = legendMode === 'annotated' ? 0.922 : POSTER_LAYOUT.legendTopYFrac
      linerDividerYFrac = 0.816
      linerHeadingYFrac = 0.84
      linerRowsStartYFrac = 0.874
      linerRowHBase = 36
    }
  }

  const inset = Math.round(frameInsetBase * unit)
  const colophonTopY = height * colophonTopYFrac
  const ruleHalfW = POSTER_LAYOUT.legendRuleHalfWidthPx * unit
  const ruleY = colophonTopY - POSTER_LAYOUT.legendRuleOffsetPx * unit

  return {
    format,
    legendMode,
    width,
    height,
    unit,
    cx,
    cy,
    discRadius,
    frame: {
      inset,
      x: inset + 0.5,
      y: inset + 0.5,
      width: width - inset * 2 - 1,
      height: height - inset * 2 - 1,
      strokeWidth: Math.max(1, POSTER_LAYOUT.frameStrokeWidth * unit),
      strokeOpacity: POSTER_LAYOUT.frameStrokeOpacity,
    },
    header: {
      x: cx,
      y: height * headerYFrac,
      fontPx: Math.round(headerFontBase * unit),
      trackingEm: POSTER_LAYOUT.headerTrackingEm,
    },
    footer: {
      x: cx,
      y: height * footerYFrac,
      fontPx: Math.round(POSTER_LAYOUT.footerFontPx * unit),
      trackingEm: POSTER_LAYOUT.footerTrackingEm,
    },
    colophon: {
      visible: legendMode === 'colophon' || legendMode === 'annotated',
      topY: colophonTopY,
      ruleY,
      ruleX1: cx - ruleHalfW,
      ruleX2: cx + ruleHalfW,
      fontPx: Math.round(POSTER_LAYOUT.legendFontPx * unit),
      dotRadius: POSTER_LAYOUT.legendDotRadiusPx * unit,
      itemGap: POSTER_LAYOUT.legendItemGapPx * unit,
      swatchGap: POSTER_LAYOUT.legendSwatchGapPx * unit,
      rowGap: POSTER_LAYOUT.legendRowGapPx * unit,
    },
    annotated: {
      visible: legendMode === 'annotated',
      dividerY: height * dividerYFrac,
      dividerXStart: width * 0.085,
      dividerXEnd: width * 0.915,
      dividerHatchStep: 9 * unit,
      dividerHatchHalfH: 4 * unit,
      dividerHatchDx: 4 * unit,
      gaugeLeftX: width * 0.085,
      gaugeBarX: width * 0.255,
      gaugeStepX: 7.5 * unit,
      gaugeStartY: height * gaugeStartYFrac,
      gaugeRowH: gaugeRowHBase * unit,
      gaugeLabelFontPx: Math.round(12.5 * unit),
      gaugePctFontPx: Math.round(11.5 * unit),
      sparkLeft: width * 0.56,
      sparkRight: width * 0.915,
      sparkTop: height * sparkTopFrac,
      sparkBottom: height * sparkBottomFrac,
      sparkLabelFontPx: Math.round(11 * unit),
      calloutTitleFontPx: Math.round(11.5 * unit),
      calloutLineFontPx: Math.round(11 * unit),
    },
    liner: {
      visible: legendMode === 'liner',
      dividerY: height * linerDividerYFrac,
      dividerXStart: width * 0.085,
      dividerXEnd: width * 0.915,
      headingY: height * linerHeadingYFrac,
      headingFontPx: Math.max(9, Math.round(11.5 * unit)),
      rowsStartY: height * linerRowsStartYFrac,
      rowHeight: linerRowHBase * unit,
      leftColX: width * 0.085,
      rightColX: width * 0.525,
      colWidth: width * 0.39,
      indexFontPx: Math.max(9, Math.round(12 * unit)),
      titleFontPx: Math.max(10, Math.round(13.5 * unit)),
      metaFontPx: Math.max(9, Math.round(11.5 * unit)),
    },
  }
}

export function computePosterGeometry(
  width: number,
  mode: 'poster' | 'disc-only',
  legend: boolean | LegendMode = false,
  format: PosterFormat = 'poster-3-4',
): PosterDiscGeometry {
  const layout = computePosterLayout(width, mode, legend, format)
  return {
    width: layout.width,
    height: layout.height,
    cx: layout.cx,
    cy: layout.cy,
    discRadius: layout.discRadius,
  }
}

export function buildPosterExportFilename(
  data: Pick<AggregatedPosterData, 'scope' | 'yearsCovered' | 'theme'>,
  format: PosterFormat,
  ext: 'png' | 'svg',
): string {
  const baseSlug =
    data.scope === 'all' && data.yearsCovered.length > 1
      ? 'the-years-in-sound'
      : `how-${data.yearsCovered[0] ?? 'rotation'}-sounded`
  const formatSuffix = POSTER_FORMATS[format].filenameSuffix
  const themeSuffix = data.theme === 'dark' ? '-dark' : ''
  const qualitySuffix = ext === 'svg' ? '-vector' : format === 'wallpaper-9-16' ? '-4k' : '-300dpi'
  return `${baseSlug}${formatSuffix}${themeSuffix}${qualitySuffix}.${ext}`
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

export function computeAnnotatedCallouts(
  cx: number,
  cy: number,
  R: number,
  posterWidth: number,
): AnnotatedCallout[] {
  const leftX = posterWidth * 0.075
  const rightX = posterWidth * 0.925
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
    activeHatches: item.value <= 0 ? 0 : Math.max(1, Math.round(item.value * totalHatches)),
    totalHatches,
    pctLabel: `${Math.round(item.value * 100)}%`,
  }))
}

export interface GrooveSample {
  theta: number
  intensity: number
}

export interface GrooveRun {
  avgIntensity: number
  samples: GrooveSample[]
}

export function computeGrooveRuns(
  buckets: readonly AngularBucket[],
  rankIdx: number,
): GrooveRun[] {
  const nBuckets = buckets.length
  if (nBuckets === 0) return []

  const runs: GrooveRun[] = []
  let idx = 0
  while (idx < nBuckets) {
    const startVal = buckets[idx]!.topEntityIntensities[rankIdx] ?? 0
    if (startVal <= 0.01) {
      idx++
      continue
    }

    const runStart = idx
    while (
      idx + 1 < nBuckets &&
      (buckets[idx + 1]!.topEntityIntensities[rankIdx] ?? 0) > 0.01
    ) {
      idx++
    }
    const runEnd = idx
    idx++

    const pts: { angleFrac: number; intensity: number }[] = [
      { angleFrac: buckets[runStart]!.startAngleFrac, intensity: 0 },
    ]
    let intensitySum = 0
    for (let b = runStart; b <= runEnd; b++) {
      const bucket = buckets[b]!
      const val = bucket.topEntityIntensities[rankIdx] ?? 0
      intensitySum += val
      pts.push({
        angleFrac: (bucket.startAngleFrac + bucket.endAngleFrac) * 0.5,
        intensity: val,
      })
    }
    pts.push({ angleFrac: buckets[runEnd]!.endAngleFrac, intensity: 0 })

    const avgIntensity = intensitySum / (runEnd - runStart + 1)
    const subSteps = 4
    const samples: GrooveSample[] = []

    for (let p = 0; p < pts.length - 1; p++) {
      const p0 = pts[Math.max(0, p - 1)]!
      const p1 = pts[p]!
      const p2 = pts[p + 1]!
      const p3 = pts[Math.min(pts.length - 1, p + 2)]!
      const steps = p === pts.length - 2 ? subSteps + 1 : subSteps
      for (let s = 0; s < steps; s++) {
        const t = s / subSteps
        const frac = p1.angleFrac + (p2.angleFrac - p1.angleFrac) * t
        const rawI = catmullRomValue(p0.intensity, p1.intensity, p2.intensity, p3.intensity, t)
        samples.push({
          theta: fracToRad(frac),
          intensity: Math.max(0, Math.min(1, rawI)),
        })
      }
    }

    if (samples.length < 2) continue
    runs.push({ avgIntensity, samples })
  }

  return runs
}

export interface DotMatrixMetrics {
  dotOuterR: number
  dotInnerR: number
  ringStep: number
  maxDotRadius: number
  minActiveRadius: number
  emptyPinRadius: number
}

export function computeDotMatrixMetrics(
  R: number,
  numColumns: number,
  unit: number,
): DotMatrixMetrics {
  const dotOuterR = R * DISC_RINGS.dotOuter
  const dotInnerR = R * DISC_RINGS.dotInner
  const ringStep = (dotOuterR - dotInnerR) / 6

  const minCircumferenceStep = (2 * Math.PI * dotInnerR) / Math.max(1, numColumns)
  const maxDotRadius = Math.min(ringStep * 0.42, minCircumferenceStep * 0.41)
  const minActiveRadius = Math.max(1.0 * unit, maxDotRadius * 0.32)
  const emptyPinRadius = Math.max(0.65 * unit, maxDotRadius * 0.19)

  return {
    dotOuterR,
    dotInnerR,
    ringStep,
    maxDotRadius,
    minActiveRadius,
    emptyPinRadius,
  }
}

export interface HatchSegment {
  x1: number
  y1: number
  x2: number
  y2: number
}

export function computeEraTransitionHatchLines(
  eraTransitionFracs: readonly number[],
  cx: number,
  cy: number,
  R: number,
): HatchSegment[] {
  if (eraTransitionFracs.length === 0) return []
  const rInner = R * (DISC_RINGS.barcodeBase - 0.004)
  const rOuter = R * 0.774
  const radialSpan = rOuter - rInner
  const numHatches = 11
  const halfAngle = 0.0085
  const segments: HatchSegment[] = []

  for (const frac of eraTransitionFracs) {
    const theta = fracToRad(frac)
    for (let h = 0; h < numHatches; h++) {
      const t = h / (numHatches - 1)
      const rA = rInner + t * radialSpan * 0.84
      const rB = Math.min(rOuter, rA + radialSpan * 0.16)
      const aA = theta - halfAngle
      const aB = theta + halfAngle
      segments.push({
        x1: cx + Math.cos(aA) * rA,
        y1: cy + Math.sin(aA) * rA,
        x2: cx + Math.cos(aB) * rB,
        y2: cy + Math.sin(aB) * rB,
      })
    }
  }

  return segments
}

export function deterministicHash(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface CircadianNeedle {
  hour: number
  x1: number
  y1: number
  x2: number
  y2: number
  tipX: number
  tipY: number
  intensity: number
  isPeak: boolean
  isNocturnal: boolean
}

export interface CircadianCardinal {
  text: string
  x: number
  y: number
}

export interface CircadianClockLayout {
  needles: CircadianNeedle[]
  cardinals: CircadianCardinal[]
  baseRadius: number
  cardinalFontPx: number
}

export function computeCircadianClock(
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
): CircadianClockLayout {
  const hourly = data.hourlyMinutes ?? new Array<number>(24).fill(0)
  let maxMins = 0
  let peakHour = data.peakHour ?? 0
  for (let h = 0; h < 24; h++) {
    const m = hourly[h] ?? 0
    if (m > maxMins) {
      maxMins = m
      peakHour = h
    }
  }

  const baseRadius = R * 0.106
  const maxSpan = R * 0.126
  const needles: CircadianNeedle[] = []

  for (let h = 0; h < 24; h++) {
    const mins = hourly[h] ?? 0
    const intensity = maxMins > 0 && mins > 0 ? Math.min(1, Math.sqrt(mins / maxMins)) : 0
    const angle = (h / 24) * Math.PI * 2 - Math.PI / 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const len = intensity > 0 ? maxSpan * (0.14 + 0.86 * intensity) : maxSpan * 0.08
    const rOut = baseRadius + len
    needles.push({
      hour: h,
      x1: cx + cos * baseRadius,
      y1: cy + sin * baseRadius,
      x2: cx + cos * rOut,
      y2: cy + sin * rOut,
      tipX: cx + cos * (rOut + 2.4 * unit),
      tipY: cy + sin * (rOut + 2.4 * unit),
      intensity,
      isPeak: maxMins > 0 && h === peakHour,
      isNocturnal: h >= 20 || h < 5,
    })
  }

  const cardinalR = R * 0.258
  const cardinals: CircadianCardinal[] = [
    { text: '00', x: cx, y: cy - cardinalR },
    { text: '06', x: cx + cardinalR, y: cy },
    { text: '12', x: cx, y: cy + cardinalR },
    { text: '18', x: cx - cardinalR, y: cy },
  ]

  return {
    needles,
    cardinals,
    baseRadius,
    cardinalFontPx: Math.max(7.5, Math.round(9.5 * unit)),
  }
}

export interface ArcGlyph {
  char: string
  x: number
  y: number
  rotateRad: number
  rotateDeg: number
}

export function computeArcTextChars(
  text: string,
  cx: number,
  cy: number,
  radius: number,
  centerAngleRad: number,
  charStepRad: number,
  bottomArc: boolean,
): ArcGlyph[] {
  const chars = Array.from(text)
  if (chars.length === 0) return []
  const totalSpan = charStepRad * Math.max(0, chars.length - 1)
  const dir = bottomArc ? -1 : 1
  const startAngle = centerAngleRad - (dir * totalSpan) / 2

  return chars.map((char, i) => {
    const a = startAngle + dir * i * charStepRad
    const rotateRad = bottomArc ? a - Math.PI / 2 : a + Math.PI / 2
    return {
      char,
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
      rotateRad,
      rotateDeg: (rotateRad * 180) / Math.PI,
    }
  })
}

export interface PressingLabelLayout {
  topGlyphs: ArcGlyph[]
  bottomGlyphs: ArcGlyph[]
  arcFontPx: number
  leftStamp: { value: string; caption: string; x: number; y: number }
  rightStamp: { value: string; caption: string; x: number; y: number }
  stampValueFontPx: number
  stampCaptionFontPx: number
}

export interface LinerNoteEntryLayout {
  rank: number
  indexText: string
  titleText: string
  metaText: string
  x: number
  y: number
  metaX: number
  titleX: number
}

export function computeLinerNotesLayout(
  tracks: readonly MostPlayedTrack[] | undefined,
  layout: PosterComputedLayout,
): LinerNoteEntryLayout[] {
  if (!tracks || tracks.length === 0) return []
  const items = tracks.slice(0, 6)
  const { liner, unit } = layout
  const indexGap = 28 * unit
  const isCompactFormat = layout.format === 'wallpaper-9-16'
  const titleMaxLen = isCompactFormat ? 26 : 30

  return items.map((track, idx) => {
    const col = idx < 3 ? 0 : 1
    const row = idx % 3
    const x = col === 0 ? liner.leftColX : liner.rightColX
    const y = liner.rowsStartY + row * liner.rowHeight
    const duration =
      track.minutes >= 60
        ? `${Math.floor(track.minutes / 60)}h ${track.minutes % 60}m`
        : `${track.minutes}m`
    return {
      rank: track.rank,
      indexText: String(track.rank).padStart(2, '0'),
      titleText: `${truncateLabel(track.label, titleMaxLen)} — ${truncateLabel(track.sublabel, 18)}`,
      metaText: `${track.playCount}× · ${duration}`,
      x,
      y,
      titleX: x + indexGap,
      metaX: x + liner.colWidth,
    }
  })
}

export function computePressingLabel(
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
): PressingLabelLayout {
  const yearsText =
    data.yearsCovered.length > 1
      ? `${data.yearsCovered[0]}–${data.yearsCovered[data.yearsCovered.length - 1]}`
      : String(data.yearsCovered[0] ?? '')
  const topTrack = data.topTracks?.[0] ?? null
  const topText = `${yearsText} PRESSING`
  const bottomText = topTrack
    ? `★ ${truncateLabel(topTrack.label, 18).toUpperCase()} — ${truncateLabel(topTrack.sublabel, 14).toUpperCase()}`
    : `33⅓ RPM · ${data.distinctArtistsCount.toLocaleString('en-US')} ARTISTS`

  const arcRadius = R * 0.244
  const arcFontPx = Math.max(7.5, Math.round(9.2 * unit))
  const charStepRad = (arcFontPx * 0.84) / Math.max(1, arcRadius)

  const stampOffset = R * 0.148

  return {
    topGlyphs: computeArcTextChars(topText, cx, cy, arcRadius, -Math.PI / 2, charStepRad, false),
    bottomGlyphs: computeArcTextChars(bottomText, cx, cy, arcRadius, Math.PI / 2, charStepRad, true),
    arcFontPx,
    leftStamp: topTrack
      ? {
          value: `${topTrack.playCount.toLocaleString('en-US')}×`,
          caption: 'TOP SONG',
          x: cx - stampOffset,
          y: cy,
        }
      : {
          value: data.totalPlays.toLocaleString('en-US'),
          caption: 'PLAYS',
          x: cx - stampOffset,
          y: cy,
        },
    rightStamp: {
      value: data.distinctArtistsCount.toLocaleString('en-US'),
      caption: 'ARTISTS',
      x: cx + stampOffset,
      y: cy,
    },
    stampValueFontPx: Math.max(9, Math.round(11.5 * unit)),
    stampCaptionFontPx: Math.max(6.5, Math.round(7.8 * unit)),
  }
}

export function catmullRomValue(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
): number {
  const t2 = t * t
  const t3 = t2 * t
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  )
}
