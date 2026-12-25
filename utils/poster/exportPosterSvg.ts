import type { AggregatedPosterData } from './aggregate'
import {
  DISC_RINGS,
  POSTER_FORMATS,
  POSTER_LAYOUT,
  TOP_GROOVE_BANDS,
  buildAnnotatedGaugeRows,
  buildOpenDiscArcPath,
  buildPosterExportFilename,
  catmullRomValue,
  computeAnnotatedCallouts,
  computePerimeterElements,
  computePosterLayout,
  computeSeamMicroLabels,
  deterministicHash,
  formatColophonRows,
  fracToRad,
  type LegendMode,
  type PosterFormat,
} from './layout'
import { adjustHexLuminance, getPosterPalette, type PosterTheme } from './palette'

export interface ExportSvgOptions {
  format?: PosterFormat
  legendMode?: LegendMode
  theme?: PosterTheme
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

/**
 * Generate a complete, standalone, print-ready vector SVG string for any format preset and legend mode.
 * Shares all geometry and encoding math with the on-screen stage and 300-DPI PNG renderer.
 */
export function buildPosterSvgString(
  data: AggregatedPosterData,
  options: ExportSvgOptions = {},
): string {
  const format: PosterFormat = options.format ?? 'poster-3-4'
  const legendMode: LegendMode = options.legendMode ?? 'minimal'
  const theme: PosterTheme = options.theme ?? data.theme ?? 'light'
  const palette = getPosterPalette(theme)
  const spec = POSTER_FORMATS[format]

  const layout = computePosterLayout(spec.viewBoxWidth, 'poster', legendMode, format)
  const { width, height, cx, cy, discRadius: R, unit, frame, header, footer, colophon, annotated } =
    layout
  const hairline = Math.max(0.75, 0.9 * unit)

  const parts: string[] = []
  parts.push(
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.svgPhysicalWidth}" height="${spec.svgPhysicalHeight}" viewBox="0 0 ${width} ${height}">`,
    `<title>${escXml(data.headerTitle)} — ${escXml(data.footerSubtitle)}</title>`,
    `<defs>`,
    `<style>`,
    `.display-font { font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif; }`,
    `.serif-font { font-family: "Source Serif 4", Georgia, "Times New Roman", serif; font-variant-numeric: tabular-nums; }`,
    `</style>`,
    `</defs>`,
  )

  // 1. Paper stock background & 1px archival hairline frame
  parts.push(
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${palette.paper}" />`,
    `<rect x="${n(frame.x)}" y="${n(frame.y)}" width="${n(frame.width)}" height="${n(frame.height)}" fill="none" stroke="${palette.inkPrimary}" stroke-opacity="${frame.strokeOpacity}" stroke-width="${n(frame.strokeWidth)}" />`,
  )

  // 2. Center spindle & label core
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
      `<line x1="${n(cx + Math.cos(a) * R * 0.218)}" y1="${n(cy + Math.sin(a) * R * 0.218)}" x2="${n(cx + Math.cos(a) * R * 0.244)}" y2="${n(cy + Math.sin(a) * R * 0.244)}" stroke="${palette.inkMuted}" stroke-opacity="0.24" stroke-width="${n(hairline * 0.8)}" />`,
    )
  }
  parts.push(
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(R * DISC_RINGS.spindle)}" fill="${palette.paperRecessed}" stroke="${palette.inkMuted}" stroke-opacity="0.45" stroke-width="${n(hairline)}" />`,
  )
  parts.push(`</g>`)

  // 3. Stippled discovery band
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

  // 4. Top-5 concentric grooves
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

    let idx = 0
    while (idx < nBuckets) {
      const startVal = buckets[idx]!.topEntityIntensities[band.rankIdx] ?? 0
      if (startVal <= 0.01) {
        idx++
        continue
      }

      const runStart = idx
      while (
        idx + 1 < nBuckets &&
        (buckets[idx + 1]!.topEntityIntensities[band.rankIdx] ?? 0) > 0.01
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
        const val = bucket.topEntityIntensities[band.rankIdx] ?? 0
        intensitySum += val
        pts.push({
          angleFrac: (bucket.startAngleFrac + bucket.endAngleFrac) * 0.5,
          intensity: val,
        })
      }
      pts.push({ angleFrac: buckets[runEnd]!.endAngleFrac, intensity: 0 })

      const avgIntensity = intensitySum / (runEnd - runStart + 1)
      const subSteps = 4
      const samples: { theta: number; intensity: number }[] = []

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

  // 5. Peak barcode ring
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

  // 6. Ruler, Dominant Crown, Debut Diamonds & Era Transition Hatches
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

  // Debut diamonds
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

  // Era transition hatches
  const hatchInner = R * (DISC_RINGS.barcodeBase - 0.004)
  const hatchOuter = R * 0.774
  const hatchSpan = hatchOuter - hatchInner
  for (const frac of data.eraTransitionFracs ?? []) {
    const theta = fracToRad(frac)
    for (let h = 0; h < 11; h++) {
      const t = h / 10
      const rA = hatchInner + t * hatchSpan * 0.84
      const rB = Math.min(hatchOuter, rA + hatchSpan * 0.16)
      const aA = theta - 0.0085
      const aB = theta + 0.0085
      parts.push(
        `<line x1="${n(cx + Math.cos(aA) * rA)}" y1="${n(cy + Math.sin(aA) * rA)}" x2="${n(cx + Math.cos(aB) * rB)}" y2="${n(cy + Math.sin(aB) * rB)}" stroke="${palette.inkPrimary}" stroke-opacity="0.54" stroke-width="${n(Math.max(0.65, hairline * 0.82))}" />`,
      )
    }
  }
  parts.push(`</g>`)

  // 7. 7-Ring Contribution Dot Matrix
  parts.push(`<g id="contribution-dot-matrix">`)
  const dotOuterR = R * DISC_RINGS.dotOuter
  const dotInnerR = R * DISC_RINGS.dotInner
  const ringStep = (dotOuterR - dotInnerR) / 6
  const minCircumferenceStep = (2 * Math.PI * dotInnerR) / Math.max(1, data.numColumns)
  const maxDotRadius = Math.min(ringStep * 0.42, minCircumferenceStep * 0.41)
  const minActiveRadius = Math.max(1.0 * unit, maxDotRadius * 0.32)
  const emptyPinRadius = Math.max(0.65 * unit, maxDotRadius * 0.19)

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

  // 8. Perimeter Calendar Axis, Ticks, Seam Labels & Tangential Month/Year Labels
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

  // 9. Poster Header & Footer
  parts.push(`<g id="poster-typography">`)
  parts.push(
    `<text x="${n(header.x)}" y="${n(header.y)}" text-anchor="middle" class="display-font" font-size="${header.fontPx}" font-weight="500" letter-spacing="${header.trackingEm}em" fill="${palette.inkPrimary}">${escXml(data.headerTitle.toUpperCase())}</text>`,
    `<text x="${n(footer.x)}" y="${n(footer.y)}" text-anchor="middle" class="serif-font" font-size="${footer.fontPx}" font-weight="400" letter-spacing="${footer.trackingEm}em" fill="${palette.inkPrimary}">${escXml(data.footerSubtitle.toUpperCase())}</text>`,
  )
  parts.push(`</g>`)

  // 10. Annotated Print Extras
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

  // 11. Pure-Vector Colophon Legend (no foreignObject so Illustrator/Inkscape/Affinity open it cleanly)
  if (colophon.visible && data.topEntities.length > 0) {
    parts.push(`<g id="colophon-legend">`)
    parts.push(
      `<line x1="${n(colophon.ruleX1)}" y1="${n(colophon.ruleY)}" x2="${n(colophon.ruleX2)}" y2="${n(colophon.ruleY)}" stroke="${palette.borderHairline}" stroke-opacity="0.95" stroke-width="${n(Math.max(1, 0.9 * unit))}" />`,
    )

    const rows = formatColophonRows(data.topEntities)
    const approxCharW = colophon.fontPx * 0.53
    rows.forEach((row, rIdx) => {
      const y = colophon.topY + 8 * unit + rIdx * colophon.rowGap
      const itemWidths = row.map(
        (entry) => colophon.dotRadius * 2 + colophon.swatchGap + entry.text.length * approxCharW,
      )
      const totalRowW =
        itemWidths.reduce((a, b) => a + b, 0) + colophon.itemGap * (row.length - 1)
      let cursorX = cx - totalRowW / 2

      for (let i = 0; i < row.length; i++) {
        const entry = row[i]!
        parts.push(
          `<circle cx="${n(cursorX + colophon.dotRadius)}" cy="${n(y)}" r="${n(colophon.dotRadius)}" fill="${entry.colorHex}" fill-opacity="0.88" />`,
          `<text x="${n(cursorX + colophon.dotRadius * 2 + colophon.swatchGap)}" y="${n(y + 0.5 * unit)}" dominant-baseline="central" class="serif-font" font-size="${colophon.fontPx}" font-weight="400" fill="${palette.inkMuted}">${escXml(entry.text)}</text>`,
        )
        cursorX += itemWidths[i]! + colophon.itemGap
      }
    })
    parts.push(`</g>`)
  }

  parts.push(`</svg>`)
  return parts.join('\n')
}

/**
 * Trigger a browser download of the vector SVG poster.
 */
export function exportPosterSvg(
  data: AggregatedPosterData,
  options: ExportSvgOptions = {},
): void {
  if (typeof document === 'undefined') return
  const format: PosterFormat = options.format ?? 'poster-3-4'
  const svgString = buildPosterSvgString(data, options)
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
  const filename = buildPosterExportFilename(data, format, 'svg')

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
