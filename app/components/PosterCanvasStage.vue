<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import type { AggregatedPosterData } from '~/utils/poster/aggregate'
import {
  hitTestPosterPoint,
  type PosterHoverInspection,
} from '~/utils/poster/hitTest'
import {
  DISC_RINGS,
  POSTER_FORMATS,
  POSTER_LAYOUT,
  TOP_GROOVE_BANDS,
  buildAnnotatedGaugeRows,
  buildOpenDiscArcPath,
  computeAnnotatedCallouts,
  computeCircadianClock,
  computeColophonLayout,
  computeLinerNotesLayout,
  computePerimeterElements,
  computePosterLayout,
  computePressingLabel,
  computeSeamMicroLabels,
  computeTrackedTextScale,
  fracToRad,
  type CenterLabelStyle,
  type LegendMode,
  type PosterFormat,
} from '~/utils/poster/layout'
import { getPosterPalette } from '~/utils/poster/palette'
import { renderVinylArtwork } from '~/utils/poster/renderVinylPoster'

const props = withDefaults(
  defineProps<{
    data: AggregatedPosterData
    legendMode: LegendMode
    centerStyle?: CenterLabelStyle
    format?: PosterFormat
    highlightedRankIdx?: number | null
  }>(),
  {
    centerStyle: 'clock',
    format: 'poster-3-4',
    highlightedRankIdx: null,
  },
)

const stageWrapRef = ref<HTMLElement | null>(null)
const containerRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const hoverInspection = ref<PosterHoverInspection | null>(null)
const pointerPct = ref<{ x: number; y: number }>({ x: 50, y: 50 })
const isTouchPinned = ref(false)
const isKeyboardInspecting = ref(false)
const keyboardRingIdx = ref(0)
const keyboardSliceIdx = ref(0)

// Define ring radii from the outer edge (1.0) to the center label (0.16) for keyboard focus.
const KEYBOARD_RING_RADII = [
  1.0,
  0.904,
  0.798,
  0.742,
  0.694,
  0.625,
  0.56,
  0.497,
  0.435,
  0.351,
  0.16,
] as const
const KEYBOARD_SLICE_STEPS = 12

let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null
let isUnmounted = false

const formatSpec = computed(() => POSTER_FORMATS[props.format])
const posterPalette = computed(() => getPosterPalette(props.data.theme))

const posterSheetStyle = computed(() => ({
  aspectRatio: `${layout.value.width} / ${layout.value.height}`,
  '--stage-paper': posterPalette.value.paper,
  '--stage-paper-elevated': posterPalette.value.paperElevated,
  '--stage-ink-primary': posterPalette.value.inkPrimary,
  '--stage-ink-muted': posterPalette.value.inkMuted,
  '--stage-border-hairline': posterPalette.value.borderHairline,
  '--stage-accent-ochre': posterPalette.value.ochre,
  '--stage-accent-terracotta': posterPalette.value.terracotta,
}))

const layout = computed(() =>
  computePosterLayout(
    formatSpec.value.viewBoxWidth,
    'poster',
    props.legendMode,
    props.format,
  ),
)

const fontsReadyTick = ref(0)
let textMeasureCtx: CanvasRenderingContext2D | null = null

function measureStageText(text: string, font: string): number {
  if (typeof document === 'undefined') return 0
  if (!textMeasureCtx) {
    textMeasureCtx = document.createElement('canvas').getContext('2d')
  }
  if (!textMeasureCtx) return 0
  textMeasureCtx.font = font
  return textMeasureCtx.measureText(text).width
}

const headerTransform = computed(() => {
  void fontsReadyTick.value
  const { header, width } = layout.value
  const text = props.data.headerTitle.toUpperCase()
  const fontSpec = `500 ${header.fontPx}px "Cormorant Garamond", Georgia, serif`
  const scale = computeTrackedTextScale(
    text,
    header.fontPx,
    header.trackingEm,
    width * 0.84,
    typeof document !== 'undefined' ? (t) => measureStageText(t, fontSpec) : undefined,
  )
  if (scale >= 0.999) return undefined
  return `translate(${header.x.toFixed(2)}, ${header.y.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${(-header.x).toFixed(2)}, ${(-header.y).toFixed(2)})`
})

const footerTransform = computed(() => {
  void fontsReadyTick.value
  const { footer, width } = layout.value
  const text = props.data.footerSubtitle.toUpperCase()
  const fontSpec = `400 ${footer.fontPx}px "Source Serif 4", Georgia, serif`
  const scale = computeTrackedTextScale(
    text,
    footer.fontPx,
    footer.trackingEm,
    width * 0.84,
    typeof document !== 'undefined' ? (t) => measureStageText(t, fontSpec) : undefined,
  )
  if (scale >= 0.999) return undefined
  return `translate(${footer.x.toFixed(2)}, ${footer.y.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${(-footer.x).toFixed(2)}, ${(-footer.y).toFixed(2)})`
})

const svgPerimeter = computed(() => {
  const { cx, cy, discRadius, unit } = layout.value
  return computePerimeterElements(props.data, cx, cy, discRadius, unit)
})

const openDiscArcPath = computed(() => {
  const { cx, cy, discRadius } = layout.value
  return buildOpenDiscArcPath(cx, cy, discRadius)
})

const seamMicroLabels = computed(() => {
  const { cx, cy, discRadius } = layout.value
  return computeSeamMicroLabels(cx, cy, discRadius)
})

const circadianClock = computed(() => {
  const { cx, cy, discRadius, unit } = layout.value
  return computeCircadianClock(props.data, cx, cy, discRadius, unit)
})

const pressingLabel = computed(() => {
  const { cx, cy, discRadius, unit } = layout.value
  return computePressingLabel(props.data, cx, cy, discRadius, unit)
})

const showCenterLiveReadout = computed(
  () => Boolean(activeInspection.value && activeInspection.value.zone !== 'spindle'),
)

function clampCenterLine(text: string, maxChars: number): string {
  const trimmed = text.trim()
  if (trimmed.length <= maxChars) return trimmed
  return `${trimmed.slice(0, maxChars - 1).trimEnd()}…`
}

const centerLiveReadout = computed(() => {
  const info = activeInspection.value
  if (!info || info.zone === 'spindle') return null
  const zoneShort = info.zoneTag.split('·')[0]?.trim() ?? info.zoneTag
  return {
    title: clampCenterLine((info.centerTitle ?? info.title).toUpperCase(), 18),
    metric: clampCenterLine(info.centerMetric ?? info.metric, 22),
    zoneShort: clampCenterLine(zoneShort.toUpperCase(), 18),
    accentColor: info.accentColor,
  }
})

const radialPointerLine = computed(() => {
  const info = activeInspection.value
  if (!info || info.zone === 'spindle') return null
  const angleFrac = info.highlight.anchorAngleFrac
  if (angleFrac === undefined) return null
  const { cx, cy, discRadius: R } = layout.value
  const rStart = R * DISC_RINGS.labelCore
  const rEnd = Math.max(rStart + 4, info.highlight.innerR - 4)
  if (rEnd <= rStart + 2) return null
  const theta = fracToRad(angleFrac)
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  return {
    x1: cx + cos * rStart,
    y1: cy + sin * rStart,
    x2: cx + cos * rEnd,
    y2: cy + sin * rEnd,
    color: info.accentColor,
  }
})

const colophonRows = computed(() => {
  void fontsReadyTick.value
  if (!layout.value.colophon.visible) return []
  const fontSpec = `400 ${layout.value.colophon.fontPx}px "Source Serif 4", Georgia, serif`
  return computeColophonLayout(
    props.data.topEntities,
    layout.value,
    typeof document !== 'undefined' ? (t) => measureStageText(t, fontSpec) : undefined,
  )
})

const linerNoteEntries = computed(() => {
  if (!layout.value.liner.visible) return []
  return computeLinerNotesLayout(props.data.topTracks, layout.value)
})

const annotatedCallouts = computed(() => {
  if (!layout.value.annotated.visible) return []
  const { cx, cy, discRadius, width } = layout.value
  return computeAnnotatedCallouts(cx, cy, discRadius, width)
})

const annotatedGauges = computed(() =>
  layout.value.annotated.visible
    ? buildAnnotatedGaugeRows(props.data.fingerprintMetrics)
    : [],
)

const annotatedDividerHatches = computed(() => {
  const ann = layout.value.annotated
  if (!ann.visible) return []
  const items: number[] = []
  for (let x = ann.dividerXStart; x <= ann.dividerXEnd; x += ann.dividerHatchStep) {
    items.push(x)
  }
  return items
})

const sparklinePath = computed(() => {
  const ann = layout.value.annotated
  if (!ann.visible) return ''
  const pts = props.data.fingerprintMetrics.volumeSparkline
  if (pts.length < 2) return ''
  const w = ann.sparkRight - ann.sparkLeft
  const h = ann.sparkBottom - ann.sparkTop
  return pts
    .map((v, i) => {
      const x = ann.sparkLeft + (i / (pts.length - 1)) * w
      const y = ann.sparkBottom - v * h
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
})

const highlightedGrooveRing = computed(() => {
  const rankIdx = props.highlightedRankIdx
  if (rankIdx === null || rankIdx === undefined) return null
  const band = TOP_GROOVE_BANDS[rankIdx]
  const entity = props.data.topEntities[rankIdx]
  if (!band || !entity) return null
  const { cx, cy, discRadius: R } = layout.value
  return {
    cx,
    cy,
    innerR: R * band.inner,
    outerR: R * band.outer,
    colorHex: entity.colorHex,
  }
})

const activeInspection = hoverInspection

const liveAnnouncement = computed(() => {
  if (!activeInspection.value) return ''
  if (!isKeyboardInspecting.value && !isTouchPinned.value) return ''
  return `${activeInspection.value.title}. ${activeInspection.value.metric}. ${activeInspection.value.explanation}`
})

const highlightSectorPath = computed<string | null>(() => {
  const info = activeInspection.value
  if (!info) return null
  const { innerR, outerR, startAngleFrac, endAngleFrac } = info.highlight
  if (
    startAngleFrac === undefined ||
    endAngleFrac === undefined ||
    Math.abs(outerR - innerR) < 0.5
  ) {
    return null
  }

  const { cx, cy } = layout.value
  const a0 = fracToRad(startAngleFrac)
  const a1 = fracToRad(endAngleFrac)
  const largeArc = endAngleFrac - startAngleFrac > 0.5 ? 1 : 0

  const x0Out = cx + Math.cos(a0) * outerR
  const y0Out = cy + Math.sin(a0) * outerR
  const x1Out = cx + Math.cos(a1) * outerR
  const y1Out = cy + Math.sin(a1) * outerR

  const x1In = cx + Math.cos(a1) * innerR
  const y1In = cy + Math.sin(a1) * innerR
  const x0In = cx + Math.cos(a0) * innerR
  const y0In = cy + Math.sin(a0) * innerR

  return [
    `M ${x0Out.toFixed(2)} ${y0Out.toFixed(2)}`,
    `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${x1Out.toFixed(2)} ${y1Out.toFixed(2)}`,
    `L ${x1In.toFixed(2)} ${y1In.toFixed(2)}`,
    `A ${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 ${largeArc} 0 ${x0In.toFixed(2)} ${y0In.toFixed(2)}`,
    'Z',
  ].join(' ')
})

const placardStyle = computed(() => {
  if (isTouchPinned.value) return {}
  const x = Math.max(8, Math.min(92, pointerPct.value.x))
  const y = Math.max(8, Math.min(92, pointerPct.value.y))
  const flipLeft = x > 52
  const flipUp = y > 64

  return {
    left: `${x.toFixed(2)}%`,
    top: `${y.toFixed(2)}%`,
    transform: `translate(${flipLeft ? 'calc(-100% - 16px)' : '16px'}, ${flipUp ? 'calc(-100% - 16px)' : '16px'})`,
  }
})

function inspectAtClientPoint(clientX: number, clientY: number): PosterHoverInspection | null {
  const el = containerRef.value
  if (!el) return null
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null

  const relX = (clientX - rect.left) / rect.width
  const relY = (clientY - rect.top) / rect.height

  if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null

  pointerPct.value = { x: relX * 100, y: relY * 100 }
  return hitTestPosterPoint(
    relX * layout.value.width,
    relY * layout.value.height,
    props.data,
    props.legendMode,
    layout.value.width,
    props.format,
  )
}

function inspectAtKeyboardPosition(): void {
  const { cx, cy, discRadius: R, width } = layout.value
  const radiusFrac = KEYBOARD_RING_RADII[keyboardRingIdx.value] ?? 0.904
  const angleFrac = (keyboardSliceIdx.value % KEYBOARD_SLICE_STEPS) / KEYBOARD_SLICE_STEPS
  const theta = fracToRad(angleFrac)
  const x = cx + Math.cos(theta) * R * radiusFrac
  const y = cy + Math.sin(theta) * R * radiusFrac
  isKeyboardInspecting.value = true
  isTouchPinned.value = true
  hoverInspection.value = hitTestPosterPoint(
    x,
    y,
    props.data,
    props.legendMode,
    width,
    props.format,
  )
}

function handleFigureKeydown(e: KeyboardEvent): void {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault()
    if (!isKeyboardInspecting.value) {
      keyboardRingIdx.value = 1
      keyboardSliceIdx.value = 0
    } else if (e.key === 'ArrowDown') {
      keyboardRingIdx.value = (keyboardRingIdx.value + 1) % KEYBOARD_RING_RADII.length
    } else if (e.key === 'ArrowUp') {
      keyboardRingIdx.value =
        (keyboardRingIdx.value - 1 + KEYBOARD_RING_RADII.length) % KEYBOARD_RING_RADII.length
    } else if (e.key === 'ArrowRight') {
      keyboardSliceIdx.value = (keyboardSliceIdx.value + 1) % KEYBOARD_SLICE_STEPS
    } else if (e.key === 'ArrowLeft') {
      keyboardSliceIdx.value =
        (keyboardSliceIdx.value - 1 + KEYBOARD_SLICE_STEPS) % KEYBOARD_SLICE_STEPS
    }
    inspectAtKeyboardPosition()
    return
  }
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    if (isKeyboardInspecting.value) {
      dismissInspection()
    } else {
      keyboardRingIdx.value = 1
      keyboardSliceIdx.value = 0
      inspectAtKeyboardPosition()
    }
  }
}

function handleFigureBlur(): void {
  if (isKeyboardInspecting.value) {
    dismissInspection()
  }
}

function handlePointerMove(e: PointerEvent): void {
  if (e.pointerType === 'touch') return
  isTouchPinned.value = false
  isKeyboardInspecting.value = false
  hoverInspection.value = inspectAtClientPoint(e.clientX, e.clientY)
}

function handlePointerDown(e: PointerEvent): void {
  const hit = inspectAtClientPoint(e.clientX, e.clientY)
  isKeyboardInspecting.value = false
  if (e.pointerType === 'touch') {
    isTouchPinned.value = Boolean(hit)
    hoverInspection.value = hit
  } else {
    hoverInspection.value = hit
  }
}

function handlePointerLeave(e: PointerEvent): void {
  if (e.pointerType === 'touch' || isKeyboardInspecting.value) return
  hoverInspection.value = null
}

function dismissInspection(): void {
  hoverInspection.value = null
  isTouchPinned.value = false
  isKeyboardInspecting.value = false
}

function handleDocumentPointerDown(e: PointerEvent): void {
  if (!hoverInspection.value) return
  const wrap = stageWrapRef.value
  if (wrap && !wrap.contains(e.target as Node)) {
    dismissInspection()
  }
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && hoverInspection.value) {
    e.preventDefault()
    dismissInspection()
  }
}

function redrawCanvas(): void {
  const canvas = canvasRef.value
  const container = containerRef.value
  if (!canvas || !container) return

  const rect = container.getBoundingClientRect()
  if (rect.width < 20) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
  const targetWidth = Math.max(600, Math.round(rect.width * dpr))
  const targetHeight = Math.round(targetWidth / formatSpec.value.aspectRatio)

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth
    canvas.height = targetHeight
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  renderVinylArtwork(ctx, props.data, {
    width: targetWidth,
    mode: 'poster',
    format: props.format,
    theme: props.data.theme,
    legendMode: props.legendMode,
    centerStyle: props.centerStyle,
    paperGrain: true,
    includeTypographyAndTicks: false,
    highlightedRankIdx: props.highlightedRankIdx,
  })
}

function scheduleRedraw(): void {
  if (resizeRafId !== null) return
  resizeRafId = window.requestAnimationFrame(() => {
    resizeRafId = null
    redrawCanvas()
  })
}

watch(
  () => [props.data.buckets, props.data.dotMatrix, props.legendMode, props.format],
  async () => {
    dismissInspection()
    await nextTick()
    redrawCanvas()
  },
)

watch(
  () => props.data.theme,
  async () => {
    if (hoverInspection.value) {
      dismissInspection()
    }
    await nextTick()
    redrawCanvas()
  },
)

watch(
  () => props.highlightedRankIdx,
  () => {
    scheduleRedraw()
  },
)

onMounted(async () => {
  isUnmounted = false
  window.addEventListener('keydown', handleKeydown)
  document.addEventListener('pointerdown', handleDocumentPointerDown)

  redrawCanvas()

  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      scheduleRedraw()
    })
    resizeObserver.observe(containerRef.value)
  }

  if (document.fonts?.ready) {
    await document.fonts.ready
    if (isUnmounted) return
    fontsReadyTick.value++
    redrawCanvas()
  }
})

onBeforeUnmount(() => {
  isUnmounted = true
  window.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  resizeObserver?.disconnect()
  if (resizeRafId !== null) {
    window.cancelAnimationFrame(resizeRafId)
  }
})
</script>

<template>
  <div ref="stageWrapRef" class="poster-stage-wrap">
    <figure
      ref="containerRef"
      role="region"
      class="poster-sheet"
      :class="{ 'is-inspecting': Boolean(hoverInspection) }"
      :style="posterSheetStyle"
      tabindex="0"
      :aria-label="`${data.headerTitle} — ${data.footerSubtitle}. Press Enter or arrow keys to inspect rings and time periods.`"
      @pointermove="handlePointerMove"
      @pointerdown="handlePointerDown"
      @pointerleave="handlePointerLeave"
      @keydown="handleFigureKeydown"
      @blur="handleFigureBlur"
    >
      <canvas ref="canvasRef" class="poster-canvas-layer" aria-hidden="true" />

      <svg
        class="poster-svg-layer"
        :viewBox="`0 0 ${layout.width} ${layout.height}`"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect
          :x="layout.frame.x"
          :y="layout.frame.y"
          :width="layout.frame.width"
          :height="layout.frame.height"
          fill="none"
          stroke="var(--stage-ink-primary)"
          :stroke-opacity="layout.frame.strokeOpacity"
          :stroke-width="layout.frame.strokeWidth"
        />

        <text
          :x="layout.header.x"
          :y="layout.header.y"
          :transform="headerTransform"
          text-anchor="middle"
          class="poster-svg-header"
          :style="{ fontSize: `${layout.header.fontPx}px` }"
        >
          {{ data.headerTitle.toUpperCase() }}
        </text>

        <path
          :d="openDiscArcPath"
          fill="none"
          stroke="var(--stage-ink-primary)"
          :stroke-opacity="POSTER_LAYOUT.perimeterStrokeOpacity"
          :stroke-width="Math.max(1, POSTER_LAYOUT.perimeterStrokeWidth * layout.unit)"
        />

        <g class="poster-svg-seam-labels">
          <text
            v-for="sl in seamMicroLabels"
            :key="sl.key"
            :x="sl.x.toFixed(2)"
            :y="sl.y.toFixed(2)"
            text-anchor="middle"
            dominant-baseline="central"
            class="poster-svg-seam-label"
            :style="{ fontSize: `${Math.max(8, Math.round(9.5 * layout.unit))}px` }"
          >
            {{ sl.text }}
          </text>
        </g>

        <g class="poster-svg-ticks">
          <line
            v-for="tick in svgPerimeter.ticks"
            :key="tick.key"
            :x1="tick.x1"
            :y1="tick.y1"
            :x2="tick.x2"
            :y2="tick.y2"
            stroke="var(--stage-ink-primary)"
            :stroke-opacity="tick.strokeOpacity"
            :stroke-width="tick.strokeWidth"
          />
        </g>

        <g class="poster-svg-dates">
          <text
            v-for="lbl in svgPerimeter.labels"
            :key="lbl.key"
            :transform="`translate(${lbl.x.toFixed(2)}, ${lbl.y.toFixed(2)}) rotate(${lbl.rotateDeg.toFixed(2)})`"
            text-anchor="middle"
            dominant-baseline="central"
            :class="['poster-svg-date-label', { 'is-year': lbl.isYear }]"
            :style="{
              fontSize: `${Math.round((lbl.isYear ? POSTER_LAYOUT.yearLabelFontPx : POSTER_LAYOUT.monthLabelFontPx) * layout.unit)}px`,
            }"
          >
            {{ lbl.text }}
          </text>
        </g>

        <g
          class="poster-svg-center-printed"
          :class="{ 'is-dimmed': showCenterLiveReadout }"
        >
          <template v-if="centerStyle === 'clock'">
            <line
              v-for="needle in circadianClock.needles"
              :key="`cn-${needle.hour}`"
              :x1="needle.x1.toFixed(2)"
              :y1="needle.y1.toFixed(2)"
              :x2="needle.x2.toFixed(2)"
              :y2="needle.y2.toFixed(2)"
              :stroke="
                needle.isPeak
                  ? 'var(--stage-accent-ochre)'
                  : needle.isNocturnal && needle.intensity > 0.35
                    ? 'var(--stage-accent-terracotta)'
                    : 'var(--stage-ink-primary)'
              "
              :stroke-opacity="(needle.intensity > 0 ? 0.28 + 0.62 * needle.intensity : 0.18).toFixed(2)"
              :stroke-width="Math.max(0.8, (needle.isPeak ? 1.85 : 1.15) * layout.unit)"
              stroke-linecap="round"
            />
            <circle
              v-for="needle in circadianClock.needles.filter((n) => n.isPeak)"
              :key="`cp-${needle.hour}`"
              :cx="needle.tipX.toFixed(2)"
              :cy="needle.tipY.toFixed(2)"
              :r="Math.max(1.5, 2.0 * layout.unit)"
              fill="var(--stage-accent-ochre)"
            />
            <text
              v-for="card in circadianClock.cardinals"
              :key="`cc-${card.text}`"
              :x="card.x.toFixed(2)"
              :y="card.y.toFixed(2)"
              text-anchor="middle"
              dominant-baseline="central"
              class="poster-svg-center-cardinal tabular-nums"
              :style="{ fontSize: `${circadianClock.cardinalFontPx}px` }"
            >
              {{ card.text }}
            </text>
          </template>

          <template v-else>
            <text
              v-for="(glyph, idx) in pressingLabel.topGlyphs"
              :key="`pt-${idx}`"
              :transform="`translate(${glyph.x.toFixed(2)}, ${glyph.y.toFixed(2)}) rotate(${glyph.rotateDeg.toFixed(2)})`"
              text-anchor="middle"
              dominant-baseline="central"
              class="poster-svg-center-arc"
              :style="{ fontSize: `${pressingLabel.arcFontPx}px` }"
            >
              {{ glyph.char }}
            </text>
            <text
              v-for="(glyph, idx) in pressingLabel.bottomGlyphs"
              :key="`pb-${idx}`"
              :transform="`translate(${glyph.x.toFixed(2)}, ${glyph.y.toFixed(2)}) rotate(${glyph.rotateDeg.toFixed(2)})`"
              text-anchor="middle"
              dominant-baseline="central"
              class="poster-svg-center-arc"
              :style="{ fontSize: `${pressingLabel.arcFontPx}px` }"
            >
              {{ glyph.char }}
            </text>
            <g
              v-for="(stamp, sIdx) in [pressingLabel.leftStamp, pressingLabel.rightStamp]"
              :key="`ps-${sIdx}`"
            >
              <text
                :x="stamp.x.toFixed(2)"
                :y="(stamp.y - 5 * layout.unit).toFixed(2)"
                text-anchor="middle"
                dominant-baseline="central"
                class="poster-svg-center-stamp-val tabular-nums"
                :style="{ fontSize: `${pressingLabel.stampValueFontPx}px` }"
              >
                {{ stamp.value }}
              </text>
              <text
                :x="stamp.x.toFixed(2)"
                :y="(stamp.y + 7.5 * layout.unit).toFixed(2)"
                text-anchor="middle"
                dominant-baseline="central"
                class="poster-svg-center-stamp-cap"
                :style="{ fontSize: `${pressingLabel.stampCaptionFontPx}px` }"
              >
                {{ stamp.caption }}
              </text>
            </g>
          </template>
        </g>

        <g v-if="centerLiveReadout" class="poster-svg-center-live">
          <circle
            :cx="layout.cx"
            :cy="layout.cy"
            :r="layout.discRadius * 0.272"
            fill="var(--stage-paper-elevated)"
            fill-opacity="0.93"
          />
          <circle
            :cx="layout.cx"
            :cy="layout.cy - 28 * layout.unit"
            :r="Math.max(3.2, 4.0 * layout.unit)"
            :fill="centerLiveReadout.accentColor"
          />
          <text
            :x="layout.cx"
            :y="layout.cy - 9 * layout.unit"
            text-anchor="middle"
            dominant-baseline="central"
            class="poster-svg-center-live-title"
            :style="{ fontSize: `${Math.max(9.5, Math.round(12.2 * layout.unit))}px` }"
          >
            {{ centerLiveReadout.title }}
          </text>
          <text
            :x="layout.cx"
            :y="layout.cy + 12 * layout.unit"
            text-anchor="middle"
            dominant-baseline="central"
            class="poster-svg-center-live-metric tabular-nums"
            :style="{ fontSize: `${Math.max(9, Math.round(11.4 * layout.unit))}px` }"
          >
            {{ centerLiveReadout.metric }}
          </text>
          <text
            :x="layout.cx"
            :y="layout.cy + 31 * layout.unit"
            text-anchor="middle"
            dominant-baseline="central"
            class="poster-svg-center-live-zone"
            :style="{ fontSize: `${Math.max(7.5, Math.round(8.6 * layout.unit))}px` }"
          >
            {{ centerLiveReadout.zoneShort }}
          </text>
        </g>

        <line
          v-if="radialPointerLine"
          :x1="radialPointerLine.x1.toFixed(2)"
          :y1="radialPointerLine.y1.toFixed(2)"
          :x2="radialPointerLine.x2.toFixed(2)"
          :y2="radialPointerLine.y2.toFixed(2)"
          :stroke="radialPointerLine.color"
          stroke-opacity="0.46"
          stroke-width="1.15"
          stroke-dasharray="2.5 3.5"
        />

        <g
          v-if="highlightedGrooveRing && !activeInspection"
          class="poster-svg-cross-highlight"
        >
          <circle
            :cx="highlightedGrooveRing.cx"
            :cy="highlightedGrooveRing.cy"
            :r="highlightedGrooveRing.innerR"
            fill="none"
            :stroke="highlightedGrooveRing.colorHex"
            stroke-opacity="0.58"
            stroke-width="1.25"
            stroke-dasharray="5 3"
          />
          <circle
            :cx="highlightedGrooveRing.cx"
            :cy="highlightedGrooveRing.cy"
            :r="highlightedGrooveRing.outerR"
            fill="none"
            :stroke="highlightedGrooveRing.colorHex"
            stroke-opacity="0.58"
            stroke-width="1.25"
            stroke-dasharray="5 3"
          />
        </g>

        <g v-if="activeInspection" class="poster-svg-highlight">
          <circle
            v-if="Math.abs(activeInspection.highlight.outerR - activeInspection.highlight.innerR) < 0.5"
            :cx="layout.cx"
            :cy="layout.cy"
            :r="activeInspection.highlight.outerR"
            fill="none"
            :stroke="activeInspection.accentColor"
            stroke-opacity="0.52"
            stroke-width="1.35"
            stroke-dasharray="4 4"
          />

          <template v-else>
            <circle
              :cx="layout.cx"
              :cy="layout.cy"
              :r="activeInspection.highlight.innerR"
              fill="none"
              :stroke="activeInspection.accentColor"
              stroke-opacity="0.62"
              stroke-width="1.4"
              stroke-dasharray="5 3"
            />
            <circle
              :cx="layout.cx"
              :cy="layout.cy"
              :r="activeInspection.highlight.outerR"
              fill="none"
              :stroke="activeInspection.accentColor"
              stroke-opacity="0.62"
              stroke-width="1.4"
              stroke-dasharray="5 3"
            />
          </template>

          <path
            v-if="highlightSectorPath"
            :d="highlightSectorPath"
            :fill="activeInspection.accentColor"
            fill-opacity="0.16"
            :stroke="activeInspection.accentColor"
            stroke-opacity="0.88"
            stroke-width="1.5"
          />

          <g v-if="activeInspection.highlight.dotTarget">
            <circle
              :cx="activeInspection.highlight.dotTarget.x"
              :cy="activeInspection.highlight.dotTarget.y"
              :r="activeInspection.highlight.dotTarget.r * 1.45"
              :fill="activeInspection.accentColor"
              fill-opacity="0.15"
            />
            <circle
              :cx="activeInspection.highlight.dotTarget.x"
              :cy="activeInspection.highlight.dotTarget.y"
              :r="activeInspection.highlight.dotTarget.r"
              fill="none"
              :stroke="activeInspection.accentColor"
              stroke-opacity="0.95"
              stroke-width="1.8"
            />
          </g>
        </g>

        <text
          :x="layout.footer.x"
          :y="layout.footer.y"
          :transform="footerTransform"
          text-anchor="middle"
          class="poster-svg-footer tabular-nums"
          :style="{ fontSize: `${layout.footer.fontPx}px` }"
        >
          {{ data.footerSubtitle.toUpperCase() }}
        </text>

        <g v-if="layout.annotated.visible" class="poster-svg-annotated">
          <g v-for="c in annotatedCallouts" :key="c.key">
            <polyline
              :points="`${c.anchorX.toFixed(1)},${c.anchorY.toFixed(1)} ${c.elbowX.toFixed(1)},${c.elbowY.toFixed(1)} ${c.textX.toFixed(1)},${c.elbowY.toFixed(1)}`"
              fill="none"
              stroke="var(--stage-ink-muted)"
              stroke-opacity="0.45"
              :stroke-width="Math.max(0.75, 0.85 * layout.unit)"
            />
            <text
              :x="c.textX"
              :y="c.textY - 6 * layout.unit"
              :text-anchor="c.align === 'left' ? 'start' : 'end'"
              class="annotated-callout-title"
              :style="{ fontSize: `${layout.annotated.calloutTitleFontPx}px` }"
            >
              {{ c.title }}
            </text>
            <text
              :x="c.textX"
              :y="c.textY + 13 * layout.unit"
              :text-anchor="c.align === 'left' ? 'start' : 'end'"
              class="annotated-callout-line"
              :style="{ fontSize: `${layout.annotated.calloutLineFontPx}px` }"
            >
              {{ c.lines[0] }}
            </text>
            <text
              :x="c.textX"
              :y="c.textY + 28 * layout.unit"
              :text-anchor="c.align === 'left' ? 'start' : 'end'"
              class="annotated-callout-line"
              :style="{ fontSize: `${layout.annotated.calloutLineFontPx}px` }"
            >
              {{ c.lines[1] }}
            </text>
          </g>

          <g>
            <line
              v-for="(hx, i) in annotatedDividerHatches"
              :key="`dh-${i}`"
              :x1="hx"
              :y1="layout.annotated.dividerY + layout.annotated.dividerHatchHalfH"
              :x2="hx + layout.annotated.dividerHatchDx"
              :y2="layout.annotated.dividerY - layout.annotated.dividerHatchHalfH"
              stroke="var(--stage-ink-muted)"
              stroke-opacity="0.38"
              :stroke-width="Math.max(0.75, 0.85 * layout.unit)"
            />
          </g>

          <g v-for="(g, gIdx) in annotatedGauges" :key="g.key">
            <text
              :x="layout.annotated.gaugeLeftX"
              :y="layout.annotated.gaugeStartY + gIdx * layout.annotated.gaugeRowH"
              dominant-baseline="central"
              class="annotated-gauge-label"
              :style="{ fontSize: `${layout.annotated.gaugeLabelFontPx}px` }"
            >
              {{ g.label }}
            </text>
            <line
              v-for="h in g.totalHatches"
              :key="`${g.key}-${h}`"
              :x1="layout.annotated.gaugeBarX + (h - 1) * layout.annotated.gaugeStepX"
              :y1="layout.annotated.gaugeStartY + gIdx * layout.annotated.gaugeRowH + 5 * layout.unit"
              :x2="layout.annotated.gaugeBarX + (h - 1) * layout.annotated.gaugeStepX + 3.8 * layout.unit"
              :y2="layout.annotated.gaugeStartY + gIdx * layout.annotated.gaugeRowH - 5 * layout.unit"
              :stroke="h <= g.activeHatches ? 'var(--stage-accent-terracotta)' : 'var(--stage-border-hairline)'"
              :stroke-opacity="h <= g.activeHatches ? 0.45 + 0.5 * ((h - 1) / g.totalHatches) : 0.6"
              :stroke-width="Math.max(1, 1.35 * layout.unit)"
            />
            <text
              :x="layout.annotated.gaugeBarX + g.totalHatches * layout.annotated.gaugeStepX + 8 * layout.unit"
              :y="layout.annotated.gaugeStartY + gIdx * layout.annotated.gaugeRowH"
              dominant-baseline="central"
              class="annotated-gauge-pct tabular-nums"
              :style="{ fontSize: `${layout.annotated.gaugePctFontPx}px` }"
            >
              {{ g.pctLabel }}
            </text>
          </g>

          <line
            :x1="layout.annotated.sparkLeft"
            :y1="layout.annotated.sparkBottom"
            :x2="layout.annotated.sparkRight"
            :y2="layout.annotated.sparkBottom"
            stroke="var(--stage-border-hairline)"
            stroke-opacity="0.85"
            :stroke-width="Math.max(0.75, 0.9 * layout.unit)"
          />
          <path
            v-if="sparklinePath"
            :d="sparklinePath"
            fill="none"
            stroke="var(--stage-accent-terracotta)"
            :stroke-width="Math.max(1, 1.3 * layout.unit)"
            stroke-linejoin="round"
          />
          <text
            :x="layout.annotated.sparkLeft"
            :y="layout.annotated.sparkTop - 8 * layout.unit"
            class="annotated-spark-label tabular-nums"
            :style="{ fontSize: `${layout.annotated.sparkLabelFontPx}px` }"
          >
            PEAK VOLUME · {{ data.fingerprintMetrics.peakBucketLabel }} ({{ data.fingerprintMetrics.peakBucketMinutes.toLocaleString('en-US') }}m)
          </text>
        </g>

        <g v-if="layout.liner.visible && linerNoteEntries.length > 0" class="poster-svg-liner-notes">
          <line
            :x1="layout.liner.dividerXStart"
            :y1="layout.liner.dividerY"
            :x2="layout.liner.dividerXEnd"
            :y2="layout.liner.dividerY"
            stroke="var(--stage-border-hairline)"
            stroke-opacity="0.95"
            :stroke-width="Math.max(1, 0.9 * layout.unit)"
          />
          <text
            :x="layout.cx"
            :y="layout.liner.headingY"
            text-anchor="middle"
            class="poster-svg-liner-heading"
            :style="{ fontSize: `${layout.liner.headingFontPx}px` }"
          >
            MOST PLAYED SONGS
          </text>
          <g
            v-for="entry in linerNoteEntries"
            :key="`ln-${entry.rank}`"
            class="poster-svg-liner-row"
          >
            <text
              :x="entry.x"
              :y="entry.y"
              dominant-baseline="central"
              class="poster-svg-liner-index tabular-nums"
              :style="{ fontSize: `${layout.liner.indexFontPx}px` }"
            >
              {{ entry.indexText }}
            </text>
            <text
              :x="entry.titleX"
              :y="entry.y"
              dominant-baseline="central"
              class="poster-svg-liner-title"
              :style="{ fontSize: `${layout.liner.titleFontPx}px` }"
            >
              {{ entry.titleText }}
            </text>
            <text
              :x="entry.metaX"
              :y="entry.y"
              text-anchor="end"
              dominant-baseline="central"
              class="poster-svg-liner-meta tabular-nums"
              :style="{ fontSize: `${layout.liner.metaFontPx}px` }"
            >
              {{ entry.metaText }}
            </text>
          </g>
        </g>

        <g v-if="layout.colophon.visible && colophonRows.length > 0" class="poster-svg-legend">
          <line
            :x1="layout.colophon.ruleX1"
            :y1="layout.colophon.ruleY"
            :x2="layout.colophon.ruleX2"
            :y2="layout.colophon.ruleY"
            stroke="var(--stage-border-hairline)"
            stroke-opacity="0.95"
            :stroke-width="Math.max(1, 0.9 * layout.unit)"
          />
          <g
            v-for="(row, rIdx) in colophonRows"
            :key="rIdx"
            :transform="
              row.scale < 0.999
                ? `translate(${layout.cx.toFixed(2)}, ${row.y.toFixed(2)}) scale(${row.scale.toFixed(4)}) translate(${(-layout.cx).toFixed(2)}, ${(-row.y).toFixed(2)})`
                : undefined
            "
          >
            <g
              v-for="entry in row.items"
              :key="entry.rank"
              class="svg-colophon-item"
              :class="{
                'is-dimmed': highlightedRankIdx !== null && highlightedRankIdx !== entry.rank - 1,
                'is-highlighted': highlightedRankIdx === entry.rank - 1,
              }"
            >
              <circle
                :cx="entry.dotX.toFixed(2)"
                :cy="entry.dotY.toFixed(2)"
                :r="entry.dotR.toFixed(2)"
                :fill="entry.colorHex"
                fill-opacity="0.88"
              />
              <text
                :x="entry.textX.toFixed(2)"
                :y="entry.textY.toFixed(2)"
                dominant-baseline="central"
                class="svg-colophon-text tabular-nums"
                :style="{ fontSize: `${layout.colophon.fontPx}px` }"
              >
                {{ entry.text }}
              </text>
            </g>
          </g>
        </g>
      </svg>
    </figure>

    <div class="visually-hidden" aria-live="polite" aria-atomic="true">
      {{ liveAnnouncement }}
    </div>

    <Transition name="loupe-fade">
      <div
        v-if="activeInspection"
        class="poster-loupe-card"
        :class="{
          'is-touch-docked': isTouchPinned,
        }"
        :style="placardStyle"
      >
        <div class="loupe-title-row">
          <span
            class="loupe-swatch"
            :style="{ backgroundColor: activeInspection.accentColor }"
          />
          <strong class="loupe-title">{{ activeInspection.title }}</strong>
          <button
            v-if="isTouchPinned"
            type="button"
            class="loupe-close-btn"
            aria-label="Close inspection card"
            @click.stop="dismissInspection"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                stroke="currentColor"
                stroke-width="1.2"
                stroke-linecap="round"
              />
            </svg>
          </button>
        </div>

        <p class="loupe-metric tabular-nums">
          {{ activeInspection.metric }}
        </p>

        <p class="loupe-explanation">
          {{ activeInspection.explanation }}
        </p>

        <div class="loupe-footer">
          <span class="loupe-zone-tag">
            {{ activeInspection.zoneTag }}
          </span>
          <p v-if="activeInspection.hint" class="loupe-hint">
            {{ activeInspection.hint }}
          </p>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.poster-stage-wrap {
  position: relative;
  width: 100%;
}

.poster-sheet {
  position: relative;
  margin: 0;
  width: 100%;
  aspect-ratio: 3 / 4;
  background-color: var(--stage-paper, var(--bg-paper));
  border: 1px solid var(--stage-border-hairline, var(--border-hairline));
  overflow: hidden;
  user-select: none;
  touch-action: pan-y pinch-zoom;
  cursor: default;
  transition:
    background-color 0.22s var(--ease-out-expo),
    border-color 0.22s var(--ease-out-expo);
}

.poster-sheet.is-inspecting {
  cursor: crosshair;
}

.poster-canvas-layer,
.poster-svg-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.poster-svg-layer {
  pointer-events: none;
}

.poster-svg-header {
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 52px;
  letter-spacing: 0.06em;
  fill: var(--stage-ink-primary);
}

.poster-svg-footer {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 19.5px;
  letter-spacing: 0.08em;
  fill: var(--stage-ink-primary);
}

.poster-svg-date-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 14.5px;
  letter-spacing: 0.06em;
  fill: var(--stage-ink-primary);
  fill-opacity: 0.88;
}

.poster-svg-date-label.is-year {
  font-weight: 500;
  font-size: 16px;
  fill-opacity: 1;
}

.poster-svg-seam-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 9.5px;
  letter-spacing: 0.04em;
  fill: var(--stage-ink-muted);
  fill-opacity: 0.78;
}

.poster-svg-center-printed {
  transition: opacity 0.2s var(--ease-out-expo);
}

.poster-svg-center-live,
.poster-svg-highlight,
.poster-svg-cross-highlight {
  transition: opacity 0.18s var(--ease-out-expo);
}

.poster-svg-center-printed.is-dimmed {
  opacity: 0.1;
}

.poster-svg-center-cardinal,
.poster-svg-center-arc {
  font-family: var(--font-serif);
  font-weight: 400;
  fill: var(--stage-ink-muted);
  fill-opacity: 0.84;
}

.poster-svg-center-stamp-val {
  font-family: var(--font-serif);
  font-weight: 500;
  fill: var(--stage-ink-primary);
  fill-opacity: 0.9;
}

.poster-svg-center-stamp-cap {
  font-family: var(--font-serif);
  font-weight: 400;
  letter-spacing: 0.08em;
  fill: var(--stage-ink-muted);
  fill-opacity: 0.78;
}

.poster-svg-center-live-title {
  font-family: var(--font-serif);
  font-weight: 500;
  letter-spacing: 0.05em;
  fill: var(--stage-ink-primary);
}

.poster-svg-center-live-metric {
  font-family: var(--font-serif);
  font-weight: 500;
  fill: var(--stage-accent-terracotta);
}

.poster-svg-center-live-zone {
  font-family: var(--font-serif);
  font-weight: 400;
  letter-spacing: 0.08em;
  fill: var(--stage-ink-muted);
  fill-opacity: 0.82;
}

.annotated-callout-title {
  font-family: var(--font-serif);
  font-weight: 500;
  font-size: 11.5px;
  letter-spacing: 0.06em;
  fill: var(--stage-ink-primary);
}

.annotated-callout-line,
.annotated-gauge-pct,
.annotated-spark-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 11px;
  fill: var(--stage-ink-muted);
}

.annotated-gauge-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 12.5px;
  fill: var(--stage-ink-primary);
}

.svg-colophon-item {
  transition: opacity 0.16s ease;
}

.svg-colophon-item.is-dimmed {
  opacity: 0.28;
}

.svg-colophon-text {
  font-family: var(--font-serif);
  font-weight: 400;
  fill: var(--stage-ink-muted);
  transition: fill 0.16s ease;
}

.svg-colophon-item.is-highlighted .svg-colophon-text {
  fill: var(--stage-ink-primary);
}

.poster-svg-liner-heading {
  font-family: var(--font-serif);
  fill: var(--stage-ink-muted);
  letter-spacing: 0.14em;
}

.poster-svg-liner-index {
  font-family: var(--font-serif);
  fill: var(--stage-ink-muted);
  opacity: 0.85;
}

.poster-svg-liner-title {
  font-family: var(--font-serif);
  fill: var(--stage-ink-primary);
}

.poster-svg-liner-meta {
  font-family: var(--font-serif);
  fill: var(--stage-ink-muted);
}

.poster-loupe-card {
  position: absolute;
  z-index: 15;
  width: 276px;
  padding: 13px 15px 12px;
  background-color: var(--bg-loupe);
  border: 1px solid var(--border-control);
  border-radius: 8px;
  box-shadow: var(--shadow-loupe);
  pointer-events: none;
  color: var(--ink-primary);
  transition:
    transform 0.12s var(--ease-out-expo),
    opacity 0.16s var(--ease-out-expo),
    background-color 0.22s var(--ease-out-expo),
    border-color 0.22s var(--ease-out-expo);
}

.poster-loupe-card.is-touch-docked {
  left: 12px !important;
  right: 12px !important;
  bottom: 12px !important;
  top: auto !important;
  width: auto;
  transform: none !important;
  pointer-events: auto;
}

.loupe-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.loupe-swatch {
  width: 8.5px;
  height: 8.5px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.28);
  flex-shrink: 0;
}

.loupe-title {
  flex: 1;
  min-width: 0;
  font-family: var(--font-serif);
  font-weight: 500;
  font-size: 0.875rem;
  line-height: 1.25;
  color: var(--ink-primary);
}

.loupe-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -4px -4px -4px 0;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}

.loupe-metric {
  margin: 0 0 7px 0;
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--accent-terracotta);
  line-height: 1.35;
}

.loupe-explanation {
  margin: 0;
  padding-top: 7px;
  border-top: 1px solid var(--border-hairline);
  font-size: 0.78rem;
  line-height: 1.48;
  color: var(--ink-primary);
}

.loupe-footer {
  margin-top: 7px;
  padding-top: 6px;
  border-top: 1px solid var(--border-hairline);
}

.loupe-zone-tag {
  display: block;
  font-size: 0.6875rem;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.loupe-hint {
  margin: 3px 0 0;
  font-size: 0.71rem;
  line-height: 1.4;
  color: var(--ink-muted);
  font-style: italic;
}

.loupe-fade-enter-active {
  transition:
    opacity 0.22s var(--ease-out-expo),
    transform 0.24s var(--ease-out-expo);
}

.loupe-fade-leave-active {
  transition:
    opacity 0.14s var(--ease-out-expo),
    transform 0.16s var(--ease-out-expo);
}

.loupe-fade-enter-from,
.loupe-fade-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .poster-loupe-card,
  .poster-loupe-card.is-touch-docked {
    position: fixed;
    left: max(12px, env(safe-area-inset-left)) !important;
    right: max(12px, env(safe-area-inset-right)) !important;
    bottom: max(12px, env(safe-area-inset-bottom)) !important;
    top: auto !important;
    z-index: 45;
    width: auto;
    max-height: 46dvh;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin-top: 0;
    padding: 13px 15px 14px;
    transform: none !important;
    pointer-events: auto;
  }

  .loupe-fade-enter-from,
  .loupe-fade-leave-to {
    transform: translateY(10px) !important;
  }

  .loupe-close-btn {
    width: 44px;
    height: 44px;
    margin: -10px -10px -10px 0;
  }
}
</style>
