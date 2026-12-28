import type { AggregatedPosterData } from './aggregate'
import { triggerBlobDownload } from './download'
import { loadEmbeddedPosterFontCss } from './fonts'
import {
  DISC_RINGS,
  POSTER_FORMATS,
  POSTER_LAYOUT,
  TOP_GROOVE_BANDS,
  buildAnnotatedGaugeRows,
  buildOpenDiscArcPath,
  buildPosterExportFilename,
  computeAnnotatedCallouts,
  computeCircadianClock,
  computeColophonLayout,
  computeDotMatrixMetrics,
  computeEraTransitionHatchLines,
  computeGrooveRuns,
  computeLinerNotesLayout,
  computePerimeterElements,
  computePosterLayout,
  computePressingLabel,
  computeSeamMicroLabels,
  computeTrackedTextScale,
  deterministicHash,
  fracToRad,
  type CenterLabelStyle,
  type LegendMode,
  type PosterFormat,
} from './layout'
import { adjustHexLuminance, getPosterPalette, type PosterTheme } from './palette'

export interface ExportSvgOptions {
  format?: PosterFormat
  legendMode?: LegendMode
  centerStyle?: CenterLabelStyle
  theme?: PosterTheme
  embeddedFontCss?: string
  measureTextWidth?: (text: string, font: string) => number
}

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function n(val: number): string {
  return Number(val.toFixed(2)).toString()
}

function arcPath(cx: number, cy: number, r: number, startRad: number, endRad: number): string {
  const span = endRad - startRad
  if (span <= 0.0001) return ''
  const largeArc = span > Math.PI ? 1 : 0
  const x0 = cx + Math.cos(startRad) * r
  const y0 = cy + Math.sin(startRad) * r
  const x1 = cx + Math.cos(endRad) * r
  const y1 = cy + Math.sin(endRad) * r
  return `M ${n(x0)} ${n(y0)} A ${n(r)} ${n(r)} 0 ${largeArc} 1 ${n(x1)} ${n(y1)}`
}

export function buildPosterSvgString(
  data: AggregatedPosterData,
  options: ExportSvgOptions = {},
): string {
  const format: PosterFormat = options.format ?? 'poster-3-4'
  const legendMode: LegendMode = options.legendMode ?? 'minimal'
  const centerStyle: CenterLabelStyle = options.centerStyle ?? 'clock'
  const theme: PosterTheme = options.theme ?? data.theme ?? 'light'
  const palette = getPosterPalette(theme)
  const spec = POSTER_FORMATS[format]

  const layout = computePosterLayout(spec.viewBoxWidth, 'poster', legendMode, format)
  const { width, height, cx, cy, discRadius: R, unit, frame, header, footer, colophon, annotated } =
    layout
  const hairline = Math.max(0.75, 0.9 * unit)

  const parts: string[] = []
  const embeddedCss = options.embeddedFontCss?.trim() ?? ''
  parts.push(
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.svgPhysicalWidth}" height="${spec.svgPhysicalHeight}" viewBox="0 0 ${width} ${height}">`,
    `<title>${escXml(data.headerTitle)} — ${escXml(data.footerSubtitle)}</title>`,
    `<defs>`,
    `<style>`,
    ...(embeddedCss ? [embeddedCss] : []),
    `.display-font { font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif; }`,
    `.serif-font { font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-variant-numeric: tabular-nums; }`,
    `</style>`,
    `</defs>`,
  )

  parts.push(
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${palette.paper}" />`,
    `<rect x="${n(frame.x)}" y="${n(frame.y)}" width="${n(frame.width)}" height="${n(frame.height)}" fill="none" stroke="${palette.inkPrimary}" stroke-opacity="${frame.strokeOpacity}" stroke-width="${n(frame.strokeWidth)}" />`,
  )

  parts.push(`<g id="spindle-core">`)
  parts.push(
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(R * DISC_RINGS.labelCore)}" fill="${palette.paperElevated}" fill-opacity="0.72" stroke="${palette.borderHairline}" stroke-opacity="0.9" stroke-width="${n(hairline)}" />`,
  )
  for (const rFrac of [0.278, 0.244, 0.218, 0.098, 0.082]) {
    parts.push(
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(R * rFrac)}" fill="none" stroke="${palette.inkMuted}" stroke-opacity="${rFrac < 0.12 ? 0.35 : 0.26}" stroke-width="${n(hairline * 0.85)}" />`,
    )
  }
  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2
    parts.push(
      `<line x1="${n(cx + Math.cos(a) * R * 0.218)}" y1="${n(cy + Math.sin(a) * R * 0.218)}" x2="${n(cx + Math.cos(a) * R * 0.244)}" y2="${n(cy + Math.sin(a) * R * 0.244)}" stroke="${palette.inkMuted}" stroke-opacity="0.22" stroke-width="${n(hairline * 0.8)}" />`,
    )
  }
  if (centerStyle === 'clock') {
    const clock = computeCircadianClock(data, cx, cy, R, unit)
    for (const needle of clock.needles) {
      const strokeHex = needle.isPeak
        ? palette.ochre
        : needle.isNocturnal && needle.intensity > 0.35
          ? palette.terracotta
          : palette.inkPrimary
      const alpha = needle.intensity > 0 ? 0.28 + 0.62 * needle.intensity : 0.18
      parts.push(
        `<line x1="${n(needle.x1)}" y1="${n(needle.y1)}" x2="${n(needle.x2)}" y2="${n(needle.y2)}" stroke="${strokeHex}" stroke-opacity="${n(alpha)}" stroke-width="${n(Math.max(0.8, (needle.isPeak ? 1.85 : 1.15) * unit))}" stroke-linecap="round" />`,
      )
      if (needle.isPeak) {
        parts.push(
          `<circle cx="${n(needle.tipX)}" cy="${n(needle.tipY)}" r="${n(Math.max(1.5, 2.0 * unit))}" fill="${palette.ochre}" />`,
        )
      }
    }
    for (const card of clock.cardinals) {
      parts.push(
        `<text x="${n(card.x)}" y="${n(card.y)}" text-anchor="middle" dominant-baseline="central" class="serif-font" font-size="${n(clock.cardinalFontPx)}" fill="${palette.inkMuted}" fill-opacity="0.82">${escXml(card.text)}</text>`,
      )
    }
  } else {
    const label = computePressingLabel(data, cx, cy, R, unit)
    for (const glyph of [...label.topGlyphs, ...label.bottomGlyphs]) {
      parts.push(
        `<text transform="translate(${n(glyph.x)}, ${n(glyph.y)}) rotate(${n(glyph.rotateDeg)})" text-anchor="middle" dominant-baseline="central" class="serif-font" font-size="${n(label.arcFontPx)}" fill="${palette.inkMuted}" fill-opacity="0.85">${escXml(glyph.char)}</text>`,
      )
    }
    for (const stamp of [label.leftStamp, label.rightStamp]) {
      parts.push(
        `<text x="${n(stamp.x)}" y="${n(stamp.y - 5 * unit)}" text-anchor="middle" dominant-baseline="central" class="serif-font" font-weight="500" font-size="${n(label.stampValueFontPx)}" fill="${palette.inkPrimary}" fill-opacity="0.9">${escXml(stamp.value)}</text>`,
        `<text x="${n(stamp.x)}" y="${n(stamp.y + 7.5 * unit)}" text-anchor="middle" dominant-baseline="central" class="serif-font" font-size="${n(label.stampCaptionFontPx)}" fill="${palette.inkMuted}" fill-opacity="0.78" letter-spacing="0.08em">${escXml(stamp.caption)}</text>`,
      )
    }
  }
  parts.push(
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(R * DISC_RINGS.spindle)}" fill="${palette.paperRecessed}" stroke="${palette.inkMuted}" stroke-opacity="0.45" stroke-width="${n(hairline)}" />`,
  )
  parts.push(`</g>`)

  parts.push(`<g id="discovery-band">`)
  const stippleInner = R * DISC_RINGS.stippleInner
  const stippleOuter = R * DISC_RINGS.stippleOuter
  const seedOffset =
    data.totalPlays * 31 + (data.yearsCovered[0] ?? 0) * 7 + data.effectiveGrouping.length
  const rng = deterministicHash(402619 + seedOffset)

  for (const rBound of [stippleInner, stippleOuter]) {
    parts.push(
      `<path d="${buildOpenDiscArcPath(cx, cy, rBound)}" fill="none" stroke="${palette.borderHairline}" stroke-opacity="0.75" stroke-width="${n(hairline * 0.75)}" />`,
    )
  }

  for (let bIdx = 0; bIdx < data.buckets.length; bIdx++) {
    const bucket = data.buckets[bIdx]!
    const startRad = fracToRad(bucket.startAngleFrac)
    const endRad = fracToRad(bucket.endAngleFrac)
    const spanRad = endRad - startRad

    if (bucket.discoveryIntensity > 0.05) {
      const d = arcPath(cx, cy, (stippleInner + stippleOuter) / 2, startRad, endRad)
      if (d) {
        parts.push(
          `<path d="${d}" fill="none" stroke="${palette.inkMuted}" stroke-opacity="${n(0.05 + bucket.discoveryIntensity * 0.16)}" stroke-width="${n(stippleOuter - stippleInner)}" />`,
        )
      }
    }

    const baseDots = Math.max(
      4,
      Math.round(
        (2600 / Math.max(1, data.buckets.length)) * (0.15 + bucket.discoveryIntensity * 0.95),
      ),
    )
    for (let d = 0; d < baseDots; d++) {
      const theta = startRad + rng() * spanRad
      const uRadial = 0.08 + 0.84 * rng()
      const rad = stippleInner + uRadial * (stippleOuter - stippleInner)
      const px = cx + Math.cos(theta) * rad
      const py = cy + Math.sin(theta) * rad
      const dotR = (0.48 + rng() * 0.72) * unit
      const warmTint = rng() > 0.72 ? palette.ochre : palette.inkMuted
      const alpha = 0.2 + bucket.discoveryIntensity * 0.44 * rng()
      parts.push(
        `<circle cx="${n(px)}" cy="${n(py)}" r="${n(dotR)}" fill="${warmTint}" fill-opacity="${n(alpha)}" />`,
      )
    }
  }

  const innerTickCount = 144
  for (let i = 0; i < innerTickCount; i++) {
    const a = fracToRad(i / innerTickCount)
    const isMajor = i % 12 === 0
    const r0 = R * 0.384
    const r1 = R * (isMajor ? 0.398 : 0.391)
    parts.push(
      `<line x1="${n(cx + Math.cos(a) * r0)}" y1="${n(cy + Math.sin(a) * r0)}" x2="${n(cx + Math.cos(a) * r1)}" y2="${n(cy + Math.sin(a) * r1)}" stroke="${palette.inkMuted}" stroke-opacity="${isMajor ? 0.45 : 0.24}" stroke-width="${n(hairline * 0.75)}" />`,
    )
  }
  parts.push(`</g>`)

  parts.push(`<g id="top-five-grooves">`)
  const buckets = data.buckets
  const nBuckets = buckets.length

  for (const band of TOP_GROOVE_BANDS) {
    const entity = data.topEntities[band.rankIdx]
    const rIn = R * band.inner
    const rOut = R * band.outer
    const bandMid = (rIn + rOut) / 2
    const maxBandWidth = rOut - rIn

    parts.push(
      `<path d="${buildOpenDiscArcPath(cx, cy, bandMid)}" fill="none" stroke="${palette.borderHairline}" stroke-opacity="0.65" stroke-width="${n(hairline * 0.75)}" />`,
    )

    if (!entity || nBuckets === 0) continue

    for (const { avgIntensity, samples } of computeGrooveRuns(buckets, band.rankIdx)) {
      const polySegs: string[] = []
      for (let s = 0; s < samples.length; s++) {
        const smp = samples[s]!
        const halfW = maxBandWidth * (0.14 + 0.36 * smp.intensity)
        const r = bandMid + halfW
        polySegs.push(
          `${s === 0 ? 'M' : 'L'} ${n(cx + Math.cos(smp.theta) * r)} ${n(cy + Math.sin(smp.theta) * r)}`,
        )
      }
      for (let s = samples.length - 1; s >= 0; s--) {
        const smp = samples[s]!
        const halfW = maxBandWidth * (0.14 + 0.36 * smp.intensity)
        const r = bandMid - halfW
        polySegs.push(
          `L ${n(cx + Math.cos(smp.theta) * r)} ${n(cy + Math.sin(smp.theta) * r)}`,
        )
      }
      polySegs.push('Z')
      parts.push(
        `<path d="${polySegs.join(' ')}" fill="${entity.colorHex}" fill-opacity="${n(0.18 + 0.42 * Math.pow(avgIntensity, 1.05))}" />`,
      )

      const startRad = samples[0]!.theta
      const endRad = samples[samples.length - 1]!.theta
      for (let g = 0; g < band.microGrooves; g++) {
        const gFrac = (g + 0.5) / band.microGrooves
        const gRadius = rIn + gFrac * maxBandWidth
        const distFromCenter = Math.abs(gFrac - 0.5) * 2
        if (avgIntensity < distFromCenter * 0.72) continue

        const d = arcPath(cx, cy, gRadius, startRad, endRad)
        if (d) {
          parts.push(
            `<path d="${d}" fill="none" stroke="${entity.colorHex}" stroke-opacity="${n(Math.min(0.88, 0.28 + avgIntensity * 0.56))}" stroke-width="${n(Math.max(0.6, 0.76 * unit))}" />`,
          )
        }
      }
    }
  }
  parts.push(`</g>`)

  parts.push(`<g id="peak-barcode">`)
  const barcodeBaseR = R * DISC_RINGS.barcodeBase
  const barcodeMaxLen = R * DISC_RINGS.barcodeMaxLen
  parts.push(
    `<path d="${buildOpenDiscArcPath(cx, cy, barcodeBaseR)}" fill="none" stroke="${palette.inkMuted}" stroke-opacity="0.32" stroke-width="${n(hairline * 0.7)}" />`,
  )
  for (let i = 0; i < data.barcodePulses.length; i++) {
    const pulse = data.barcodePulses[i]!
    if (pulse.intensity <= 0.02) continue
    const angle = fracToRad(pulse.angleFrac)
    const len = barcodeMaxLen * (0.16 + 0.84 * pulse.intensity)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const color = pulse.dominantTopIndex === 0 ? palette.ochre : palette.inkPrimary
    parts.push(
      `<line x1="${n(cx + cos * barcodeBaseR)}" y1="${n(cy + sin * barcodeBaseR)}" x2="${n(cx + cos * (barcodeBaseR + len))}" y2="${n(cy + sin * (barcodeBaseR + len))}" stroke="${color}" stroke-opacity="${n(0.22 + 0.56 * pulse.intensity)}" stroke-width="${n(Math.max(0.65, 0.85 * unit))}" />`,
    )
  }
  parts.push(`</g>`)

  parts.push(`<g id="ruler-and-crown">`)
  const rulerR = R * 0.768
  parts.push(
    `<path d="${buildOpenDiscArcPath(cx, cy, rulerR)}" fill="none" stroke="${palette.inkPrimary}" stroke-opacity="0.52" stroke-width="${n(hairline * 0.9)}" />`,
  )
  for (let i = 0; i < 120; i++) {
    const a = fracToRad(i / 120)
    const major = i % 10 === 0
    const rInner = rulerR - R * (major ? 0.015 : 0.007)
    parts.push(
      `<line x1="${n(cx + Math.cos(a) * rulerR)}" y1="${n(cy + Math.sin(a) * rulerR)}" x2="${n(cx + Math.cos(a) * rInner)}" y2="${n(cy + Math.sin(a) * rInner)}" stroke="${palette.inkPrimary}" stroke-opacity="${major ? 0.6 : 0.3}" stroke-width="${n(hairline * (major ? 1.0 : 0.75))}" />`,
    )
  }

  const crownMidR = R * DISC_RINGS.crownMid
  const crownThickness = R * DISC_RINGS.crownThickness
  parts.push(
    `<path d="${buildOpenDiscArcPath(cx, cy, crownMidR)}" fill="none" stroke="${palette.borderHairline}" stroke-opacity="0.55" stroke-width="${n(hairline * 0.7)}" />`,
  )
  for (let bIdx = 0; bIdx < data.buckets.length; bIdx++) {
    const bucket = data.buckets[bIdx]!
    if (bucket.totalIntensity <= 0.05) continue
    const domEntity =
      bucket.dominantTopIndex >= 0 ? data.topEntities[bucket.dominantTopIndex] : null
    const blockHex = domEntity ? domEntity.colorHex : palette.inkMuted
    const prevDom = bIdx > 0 ? data.buckets[bIdx - 1]!.dominantTopIndex : -2
    const gapStart = bucket.dominantTopIndex !== prevDom ? 0.003 : -0.001
    const startRad = fracToRad(bucket.startAngleFrac) + gapStart
    const endRad = fracToRad(bucket.endAngleFrac)
    const d = arcPath(cx, cy, crownMidR, startRad, endRad)
    if (d) {
      parts.push(
        `<path d="${d}" fill="none" stroke="${blockHex}" stroke-opacity="${n(0.34 + 0.52 * bucket.totalIntensity)}" stroke-width="${n(crownThickness * (0.55 + 0.45 * bucket.totalIntensity))}" />`,
      )
    }
  }

  const diamondSize = Math.max(2.6, 3.3 * unit)
  for (const debut of data.topEntityDebuts ?? []) {
    const theta = fracToRad(debut.angleFrac)
    const dx = cx + Math.cos(theta) * rulerR
    const dy = cy + Math.sin(theta) * rulerR
    const deg = ((theta + Math.PI / 4) * 180) / Math.PI
    parts.push(
      `<rect x="${n(-diamondSize / 2)}" y="${n(-diamondSize / 2)}" width="${n(diamondSize)}" height="${n(diamondSize)}" transform="translate(${n(dx)}, ${n(dy)}) rotate(${n(deg)})" fill="${debut.colorHex}" stroke="${palette.paper}" stroke-width="${n(hairline * 0.9)}" />`,
    )
  }

  const hatchWidth = n(Math.max(0.65, hairline * 0.82))
  for (const seg of computeEraTransitionHatchLines(data.eraTransitionFracs ?? [], cx, cy, R)) {
    parts.push(
      `<line x1="${n(seg.x1)}" y1="${n(seg.y1)}" x2="${n(seg.x2)}" y2="${n(seg.y2)}" stroke="${palette.inkPrimary}" stroke-opacity="0.54" stroke-width="${hatchWidth}" />`,
    )
  }
  parts.push(`</g>`)

  parts.push(`<g id="contribution-dot-matrix">`)
  const {
    dotOuterR,
    ringStep,
    maxDotRadius,
    minActiveRadius,
    emptyPinRadius,
  } = computeDotMatrixMetrics(R, data.numColumns, unit)

  for (let i = 0; i < data.dotMatrix.length; i++) {
    const cell = data.dotMatrix[i]!
    const colAngleFrac = (cell.col + 0.5) / data.numColumns
    const theta = fracToRad(colAngleFrac)
    const ringRadius = dotOuterR - cell.weekday * ringStep
    const px = cx + Math.cos(theta) * ringRadius
    const py = cy + Math.sin(theta) * ringRadius

    if (!cell.inRange || cell.minutes <= 0) {
      parts.push(
        `<circle cx="${n(px)}" cy="${n(py)}" r="${n(emptyPinRadius)}" fill="${palette.inkMuted}" fill-opacity="${cell.inRange ? 0.2 : 0.1}" />`,
      )
      continue
    }

    const rDot = minActiveRadius + (maxDotRadius - minActiveRadius) * cell.intensity
    const alpha = 0.38 + 0.52 * cell.intensity
    const inkHex =
      cell.intensity > 0.78
        ? adjustHexLuminance(cell.colorHex, theme === 'dark' ? 1.16 : 0.78)
        : cell.colorHex

    if (cell.isPeakDay) {
      for (const [mult, haloAlpha] of [
        [1.48, 0.42],
        [1.92, 0.18],
      ] as const) {
        parts.push(
          `<circle cx="${n(px)}" cy="${n(py)}" r="${n(rDot * mult)}" fill="none" stroke="${inkHex}" stroke-opacity="${haloAlpha}" stroke-width="${n(Math.max(0.6, 0.75 * unit))}" />`,
        )
      }
    }

    parts.push(
      `<circle cx="${n(px)}" cy="${n(py)}" r="${n(rDot)}" fill="${inkHex}" fill-opacity="${n(alpha)}" />`,
    )
  }
  parts.push(`</g>`)

  parts.push(`<g id="perimeter-calendar">`)
  parts.push(
    `<path d="${buildOpenDiscArcPath(cx, cy, R)}" fill="none" stroke="${palette.inkPrimary}" stroke-opacity="${POSTER_LAYOUT.perimeterStrokeOpacity}" stroke-width="${n(Math.max(1, POSTER_LAYOUT.perimeterStrokeWidth * unit))}" />`,
  )

  const { ticks, labels } = computePerimeterElements(data, cx, cy, R, unit)
  for (const tick of ticks) {
    parts.push(
      `<line x1="${n(tick.x1)}" y1="${n(tick.y1)}" x2="${n(tick.x2)}" y2="${n(tick.y2)}" stroke="${palette.inkPrimary}" stroke-opacity="${tick.strokeOpacity}" stroke-width="${n(tick.strokeWidth)}" />`,
    )
  }

  const seamFontPx = Math.max(8, Math.round(9.5 * unit))
  for (const sl of computeSeamMicroLabels(cx, cy, R)) {
    parts.push(
      `<text x="${n(sl.x)}" y="${n(sl.y)}" text-anchor="middle" dominant-baseline="central" class="serif-font" font-size="${seamFontPx}" font-weight="400" letter-spacing="0.04em" fill="${palette.inkMuted}" fill-opacity="0.78">${escXml(sl.text)}</text>`,
    )
  }

  const monthFontPx = Math.round(POSTER_LAYOUT.monthLabelFontPx * unit)
  const yearFontPx = Math.round(POSTER_LAYOUT.yearLabelFontPx * unit)
  for (const lbl of labels) {
    parts.push(
      `<text transform="translate(${n(lbl.x)}, ${n(lbl.y)}) rotate(${n(lbl.rotateDeg)})" text-anchor="middle" dominant-baseline="central" class="serif-font" font-size="${lbl.isYear ? yearFontPx : monthFontPx}" font-weight="${lbl.isYear ? 500 : 400}" letter-spacing="0.06em" fill="${palette.inkPrimary}" fill-opacity="${lbl.isYear ? 1 : 0.88}">${escXml(lbl.text)}</text>`,
    )
  }
  parts.push(`</g>`)

  const maxTextSpan = width * 0.84
  const headerUpper = data.headerTitle.toUpperCase()
  const footerUpper = data.footerSubtitle.toUpperCase()
  const headerFontSpec = `500 ${header.fontPx}px "Cormorant Garamond", Georgia, serif`
  const footerFontSpec = `400 ${footer.fontPx}px "Source Serif 4", Georgia, serif`
  const headerScale = computeTrackedTextScale(
    headerUpper,
    header.fontPx,
    header.trackingEm,
    maxTextSpan,
    options.measureTextWidth ? (t) => options.measureTextWidth!(t, headerFontSpec) : undefined,
  )
  const footerScale = computeTrackedTextScale(
    footerUpper,
    footer.fontPx,
    footer.trackingEm,
    maxTextSpan,
    options.measureTextWidth ? (t) => options.measureTextWidth!(t, footerFontSpec) : undefined,
  )
  const headerTransform =
    headerScale < 0.999
      ? ` transform="translate(${n(header.x)}, ${n(header.y)}) scale(${n(headerScale)}) translate(${n(-header.x)}, ${n(-header.y)})"`
      : ''
  const footerTransform =
    footerScale < 0.999
      ? ` transform="translate(${n(footer.x)}, ${n(footer.y)}) scale(${n(footerScale)}) translate(${n(-footer.x)}, ${n(-footer.y)})"`
      : ''

  parts.push(`<g id="poster-typography">`)
  parts.push(
    `<text x="${n(header.x)}" y="${n(header.y)}" text-anchor="middle" class="display-font" font-size="${header.fontPx}" font-weight="500" letter-spacing="${header.trackingEm}em" fill="${palette.inkPrimary}"${headerTransform}>${escXml(headerUpper)}</text>`,
    `<text x="${n(footer.x)}" y="${n(footer.y)}" text-anchor="middle" class="serif-font" font-size="${footer.fontPx}" font-weight="400" letter-spacing="${footer.trackingEm}em" fill="${palette.inkPrimary}"${footerTransform}>${escXml(footerUpper)}</text>`,
  )
  parts.push(`</g>`)

  if (annotated.visible) {
    parts.push(`<g id="annotated-extras">`)
    for (const c of computeAnnotatedCallouts(cx, cy, R, width)) {
      const anchor = c.align === 'left' ? 'start' : 'end'
      parts.push(
        `<polyline points="${n(c.anchorX)},${n(c.anchorY)} ${n(c.elbowX)},${n(c.elbowY)} ${n(c.textX)},${n(c.elbowY)}" fill="none" stroke="${palette.inkMuted}" stroke-opacity="0.45" stroke-width="${n(Math.max(0.75, 0.85 * unit))}" />`,
        `<text x="${n(c.textX)}" y="${n(c.textY - 6 * unit)}" text-anchor="${anchor}" class="serif-font" font-size="${annotated.calloutTitleFontPx}" font-weight="500" letter-spacing="0.06em" fill="${palette.inkPrimary}">${escXml(c.title)}</text>`,
        `<text x="${n(c.textX)}" y="${n(c.textY + 13 * unit)}" text-anchor="${anchor}" class="serif-font" font-size="${annotated.calloutLineFontPx}" font-weight="400" fill="${palette.inkMuted}">${escXml(c.lines[0])}</text>`,
        `<text x="${n(c.textX)}" y="${n(c.textY + 28 * unit)}" text-anchor="${anchor}" class="serif-font" font-size="${annotated.calloutLineFontPx}" font-weight="400" fill="${palette.inkMuted}">${escXml(c.lines[1])}</text>`,
      )
    }

    for (
      let hx = annotated.dividerXStart;
      hx <= annotated.dividerXEnd;
      hx += annotated.dividerHatchStep
    ) {
      parts.push(
        `<line x1="${n(hx)}" y1="${n(annotated.dividerY + annotated.dividerHatchHalfH)}" x2="${n(hx + annotated.dividerHatchDx)}" y2="${n(annotated.dividerY - annotated.dividerHatchHalfH)}" stroke="${palette.inkMuted}" stroke-opacity="0.38" stroke-width="${n(Math.max(0.75, 0.85 * unit))}" />`,
      )
    }

    buildAnnotatedGaugeRows(data.fingerprintMetrics).forEach((g, idx) => {
      const gy = annotated.gaugeStartY + idx * annotated.gaugeRowH
      parts.push(
        `<text x="${n(annotated.gaugeLeftX)}" y="${n(gy)}" dominant-baseline="central" class="serif-font" font-size="${annotated.gaugeLabelFontPx}" font-weight="400" fill="${palette.inkPrimary}">${escXml(g.label)}</text>`,
      )
      for (let h = 0; h < g.totalHatches; h++) {
        const hx = annotated.gaugeBarX + h * annotated.gaugeStepX
        const active = h < g.activeHatches
        parts.push(
          `<line x1="${n(hx)}" y1="${n(gy + 5 * unit)}" x2="${n(hx + 3.8 * unit)}" y2="${n(gy - 5 * unit)}" stroke="${active ? palette.terracotta : palette.borderHairline}" stroke-opacity="${n(active ? 0.45 + 0.5 * (h / g.totalHatches) : 0.6)}" stroke-width="${n(Math.max(1, 1.35 * unit))}" />`,
        )
      }
      parts.push(
        `<text x="${n(annotated.gaugeBarX + g.totalHatches * annotated.gaugeStepX + 8 * unit)}" y="${n(gy)}" dominant-baseline="central" class="serif-font" font-size="${annotated.gaugePctFontPx}" font-weight="400" fill="${palette.inkMuted}">${escXml(g.pctLabel)}</text>`,
      )
    })

    parts.push(
      `<line x1="${n(annotated.sparkLeft)}" y1="${n(annotated.sparkBottom)}" x2="${n(annotated.sparkRight)}" y2="${n(annotated.sparkBottom)}" stroke="${palette.borderHairline}" stroke-opacity="0.85" stroke-width="${n(Math.max(0.75, 0.9 * unit))}" />`,
    )
    const sparkPts = data.fingerprintMetrics.volumeSparkline
    if (sparkPts.length >= 2) {
      const sparkW = annotated.sparkRight - annotated.sparkLeft
      const sparkH = annotated.sparkBottom - annotated.sparkTop
      const sparkD = sparkPts
        .map((v, i) => {
          const px = annotated.sparkLeft + (i / (sparkPts.length - 1)) * sparkW
          const py = annotated.sparkBottom - v * sparkH
          return `${i === 0 ? 'M' : 'L'} ${n(px)} ${n(py)}`
        })
        .join(' ')
      parts.push(
        `<path d="${sparkD}" fill="none" stroke="${palette.terracotta}" stroke-width="${n(Math.max(1, 1.3 * unit))}" stroke-linejoin="round" />`,
      )
    }
    parts.push(
      `<text x="${n(annotated.sparkLeft)}" y="${n(annotated.sparkTop - 8 * unit)}" class="serif-font" font-size="${annotated.sparkLabelFontPx}" font-weight="400" fill="${palette.inkMuted}">${escXml(`PEAK VOLUME · ${data.fingerprintMetrics.peakBucketLabel} (${data.fingerprintMetrics.peakBucketMinutes.toLocaleString('en-US')}m)`)}</text>`,
    )
    parts.push(`</g>`)
  }

  if (layout.liner.visible && data.topTracks && data.topTracks.length > 0) {
    const entries = computeLinerNotesLayout(data.topTracks, layout)
    parts.push(`<g id="liner-notes-tracklist">`)
    parts.push(
      `<line x1="${n(layout.liner.dividerXStart)}" y1="${n(layout.liner.dividerY)}" x2="${n(layout.liner.dividerXEnd)}" y2="${n(layout.liner.dividerY)}" stroke="${palette.borderHairline}" stroke-opacity="0.95" stroke-width="${n(Math.max(1, 0.9 * unit))}" />`,
      `<text x="${n(cx)}" y="${n(layout.liner.headingY)}" text-anchor="middle" class="serif-font" font-size="${layout.liner.headingFontPx}" font-weight="400" fill="${palette.inkMuted}" letter-spacing="0.14em">MOST PLAYED SONGS</text>`,
    )
    for (const entry of entries) {
      parts.push(
        `<text x="${n(entry.x)}" y="${n(entry.y)}" dominant-baseline="central" class="serif-font" font-size="${layout.liner.indexFontPx}" fill="${palette.inkMuted}" fill-opacity="0.85">${escXml(entry.indexText)}</text>`,
        `<text x="${n(entry.titleX)}" y="${n(entry.y)}" dominant-baseline="central" class="serif-font" font-size="${layout.liner.titleFontPx}" fill="${palette.inkPrimary}">${escXml(entry.titleText)}</text>`,
        `<text x="${n(entry.metaX)}" y="${n(entry.y)}" text-anchor="end" dominant-baseline="central" class="serif-font" font-size="${layout.liner.metaFontPx}" fill="${palette.inkMuted}">${escXml(entry.metaText)}</text>`,
      )
    }
    parts.push(`</g>`)
  }

  if (colophon.visible && data.topEntities.length > 0) {
    parts.push(`<g id="colophon-legend">`)
    parts.push(
      `<line x1="${n(colophon.ruleX1)}" y1="${n(colophon.ruleY)}" x2="${n(colophon.ruleX2)}" y2="${n(colophon.ruleY)}" stroke="${palette.borderHairline}" stroke-opacity="0.95" stroke-width="${n(Math.max(1, 0.9 * unit))}" />`,
    )

    const colophonFontSpec = `400 ${colophon.fontPx}px "Source Serif 4", Georgia, serif`
    const rows = computeColophonLayout(
      data.topEntities,
      layout,
      options.measureTextWidth ? (t) => options.measureTextWidth!(t, colophonFontSpec) : undefined,
    )

    for (const row of rows) {
      const needsScale = row.scale < 0.999
      if (needsScale) {
        parts.push(
          `<g transform="translate(${n(cx)}, ${n(row.y)}) scale(${n(row.scale)}) translate(${n(-cx)}, ${n(-row.y)})">`,
        )
      }
      for (const entry of row.items) {
        parts.push(
          `<circle cx="${n(entry.dotX)}" cy="${n(entry.dotY)}" r="${n(entry.dotR)}" fill="${entry.colorHex}" fill-opacity="0.88" />`,
          `<text x="${n(entry.textX)}" y="${n(entry.textY)}" dominant-baseline="central" class="serif-font" font-size="${colophon.fontPx}" font-weight="400" fill="${palette.inkMuted}">${escXml(entry.text)}</text>`,
        )
      }
      if (needsScale) {
        parts.push(`</g>`)
      }
    }
    parts.push(`</g>`)
  }

  parts.push(`</svg>`)
  return parts.join('\n')
}

function createBrowserTextMeasurer(): ((text: string, font: string) => number) | undefined {
  if (typeof document === 'undefined') return undefined
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  return (text: string, font: string) => {
    ctx.font = font
    return ctx.measureText(text).width
  }
}

export async function exportPosterSvg(
  data: AggregatedPosterData,
  options: ExportSvgOptions = {},
): Promise<void> {
  if (typeof document === 'undefined') return
  if (document.fonts?.ready) {
    await document.fonts.ready
  }
  const format: PosterFormat = options.format ?? 'poster-3-4'
  const embeddedFontCss =
    options.embeddedFontCss ?? (await loadEmbeddedPosterFontCss())
  const measureTextWidth = options.measureTextWidth ?? createBrowserTextMeasurer()
  const svgString = buildPosterSvgString(data, {
    ...options,
    embeddedFontCss,
    measureTextWidth,
  })
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
  const filename = buildPosterExportFilename(data, format, 'svg')
  triggerBlobDownload(blob, filename)
}
