import type { AggregatedPosterData } from './aggregate'
import { triggerBlobDownload } from './download'
import { loadPosterFontAssets } from './fonts'
import {
  DISC_RINGS,
  POSTER_FORMATS,
  POSTER_LAYOUT,
  TOP_GROOVE_BANDS,
  buildAnnotatedGaugeRows,
  buildPosterExportFilename,
  computeAnnotatedCallouts,
  computeCircadianClock,
  computeColophonLayout,
  computeDotMatrixMetrics,
  computeEraTransitionHatchLines,
  computeGrooveRuns,
  computeLinerNotesLayout,
  computePerimeterElements,
  computePosterGeometry,
  computePosterLayout,
  computePressingLabel,
  computeSeamMicroLabels,
  deterministicHash,
  fracToRad,
  type CenterLabelStyle,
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
import type {
  ExportPngWorkerRequest,
  ExportPngWorkerResponse,
  WorkerFontPayload,
} from '../../workers/exportPosterPng.worker'

export { computePosterGeometry, type PosterDiscGeometry }

export type PosterCanvasContext =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D

export interface RenderPosterOptions {
  width: number
  mode: 'poster' | 'disc-only'
  format?: PosterFormat
  theme?: PosterTheme
  showLegend?: boolean
  legendMode?: LegendMode
  centerStyle?: CenterLabelStyle
  paperGrain?: boolean
  /** Set to false on screen so the SVG overlay draws crisp text and perimeter ticks. */
  includeTypographyAndTicks?: boolean
  /** Highlight one Top-5 rank (0 to 4) on screen. Do not set this value during export. */
  highlightedRankIdx?: number | null
  /** Optional progress callback for high-resolution exports. */
  onProgress?: (percent: number, message: string) => void
}

export interface ExportPngProgress {
  percent: number
  message: string
}

export interface ExportHighResPngOptions {
  onProgress?: (progress: ExportPngProgress) => void
  signal?: AbortSignal
  timeoutMs?: number
}

export const DEFAULT_PNG_EXPORT_TIMEOUT_MS = 25_000

export const PRINT_EXPORT_WIDTH = 3600
export const PRINT_EXPORT_HEIGHT = 4800

const cachedGrainTiles: Record<PosterTheme, HTMLCanvasElement | OffscreenCanvas | null> = {
  light: null,
  dark: null,
}

function createScratchTileCanvas(
  width: number,
  height: number,
): HTMLCanvasElement | OffscreenCanvas | null {
  if (typeof document !== 'undefined') {
    const tile = document.createElement('canvas')
    tile.width = width
    tile.height = height
    return tile
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height)
  }
  return null
}

function getPaperGrainPattern(
  ctx: PosterCanvasContext,
  theme: PosterTheme,
): CanvasPattern | null {
  if (!cachedGrainTiles[theme]) {
    const tile = createScratchTileCanvas(240, 240)
    if (!tile) return null
    const tctx = tile.getContext('2d') as PosterCanvasContext | null
    if (tctx) {
      const img = tctx.createImageData(tile.width, tile.height)
      const rng = deterministicHash(theme === 'dark' ? 739182 : 918273)
      for (let i = 0; i < img.data.length; i += 4) {
        const isPrimarySpeck = rng() > 0.52
        if (theme === 'dark') {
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
  ctx: PosterCanvasContext,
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

export function renderVinylArtwork(
  ctx: PosterCanvasContext,
  data: AggregatedPosterData,
  options: RenderPosterOptions,
): void {
  const theme: PosterTheme = options.theme ?? data.theme ?? 'light'
  const palette = getPosterPalette(theme)
  const format: PosterFormat = options.format ?? 'poster-3-4'
  const legendMode: LegendMode =
    options.legendMode ?? (options.showLegend ? 'colophon' : 'minimal')
  const centerStyle: CenterLabelStyle = options.centerStyle ?? 'clock'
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
    options.onProgress?.(38, 'Texturing archival paper…')
    drawPaperBackground(
      ctx,
      palette,
      theme,
      layout,
      options.paperGrain !== false,
      includeText,
    )
  }

  options.onProgress?.(48, 'Etching vinyl grooves…')
  drawSpindleCore(ctx, palette, data, cx, cy, discRadius, unit, hairline, centerStyle, includeText)
  drawStippledDiscoveryBand(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawTopEntityGrooves(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawPeakBarcodeRing(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawRulerAndCrown(ctx, palette, data, cx, cy, discRadius, hairline, focusRank)
  drawDebutDiamonds(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)
  drawEraTransitionHatches(ctx, palette, data, cx, cy, discRadius, unit, hairline, focusRank)

  options.onProgress?.(68, 'Plotting daily listening matrix…')
  drawContributionDotMatrix(ctx, palette, data, cx, cy, discRadius, unit, theme, focusRank)

  if (includeText) {
    options.onProgress?.(78, 'Setting typography & calendar…')
    drawPerimeterCalendar(ctx, palette, data, cx, cy, discRadius, unit)
  }

  if (options.mode === 'poster' && includeText) {
    drawPosterHeaderAndFooter(ctx, palette, data, layout)
  }

  ctx.restore()
}

function drawPaperBackground(
  ctx: PosterCanvasContext,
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
  ctx: PosterCanvasContext,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  cx: number,
  cy: number,
  R: number,
  unit: number,
  hairline: number,
  centerStyle: CenterLabelStyle,
  includeDetails: boolean,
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
    ctx.strokeStyle = hexToRgba(palette.inkMuted, rFrac < 0.12 ? 0.35 : 0.22)
    ctx.lineWidth = hairline * 0.85
    ctx.stroke()
  }

  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * R * 0.218, cy + Math.sin(a) * R * 0.218)
    ctx.lineTo(cx + Math.cos(a) * R * 0.244, cy + Math.sin(a) * R * 0.244)
    ctx.strokeStyle = hexToRgba(palette.inkMuted, 0.22)
    ctx.lineWidth = hairline * 0.8
    ctx.stroke()
  }

  if (includeDetails) {
    if (centerStyle === 'clock') {
      const clock = computeCircadianClock(data, cx, cy, R, unit)
      for (const needle of clock.needles) {
        const strokeHex = needle.isPeak
          ? palette.ochre
          : needle.isNocturnal && needle.intensity > 0.35
            ? palette.terracotta
            : palette.inkPrimary
        const alpha = needle.intensity > 0 ? 0.28 + 0.62 * needle.intensity : 0.18
        ctx.beginPath()
        ctx.moveTo(needle.x1, needle.y1)
        ctx.lineTo(needle.x2, needle.y2)
        ctx.strokeStyle = hexToRgba(strokeHex, alpha)
        ctx.lineWidth = Math.max(0.8, (needle.isPeak ? 1.85 : 1.15) * unit)
        ctx.lineCap = 'round'
        ctx.stroke()

        if (needle.isPeak) {
          ctx.beginPath()
          ctx.arc(needle.tipX, needle.tipY, Math.max(1.5, 2.0 * unit), 0, Math.PI * 2)
          ctx.fillStyle = palette.ochre
          ctx.fill()
        }
      }

      ctx.font = `400 ${clock.cardinalFontPx}px "Source Serif 4", Georgia, serif`
      ctx.fillStyle = hexToRgba(palette.inkMuted, 0.82)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const card of clock.cardinals) {
        ctx.fillText(card.text, card.x, card.y)
      }
    } else {
      const label = computePressingLabel(data, cx, cy, R, unit)
      ctx.font = `400 ${label.arcFontPx}px "Source Serif 4", Georgia, serif`
      ctx.fillStyle = hexToRgba(palette.inkMuted, 0.85)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const glyph of [...label.topGlyphs, ...label.bottomGlyphs]) {
        ctx.save()
        ctx.translate(glyph.x, glyph.y)
        ctx.rotate(glyph.rotateRad)
        ctx.fillText(glyph.char, 0, 0)
        ctx.restore()
      }

      for (const stamp of [label.leftStamp, label.rightStamp]) {
        ctx.font = `500 ${label.stampValueFontPx}px "Source Serif 4", Georgia, serif`
        ctx.fillStyle = hexToRgba(palette.inkPrimary, 0.9)
        ctx.fillText(stamp.value, stamp.x, stamp.y - 5 * unit)

        ctx.font = `400 ${label.stampCaptionFontPx}px "Source Serif 4", Georgia, serif`
        ctx.fillStyle = hexToRgba(palette.inkMuted, 0.78)
        ctx.fillText(stamp.caption, stamp.x, stamp.y + 7.5 * unit)
      }
    }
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
  ctx: PosterCanvasContext,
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
  ctx: PosterCanvasContext,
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

    for (const { avgIntensity, samples } of computeGrooveRuns(buckets, spec.rankIdx)) {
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

      const startRad = samples[0]!.theta
      const endRad = samples[samples.length - 1]!.theta
      for (let g = 0; g < spec.microGrooves; g++) {
        const gFrac = (g + 0.5) / spec.microGrooves
        const gRadius = rIn + gFrac * maxBandWidth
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
  ctx: PosterCanvasContext,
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
  ctx: PosterCanvasContext,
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
  ctx: PosterCanvasContext,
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
  ctx: PosterCanvasContext,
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

  const segments = computeEraTransitionHatchLines(data.eraTransitionFracs, cx, cy, R)
  ctx.strokeStyle = hexToRgba(palette.inkPrimary, 0.54)
  ctx.lineWidth = Math.max(0.65, hairline * 0.82)
  for (const seg of segments) {
    ctx.beginPath()
    ctx.moveTo(seg.x1, seg.y1)
    ctx.lineTo(seg.x2, seg.y2)
    ctx.stroke()
  }
  ctx.restore()
}

function drawContributionDotMatrix(
  ctx: PosterCanvasContext,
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
    // Change brightness on high-volume dots to keep adjacent dots distinct.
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
  ctx: PosterCanvasContext,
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

  const seamLabels = computeSeamMicroLabels(cx, cy, R)
  const seamFontPx = Math.max(8, Math.round(9.5 * unit))
  ctx.font = `400 ${seamFontPx}px "Source Serif 4", Georgia, serif`
  ctx.fillStyle = hexToRgba(palette.inkMuted, 0.78)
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
  ctx: PosterCanvasContext,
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
  } else if (layout.liner.visible && data.topTracks && data.topTracks.length > 0) {
    drawLinerNotesTracklist(ctx, palette, data, layout)
  } else if (colophon.visible && data.topEntities.length > 0) {
    drawArchivalLegend(ctx, palette, data, layout)
  }
}

function drawLinerNotesTracklist(
  ctx: PosterCanvasContext,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  layout: PosterComputedLayout,
): void {
  const { cx, unit, liner } = layout
  const entries = computeLinerNotesLayout(data.topTracks, layout)
  if (entries.length === 0) return

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(liner.dividerXStart, liner.dividerY)
  ctx.lineTo(liner.dividerXEnd, liner.dividerY)
  ctx.strokeStyle = hexToRgba(palette.borderHairline, 0.95)
  ctx.lineWidth = Math.max(1, 0.9 * unit)
  ctx.stroke()

  ctx.fillStyle = palette.inkMuted
  ctx.font = `400 ${liner.headingFontPx}px "Source Serif 4", Georgia, serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  drawTrackedText(ctx, 'MOST PLAYED SONGS', cx, liner.headingY, liner.headingFontPx * 0.14)

  ctx.textBaseline = 'middle'
  for (const entry of entries) {
    ctx.textAlign = 'left'
    ctx.fillStyle = hexToRgba(palette.inkMuted, 0.85)
    ctx.font = `400 ${liner.indexFontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillText(entry.indexText, entry.x, entry.y)

    ctx.fillStyle = palette.inkPrimary
    ctx.font = `400 ${liner.titleFontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillText(entry.titleText, entry.titleX, entry.y)

    ctx.textAlign = 'right'
    ctx.fillStyle = palette.inkMuted
    ctx.font = `400 ${liner.metaFontPx}px "Source Serif 4", Georgia, serif`
    ctx.fillText(entry.metaText, entry.metaX, entry.y)
  }
  ctx.restore()
}

function drawAnnotatedPrintExtras(
  ctx: PosterCanvasContext,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  layout: PosterComputedLayout,
): void {
  const { cx, cy, discRadius: R, width, unit, annotated, colophon } = layout
  ctx.save()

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

  ctx.strokeStyle = hexToRgba(palette.inkMuted, 0.38)
  ctx.lineWidth = Math.max(0.75, 0.85 * unit)
  for (let hx = annotated.dividerXStart; hx <= annotated.dividerXEnd; hx += annotated.dividerHatchStep) {
    ctx.beginPath()
    ctx.moveTo(hx, annotated.dividerY + annotated.dividerHatchHalfH)
    ctx.lineTo(hx + annotated.dividerHatchDx, annotated.dividerY - annotated.dividerHatchHalfH)
    ctx.stroke()
  }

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

  if (colophon.visible && data.topEntities.length > 0) {
    drawArchivalLegend(ctx, palette, data, layout)
  }

  ctx.restore()
}

function drawArchivalLegend(
  ctx: PosterCanvasContext,
  palette: PosterColorPalette,
  data: AggregatedPosterData,
  layout: PosterComputedLayout,
): void {
  const { cx, unit, colophon } = layout
  ctx.save()

  ctx.beginPath()
  ctx.moveTo(colophon.ruleX1, colophon.ruleY)
  ctx.lineTo(colophon.ruleX2, colophon.ruleY)
  ctx.strokeStyle = hexToRgba(palette.borderHairline, 0.95)
  ctx.lineWidth = Math.max(1, 0.9 * unit)
  ctx.stroke()

  ctx.font = `400 ${colophon.fontPx}px "Source Serif 4", Georgia, serif`
  ctx.textBaseline = 'middle'

  const rows = computeColophonLayout(data.topEntities, layout, (text) => ctx.measureText(text).width)

  for (const row of rows) {
    ctx.save()
    if (row.scale < 0.999) {
      ctx.translate(cx, row.y)
      ctx.scale(row.scale, row.scale)
      ctx.translate(-cx, -row.y)
    }

    ctx.textAlign = 'left'
    for (const entry of row.items) {
      ctx.beginPath()
      ctx.arc(entry.dotX, entry.dotY, entry.dotR, 0, Math.PI * 2)
      ctx.fillStyle = hexToRgba(entry.colorHex, 0.88)
      ctx.fill()

      ctx.fillStyle = palette.inkMuted
      ctx.fillText(entry.text, entry.textX, entry.textY)
    }
    ctx.restore()
  }

  ctx.restore()
}

function cloneForWorker<T>(value: T): T {
  // Strip Vue reactive proxies before postMessage so structuredClone never throws DataCloneError.
  return JSON.parse(JSON.stringify(value)) as T
}

function waitWithSoftTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise<T | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms)
    promise.then(
      (val) => {
        clearTimeout(timer)
        resolve(val)
      },
      () => {
        clearTimeout(timer)
        resolve(undefined)
      },
    )
  })
}

function createExportAbortError(): Error {
  const err = new Error('PNG export cancelled.')
  err.name = 'AbortError'
  return err
}

function createExportTimeoutError(format: PosterFormat): Error {
  const spec = POSTER_FORMATS[format]
  const err = new Error(
    `PNG export timed out for ${spec.shortLabel} (${spec.exportWidth}×${spec.exportHeight} px). Try again, or download the SVG instead.`,
  )
  err.name = 'TimeoutError'
  return err
}

function renderPosterPngInWorker(
  data: AggregatedPosterData,
  legendMode: LegendMode,
  format: PosterFormat,
  centerStyle: CenterLabelStyle,
  fonts: WorkerFontPayload[],
  options: ExportHighResPngOptions,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(createExportAbortError())
      return
    }

    let worker: Worker
    try {
      worker = new Worker(
        new URL('../../workers/exportPosterPng.worker.ts', import.meta.url),
        { type: 'module' },
      )
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Could not start PNG export worker.'))
      return
    }

    const timeoutMs = options.timeoutMs ?? DEFAULT_PNG_EXPORT_TIMEOUT_MS
    let settled = false
    let timeoutId: ReturnType<typeof setTimeout> | null = null

    const cleanup = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
        timeoutId = null
      }
      if (options.signal) {
        options.signal.removeEventListener('abort', onAbort)
      }
      worker.onmessage = null
      worker.onmessageerror = null
      worker.onerror = null
      worker.terminate()
    }

    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      cleanup()
      fn()
    }

    const resetTimeout = () => {
      if (timeoutId !== null) clearTimeout(timeoutId)
      timeoutId = setTimeout(() => {
        finish(() => reject(createExportTimeoutError(format)))
      }, timeoutMs)
    }

    const onAbort = () => {
      finish(() => reject(createExportAbortError()))
    }

    options.signal?.addEventListener('abort', onAbort, { once: true })
    resetTimeout()

    worker.onmessage = (event: MessageEvent<ExportPngWorkerResponse>) => {
      const res = event.data
      if (res?.type === 'progress') {
        resetTimeout()
        options.onProgress?.({ percent: res.percent, message: res.message })
        return
      }
      if (res?.type === 'success') {
        finish(() => resolve(res.blob))
      } else {
        finish(() => reject(new Error(res?.message || 'Offscreen PNG render failed.')))
      }
    }

    worker.onmessageerror = () => {
      finish(() => reject(new Error('Could not transfer poster data to PNG export worker.')))
    }

    worker.onerror = (event) => {
      finish(() => reject(new Error(event.message || 'PNG export worker encountered an error.')))
    }

    try {
      const req: ExportPngWorkerRequest = {
        type: 'export-png',
        data: cloneForWorker(data),
        legendMode,
        format,
        centerStyle,
        fonts,
      }
      const transferables = fonts.map((f) => f.buffer)
      worker.postMessage(req, transferables)
    } catch (err) {
      finish(() =>
        reject(err instanceof Error ? err : new Error('Could not send poster data to PNG worker.')),
      )
    }
  })
}

async function renderPosterPngOnMainThread(
  data: AggregatedPosterData,
  legendMode: LegendMode,
  format: PosterFormat,
  centerStyle: CenterLabelStyle,
  options: ExportHighResPngOptions,
): Promise<Blob> {
  if (options.signal?.aborted) throw createExportAbortError()

  const spec = POSTER_FORMATS[format]
  options.onProgress?.({
    percent: 30,
    message: `Preparing ${spec.exportWidth}×${spec.exportHeight} canvas…`,
  })

  // Wait for one animation frame so the screen updates before Canvas work starts.
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve())
    })
  }
  if (options.signal?.aborted) throw createExportAbortError()

  const canvas = document.createElement('canvas')
  canvas.width = spec.exportWidth
  canvas.height = spec.exportHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not initialize high-resolution export canvas.')

  renderVinylArtwork(ctx, data, {
    width: spec.exportWidth,
    mode: 'poster',
    format,
    theme: data.theme,
    legendMode,
    centerStyle,
    paperGrain: true,
    onProgress: (percent, message) => options.onProgress?.({ percent, message }),
  })

  if (options.signal?.aborted) throw createExportAbortError()

  options.onProgress?.({ percent: 88, message: 'Encoding high-resolution PNG…' })
  const timeoutMs = options.timeoutMs ?? DEFAULT_PNG_EXPORT_TIMEOUT_MS
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const timer = setTimeout(() => reject(createExportTimeoutError(format)), timeoutMs)
    const onAbort = () => {
      clearTimeout(timer)
      reject(createExportAbortError())
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })
    try {
      canvas.toBlob((b) => {
        clearTimeout(timer)
        options.signal?.removeEventListener('abort', onAbort)
        resolve(b)
      }, 'image/png')
    } catch (err) {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      reject(err)
    }
  })

  if (!blob || blob.size === 0) {
    throw new Error('Failed to encode high-resolution PNG. Try downloading the SVG instead.')
  }
  return blob
}

export async function exportHighResPosterPng(
  data: AggregatedPosterData,
  legend: boolean | LegendMode,
  format: PosterFormat = 'poster-3-4',
  centerStyle: CenterLabelStyle = 'clock',
  options: ExportHighResPngOptions = {},
): Promise<void> {
  if (typeof document === 'undefined') return
  if (options.signal?.aborted) throw createExportAbortError()

  options.onProgress?.({ percent: 6, message: 'Checking embedded fonts…' })
  if (document.fonts?.ready) {
    await waitWithSoftTimeout(document.fonts.ready, 2500)
  }
  if (options.signal?.aborted) throw createExportAbortError()

  const legendMode: LegendMode =
    typeof legend === 'boolean' ? (legend ? 'colophon' : 'minimal') : legend

  let blob: Blob
  const canUseOffscreenWorker =
    typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

  if (canUseOffscreenWorker) {
    try {
      options.onProgress?.({ percent: 12, message: 'Preparing font assets…' })
      const assets = (await waitWithSoftTimeout(loadPosterFontAssets(), 4000)) ?? []
      if (options.signal?.aborted) throw createExportAbortError()

      // Copy each ArrayBuffer so cached font data stays valid after Worker transfer.
      const fonts: WorkerFontPayload[] = assets.map((a) => ({
        family: a.family,
        weight: a.weight,
        style: a.style,
        unicodeRange: a.unicodeRange,
        buffer: a.buffer.slice(0),
      }))
      blob = await renderPosterPngInWorker(
        data,
        legendMode,
        format,
        centerStyle,
        fonts,
        options,
      )
    } catch (err) {
      if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
        throw err
      }
      options.onProgress?.({ percent: 24, message: 'Switching to compatibility renderer…' })
      blob = await renderPosterPngOnMainThread(data, legendMode, format, centerStyle, options)
    }
  } else {
    blob = await renderPosterPngOnMainThread(data, legendMode, format, centerStyle, options)
  }

  if (options.signal?.aborted) throw createExportAbortError()
  options.onProgress?.({ percent: 100, message: 'Starting download…' })
  const filename = buildPosterExportFilename(data, format, 'png')
  triggerBlobDownload(blob, filename)
}
