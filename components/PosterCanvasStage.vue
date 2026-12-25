<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import type { AggregatedPosterData } from '~/utils/poster/aggregate'
import {
  hitTestPosterPoint,
  type PosterHoverInspection,
} from '~/utils/poster/hitTest'
import {
  POSTER_LAYOUT,
  POSTER_VIEWBOX,
  buildAnnotatedGaugeRows,
  buildOpenDiscArcPath,
  computeAnnotatedCallouts,
  computePerimeterElements,
  computePosterGeometry,
  computeSeamMicroLabels,
  formatColophonRows,
  fracToRad,
  type LegendMode,
} from '~/utils/poster/layout'
import { renderVinylArtwork } from '~/utils/poster/renderVinylPoster'

const props = defineProps<{
  data: AggregatedPosterData
  legendMode: LegendMode
  sweepAngleFrac?: number | null
}>()

const VIEW_W = POSTER_VIEWBOX.width
const VIEW_H = POSTER_VIEWBOX.height

const stageWrapRef = ref<HTMLElement | null>(null)
const containerRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const hoverInspection = ref<PosterHoverInspection | null>(null)
const pointerPct = ref<{ x: number; y: number }>({ x: 50, y: 50 })
const isTouchPinned = ref(false)

let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null

const geometry = computed(() =>
  computePosterGeometry(VIEW_W, 'poster', props.legendMode),
)

const svgPerimeter = computed(() => {
  const { cx, cy, discRadius } = geometry.value
  return computePerimeterElements(props.data, cx, cy, discRadius, 1)
})

const openDiscArcPath = computed(() => {
  const { cx, cy, discRadius } = geometry.value
  return buildOpenDiscArcPath(cx, cy, discRadius)
})

const seamMicroLabels = computed(() => {
  const { cx, cy, discRadius } = geometry.value
  return computeSeamMicroLabels(cx, cy, discRadius)
})

const legendRows = computed(() =>
  props.legendMode !== 'minimal' ? formatColophonRows(props.data.topEntities) : [],
)

const annotatedCallouts = computed(() => {
  if (props.legendMode !== 'annotated') return []
  const { cx, cy, discRadius } = geometry.value
  return computeAnnotatedCallouts(cx, cy, discRadius, VIEW_W)
})

const annotatedGauges = computed(() =>
  props.legendMode === 'annotated'
    ? buildAnnotatedGaugeRows(props.data.fingerprintMetrics)
    : [],
)

const annotatedDividerHatches = computed(() => {
  if (props.legendMode !== 'annotated') return []
  const items: number[] = []
  for (let x = VIEW_W * 0.085; x <= VIEW_W * 0.915; x += 9) {
    items.push(x)
  }
  return items
})

const sparklinePath = computed(() => {
  if (props.legendMode !== 'annotated') return ''
  const pts = props.data.fingerprintMetrics.volumeSparkline
  if (pts.length < 2) return ''
  const left = VIEW_W * 0.56
  const right = VIEW_W * 0.915
  const top = VIEW_H * 0.822
  const bottom = VIEW_H * 0.888
  const w = right - left
  const h = bottom - top
  return pts
    .map((v, i) => {
      const x = left + (i / (pts.length - 1)) * w
      const y = bottom - v * h
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
})

const sweepLineCoords = computed(() => {
  if (props.sweepAngleFrac === null || props.sweepAngleFrac === undefined) return null
  const { cx, cy, discRadius: R } = geometry.value
  const theta = fracToRad(props.sweepAngleFrac)
  return {
    x1: cx + Math.cos(theta) * R * 0.03,
    y1: cy + Math.sin(theta) * R * 0.03,
    x2: cx + Math.cos(theta) * R * 1.03,
    y2: cy + Math.sin(theta) * R * 1.03,
  }
})

const sweepInspection = computed<PosterHoverInspection | null>(() => {
  if (
    hoverInspection.value ||
    props.sweepAngleFrac === null ||
    props.sweepAngleFrac === undefined
  ) {
    return null
  }
  const { cx, cy, discRadius: R } = geometry.value
  const theta = fracToRad(props.sweepAngleFrac)
  // Sample the Dominant Crown ring so the sweep reads out the active period & leader
  return hitTestPosterPoint(
    cx + Math.cos(theta) * R * 0.798,
    cy + Math.sin(theta) * R * 0.798,
    props.data,
    props.legendMode,
    VIEW_W,
  )
})

const activeInspection = computed(() => hoverInspection.value ?? sweepInspection.value)

/** Build an SVG annular sector `<path d="...">` highlighting the hovered time slice */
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

  const { cx, cy } = geometry.value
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
  if (isTouchPinned.value || (!hoverInspection.value && sweepInspection.value)) return {}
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
    relX * VIEW_W,
    relY * VIEW_H,
    props.data,
    props.legendMode,
    VIEW_W,
  )
}

function handlePointerMove(e: PointerEvent): void {
  if (e.pointerType === 'touch') return
  isTouchPinned.value = false
  hoverInspection.value = inspectAtClientPoint(e.clientX, e.clientY)
}

function handlePointerDown(e: PointerEvent): void {
  const hit = inspectAtClientPoint(e.clientX, e.clientY)
  if (e.pointerType === 'touch') {
    isTouchPinned.value = Boolean(hit)
    hoverInspection.value = hit
  } else {
    hoverInspection.value = hit
  }
}

function handlePointerLeave(e: PointerEvent): void {
  if (e.pointerType === 'touch') return
  hoverInspection.value = null
}

function dismissInspection(): void {
  hoverInspection.value = null
  isTouchPinned.value = false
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
  // Align width to multiple of 3 so 3:4 height is an exact integer without subpixel drift
  const targetWidth = Math.max(600, Math.round((rect.width * dpr) / 3) * 3)
  const targetHeight = (targetWidth * 4) / 3

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth
    canvas.height = targetHeight
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  renderVinylArtwork(ctx, props.data, {
    width: targetWidth,
    mode: 'poster',
    theme: props.data.theme,
    legendMode: props.legendMode,
    paperGrain: true,
    includeTypographyAndTicks: false,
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
  () => [props.data, props.legendMode],
  async () => {
    dismissInspection()
    await nextTick()
    redrawCanvas()
  },
)

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown)
  document.addEventListener('pointerdown', handleDocumentPointerDown)

  if (document.fonts?.ready) {
    await document.fonts.ready
  }
  redrawCanvas()

  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      scheduleRedraw()
    })
    resizeObserver.observe(containerRef.value)
  }
})

onBeforeUnmount(() => {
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
      class="poster-sheet"
      :class="{ 'is-inspecting': Boolean(hoverInspection) }"
      :aria-label="`${data.headerTitle} — ${data.footerSubtitle}`"
      @pointermove="handlePointerMove"
      @pointerdown="handlePointerDown"
      @pointerleave="handlePointerLeave"
    >
      <!-- High-DPI Canvas layer: paper grain, stippled ring, etched vinyl grooves & 7-ring dot matrix -->
      <canvas ref="canvasRef" class="poster-canvas-layer" />

      <!-- Razor-sharp Vector SVG layer (DESIGN.md §6): 1px frame, calendar axis, date labels, header, footer & hover highlights -->
      <svg
        class="poster-svg-layer"
        :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
      >
        <!-- Outer 1px archival print hairline frame -->
        <rect
          :x="POSTER_LAYOUT.frameInset + 0.5"
          :y="POSTER_LAYOUT.frameInset + 0.5"
          :width="VIEW_W - POSTER_LAYOUT.frameInset * 2 - 1"
          :height="VIEW_H - POSTER_LAYOUT.frameInset * 2 - 1"
          fill="none"
          stroke="var(--ink-primary)"
          :stroke-opacity="POSTER_LAYOUT.frameStrokeOpacity"
          :stroke-width="POSTER_LAYOUT.frameStrokeWidth"
        />

        <!-- Header -->
        <text
          :x="VIEW_W / 2"
          :y="VIEW_H * POSTER_LAYOUT.headerYFrac"
          text-anchor="middle"
          class="poster-svg-header"
        >
          {{ data.headerTitle.toUpperCase() }}
        </text>

        <!-- Perimeter Calendar Baseline Arc (open 12 o'clock index seam) -->
        <path
          :d="openDiscArcPath"
          fill="none"
          stroke="var(--ink-primary)"
          :stroke-opacity="POSTER_LAYOUT.perimeterStrokeOpacity"
          :stroke-width="POSTER_LAYOUT.perimeterStrokeWidth"
        />

        <!-- Radial Scale Micro-Labels inside the 12 o'clock seam -->
        <g class="poster-svg-seam-labels">
          <text
            v-for="sl in seamMicroLabels"
            :key="sl.key"
            :x="sl.x.toFixed(2)"
            :y="sl.y.toFixed(2)"
            text-anchor="middle"
            dominant-baseline="central"
            class="poster-svg-seam-label"
          >
            {{ sl.text }}
          </text>
        </g>

        <!-- Perimeter Ticks -->
        <g class="poster-svg-ticks">
          <line
            v-for="tick in svgPerimeter.ticks"
            :key="tick.key"
            :x1="tick.x1"
            :y1="tick.y1"
            :x2="tick.x2"
            :y2="tick.y2"
            stroke="var(--ink-primary)"
            :stroke-opacity="tick.strokeOpacity"
            :stroke-width="tick.strokeWidth"
          />
        </g>

        <!-- Tangential Month & Year Labels -->
        <g class="poster-svg-dates">
          <text
            v-for="lbl in svgPerimeter.labels"
            :key="lbl.key"
            :transform="`translate(${lbl.x.toFixed(2)}, ${lbl.y.toFixed(2)}) rotate(${lbl.rotateDeg.toFixed(2)})`"
            text-anchor="middle"
            dominant-baseline="central"
            :class="['poster-svg-date-label', { 'is-year': lbl.isYear }]"
          >
            {{ lbl.text }}
          </text>
        </g>

        <!-- Interactive Section & Time-Slice Highlight Overlay (screen only, never in 300-DPI export) -->
        <g v-if="activeInspection" class="poster-svg-highlight">
          <circle
            v-if="Math.abs(activeInspection.highlight.outerR - activeInspection.highlight.innerR) < 0.5"
            :cx="geometry.cx"
            :cy="geometry.cy"
            :r="activeInspection.highlight.outerR"
            fill="none"
            :stroke="activeInspection.accentColor"
            stroke-opacity="0.52"
            stroke-width="1.35"
            stroke-dasharray="4 4"
          />

          <template v-else>
            <circle
              :cx="geometry.cx"
              :cy="geometry.cy"
              :r="activeInspection.highlight.innerR"
              fill="none"
              :stroke="activeInspection.accentColor"
              stroke-opacity="0.62"
              stroke-width="1.4"
              stroke-dasharray="5 3"
            />
            <circle
              :cx="geometry.cx"
              :cy="geometry.cy"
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

        <!-- Play Timeline Radial Sweep Cursor -->
        <line
          v-if="sweepLineCoords"
          :x1="sweepLineCoords.x1.toFixed(2)"
          :y1="sweepLineCoords.y1.toFixed(2)"
          :x2="sweepLineCoords.x2.toFixed(2)"
          :y2="sweepLineCoords.y2.toFixed(2)"
          stroke="var(--accent-terracotta)"
          stroke-opacity="0.86"
          stroke-width="1.4"
        />

        <!-- Footer -->
        <text
          :x="VIEW_W / 2"
          :y="
            legendMode === 'annotated'
              ? VIEW_H * 0.774
              : legendMode === 'colophon'
                ? VIEW_H * POSTER_LAYOUT.footerYWithLegendFrac
                : VIEW_H * POSTER_LAYOUT.footerYMinimalFrac
          "
          text-anchor="middle"
          class="poster-svg-footer tabular-nums"
        >
          {{ data.footerSubtitle.toUpperCase() }}
        </text>

        <!-- Optional Annotated Print Callouts, Hatched Fingerprint Gauges & Sparkline -->
        <g v-if="legendMode === 'annotated'" class="poster-svg-annotated">
          <g v-for="c in annotatedCallouts" :key="c.key">
            <polyline
              :points="`${c.anchorX.toFixed(1)},${c.anchorY.toFixed(1)} ${c.elbowX.toFixed(1)},${c.elbowY.toFixed(1)} ${c.textX.toFixed(1)},${c.elbowY.toFixed(1)}`"
              fill="none"
              stroke="var(--ink-muted)"
              stroke-opacity="0.45"
              stroke-width="0.9"
            />
            <text
              :x="c.textX"
              :y="c.textY - 6"
              :text-anchor="c.align === 'left' ? 'start' : 'end'"
              class="annotated-callout-title"
            >
              {{ c.title }}
            </text>
            <text
              :x="c.textX"
              :y="c.textY + 13"
              :text-anchor="c.align === 'left' ? 'start' : 'end'"
              class="annotated-callout-line"
            >
              {{ c.lines[0] }}
            </text>
            <text
              :x="c.textX"
              :y="c.textY + 28"
              :text-anchor="c.align === 'left' ? 'start' : 'end'"
              class="annotated-callout-line"
            >
              {{ c.lines[1] }}
            </text>
          </g>

          <!-- Hatched Divider -->
          <g>
            <line
              v-for="(hx, i) in annotatedDividerHatches"
              :key="`dh-${i}`"
              :x1="hx"
              :y1="VIEW_H * 0.798 + 4"
              :x2="hx + 4"
              :y2="VIEW_H * 0.798 - 4"
              stroke="var(--ink-muted)"
              stroke-opacity="0.38"
              stroke-width="0.85"
            />
          </g>

          <!-- Hatched Fingerprint Gauges -->
          <g v-for="(g, gIdx) in annotatedGauges" :key="g.key">
            <text
              :x="VIEW_W * 0.085"
              :y="VIEW_H * 0.824 + gIdx * 23"
              dominant-baseline="central"
              class="annotated-gauge-label"
            >
              {{ g.label }}
            </text>
            <line
              v-for="h in g.totalHatches"
              :key="`${g.key}-${h}`"
              :x1="VIEW_W * 0.255 + (h - 1) * 7.5"
              :y1="VIEW_H * 0.824 + gIdx * 23 + 5"
              :x2="VIEW_W * 0.255 + (h - 1) * 7.5 + 3.8"
              :y2="VIEW_H * 0.824 + gIdx * 23 - 5"
              :stroke="h <= g.activeHatches ? 'var(--accent-terracotta)' : 'var(--border-hairline)'"
              :stroke-opacity="h <= g.activeHatches ? 0.45 + 0.5 * ((h - 1) / g.totalHatches) : 0.6"
              stroke-width="1.35"
            />
            <text
              :x="VIEW_W * 0.255 + g.totalHatches * 7.5 + 8"
              :y="VIEW_H * 0.824 + gIdx * 23"
              dominant-baseline="central"
              class="annotated-gauge-pct tabular-nums"
            >
              {{ g.pctLabel }}
            </text>
          </g>

          <!-- Macro Volume Sparkline -->
          <line
            :x1="VIEW_W * 0.56"
            :y1="VIEW_H * 0.888"
            :x2="VIEW_W * 0.915"
            :y2="VIEW_H * 0.888"
            stroke="var(--border-hairline)"
            stroke-width="0.9"
          />
          <path
            v-if="sparklinePath"
            :d="sparklinePath"
            fill="none"
            stroke="var(--accent-terracotta)"
            stroke-width="1.3"
            stroke-linejoin="round"
          />
          <text
            :x="VIEW_W * 0.56"
            :y="VIEW_H * 0.822 - 8"
            class="annotated-spark-label tabular-nums"
          >
            PEAK VOLUME · {{ data.fingerprintMetrics.peakBucketLabel }} ({{ data.fingerprintMetrics.peakBucketMinutes.toLocaleString('en-US') }}m)
          </text>
        </g>

        <!-- Optional Toggleable Archival Colophon Legend -->
        <g v-if="legendMode !== 'minimal' && legendRows.length > 0" class="poster-svg-legend">
          <line
            :x1="VIEW_W / 2 - POSTER_LAYOUT.legendRuleHalfWidthPx"
            :y1="(legendMode === 'annotated' ? VIEW_H * 0.922 : VIEW_H * POSTER_LAYOUT.legendTopYFrac) - POSTER_LAYOUT.legendRuleOffsetPx"
            :x2="VIEW_W / 2 + POSTER_LAYOUT.legendRuleHalfWidthPx"
            :y2="(legendMode === 'annotated' ? VIEW_H * 0.922 : VIEW_H * POSTER_LAYOUT.legendTopYFrac) - POSTER_LAYOUT.legendRuleOffsetPx"
            stroke="var(--border-hairline)"
            stroke-width="1"
          />
          <foreignObject
            :x="VIEW_W * 0.06"
            :y="(legendMode === 'annotated' ? VIEW_H * 0.922 : VIEW_H * POSTER_LAYOUT.legendTopYFrac) - 4"
            :width="VIEW_W * 0.88"
            height="96"
          >
            <div xmlns="http://www.w3.org/1999/xhtml" class="svg-colophon-wrap">
              <div
                v-for="(row, rIdx) in legendRows"
                :key="rIdx"
                class="svg-colophon-row tabular-nums"
              >
                <span
                  v-for="entry in row"
                  :key="entry.rank"
                  class="svg-colophon-item"
                >
                  <span
                    class="svg-colophon-dot"
                    :style="{ backgroundColor: entry.colorHex }"
                  />
                  <span>{{ entry.text }}</span>
                </span>
              </div>
            </div>
          </foreignObject>
        </g>
      </svg>
    </figure>

    <!-- Floating Archival Inspection Placard (docks cleanly inside poster bottom on touch/mobile so it never overflows) -->
    <Transition name="loupe-fade">
      <div
        v-if="activeInspection"
        class="poster-loupe-card"
        :class="{ 'is-touch-docked': isTouchPinned || (!hoverInspection && Boolean(sweepInspection)) }"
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

        <span class="loupe-zone-tag">
          {{ activeInspection.zoneTag }}
        </span>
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
  background-color: var(--bg-paper);
  border: 1px solid var(--border-hairline);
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
  fill: var(--ink-primary);
}

.poster-svg-footer {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 19.5px;
  letter-spacing: 0.08em;
  fill: var(--ink-primary);
}

.poster-svg-date-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 14.5px;
  letter-spacing: 0.06em;
  fill: var(--ink-primary);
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
  fill: var(--ink-muted);
  fill-opacity: 0.78;
}

.annotated-callout-title {
  font-family: var(--font-serif);
  font-weight: 500;
  font-size: 11.5px;
  letter-spacing: 0.06em;
  fill: var(--ink-primary);
}

.annotated-callout-line,
.annotated-gauge-pct,
.annotated-spark-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 11px;
  fill: var(--ink-muted);
}

.annotated-gauge-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 12.5px;
  fill: var(--ink-primary);
}

.svg-colophon-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding-top: 5px;
  font-family: var(--font-serif);
  font-size: 14.5px;
  color: var(--ink-muted);
}

.svg-colophon-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  white-space: nowrap;
}

.svg-colophon-item {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.svg-colophon-dot {
  width: 9.2px;
  height: 9.2px;
  border-radius: 50%;
  opacity: 0.88;
  flex-shrink: 0;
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
  will-change: transform, left, top;
  transition:
    transform 0.12s var(--ease-out-expo),
    opacity 0.14s var(--ease-out-expo),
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
  font-size: 0.765rem;
  line-height: 1.48;
  color: var(--ink-muted);
}

.loupe-zone-tag {
  display: inline-block;
  margin-top: 7px;
  font-size: 0.6875rem;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.loupe-fade-enter-active,
.loupe-fade-leave-active {
  transition: opacity 0.14s var(--ease-out-expo);
}

.loupe-fade-enter-from,
.loupe-fade-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .poster-loupe-card {
    position: relative;
    left: auto !important;
    right: auto !important;
    bottom: auto !important;
    top: auto !important;
    width: 100%;
    margin-top: 10px;
    padding: 12px 14px;
    transform: none !important;
    pointer-events: auto;
  }

  .loupe-close-btn {
    width: 36px;
    height: 36px;
    margin: -6px -6px -6px 0;
  }
}
</style>
