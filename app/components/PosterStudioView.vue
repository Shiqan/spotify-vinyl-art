<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useFileDrop } from '~/composables/useFileDrop'
import { getAcceptedFileExtensions } from '~/utils/adapters/registry'
import type { NormalizedArchive } from '~/utils/adapters/types'
import type {
  AggregatedPosterData,
  GroupingDimension,
  TimeScope,
} from '~/utils/poster/aggregate'
import {
  POSTER_FORMATS,
  POSTER_FORMAT_LIST,
  type CenterLabelStyle,
  type LegendMode,
  type PosterFormat,
} from '~/utils/poster/layout'
import { exportPosterSvg } from '~/utils/poster/exportPosterSvg'
import { exportHighResPosterPng } from '~/utils/poster/renderVinylPoster'

const props = defineProps<{
  archive: NormalizedArchive
  posterData: AggregatedPosterData
  selectedScope: TimeScope
  selectedGrouping: GroupingDimension
  legendMode: LegendMode
  centerStyle?: CenterLabelStyle
  selectedFormat: PosterFormat
  customTitle: string
  defaultPosterTitle: string
  isParsing: boolean
  parseStatusMessage: string
  parseErrorMessage: string
}>()

const emit = defineEmits<{
  'update:selectedScope': [scope: TimeScope]
  'update:selectedGrouping': [grouping: GroupingDimension]
  'update:legendMode': [mode: LegendMode]
  'update:centerStyle': [style: CenterLabelStyle]
  'update:selectedFormat': [format: PosterFormat]
  'update:customTitle': [title: string]
  replaceFiles: [files: FileList | File[]]
  cancelParsing: []
  dismissError: []
  clearData: []
}>()

const isMenuCollapsed = ref(false)
const isExporting = ref(false)
const exportProgressPercent = ref(0)
const exportProgressMessage = ref('')
const isExportingSvg = ref(false)
const exportError = ref('')
const exportSuccess = ref('')
const isConfirmingClear = ref(false)
const hoveredRankIdx = ref<number | null>(null)
const pinnedRankIdx = ref<number | null>(null)
let clearConfirmTimerId: number | null = null
let exportSuccessTimerId: number | null = null
let activeExportAbortController: AbortController | null = null

const {
  isDraggingOver,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
} = useFileDrop({
  isDisabled: () => props.isParsing,
  onDropFiles: (files) => {
    exportError.value = ''
    emit('replaceFiles', files)
  },
})

const formatSpec = computed(() => POSTER_FORMATS[props.selectedFormat])
const highlightedRankIdx = computed<number | null>(
  () => hoveredRankIdx.value ?? pinnedRankIdx.value,
)

const replaceInputRef = ref<HTMLInputElement | null>(null)
const collapseBtnRef = ref<HTMLButtonElement | null>(null)
const expandBtnRef = ref<HTMLButtonElement | null>(null)
const acceptedExts = getAcceptedFileExtensions()

const reversedYears = computed(() => [...props.archive.availableYears].reverse())
const useCompactYearSelect = computed(() => props.archive.availableYears.length > 4)
const selectedYearModel = computed<number | null>(() =>
  typeof props.selectedScope === 'number' ? props.selectedScope : null,
)

const legendModeHint = computed(() => {
  if (props.legendMode === 'minimal') {
    return 'Try Annotated to reveal ring callouts & listening gauges.'
  }
  if (props.legendMode === 'colophon') {
    return 'Prints the Top-5 ink key beneath the stat footer.'
  }
  return 'Includes ring callouts, fingerprint gauges & peak sparkline.'
})

const activeCenterStyle = computed<CenterLabelStyle>(() => props.centerStyle ?? 'clock')

const centerStyleHint = computed(() =>
  activeCenterStyle.value === 'clock'
    ? '24-hour circadian listening rhythm around the spindle.'
    : 'Archival pressing metadata & curved catalog lettering.',
)

const secondDimensionLabel = computed(() =>
  props.archive.hasAlbumMetadata ? 'Top Albums' : 'Top Tracks',
)

const activeDimensionHeading = computed(() => {
  if (props.posterData.effectiveGrouping === 'artists') return 'Top 5 Artists'
  if (props.posterData.effectiveGrouping === 'albums') return 'Top 5 Albums'
  return 'Top 5 Tracks'
})

const activeErrorMessage = computed(() => exportError.value || props.parseErrorMessage)

watch(
  () => [
    props.selectedScope,
    props.selectedGrouping,
    props.legendMode,
    props.selectedFormat,
    props.archive,
  ],
  () => {
    exportError.value = ''
    exportSuccess.value = ''
    cancelClearConfirm()
    hoveredRankIdx.value = null
    pinnedRankIdx.value = null
  },
)

function onYearSelectChange(year: number): void {
  emit('update:selectedScope', year)
}

function showExportSuccess(message: string): void {
  exportSuccess.value = message
  if (exportSuccessTimerId !== null) {
    window.clearTimeout(exportSuccessTimerId)
  }
  exportSuccessTimerId = window.setTimeout(() => {
    exportSuccess.value = ''
    exportSuccessTimerId = null
  }, 3500)
}

function cancelClearConfirm(): void {
  isConfirmingClear.value = false
  if (clearConfirmTimerId !== null) {
    window.clearTimeout(clearConfirmTimerId)
    clearConfirmTimerId = null
  }
}

function handleClearDataClick(): void {
  if (props.archive.isDemo) {
    emit('clearData')
    return
  }
  if (isConfirmingClear.value) {
    cancelClearConfirm()
    emit('clearData')
    return
  }
  isConfirmingClear.value = true
  clearConfirmTimerId = window.setTimeout(() => {
    cancelClearConfirm()
  }, 5000)
}

function togglePinnedRank(rankIdx: number): void {
  pinnedRankIdx.value = pinnedRankIdx.value === rankIdx ? null : rankIdx
}

function clearRankHighlight(): void {
  hoveredRankIdx.value = null
  pinnedRankIdx.value = null
}

function dismissAllErrors(): void {
  exportError.value = ''
  emit('dismissError')
}

async function toggleMenu(restoreFocus = false): Promise<void> {
  isMenuCollapsed.value = !isMenuCollapsed.value
  if (restoreFocus) {
    await nextTick()
    if (isMenuCollapsed.value) {
      expandBtnRef.value?.focus()
    } else {
      collapseBtnRef.value?.focus()
    }
  }
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.defaultPrevented) return
  if (e.key === 'Escape') {
    if (isConfirmingClear.value) {
      cancelClearConfirm()
      return
    }
    if (pinnedRankIdx.value !== null) {
      clearRankHighlight()
      return
    }
  }
  if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  ) {
    return
  }
  e.preventDefault()
  toggleMenu(true)
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  cancelClearConfirm()
  activeExportAbortController?.abort()
  activeExportAbortController = null
  if (exportSuccessTimerId !== null) {
    window.clearTimeout(exportSuccessTimerId)
    exportSuccessTimerId = null
  }
  window.removeEventListener('keydown', handleKeydown)
})

function formatDuration(minutes: number): string {
  if (minutes >= 600) {
    return `${(minutes / 60).toFixed(1)} hrs`
  }
  return `${minutes.toLocaleString('en-US')} min`
}

function cancelPngExport(): void {
  activeExportAbortController?.abort()
}

async function handleDownloadPng(): Promise<void> {
  if (isExporting.value) return
  const controller = new AbortController()
  activeExportAbortController = controller
  isExporting.value = true
  exportProgressPercent.value = 4
  exportProgressMessage.value = 'Starting PNG export…'
  exportError.value = ''
  exportSuccess.value = ''
  try {
    await exportHighResPosterPng(
      props.posterData,
      props.legendMode,
      props.selectedFormat,
      activeCenterStyle.value,
      {
        signal: controller.signal,
        onProgress: ({ percent, message }) => {
          if (activeExportAbortController !== controller) return
          exportProgressPercent.value = percent
          exportProgressMessage.value = message
        },
      },
    )
    const quality = props.selectedFormat === 'wallpaper-9-16' ? '4K' : '300-DPI'
    showExportSuccess(`Saved ${quality} PNG`)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      exportError.value = 'PNG export cancelled.'
    } else {
      exportError.value =
        err instanceof Error ? err.message : 'Could not render high-resolution PNG.'
    }
  } finally {
    if (activeExportAbortController === controller) {
      activeExportAbortController = null
    }
    isExporting.value = false
    exportProgressPercent.value = 0
    exportProgressMessage.value = ''
  }
}

async function handleDownloadSvg(): Promise<void> {
  if (isExportingSvg.value) return
  isExportingSvg.value = true
  exportError.value = ''
  exportSuccess.value = ''
  try {
    await exportPosterSvg(props.posterData, {
      format: props.selectedFormat,
      legendMode: props.legendMode,
      centerStyle: activeCenterStyle.value,
    })
    showExportSuccess('Saved SVG')
  } catch (err) {
    exportError.value =
      err instanceof Error ? err.message : 'Could not generate vector SVG.'
  } finally {
    isExportingSvg.value = false
  }
}

function onCustomTitleInput(e: Event): void {
  emit('update:customTitle', (e.target as HTMLInputElement).value)
}

function triggerReplaceUpload(): void {
  if (props.isParsing) return
  exportError.value = ''
  replaceInputRef.value?.click()
}

function onReplaceChange(e: Event): void {
  const input = e.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    exportError.value = ''
    emit('replaceFiles', input.files)
    input.value = ''
  }
}
</script>

<template>
  <div
    class="studio-shell"
    :class="{
      'is-menu-collapsed': isMenuCollapsed,
      'is-dragging-file': isDraggingOver,
    }"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent="onDragOver"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <aside
      id="press-ledger-panel"
      class="press-ledger"
      aria-label="Poster configuration"
      :aria-hidden="isMenuCollapsed || undefined"
      :inert="isMenuCollapsed || undefined"
    >
      <div class="press-ledger-inner">
        <div class="ledger-header">
          <div class="ledger-title-row">
            <h1 class="ledger-title">How Your Years Sounded</h1>
            <div class="ledger-header-controls">
              <ThemeToggleButton class="mobile-studio-theme-btn" />
              <button
                ref="collapseBtnRef"
                type="button"
                class="collapse-menu-btn"
                :aria-expanded="!isMenuCollapsed"
                aria-controls="press-ledger-panel"
                aria-label="Collapse options menu"
                title="Collapse options ([)"
                @click="toggleMenu(true)"
              >
                <svg
                  class="collapse-icon-desktop"
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <rect
                    x="1.75"
                    y="2.25"
                    width="12.5"
                    height="11.5"
                    rx="1.75"
                    stroke="currentColor"
                    stroke-width="1.2"
                  />
                  <line
                    x1="5.75"
                    y1="2.5"
                    x2="5.75"
                    y2="13.5"
                    stroke="currentColor"
                    stroke-width="1.2"
                  />
                  <path
                    d="M10.25 6.25L8.25 8L10.25 9.75"
                    stroke="currentColor"
                    stroke-width="1.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg
                  class="collapse-icon-mobile"
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    d="M4 6.25L8 10.25L12 6.25"
                    stroke="currentColor"
                    stroke-width="1.3"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>

          <div class="ledger-source-row">
            <p class="ledger-source tabular-nums" :title="archive.sourceLabel">
              {{ archive.sourceLabel }}
            </p>
            <div class="ledger-source-actions">
              <template v-if="isConfirmingClear">
                <button
                  type="button"
                  class="text-action-btn confirm-danger-btn"
                  :disabled="isParsing"
                  @click="handleClearDataClick"
                >
                  Confirm?
                </button>
                <button
                  type="button"
                  class="text-action-btn"
                  :disabled="isParsing"
                  @click="cancelClearConfirm"
                >
                  Cancel
                </button>
              </template>
              <button
                v-else
                type="button"
                class="text-action-btn danger-subtle clear-data-btn"
                :disabled="isParsing"
                @click="handleClearDataClick"
              >
                <svg
                  class="clear-data-icon"
                  width="11"
                  height="11"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                    stroke="currentColor"
                    stroke-width="1.25"
                    stroke-linecap="round"
                  />
                </svg>
                <span>{{ archive.isDemo ? 'Exit demo' : 'Clear data' }}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="mobile-warning-note" role="note">
          <svg
            class="mobile-warning-icon"
            width="15"
            height="15"
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M8 2.25L14.25 13H1.75L8 2.25Z"
              stroke="currentColor"
              stroke-width="1.2"
              stroke-linejoin="round"
            />
            <line
              x1="8"
              y1="6.25"
              x2="8"
              y2="9.35"
              stroke="currentColor"
              stroke-width="1.25"
              stroke-linecap="round"
            />
            <circle cx="8" cy="11.25" r="0.7" fill="currentColor" />
          </svg>
          <p class="mobile-warning-text">
            <strong>Best on desktop.</strong> This studio isn&rsquo;t designed for mobile screens&mdash;fine controls, inspection, and high-res exports may feel cramped or slow here.
          </p>
        </div>

        <section class="ledger-section" aria-labelledby="scope-heading">
          <h2 id="scope-heading" class="ledger-label">Pressing period</h2>
          <div class="year-pills" role="group" aria-labelledby="scope-heading">
            <button
              v-if="archive.availableYears.length > 1"
              type="button"
              class="pill-button"
              :class="{ 'is-active': selectedScope === 'all' }"
              :aria-pressed="selectedScope === 'all'"
              @click="emit('update:selectedScope', 'all')"
            >
              All Years
            </button>
            <template v-if="!useCompactYearSelect">
              <button
                v-for="year in reversedYears"
                :key="year"
                type="button"
                class="pill-button tabular-nums"
                :class="{ 'is-active': selectedScope === year }"
                :aria-pressed="selectedScope === year"
                @click="emit('update:selectedScope', year)"
              >
                {{ year }}
              </button>
            </template>
            <YearSelectDropdown
              v-else
              :years="reversedYears"
              :model-value="selectedYearModel"
              placeholder="Year"
              @update:model-value="onYearSelectChange"
            />
          </div>
        </section>

        <section class="ledger-section" aria-labelledby="grouping-heading">
          <h2 id="grouping-heading" class="ledger-label">Inner groove encoding</h2>
          <div class="segmented-toggle" role="group" aria-labelledby="grouping-heading">
            <button
              type="button"
              class="segment-btn"
              :class="{ 'is-active': selectedGrouping === 'artists' }"
              :aria-pressed="selectedGrouping === 'artists'"
              @click="emit('update:selectedGrouping', 'artists')"
            >
              Top Artists
            </button>
            <button
              type="button"
              class="segment-btn"
              :class="{ 'is-active': selectedGrouping === 'albums' }"
              :aria-pressed="selectedGrouping === 'albums'"
              @click="emit('update:selectedGrouping', 'albums')"
            >
              {{ secondDimensionLabel }}
            </button>
          </div>
        </section>

        <section class="ledger-section" aria-labelledby="legend-heading">
          <h2 id="legend-heading" class="ledger-label">Printed legend</h2>
          <div class="segmented-toggle segmented-toggle-3" role="group" aria-labelledby="legend-heading">
            <button
              type="button"
              class="segment-btn"
              :class="{ 'is-active': legendMode === 'minimal' }"
              :aria-pressed="legendMode === 'minimal'"
              @click="emit('update:legendMode', 'minimal')"
            >
              Minimal
            </button>
            <button
              type="button"
              class="segment-btn"
              :class="{ 'is-active': legendMode === 'colophon' }"
              :aria-pressed="legendMode === 'colophon'"
              @click="emit('update:legendMode', 'colophon')"
            >
              Colophon
            </button>
            <button
              type="button"
              class="segment-btn"
              :class="{ 'is-active': legendMode === 'annotated' }"
              :aria-pressed="legendMode === 'annotated'"
              @click="emit('update:legendMode', 'annotated')"
            >
              Annotated
            </button>
          </div>
          <p class="ledger-hint">{{ legendModeHint }}</p>
        </section>

        <section class="ledger-section" aria-labelledby="center-style-heading">
          <h2 id="center-style-heading" class="ledger-label">Center label</h2>
          <div class="segmented-toggle" role="group" aria-labelledby="center-style-heading">
            <button
              type="button"
              class="segment-btn"
              :class="{ 'is-active': activeCenterStyle === 'clock' }"
              :aria-pressed="activeCenterStyle === 'clock'"
              @click="emit('update:centerStyle', 'clock')"
            >
              24h Clock
            </button>
            <button
              type="button"
              class="segment-btn"
              :class="{ 'is-active': activeCenterStyle === 'label' }"
              :aria-pressed="activeCenterStyle === 'label'"
              @click="emit('update:centerStyle', 'label')"
            >
              Pressing Label
            </button>
          </div>
          <p class="ledger-hint">{{ centerStyleHint }}</p>
        </section>

        <section class="ledger-section" aria-labelledby="format-heading">
          <h2 id="format-heading" class="ledger-label">Print format</h2>
          <div class="segmented-toggle segmented-toggle-3" role="group" aria-labelledby="format-heading">
            <button
              v-for="fmt in POSTER_FORMAT_LIST"
              :key="fmt.id"
              type="button"
              class="segment-btn tabular-nums"
              :class="{ 'is-active': selectedFormat === fmt.id }"
              :aria-pressed="selectedFormat === fmt.id"
              :title="fmt.label"
              @click="emit('update:selectedFormat', fmt.id)"
            >
              {{ fmt.shortLabel }}
            </button>
          </div>
        </section>

        <section class="ledger-section" aria-labelledby="poster-title-heading">
          <label id="poster-title-heading" for="poster-title-input" class="ledger-label">
            Poster title
          </label>
          <div class="title-input-wrap">
            <input
              id="poster-title-input"
              type="text"
              class="poster-title-input"
              maxlength="48"
              :value="customTitle"
              :placeholder="defaultPosterTitle"
              aria-label="Custom poster title"
              @input="onCustomTitleInput"
            />
            <button
              v-if="customTitle.trim().length > 0"
              type="button"
              class="title-clear-btn"
              aria-label="Reset to default poster title"
              title="Reset to default title"
              @click="emit('update:customTitle', '')"
            >
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path
                  d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                  stroke="currentColor"
                  stroke-width="1.2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>
        </section>

        <section class="ledger-section ink-key-section" aria-labelledby="ink-key-heading">
          <div class="ink-key-header">
            <h2 id="ink-key-heading" class="ledger-label no-margin">
              {{ activeDimensionHeading }}
            </h2>
            <button
              v-if="pinnedRankIdx !== null"
              type="button"
              class="ink-reset-btn"
              @click="clearRankHighlight"
            >
              Show all
            </button>
            <span v-else class="ledger-meta tabular-nums">
              <span class="hint-desktop">Click to isolate</span>
              <span class="hint-touch">Tap to isolate</span>
              · {{ posterData.totalPlays.toLocaleString('en-US') }} plays
            </span>
          </div>

          <ol
            v-if="posterData.topEntities.length > 0"
            class="ink-key-list"
            @pointerleave="hoveredRankIdx = null"
          >
            <li
              v-for="(entity, idx) in posterData.topEntities"
              :key="entity.key"
              class="ink-key-row"
            >
              <button
                type="button"
                class="ink-key-item"
                :class="{
                  'is-highlighted': highlightedRankIdx === idx,
                  'is-pinned': pinnedRankIdx === idx,
                  'is-dimmed': highlightedRankIdx !== null && highlightedRankIdx !== idx,
                }"
                :aria-pressed="pinnedRankIdx === idx"
                :title="`Click to isolate ${entity.label} on the record`"
                @pointerenter="hoveredRankIdx = idx"
                @focus="hoveredRankIdx = idx"
                @blur="hoveredRankIdx = null"
                @click="togglePinnedRank(idx)"
              >
                <span
                  class="ink-swatch"
                  :style="{ backgroundColor: entity.colorHex }"
                  :title="entity.inkName"
                />
                <div class="ink-entity-copy">
                  <span class="ink-entity-name" :title="entity.label">{{ entity.label }}</span>
                  <span v-if="entity.sublabel" class="ink-entity-sub" :title="entity.sublabel">
                    {{ entity.sublabel }}
                  </span>
                </div>
                <span class="ink-entity-time tabular-nums">
                  {{ formatDuration(entity.minutes) }}
                </span>
              </button>
            </li>
          </ol>

          <p v-else class="empty-period-note">
            No qualifying plays recorded in this period.
          </p>
        </section>

        <div class="ledger-actions">
          <div class="export-btn-group">
            <button
              type="button"
              class="export-btn"
              :disabled="isExporting || isParsing"
              @click="handleDownloadPng"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M8 2.25V10.25M8 10.25L4.75 7M8 10.25L11.25 7M2.75 13H13.25"
                  stroke="currentColor"
                  stroke-width="1.25"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span>
                {{ isExporting ? 'Pressing PNG…' : formatSpec.pngButtonLabel }}
              </span>
            </button>

            <button
              type="button"
              class="export-svg-btn"
              :disabled="isExportingSvg || isParsing"
              title="Download scalable vector SVG for print shops or editing"
              @click="handleDownloadSvg"
            >
              <span>{{ isExportingSvg ? '…' : 'SVG' }}</span>
            </button>
          </div>

          <p class="export-spec tabular-nums">
            {{ formatSpec.exportSpecLabel }}
          </p>

          <Transition name="studio-feedback">
            <div v-if="isExporting" class="export-progress-box" aria-live="polite">
              <div class="export-progress-header">
                <span class="export-progress-label">
                  {{ exportProgressMessage || 'Pressing PNG…' }}
                </span>
                <span class="export-progress-meta tabular-nums">
                  {{ Math.round(exportProgressPercent) }}%
                </span>
              </div>
              <div
                class="export-progress-track"
                role="progressbar"
                :aria-valuenow="Math.round(exportProgressPercent)"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-label="PNG export progress"
              >
                <div
                  class="export-progress-fill"
                  :style="{ width: `${Math.max(4, Math.min(100, exportProgressPercent))}%` }"
                />
              </div>
              <button
                type="button"
                class="export-cancel-btn"
                @click="cancelPngExport"
              >
                Cancel export
              </button>
            </div>
          </Transition>

          <Transition name="studio-feedback">
            <p v-if="exportSuccess" class="export-success" aria-live="polite">
              {{ exportSuccess }}
            </p>
          </Transition>

          <Transition name="studio-feedback">
            <div v-if="isParsing && parseStatusMessage" class="studio-status-row">
              <span class="studio-status tabular-nums" aria-live="polite">
                {{ parseStatusMessage }}
              </span>
              <button
                type="button"
                class="text-action-btn danger-subtle"
                @click="emit('cancelParsing')"
              >
                Cancel
              </button>
            </div>
          </Transition>

          <Transition name="studio-feedback">
            <div v-if="activeErrorMessage" class="studio-error-row" role="alert">
              <p class="export-error">{{ activeErrorMessage }}</p>
              <button
                type="button"
                class="dismiss-studio-error-btn"
                aria-label="Dismiss notice"
                @click="dismissAllErrors"
              >
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                    stroke="currentColor"
                    stroke-width="1.2"
                    stroke-linecap="round"
                  />
                </svg>
              </button>
            </div>
          </Transition>

          <div class="secondary-actions">
            <input
              ref="replaceInputRef"
              type="file"
              class="visually-hidden"
              aria-label="Replace Spotify JSON or ZIP files"
              multiple
              :accept="acceptedExts"
              @change="onReplaceChange"
            />
            <button
              type="button"
              class="text-action-btn"
              :disabled="isParsing"
              @click="triggerReplaceUpload"
            >
              {{ isDraggingOver ? 'Drop archive to load' : 'Upload new archive' }}
            </button>
          </div>
        </div>
      </div>
    </aside>

    <main class="poster-exhibition">
      <Transition name="floating-bar">
        <div v-if="isMenuCollapsed" class="collapsed-floating-bar">
          <button
            ref="expandBtnRef"
            type="button"
            class="expand-menu-pill"
            :aria-expanded="!isMenuCollapsed"
            aria-controls="press-ledger-panel"
            title="Expand options ([)"
            @click="toggleMenu(true)"
          >
            <svg
              class="collapse-icon-desktop"
              width="15"
              height="15"
              viewBox="0 0 16 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <rect
                x="1.75"
                y="2.25"
                width="12.5"
                height="11.5"
                rx="1.75"
                stroke="currentColor"
                stroke-width="1.2"
              />
              <line
                x1="5.75"
                y1="2.5"
                x2="5.75"
                y2="13.5"
                stroke="currentColor"
                stroke-width="1.2"
              />
              <path
                d="M8.5 6.25L10.5 8L8.5 9.75"
                stroke="currentColor"
                stroke-width="1.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <svg
              class="collapse-icon-mobile"
              width="15"
              height="15"
              viewBox="0 0 16 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M4 9.75L8 5.75L12 9.75"
                stroke="currentColor"
                stroke-width="1.3"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>Options</span>
          </button>

          <ThemeToggleButton floating class="mobile-studio-theme-btn" />
        </div>
      </Transition>

      <div
        class="poster-frame-holder"
        :style="{ '--poster-aspect': String(formatSpec.aspectRatio) }"
      >
        <PosterCanvasStage
          :data="posterData"
          :legend-mode="legendMode"
          :center-style="activeCenterStyle"
          :format="selectedFormat"
          :highlighted-rank-idx="highlightedRankIdx"
        />
        <p class="inspection-hint">
          <span class="hint-desktop">Hover or tap any ring or groove on the record to inspect its meaning</span>
          <span class="hint-touch">Tap any ring or groove on the record to inspect its meaning</span>
        </p>
      </div>
    </main>
  </div>
</template>

<style scoped>
.studio-shell {
  height: 100dvh;
  overflow: hidden;
  display: grid;
  grid-template-columns: 336px 1fr;
  background-color: var(--bg-paper);
  transition:
    grid-template-columns 0.38s var(--ease-out-expo),
    background-color 0.22s var(--ease-out-expo);
}

.studio-shell.is-menu-collapsed {
  grid-template-columns: 0px 1fr;
}

.studio-shell.is-dragging-file {
  outline: 2px dashed var(--accent-terracotta);
  outline-offset: -10px;
}

.press-ledger {
  height: 100dvh;
  overflow-y: auto;
  overflow-x: hidden;
  border-right: 1px solid var(--border-hairline);
  background-color: var(--bg-paper);
  transition:
    border-color 0.3s var(--ease-out-expo),
    background-color 0.22s var(--ease-out-expo);
}

.studio-shell.is-menu-collapsed .press-ledger {
  overflow: hidden;
  border-right-color: transparent;
  pointer-events: none;
}

.press-ledger-inner {
  width: 336px;
  min-width: 336px;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  padding: 22px 24px 0;
  opacity: 1;
  transform: translateX(0);
  transition:
    opacity 0.28s var(--ease-out-expo),
    transform 0.36s var(--ease-out-expo);
}

.studio-shell.is-menu-collapsed .press-ledger-inner {
  opacity: 0;
  transform: translateX(-20px);
  transition:
    opacity 0.16s var(--ease-out-expo),
    transform 0.24s var(--ease-out-expo);
}

.ledger-header {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border-hairline);
}

.ledger-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.ledger-header-controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding-top: 2px;
}

.mobile-studio-theme-btn {
  display: none;
}

.ledger-title {
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 1.65rem;
  line-height: 1.12;
  margin: 0;
  color: var(--ink-primary);
  text-wrap: balance;
}

.collapse-menu-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--border-control);
  border-radius: 6px;
  background-color: transparent;
  color: var(--ink-muted);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    color 0.18s var(--ease-out-expo),
    border-color 0.18s var(--ease-out-expo),
    background-color 0.18s var(--ease-out-expo);
}

.collapse-icon-mobile {
  display: none;
}

.collapse-menu-btn:hover {
  color: var(--ink-primary);
  border-color: var(--ink-muted);
  background-color: var(--surface-hover-subtle);
}

.collapsed-floating-bar {
  position: absolute;
  top: 24px;
  left: 24px;
  z-index: 12;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.floating-bar-enter-active {
  transition:
    opacity 0.26s var(--ease-out-expo),
    transform 0.28s var(--ease-out-expo);
}

.floating-bar-leave-active {
  transition:
    opacity 0.14s var(--ease-out-expo),
    transform 0.16s var(--ease-out-expo);
}

.floating-bar-enter-from,
.floating-bar-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.expand-menu-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 13px;
  border: 1px solid var(--border-control);
  border-radius: 6px;
  background-color: var(--bg-paper);
  box-shadow: var(--shadow-soft);
  font-size: 0.84375rem;
  color: var(--ink-primary);
  cursor: pointer;
  transition:
    border-color 0.18s var(--ease-out-expo),
    background-color 0.18s var(--ease-out-expo);
}

.expand-menu-pill:hover {
  border-color: var(--ink-muted);
  background-color: var(--bg-paper-elevated);
}

.expand-menu-pill:active,
.collapse-menu-btn:active,
.pill-button:active,
.segment-btn:active,
.export-btn:active:not(:disabled),
.export-svg-btn:active:not(:disabled) {
  transform: scale(0.98);
}

.ledger-source-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.ledger-source {
  margin: 0;
  min-width: 0;
  flex: 1;
  font-size: 0.8125rem;
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ledger-source-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.mobile-warning-note {
  display: none;
  align-items: flex-start;
  gap: 9px;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid var(--border-hairline);
  border-radius: 8px;
  background-color: var(--bg-paper-elevated);
  color: var(--ink-muted);
}

.mobile-warning-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--accent-terracotta);
}

.mobile-warning-text {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.45;
  color: var(--ink-muted);
}

.mobile-warning-text strong {
  color: var(--ink-primary);
  font-weight: 500;
}

.hint-touch {
  display: none;
}

.clear-data-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.clear-data-icon {
  flex-shrink: 0;
}

.ledger-section {
  padding: 13px 0;
  border-bottom: 1px solid var(--border-hairline);
}

.ledger-label {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
  margin: 0 0 10px 0;
}

.ledger-label.no-margin {
  margin: 0;
}

.year-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pill-button {
  min-height: 32px;
  padding: 5px 11px;
  border: 1px solid var(--border-control);
  border-radius: 6px;
  background-color: transparent;
  font-size: 0.84375rem;
  color: var(--ink-muted);
  cursor: pointer;
  transition:
    background-color 0.18s var(--ease-out-expo),
    color 0.18s var(--ease-out-expo),
    border-color 0.18s var(--ease-out-expo);
}

.pill-button:not(.is-active):hover {
  color: var(--ink-primary);
  border-color: var(--ink-muted);
}

.pill-button.is-active {
  background-color: var(--ink-primary);
  border-color: var(--ink-primary);
  color: var(--bg-paper);
}

.ledger-hint {
  margin: 7px 0 0 0;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--ink-muted);
}

.segmented-toggle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border: 1px solid var(--border-control);
  border-radius: 7px;
  padding: 2px;
  gap: 2px;
}

.segmented-toggle-3 {
  grid-template-columns: 1fr 1fr 1fr;
}

.title-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.poster-title-input {
  width: 100%;
  min-height: 34px;
  padding: 6px 28px 6px 10px;
  border: 1px solid var(--border-control);
  border-radius: 6px;
  background-color: transparent;
  font-family: var(--font-serif);
  font-size: 0.84375rem;
  color: var(--ink-primary);
  transition:
    border-color 0.18s var(--ease-out-expo),
    background-color 0.18s var(--ease-out-expo);
}

.poster-title-input::placeholder {
  color: var(--ink-muted);
  opacity: 0.72;
}

.poster-title-input:hover {
  border-color: var(--ink-muted);
}

.poster-title-input:focus {
  border-color: var(--ink-primary);
  background-color: var(--surface-hover-subtle);
}

.poster-title-input:focus:not(:focus-visible) {
  outline: none;
}

.poster-title-input:focus-visible {
  outline: 1.5px solid var(--accent-terracotta);
  outline-offset: 2px;
}

.title-clear-btn {
  position: absolute;
  right: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}

.title-clear-btn:hover {
  color: var(--ink-primary);
  background-color: var(--surface-hover-subtle);
}

.segment-btn {
  min-height: 32px;
  padding: 6px 10px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  font-size: 0.84375rem;
  color: var(--ink-muted);
  cursor: pointer;
  transition:
    background-color 0.18s var(--ease-out-expo),
    color 0.18s var(--ease-out-expo);
}

.segment-btn:not(.is-active):hover {
  color: var(--ink-primary);
}

.segment-btn.is-active {
  background-color: var(--ink-primary);
  color: var(--bg-paper);
}

.ink-key-section {
  flex: 1;
  border-bottom: 0;
  padding-bottom: 16px;
}

.ink-key-header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 10px;
  margin-bottom: 12px;
}

.ledger-meta {
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.ink-key-list {
  list-style: none;
  margin: 0 -8px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ink-key-row {
  margin: 0;
  padding: 0;
}

.ink-key-item {
  width: 100%;
  display: grid;
  grid-template-columns: 10px 1fr auto;
  align-items: baseline;
  gap: 10px;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  font: inherit;
  font-size: 0.875rem;
  cursor: pointer;
  transition:
    opacity 0.18s var(--ease-out-expo),
    background-color 0.18s var(--ease-out-expo),
    border-color 0.18s var(--ease-out-expo);
}

.ink-key-item:hover,
.ink-key-item.is-highlighted {
  background-color: var(--surface-hover-subtle);
}

.ink-key-item.is-pinned {
  border-color: var(--border-control);
  background-color: var(--surface-hover-subtle);
}

.ink-key-item.is-dimmed {
  opacity: 0.42;
}

.ink-reset-btn {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 0.75rem;
  color: var(--accent-terracotta);
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
}

.ink-reset-btn:hover {
  color: var(--ink-primary);
}

.ink-swatch {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.28);
  transform: translateY(-1px);
  transition: background-color 0.22s var(--ease-out-expo);
}

.ink-entity-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.ink-entity-name {
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ink-entity-sub {
  font-size: 0.75rem;
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ink-entity-time {
  font-size: 0.78125rem;
  color: var(--ink-muted);
  white-space: nowrap;
}

.empty-period-note {
  margin: 0;
  font-size: 0.84375rem;
  color: var(--ink-muted);
}

.ledger-actions {
  position: sticky;
  bottom: 0;
  z-index: 2;
  padding: 14px 0 20px;
  border-top: 1px solid var(--border-hairline);
  background-color: var(--bg-paper);
  transition:
    background-color 0.22s var(--ease-out-expo),
    border-color 0.22s var(--ease-out-expo);
}

.export-btn-group {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
}

.export-btn {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 11px 12px;
  border: 1px solid var(--ink-primary);
  border-radius: 8px;
  background-color: var(--ink-primary);
  color: var(--bg-paper);
  font-size: 0.875rem;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.2s var(--ease-out-expo),
    border-color 0.2s var(--ease-out-expo),
    opacity 0.2s var(--ease-out-expo);
}

.export-btn:hover:not(:disabled) {
  background-color: var(--accent-terracotta);
  border-color: var(--accent-terracotta);
}

.export-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.export-svg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 14px;
  border: 1px solid var(--border-control);
  border-radius: 8px;
  background-color: transparent;
  color: var(--ink-primary);
  font-size: 0.84375rem;
  font-weight: 500;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition:
    background-color 0.18s var(--ease-out-expo),
    border-color 0.18s var(--ease-out-expo),
    color 0.18s var(--ease-out-expo);
}

.export-svg-btn:hover:not(:disabled) {
  border-color: var(--ink-primary);
  background-color: var(--surface-hover-subtle);
}

.export-svg-btn:disabled {
  opacity: 0.5;
  cursor: wait;
}

.export-spec {
  margin: 8px 0 0 0;
  text-align: center;
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.export-progress-box {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.export-progress-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.export-progress-label {
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.export-progress-meta {
  flex-shrink: 0;
}

.export-progress-track {
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background-color: var(--border-hairline);
  overflow: hidden;
}

.export-progress-fill {
  height: 100%;
  border-radius: 999px;
  background-color: var(--accent-terracotta);
  transition: width 0.24s var(--ease-out-expo);
}

.export-cancel-btn {
  align-self: center;
  padding: 2px 6px;
  border: 0;
  background: transparent;
  font-size: 0.75rem;
  color: var(--ink-muted);
  text-decoration: underline;
  text-decoration-color: var(--border-control);
  text-underline-offset: 0.2em;
  cursor: pointer;
}

.export-cancel-btn:hover {
  color: var(--accent-terracotta);
  text-decoration-color: var(--accent-terracotta);
}

.export-success {
  margin: 6px 0 0 0;
  text-align: center;
  font-size: 0.78125rem;
  color: var(--ink-primary);
}

.studio-status-row {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.studio-status {
  font-size: 0.8125rem;
  color: var(--ink-primary);
}

.studio-error-row {
  margin-top: 8px;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 6px;
}

.export-error {
  margin: 0;
  text-align: left;
  font-size: 0.8125rem;
  line-height: 1.42;
  color: var(--accent-terracotta);
}

.dismiss-studio-error-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
  flex-shrink: 0;
}

.dismiss-studio-error-btn:hover {
  color: var(--ink-primary);
  background-color: var(--surface-hover-subtle);
}

.studio-feedback-enter-active {
  transition:
    opacity 0.22s var(--ease-out-expo),
    transform 0.22s var(--ease-out-expo);
}

.studio-feedback-leave-active {
  transition:
    opacity 0.14s var(--ease-out-expo),
    transform 0.14s var(--ease-out-expo);
}

.studio-feedback-enter-from,
.studio-feedback-leave-to {
  opacity: 0;
  transform: translateY(-3px);
}

.secondary-actions {
  margin-top: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.text-action-btn {
  padding: 4px 6px;
  border: 0;
  background: transparent;
  font-size: 0.8125rem;
  color: var(--ink-muted);
  text-decoration: underline;
  text-decoration-color: var(--border-control);
  text-underline-offset: 0.22em;
  cursor: pointer;
  transition:
    color 0.18s var(--ease-out-expo),
    text-decoration-color 0.18s var(--ease-out-expo);
}

.text-action-btn:hover {
  color: var(--ink-primary);
  text-decoration-color: var(--ink-primary);
}

.text-action-btn.danger-subtle:hover {
  color: var(--accent-terracotta);
  text-decoration-color: var(--accent-terracotta);
}

.text-action-btn.confirm-danger-btn {
  color: var(--accent-terracotta);
  text-decoration-color: var(--accent-terracotta);
  font-weight: 500;
}

.action-dot {
  color: var(--border-control);
}

.poster-exhibition {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px 36px;
  height: 100dvh;
  overflow: hidden;
}

.poster-frame-holder {
  width: min(100%, calc((100dvh - 88px) * var(--poster-aspect, 0.75)));
  max-width: 780px;
}

.inspection-hint {
  margin: 10px 0 0 0;
  text-align: center;
  font-size: 0.75rem;
  color: var(--ink-muted);
  text-wrap: balance;
}

@media (max-width: 960px) {
  .studio-shell,
  .studio-shell.is-menu-collapsed {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
    grid-template-columns: 1fr;
  }

  .poster-exhibition {
    order: -1;
    height: auto;
    min-height: auto;
    overflow: visible;
    flex-direction: column;
    padding: max(18px, env(safe-area-inset-top)) 16px 14px;
    transition: padding-top 0.3s var(--ease-out-expo);
  }

  .studio-shell.is-menu-collapsed .poster-exhibition {
    padding-top: max(14px, env(safe-area-inset-top));
    padding-bottom: max(20px, env(safe-area-inset-bottom));
  }

  .collapsed-floating-bar {
    position: static;
    order: 2;
    width: 100%;
    max-width: 540px;
    justify-content: space-between;
    margin-top: 14px;
    margin-bottom: 0;
  }

  .mobile-warning-note {
    display: flex;
  }

  .hint-desktop {
    display: none;
  }

  .hint-touch {
    display: inline;
  }

  .mobile-studio-theme-btn {
    display: inline-flex;
  }

  .floating-bar-enter-from,
  .floating-bar-leave-to {
    transform: translateY(6px);
  }

  .collapse-icon-desktop {
    display: none;
  }

  .collapse-icon-mobile {
    display: block;
  }

  .poster-frame-holder {
    width: 100%;
    max-width: 540px;
  }

  .press-ledger {
    height: auto;
    overflow: hidden;
    display: grid;
    grid-template-rows: 1fr;
    border-right: 0;
    border-top: 1px solid var(--border-hairline);
    transition:
      grid-template-rows 0.34s var(--ease-out-expo),
      border-color 0.26s var(--ease-out-expo),
      background-color 0.22s var(--ease-out-expo);
  }

  .ledger-actions {
    position: static;
    padding: 16px 0 0;
  }

  .studio-shell.is-menu-collapsed .press-ledger {
    grid-template-rows: 0fr;
    border-top-color: transparent;
    transition:
      grid-template-rows 0.24s var(--ease-out-expo),
      border-color 0.16s var(--ease-out-expo),
      background-color 0.22s var(--ease-out-expo);
  }

  .press-ledger-inner {
    width: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: 22px 20px max(32px, env(safe-area-inset-bottom));
    transform: translateY(0);
    transition:
      opacity 0.26s var(--ease-out-expo),
      transform 0.32s var(--ease-out-expo);
  }

  .studio-shell.is-menu-collapsed .press-ledger-inner {
    opacity: 0;
    transform: translateY(-6px);
    transition:
      opacity 0.14s var(--ease-out-expo),
      transform 0.2s var(--ease-out-expo);
  }
}

@media (max-width: 640px) {
  .ledger-source-row {
    flex-wrap: wrap;
    gap: 2px 10px;
  }

  .ledger-source {
    flex: 1 1 160px;
  }

  .collapse-menu-btn {
    width: 44px;
    height: 44px;
  }

  .expand-menu-pill {
    min-height: 44px;
    padding: 0 16px;
  }

  .pill-button,
  .segment-btn {
    min-height: 44px;
  }

  .poster-title-input {
    min-height: 44px;
    padding-right: 44px;
    font-size: 1rem;
  }

  .title-clear-btn {
    right: 0;
    width: 44px;
    height: 44px;
  }

  .ink-reset-btn {
    min-height: 44px;
    padding: 0 6px;
  }

  .ink-key-item {
    min-height: 44px;
    align-items: center;
  }

  .export-btn,
  .export-svg-btn {
    min-height: 46px;
  }

  .text-action-btn {
    min-height: 44px;
    padding: 4px 10px;
    display: inline-flex;
    align-items: center;
  }

  .dismiss-studio-error-btn {
    width: 44px;
    height: 44px;
  }
}

@media (hover: none) {
  .hint-desktop {
    display: none;
  }

  .hint-touch {
    display: inline;
  }
}

@media (max-width: 380px) {
  .press-ledger-inner {
    padding-left: 16px;
    padding-right: 16px;
  }

  .segmented-toggle-3 .segment-btn {
    min-width: 0;
    font-size: 0.78125rem;
    padding: 6px 4px;
  }

  .export-btn {
    font-size: 0.8125rem;
    padding: 11px 10px;
  }

  .export-svg-btn {
    padding: 0 12px;
  }
}
</style>
