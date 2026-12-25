<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useThemeMode } from '~/composables/useThemeMode'
import { createDemoArchive } from '~/utils/adapters/demo'
import {
  aggregatePosterData,
  applyPosterPresentation,
  type AggregatedPosterData,
} from '~/utils/poster/aggregate'
import { renderVinylArtwork } from '~/utils/poster/renderVinylPoster'

let cachedBasePreviewData: AggregatedPosterData | null = null

function getBasePreviewData(): AggregatedPosterData {
  if (!cachedBasePreviewData) {
    cachedBasePreviewData = aggregatePosterData(createDemoArchive(), 2026, 'artists', 'light')
  }
  return cachedBasePreviewData
}

const props = defineProps<{
  /** Speed up subtle rotation when dropzone is hovered, dragged over, or actively parsing */
  accelerated?: boolean
}>()

const { resolvedTheme } = useThemeMode()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const rotorRef = ref<HTMLElement | null>(null)

let rafId: number | null = null
let angleDeg = 0
let currentVelocityPer60HzFrame = 0.05
let lastTimestamp = 0
let prefersReducedMotion = false
let mediaQuery: MediaQueryList | null = null
let isUnmounted = false

function drawPreviewDisc(): void {
  const canvas = canvasRef.value
  if (!canvas) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const logicalSize = 960
  const targetPx = Math.round(logicalSize * dpr)

  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx
    canvas.height = targetPx
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const previewData = applyPosterPresentation(getBasePreviewData(), resolvedTheme.value)

  renderVinylArtwork(ctx, previewData, {
    width: targetPx,
    mode: 'disc-only',
    theme: resolvedTheme.value,
    paperGrain: false,
    includeTypographyAndTicks: true,
  })
}

function tick(now: number): void {
  if (prefersReducedMotion || document.hidden) {
    rafId = null
    return
  }

  const dtFrames = lastTimestamp > 0 ? Math.min(3, (now - lastTimestamp) / 16.6667) : 1
  lastTimestamp = now

  const targetVelocity = props.accelerated ? 0.22 : 0.05
  currentVelocityPer60HzFrame +=
    (targetVelocity - currentVelocityPer60HzFrame) * Math.min(1, 0.06 * dtFrames)
  angleDeg = (angleDeg + currentVelocityPer60HzFrame * dtFrames) % 360

  if (rotorRef.value) {
    rotorRef.value.style.transform = `rotate(${angleDeg.toFixed(3)}deg)`
  }

  rafId = window.requestAnimationFrame(tick)
}

function startLoopIfAllowed(): void {
  if (prefersReducedMotion || document.hidden || rafId !== null) return
  lastTimestamp = 0
  rafId = window.requestAnimationFrame(tick)
}

function stopLoop(): void {
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
}

function handleMotionPreferenceChange(e: MediaQueryListEvent | MediaQueryList): void {
  prefersReducedMotion = e.matches
  if (prefersReducedMotion) {
    stopLoop()
  } else {
    startLoopIfAllowed()
  }
}

function handleVisibilityChange(): void {
  if (document.hidden) {
    stopLoop()
  } else {
    startLoopIfAllowed()
  }
}

onMounted(async () => {
  isUnmounted = false
  drawPreviewDisc()

  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  prefersReducedMotion = mediaQuery.matches
  mediaQuery.addEventListener('change', handleMotionPreferenceChange)
  document.addEventListener('visibilitychange', handleVisibilityChange)

  startLoopIfAllowed()

  if (document.fonts?.ready) {
    await document.fonts.ready
    if (!isUnmounted) {
      drawPreviewDisc()
    }
  }
})

watch(resolvedTheme, () => {
  drawPreviewDisc()
})

onBeforeUnmount(() => {
  isUnmounted = true
  stopLoop()
  mediaQuery?.removeEventListener('change', handleMotionPreferenceChange)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<template>
  <div class="ambient-disc-stage" aria-hidden="true">
    <div ref="rotorRef" class="ambient-disc-rotor">
      <canvas ref="canvasRef" class="ambient-disc-canvas" />
    </div>
  </div>
</template>

<style scoped>
.ambient-disc-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
}

.ambient-disc-rotor {
  width: min(92vh, 880px);
  height: min(92vh, 880px);
  flex-shrink: 0;
  transform-origin: 50% 50%;
  will-change: transform;
  margin-left: 4%;
}

.ambient-disc-canvas {
  width: 100%;
  height: 100%;
  display: block;
}

@media (max-width: 899px) {
  .ambient-disc-stage {
    justify-content: center;
    align-items: flex-start;
    height: 290px;
  }

  .ambient-disc-rotor {
    width: min(126vw, 560px);
    height: min(126vw, 560px);
    margin-left: 0;
    margin-top: 12px;
  }
}

@media (max-width: 640px) {
  .ambient-disc-stage {
    height: 240px;
  }

  .ambient-disc-rotor {
    width: min(118vw, 480px);
    height: min(118vw, 480px);
    margin-top: 10px;
  }
}
</style>
