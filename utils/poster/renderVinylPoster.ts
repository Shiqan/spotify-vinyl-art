import type { AggregatedPosterData } from './aggregate'
import {
  DISC_RINGS,
  POSTER_FORMATS,
  POSTER_LAYOUT,
  TOP_GROOVE_BANDS,
  buildAnnotatedGaugeRows,
  buildPosterExportFilename,
  catmullRomValue,
  computeAnnotatedCallouts,
  computePerimeterElements,
  computePosterGeometry,
  computePosterLayout,
  computeSeamMicroLabels,
  deterministicHash,
  formatColophonRows,
  fracToRad,
  type LegendMode,
  type PosterComputedLayout,
  type PosterDiscGeometry,
  type PosterFormat,
} from './layout'
import {
  adjustHexLuminance,
  getPosterPalette,
  hexToRgba,
  type PosterColorPalette,
  type PosterTheme,
} from './palette'

export { computePosterGeometry, type PosterDiscGeometry }

export interface RenderPosterOptions {
  /** Target pixel width (height is derived from format aspect ratio, e.g. 3600 -> 4800 for 3:4) */
  width: number
  /** Whether to draw the full framed poster (background, 1px border, header, footer, legend) or disc only */
  mode: 'poster' | 'disc-only'
  /** Format preset ('poster-3-4' | 'vinyl-1-1' | 'wallpaper-9-16'); defaults to 'poster-3-4' */
  format?: PosterFormat
  /** Optional explicit theme override; defaults to `data.theme` */
  theme?: PosterTheme
  /** Show the discreet archival colophon legend beneath the footer */
  showLegend?: boolean
  /** Explicit legend mode ('minimal' | 'colophon' | 'annotated'); overrides `showLegend` when set */
  legendMode?: LegendMode
  /** Render subtle ~3% archival paper fiber grain */
  paperGrain?: boolean
  /**
   * When false, omits perimeter ticks/labels and header/footer text from the canvas
   * so an aligned SVG layer can render razor-sharp vector typography on screen (DESIGN.md §6).
   * Defaults to true (used for 300-DPI PNG export and ambient landing preview).
   */
  includeTypographyAndTicks?: boolean
  /**
   * Optional Top-5 entity rank index (0..4) to solo-highlight on screen while dimming other layers.
   * Never set during print exports.
   */
  highlightedRankIdx?: number | null
}

/** Print-ready 300-DPI 12x16" dimensions */
export const PRINT_EXPORT_WIDTH = 3600
export const PRINT_EXPORT_HEIGHT = 4800

const cachedGrainTiles: Record<PosterTheme, HTMLCanvasElement | null> = {
  light: null,
  dark: null,
}

function getPaperGrainPattern(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
): CanvasPattern | null {
  if (typeof document === 'undefined') return null
  if (!cachedGrainTiles[theme]) {
    const tile = document.createElement('canvas')
    tile.width = 240
    tile.height = 240
    const tctx = tile.getContext('2d')
    if (tctx) {
      const img = tctx.createImageData(tile.width, tile.height)
      const rng = deterministicHash(theme === 'dark' ? 739182 : 918273)
      for (let i = 0; i < img.data.length; i += 4) {
        const isPrimarySpeck = rng() > 0.52
        if (theme === 'dark') {
          // Warm cotton-rag silver/umber micro-fibers on obsidian stock
          img.data[i] = isPrimarySpeck ? 237 : 8
          img.data[i + 1] = isPrimarySpeck ? 230 : 7
          img.data[i + 2] = isPrimarySpeck ? 218 : 6
          img.data[i + 3] = Math.floor(rng() * 11)
        } else {
          img.data[i] = isPrimarySpeck ? 42 : 210
          img.data[i + 1] = isPrimarySpeck ? 38 : 198
          img.data[i + 2] = isPrimarySpeck ? 34 : 182
          img.data[i + 3] = Math.floor(rng() * 14)
        }
      }
      tctx.putImageData(img, 0, 0)
    }
    cachedGrainTiles[theme] = tile
  }
  return ctx.createPattern(cachedGrainTiles[theme]!, 'repeat')
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  baselineY: number,
  trackingPx: number,
  maxWidth?: number,
): void {
  const chars = Array.from(text)
  if (chars.length === 0) return

  let totalWidth = 0
  const widths: number[] = []
  for (const ch of chars) {
    const w = ctx.measureText(ch).width
    widths.push(w)
    totalWidth += w
  }
  totalWidth += trackingPx * (chars.length - 1)

  const scale = maxWidth && totalWidth > maxWidth ? maxWidth / totalWidth : 1

  ctx.save()
  if (scale < 1) {
    ctx.translate(centerX, baselineY)
    ctx.scale(scale, scale)
    ctx.translate(-centerX, -baselineY)
  }

  let cursorX = centerX - totalWidth / 2
  const prevAlign = ctx.textAlign
  ctx.textAlign = 'left'
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i]!, cursorX, baselineY)
    cursorX += widths[i]! + trackingPx
  }
  ctx.textAlign = prevAlign
  ctx.restore()
}

/**
 * Render the concentric vinyl artwork (standalone disc or full 3:4 archival poster)
 * onto an HTML5 Canvas at any target width (from screen DPI up to 3600x4800 300-DPI print).
 */
export function renderVinylArtwork(
  ctx: CanvasRenderingContext2D,
  data: AggregatedPosterData,
  options: RenderPosterOptions,
): void {
  const theme: PosterTheme = options.theme ?? data.theme ?? 'light'
  const palette = getPosterPalette(theme)
  const format: PosterFormat = options.format ?? 'poster-3-4'
  const legendMode: LegendMode =
    options.legendMode ?? (options.showLegend ? 'colophon' : 'minimal')
  const layout = computePosterLayout(options.width, options.mode, legendMode, format)
  const { width, height, cx, cy, discRadius, unit } = layout
  const hairline = Math.max(0.75, 0.9 * unit)
  const includeText = options.includeTypographyAndTicks !== false
  const focusRank =
    options.highlightedRankIdx !== undefined && options.highlightedRankIdx !== null
      ? options.highlightedRankIdx
      : null

  ctx.save()
  ctx.clearRect(0, 0, width, height)

  if (options.mode === 'poster') {
    drawPaperBackground(
      ctx,
      palette,
      theme,
      layout,
      options.paperGrain !== false,
      includeText,
    )
  }

  drawSpindleCore(ctx, palette, cx, cy, discRadius, hairline)
  drawStippledDiscoveryBand(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawTopEntityGrooves(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawPeakBarcodeRing(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawRulerAndCrown(ctx, palette, data, cx, cy, discRadius, hairline, focusRank)
  drawDebutDiamonds(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawEraTransitionHatches(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawContributionDotMatrix(ctx, palette, data, cx, cy, discRadius, unit, theme, focusRank)

  if (includeText) {
    drawPerimeterCalendar(ctx, palette, data, cx, cy, discRadius, unit)
  }

  if (options.mode === 'poster' && includeText) {
    drawPosterHeaderAndFooter(ctx, palette, data, layout)
  }

  ctx.restore()
}

function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  theme: PosterTheme,
  layout: PosterComputedLayout,
  withGrain: boolean,
  withBorder: boolean,
): void {
  const { width, height, frame } = layout
  ctx.fillStyle = palette.paper
  ctx.fillRect(0, 0, width, height)

  if (withGrain) {
    const pattern = getPaperGrainPattern(ctx, theme)
    if (pattern) {
      ctx.save()
      ctx.fillStyle = pattern
      ctx.fillRect(0, 0, width, height)
      ctx.restore()
    }
  }

  if (withBorder) {
    ctx.strokeStyle = hexToRgba(palette.inkPrimary, frame.strokeOpacity)
    ctx.lineWidth = frame.strokeWidth
    ctx.strokeRect(frame.x, frame.y, frame.width, frame.height)
  }
}

function drawSpindleCore(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  cx: number,
  cy: number,
  R: number,
  hairline: number,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, R * DISC_RINGS.labelCore, 0, Math.PI * 2)
  ctx.fillStyle = hexToRgba(palette.paperElevated, 0.72)
  ctx.fill()
  ctx.strokeStyle = hexToRgba(palette.borderHairline, 0.9)
  ctx.lineWidth = hairline
  ctx.stroke()

  for (const rFrac of [0.278, 0.244, 0.218, 0.098, 0.082]) {
    ctx.beginPath()
    ctx.arc(cx, cy, R * rFrac, 0, Math.PI * 2)
    ctx.strokeStyle = hexToRgba(palette.inkMuted, rFrac < 0.12 ? 0.35 : 0.26)
    ctx.lineWidth = hairline * 0.85
    ctx.stroke()
  }

  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * R * 0.218, cy + Math.sin(a) * R * 0.218)
    ctx.lineTo(cx + Math.cos(a) * R * 0.244, cy + Math.sin(a) * R * 0.244)
    ctx.strokeStyle = hexToRgba(palette.inkMuted, 0.24)
    ctx.lineWidth = hairline * 0.8
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.arc(cx, cy, R * DISC_RINGS.spindle, 0, Math.PI * 2)
  ctx.fillStyle = palette.paperRecessed
  ctx.fill()
  ctx.strokeStyle = hexToRgba(palette.inkMuted, 0.45)
  ctx.lineWidth = hairline
  ctx.stroke()
  ctx.restore()
}

function drawStippledDiscoveryBand(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
  hairline: number,
  focusRank: number | null,
): void {
  ctx.save()
  if (focusRank !== null) {
    ctx.globalAlpha = 0.28
  }
  const stippleInner = R * DISC_RINGS.stippleInner
  const stippleOuter = R * DISC_RINGS.stippleOuter
  const seedOffset =
    data.totalPlays * 31 + (data.yearsCovered[0] ?? 0) * 7 + data.effectiveGrouping.length
  const rng = deterministicHash(402619 + seedOffset)

  const startRad = fracToRad(0)
  const endRad = fracToRad(1)

  for (const rBound of [stippleInner, stippleOuter]) {
    ctx.beginPath()
    ctx.arc(cx, cy, rBound, startRad, endRad)
    ctx.strokeStyle = hexToRgba(palette.borderHairline, 0.75)
    ctx.lineWidth = hairline * 0.75
    ctx.stroke()
  }

  for (let bIdx = 0; bIdx < data.buckets.length; bIdx++) {
    const bucket = data.buckets[bIdx]!
    const startRad = fracToRad(bucket.startAngleFrac)
    const endRad = fracToRad(bucket.endAngleFrac)
    const spanRad = endRad - startRad

    if (bucket.discoveryIntensity > 0.05) {
      ctx.beginPath()
      ctx.arc(cx, cy, (stippleInner + stippleOuter) / 2, startRad, endRad)
      ctx.strokeStyle = hexToRgba(
        palette.inkMuted,
        0.05 + bucket.discoveryIntensity * 0.16,
      )
      ctx.lineWidth = stippleOuter - stippleInner
      ctx.stroke()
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

      ctx.beginPath()
      ctx.arc(px, py, dotR, 0, Math.PI * 2)
      ctx.fillStyle = hexToRgba(warmTint, alpha)
      ctx.fill()
    }
  }

  const innerTickCount = 144
  for (let i = 0; i < innerTickCount; i++) {
    const a = fracToRad(i / innerTickCount)
    const isMajor = i % 12 === 0
    const r0 = R * 0.384
    const r1 = R * (isMajor ? 0.398 : 0.391)
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1)
    ctx.strokeStyle = hexToRgba(palette.inkMuted, isMajor ? 0.45 : 0.24)
    ctx.lineWidth = hairline * 0.75
    ctx.stroke()
  }
  ctx.restore()
}

function drawTopEntityGrooves(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
  hairline: number,
  focusRank: number | null,
): void {
  ctx.save()
  const buckets = data.buckets
  const nBuckets = buckets.length

  for (const spec of TOP_GROOVE_BANDS) {
    const entity = data.topEntities[spec.rankIdx]
    const rIn = R * spec.inner
    const rOut = R * spec.outer
    const bandMid = (rIn + rOut) / 2
    const maxBandWidth = rOut - rIn
    const isDimmed = focusRank !== null && focusRank !== spec.rankIdx
    const isFocused = focusRank !== null && focusRank === spec.rankIdx

    ctx.save()
    if (isDimmed) {
      ctx.globalAlpha = 0.16
    }

    ctx.beginPath()
    ctx.arc(cx, cy, bandMid, fracToRad(0), fracToRad(1))
    ctx.strokeStyle = hexToRgba(palette.borderHairline, isFocused ? 0.9 : 0.65)
    ctx.lineWidth = hairline * (isFocused ? 0.95 : 0.75)
    ctx.stroke()

    if (!entity || nBuckets === 0) {
      ctx.restore()
      continue
    }

    // Group active buckets into contiguous runs for smooth radial area ribbons
    let idx = 0
    while (idx < nBuckets) {
      const startVal = buckets[idx]!.topEntityIntensities[spec.rankIdx] ?? 0
      if (startVal <= 0.01) {
        idx++
        continue
      }

      const runStart = idx
      while (
        idx + 1 < nBuckets &&
        (buckets[idx + 1]!.topEntityIntensities[spec.rankIdx] ?? 0) > 0.01
      ) {
        idx++
      }
      const runEnd = idx
      idx++

      // Build tapered control points: [0 at start edge, ...bucket mids, 0 at end edge]
      const pts: { angleFrac: number; intensity: number }[] = [
        { angleFrac: buckets[runStart]!.startAngleFrac, intensity: 0 },
      ]
      let intensitySum = 0
      for (let b = runStart; b <= runEnd; b++) {
        const bucket = buckets[b]!
        const val = bucket.topEntityIntensities[spec.rankIdx] ?? 0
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

      // 1. Filled smooth radial area ribbon
      ctx.beginPath()
      for (let s = 0; s < samples.length; s++) {
        const smp = samples[s]!
        const halfW = maxBandWidth * (0.14 + 0.36 * smp.intensity)
        const r = bandMid + halfW
        const x = cx + Math.cos(smp.theta) * r
        const y = cy + Math.sin(smp.theta) * r
        if (s === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      for (let s = samples.length - 1; s >= 0; s--) {
        const smp = samples[s]!
        const halfW = maxBandWidth * (0.14 + 0.36 * smp.intensity)
        const r = bandMid - halfW
        ctx.lineTo(cx + Math.cos(smp.theta) * r, cy + Math.sin(smp.theta) * r)
      }
      ctx.closePath()
      const fillBaseAlpha = 0.18 + 0.42 * Math.pow(avgIntensity, 1.05)
      ctx.fillStyle = hexToRgba(
        entity.colorHex,
        isFocused ? Math.min(0.76, fillBaseAlpha * 1.25) : fillBaseAlpha,
      )
      ctx.fill()

      // 2. Concentric etched micro-grooves modulated across the smoothed run
      const startRad = samples[0]!.theta
      const endRad = samples[samples.length - 1]!.theta
      for (let g = 0; g < spec.microGrooves; g++) {
        const gFrac = (g + 0.5) / spec.microGrooves
        const gRadius = rIn + gFrac * maxBandWidth
        // Center micro-grooves stay continuous; outer micro-grooves appear with intensity
        const distFromCenter = Math.abs(gFrac - 0.5) * 2
        if (avgIntensity < distFromCenter * 0.72) continue

        ctx.beginPath()
        ctx.arc(cx, cy, gRadius, startRad, endRad)
        ctx.strokeStyle = hexToRgba(
          entity.colorHex,
          Math.min(isFocused ? 0.96 : 0.88, (0.28 + avgIntensity * 0.56) * (isFocused ? 1.15 : 1)),
        )
        ctx.lineWidth = Math.max(0.6, (isFocused ? 0.92 : 0.76) * unit)
        ctx.stroke()
      }
    }
    ctx.restore()
  }
  ctx.restore()
}

function drawPeakBarcodeRing(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
  hairline: number,
  focusRank: number | null,
): void {
  ctx.save()
  const barcodeBaseR = R * DISC_RINGS.barcodeBase
  const barcodeMaxLen = R * DISC_RINGS.barcodeMaxLen

  ctx.beginPath()
  ctx.arc(cx, cy, barcodeBaseR, fracToRad(0), fracToRad(1))
  ctx.strokeStyle = hexToRgba(palette.inkMuted, focusRank !== null ? 0.18 : 0.32)
  ctx.lineWidth = hairline * 0.7
  ctx.stroke()

  const focusedEntity = focusRank !== null ? data.topEntities[focusRank] : null

  for (let i = 0; i < data.barcodePulses.length; i++) {
    const pulse = data.barcodePulses[i]!
    if (pulse.intensity <= 0.02) continue

    const angle = fracToRad(pulse.angleFrac)
    const len = barcodeMaxLen * (0.16 + 0.84 * pulse.intensity)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const matchesFocus = focusRank !== null && pulse.dominantTopIndex === focusRank
    const color =
      matchesFocus && focusedEntity
        ? focusedEntity.colorHex
        : pulse.dominantTopIndex === 0
          ? palette.ochre
          : palette.inkPrimary
    const alpha =
      focusRank !== null
        ? matchesFocus
          ? Math.min(0.95, 0.42 + 0.52 * pulse.intensity)
          : 0.1
        : 0.22 + 0.56 * pulse.intensity

    ctx.beginPath()
    ctx.moveTo(cx + cos * barcodeBaseR, cy + sin * barcodeBaseR)
    ctx.lineTo(cx + cos * (barcodeBaseR + len), cy + sin * (barcodeBaseR + len))
    ctx.strokeStyle = hexToRgba(color, alpha)
    ctx.lineWidth = Math.max(0.65, (matchesFocus ? 1.05 : 0.85) * unit)
    ctx.stroke()
  }
  ctx.restore()
}

function drawRulerAndCrown(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  hairline: number,
  focusRank: number | null,
): void {
  ctx.save()
  const rulerR = R * 0.768
  ctx.beginPath()
  ctx.arc(cx, cy, rulerR, fracToRad(0), fracToRad(1))
  ctx.strokeStyle = hexToRgba(palette.inkPrimary, focusRank !== null ? 0.28 : 0.52)
  ctx.lineWidth = hairline * 0.9
  ctx.stroke()

  const rulerTicks = 120
  for (let i = 0; i < rulerTicks; i++) {
    const a = fracToRad(i / rulerTicks)
    const major = i % 10 === 0
    const rInner = rulerR - R * (major ? 0.015 : 0.007)
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * rulerR, cy + Math.sin(a) * rulerR)
    ctx.lineTo(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner)
    ctx.strokeStyle = hexToRgba(
      palette.inkPrimary,
      (major ? 0.6 : 0.3) * (focusRank !== null ? 0.5 : 1),
    )
    ctx.lineWidth = hairline * (major ? 1.0 : 0.75)
    ctx.stroke()
  }

  const crownMidR = R * DISC_RINGS.crownMid
  const crownThickness = R * DISC_RINGS.crownThickness
  ctx.beginPath()
  ctx.arc(cx, cy, crownMidR, fracToRad(0), fracToRad(1))
  ctx.strokeStyle = hexToRgba(palette.borderHairline, 0.55)
  ctx.lineWidth = hairline * 0.7
  ctx.stroke()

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

    if (endRad <= startRad) continue

    const matchesFocus = focusRank !== null && bucket.dominantTopIndex === focusRank
    const alpha =
      focusRank !== null
        ? matchesFocus
          ? Math.min(0.96, 0.52 + 0.44 * bucket.totalIntensity)
          : 0.12
        : 0.34 + 0.52 * bucket.totalIntensity

    ctx.beginPath()
    ctx.arc(cx, cy, crownMidR, startRad, endRad)
    ctx.strokeStyle = hexToRgba(blockHex, alpha)
    ctx.lineWidth =
      crownThickness * (0.55 + 0.45 * bucket.totalIntensity) * (matchesFocus ? 1.12 : 1)
    ctx.stroke()
  }
  ctx.restore()
}

function drawDebutDiamonds(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
  hairline: number,
  focusRank: number | null,
): void {
  if (!data.topEntityDebuts || data.topEntityDebuts.length === 0) return
  ctx.save()
  const rulerR = R * 0.768
  const baseSize = Math.max(2.6, 3.3 * unit)

  for (const debut of data.topEntityDebuts) {
    const matchesFocus = focusRank !== null && debut.rankIdx === focusRank
    const isDimmed = focusRank !== null && !matchesFocus
    const size = matchesFocus ? baseSize * 1.45 : baseSize
    const theta = fracToRad(debut.angleFrac)
    const dx = cx + Math.cos(theta) * rulerR
    const dy = cy + Math.sin(theta) * rulerR

    ctx.save()
    if (isDimmed) ctx.globalAlpha = 0.18
    ctx.translate(dx, dy)
    ctx.rotate(theta + Math.PI / 4)
    ctx.beginPath()
    ctx.rect(-size / 2, -size / 2, size, size)
    ctx.fillStyle = debut.colorHex
    ctx.fill()
    ctx.strokeStyle = palette.paper
    ctx.lineWidth = hairline * 0.9
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

function drawEraTransitionHatches(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
  hairline: number,
  focusRank: number | null,
): void {
  if (!data.eraTransitionFracs || data.eraTransitionFracs.length === 0) return
  ctx.save()
  if (focusRank !== null) {
    ctx.globalAlpha = 0.25
  }

  const rInner = R * (DISC_RINGS.barcodeBase - 0.004)
  const rOuter = R * 0.774
  const radialSpan = rOuter - rInner
  const numHatches = 11
  const halfAngle = 0.0085 // ~0.49 deg half-width

  for (const frac of data.eraTransitionFracs) {
    const theta = fracToRad(frac)
    for (let h = 0; h < numHatches; h++) {
      // Unclipped diagonal hatch strokes computed directly across the radial wedge
      const t = h / (numHatches - 1)
      const rA = rInner + t * radialSpan * 0.84
      const rB = Math.min(rOuter, rA + radialSpan * 0.16)
      const aA = theta - halfAngle
      const aB = theta + halfAngle

      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(aA) * rA, cy + Math.sin(aA) * rA)
      ctx.lineTo(cx + Math.cos(aB) * rB, cy + Math.sin(aB) * rB)
      ctx.strokeStyle = hexToRgba(palette.inkPrimary, 0.54)
      ctx.lineWidth = Math.max(0.65, hairline * 0.82)
      ctx.stroke()
    }
  }
  ctx.restore()
}

function drawContributionDotMatrix(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
  theme: PosterTheme,
  focusRank: number | null,
): void {
  ctx.save()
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
      ctx.beginPath()
      ctx.arc(px, py, emptyPinRadius, 0, Math.PI * 2)
      ctx.fillStyle = hexToRgba(
        palette.inkMuted,
        focusRank !== null ? 0.07 : cell.inRange ? 0.2 : 0.1,
      )
      ctx.fill()
      continue
    }

    const matchesFocus = focusRank !== null && cell.dominantTopRankIndex === focusRank
    const isDimmed = focusRank !== null && !matchesFocus
    const rDot =
      (minActiveRadius + (maxDotRadius - minActiveRadius) * cell.intensity) *
      (matchesFocus ? 1.12 : 1)
    const alpha = isDimmed
      ? 0.14
      : matchesFocus
        ? Math.min(0.98, 0.62 + 0.36 * cell.intensity)
        : 0.38 + 0.52 * cell.intensity
    // Deepen pigment luminance on p80+ cells so high-volume days stay crisp without oversized blobs
    const inkHex =
      cell.intensity > 0.78
        ? adjustHexLuminance(cell.colorHex, theme === 'dark' ? 1.16 : 0.78)
        : cell.colorHex

    if (cell.isPeakDay && !isDimmed) {
      for (const [mult, haloAlpha] of [
        [1.48, 0.42],
        [1.92, 0.18],
      ] as const) {
        ctx.beginPath()
        ctx.arc(px, py, rDot * mult, 0, Math.PI * 2)
        ctx.strokeStyle = hexToRgba(inkHex, haloAlpha)
        ctx.lineWidth = Math.max(0.6, 0.75 * unit)
        ctx.stroke()
      }
    }

    ctx.beginPath()
    ctx.arc(px, py, rDot, 0, Math.PI * 2)
    ctx.fillStyle = hexToRgba(inkHex, alpha)
    ctx.fill()
  }
  ctx.restore()
}

function drawPerimeterCalendar(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, R, fracToRad(0), fracToRad(1))
  ctx.strokeStyle = hexToRgba(palette.inkPrimary, POSTER_LAYOUT.perimeterStrokeOpacity)
  ctx.lineWidth = Math.max(1, POSTER_LAYOUT.perimeterStrokeWidth * unit)
  ctx.stroke()

  const { ticks, labels } = computePerimeterElements(data, cx, cy, R, unit)

  for (const tick of ticks) {
    ctx.beginPath()
    ctx.moveTo(tick.x1, tick.y1)
    ctx.lineTo(tick.x2, tick.y2)
    ctx.strokeStyle = hexToRgba(palette.inkPrimary, tick.strokeOpacity)
    ctx.lineWidth = tick.strokeWidth
    ctx.stroke()
  }

  // Subtle radial scale micro-labels inside the 12 o'clock seam
  const seamLabels = computeSeamMicroLabels(cx, cy, R)
  const seamFontPx = Math.max(8, Math.round(9.5 * unit))
  ctx.font = `400 ${seamFontPx}px "Source Serif 4", Georgia, serif`
  ctx.fillStyle = hexToRgba(palette.inkMuted, 0.75)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const sl of seamLabels) {
    ctx.fillText(sl.text, sl.x, sl.y)
  }

  const monthFontPx = Math.round(POSTER_LAYOUT.monthLabelFontPx * unit)
  const yearFontPx = Math.round(POSTER_LAYOUT.yearLabelFontPx * unit)

  for (const lbl of labels) {
    const fontPx = lbl.isYear ? yearFontPx : monthFontPx
    ctx.save()
    ctx.translate(lbl.x, lbl.y)
    ctx.rotate(lbl.rotateRad)
    ctx.font = `${lbl.isYear ? 500 : 400} ${fontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillStyle = lbl.isYear
      ? palette.inkPrimary
      : hexToRgba(palette.inkPrimary, 0.88)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawTrackedText(ctx, lbl.text, 0, 0, fontPx * 0.06)
    ctx.restore()
  }

  ctx.restore()
}

function drawPosterHeaderAndFooter(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  layout: PosterComputedLayout,
): void {
  const { width, header, footer, colophon, annotated } = layout
  const maxTextSpan = width * 0.84

  ctx.fillStyle = palette.inkPrimary
  ctx.font = `500 ${header.fontPx}px "Cormorant Garamond", Georgia, serif`
  ctx.textBaseline = 'alphabetic'
  drawTrackedText(
    ctx,
    data.headerTitle.toUpperCase(),
    header.x,
    header.y,
    header.fontPx * header.trackingEm,
    maxTextSpan,
  )

  ctx.fillStyle = palette.inkPrimary
  ctx.font = `400 ${footer.fontPx}px "Source Serif 4", Georgia, serif`
  drawTrackedText(
    ctx,
    data.footerSubtitle.toUpperCase(),
    footer.x,
    footer.y,
    footer.fontPx * footer.trackingEm,
    maxTextSpan,
  )

  if (annotated.visible) {
    drawAnnotatedPrintExtras(ctx, palette, data, layout)
  } else if (colophon.visible && data.topEntities.length > 0) {
    drawArchivalLegend(ctx, palette, data, layout)
  }
}

function drawAnnotatedPrintExtras(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  layout: PosterComputedLayout,
): void {
  const { cx, cy, discRadius: R, width, unit, annotated, colophon } = layout
  ctx.save()

  // 1. 4-corner minimal hairline callout hints
  const callouts = computeAnnotatedCallouts(cx, cy, R, width)
  for (const c of callouts) {
    ctx.beginPath()
    ctx.moveTo(c.anchorX, c.anchorY)
    ctx.lineTo(c.elbowX, c.elbowY)
    ctx.lineTo(c.textX, c.elbowY)
    ctx.strokeStyle = hexToRgba(palette.inkMuted, 0.45)
    ctx.lineWidth = Math.max(0.75, 0.85 * unit)
    ctx.stroke()

    ctx.textAlign = c.align
    ctx.textBaseline = 'alphabetic'
    ctx.font = `500 ${annotated.calloutTitleFontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillStyle = palette.inkPrimary
    ctx.fillText(c.title, c.textX, c.textY - 6 * unit)

    ctx.font = `400 ${annotated.calloutLineFontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillStyle = palette.inkMuted
    ctx.fillText(c.lines[0], c.textX, c.textY + 13 * unit)
    ctx.fillText(c.lines[1], c.textX, c.textY + 28 * unit)
  }

  // 2. Hatched horizontal divider above lower editorial block
  ctx.strokeStyle = hexToRgba(palette.inkMuted, 0.38)
  ctx.lineWidth = Math.max(0.75, 0.85 * unit)
  for (let hx = annotated.dividerXStart; hx <= annotated.dividerXEnd; hx += annotated.dividerHatchStep) {
    ctx.beginPath()
    ctx.moveTo(hx, annotated.dividerY + annotated.dividerHatchHalfH)
    ctx.lineTo(hx + annotated.dividerHatchDx, annotated.dividerY - annotated.dividerHatchHalfH)
    ctx.stroke()
  }

  // 3. Left column: 4 hatched fingerprint gauges
  const gauges = buildAnnotatedGaugeRows(data.fingerprintMetrics)
  ctx.textBaseline = 'middle'
  gauges.forEach((g, idx) => {
    const gy = annotated.gaugeStartY + idx * annotated.gaugeRowH
    ctx.textAlign = 'left'
    ctx.font = `400 ${annotated.gaugeLabelFontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillStyle = palette.inkPrimary
    ctx.fillText(g.label, annotated.gaugeLeftX, gy)

    for (let h = 0; h < g.totalHatches; h++) {
      const hx = annotated.gaugeBarX + h * annotated.gaugeStepX
      const active = h < g.activeHatches
      ctx.beginPath()
      ctx.moveTo(hx, gy + 5 * unit)
      ctx.lineTo(hx + 3.8 * unit, gy - 5 * unit)
      ctx.strokeStyle = active
        ? hexToRgba(palette.terracotta, 0.45 + 0.5 * (h / g.totalHatches))
        : hexToRgba(palette.borderHairline, 0.6)
      ctx.lineWidth = Math.max(1, 1.35 * unit)
      ctx.stroke()
    }

    ctx.font = `400 ${annotated.gaugePctFontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillStyle = palette.inkMuted
    ctx.fillText(g.pctLabel, annotated.gaugeBarX + g.totalHatches * annotated.gaugeStepX + 8 * unit, gy)
  })

  // 4. Right column: 1px weekly/bucket volume sparkline with peak callout
  const sparkW = annotated.sparkRight - annotated.sparkLeft
  const sparkH = annotated.sparkBottom - annotated.sparkTop

  ctx.beginPath()
  ctx.moveTo(annotated.sparkLeft, annotated.sparkBottom)
  ctx.lineTo(annotated.sparkRight, annotated.sparkBottom)
  ctx.strokeStyle = hexToRgba(palette.borderHairline, 0.85)
  ctx.lineWidth = Math.max(0.75, 0.9 * unit)
  ctx.stroke()

  const pts = data.fingerprintMetrics.volumeSparkline
  if (pts.length >= 2) {
    ctx.beginPath()
    for (let i = 0; i < pts.length; i++) {
      const px = annotated.sparkLeft + (i / (pts.length - 1)) * sparkW
      const py = annotated.sparkBottom - pts[i]! * sparkH
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.strokeStyle = palette.terracotta
    ctx.lineWidth = Math.max(1, 1.3 * unit)
    ctx.stroke()
  }

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 ${annotated.sparkLabelFontPx}px "Source Serif 4", Georgia, serif`
  ctx.fillStyle = palette.inkMuted
  ctx.fillText(
    `PEAK VOLUME · ${data.fingerprintMetrics.peakBucketLabel} (${data.fingerprintMetrics.peakBucketMinutes.toLocaleString('en-US')}m)`,
    annotated.sparkLeft,
    annotated.sparkTop - 8 * unit,
  )

  // 5. Compact bottom colophon
  if (colophon.visible && data.topEntities.length > 0) {
    drawArchivalLegend(ctx, palette, data, layout)
  }

  ctx.restore()
}

function drawArchivalLegend(
  ctx: CanvasRenderingContext2D,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  layout: PosterComputedLayout,
): void {
  const { cx, width: posterWidth, unit, colophon } = layout
  ctx.save()

  ctx.beginPath()
  ctx.moveTo(colophon.ruleX1, colophon.ruleY)
  ctx.lineTo(colophon.ruleX2, colophon.ruleY)
  ctx.strokeStyle = hexToRgba(palette.borderHairline, 0.95)
  ctx.lineWidth = Math.max(1, 0.9 * unit)
  ctx.stroke()

  ctx.font = `400 ${colophon.fontPx}px "Source Serif 4", Georgia, serif`
  ctx.textBaseline = 'middle'

  const rows = formatColophonRows(data.topEntities)
  const dotR = colophon.dotRadius
  const itemGap = colophon.itemGap
  const swatchGap = colophon.swatchGap
  const rowGap = colophon.rowGap
  const maxContentW = posterWidth * 0.84

  rows.forEach((row, rIdx) => {
    const y = colophon.topY + 8 * unit + rIdx * rowGap
    const itemWidths = row.map(
      (f) => dotR * 2 + swatchGap + ctx.measureText(f.text).width,
    )
    const totalRowW =
      itemWidths.reduce((a, b) => a + b, 0) + itemGap * (row.length - 1)
    const scale = totalRowW > maxContentW ? maxContentW / totalRowW : 1

    ctx.save()
    if (scale < 1) {
      ctx.translate(cx, y)
      ctx.scale(scale, scale)
      ctx.translate(-cx, -y)
    }

    let cursorX = cx - totalRowW / 2
    ctx.textAlign = 'left'
    for (let i = 0; i < row.length; i++) {
      const entry = row[i]!
      ctx.beginPath()
      ctx.arc(cursorX + dotR, y, dotR, 0, Math.PI * 2)
      ctx.fillStyle = hexToRgba(entry.colorHex, 0.88)
      ctx.fill()

      ctx.fillStyle = palette.inkMuted
      ctx.fillText(entry.text, cursorX + dotR * 2 + swatchGap, y + 0.5 * unit)

      cursorX += itemWidths[i]! + itemGap
    }
    ctx.restore()
  })

  ctx.restore()
}

/**
 * Render an offscreen high-resolution print-ready PNG Blob matching the selected format and trigger download.
 */
export async function exportHighResPosterPng(
  data: AggregatedPosterData,
  legend: boolean | LegendMode,
  format: PosterFormat = 'poster-3-4',
): Promise<void> {
  if (typeof document === 'undefined') return

  if (document.fonts?.ready) {
    await document.fonts.ready
  }

  const spec = POSTER_FORMATS[format]
  const canvas = document.createElement('canvas')
  canvas.width = spec.exportWidth
  canvas.height = spec.exportHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not initialize high-resolution export canvas.')

  const legendMode: LegendMode =
    typeof legend === 'boolean' ? (legend ? 'colophon' : 'minimal') : legend

  renderVinylArtwork(ctx, data, {
    width: spec.exportWidth,
    mode: 'poster',
    format,
    theme: data.theme,
    legendMode,
    paperGrain: true,
  })

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  )
  if (!blob) throw new Error('Failed to encode high-resolution PNG.')

  const filename = buildPosterExportFilename(data, format, 'png')

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
