<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { getAcceptedFileExtensions } from '~/utils/adapters/registry'

const props = defineProps<{
  isParsing: boolean
  parseStatusMessage: string
  errorMessage: string
}>()

const emit = defineEmits<{
  filesSelected: [files: FileList | File[]]
  cancelParsing: []
  dismissError: []
  exploreDemo: []
}>()

const fileInputRef = ref<HTMLInputElement | null>(null)
const isDraggingOver = ref(false)
const isDropzoneHovered = ref(false)
const showExportHelp = ref(false)
let dragDepth = 0

const acceptedExts = getAcceptedFileExtensions()

function resetDragState(): void {
  dragDepth = 0
  isDraggingOver.value = false
}

onMounted(() => {
  window.addEventListener('dragend', resetDragState)
  window.addEventListener('blur', resetDragState)
})

onBeforeUnmount(() => {
  window.removeEventListener('dragend', resetDragState)
  window.removeEventListener('blur', resetDragState)
})

function openFilePicker(): void {
  if (props.isParsing) return
  fileInputRef.value?.click()
}

function onInputChange(e: Event): void {
  const input = e.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    emit('filesSelected', input.files)
    input.value = ''
  }
}

function hasDraggedFiles(e: DragEvent): boolean {
  return Boolean(e.dataTransfer?.types?.includes('Files'))
}

function onPageDragEnter(e: DragEvent): void {
  if (props.isParsing || !hasDraggedFiles(e)) return
  dragDepth++
  isDraggingOver.value = true
}

function onPageDragOver(e: DragEvent): void {
  if (props.isParsing || !hasDraggedFiles(e)) return
  isDraggingOver.value = true
}

function onPageDragLeave(e: DragEvent): void {
  if (!hasDraggedFiles(e)) return
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) {
    isDraggingOver.value = false
  }
}

function onPageDrop(e: DragEvent): void {
  resetDragState()
  if (props.isParsing) return
  if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
    emit('filesSelected', e.dataTransfer.files)
  }
}

function onDropzonePointerEnter(e: PointerEvent): void {
  if (e.pointerType === 'touch') return
  isDropzoneHovered.value = true
}

function onDropzonePointerLeave(e: PointerEvent): void {
  if (e.pointerType === 'touch') return
  isDropzoneHovered.value = false
}
</script>

<template>
  <main
    class="landing-shell"
    @dragenter.prevent="onPageDragEnter"
    @dragover.prevent="onPageDragOver"
    @dragleave.prevent="onPageDragLeave"
    @drop.prevent="onPageDrop"
  >
    <div class="landing-theme-slot">
      <ThemeToggleButton floating />
    </div>

    <!-- Left 45% Editorial Upload Column -->
    <section class="editorial-column">
      <div class="editorial-inner">
        <h1 class="hero-heading">How Your Years Sounded</h1>

        <p class="hero-lead">
          Press your Spotify streaming archive into a 300-DPI archival vinyl poster.
          Concentric etched grooves trace the artists and records you returned to most;
          seven outer dot-matrix rings map every day of the calendar year.
        </p>

        <!-- Drop Zone -->
        <div
          role="button"
          :tabindex="isParsing ? -1 : 0"
          class="drop-zone"
          :class="{
            'is-dragover': isDraggingOver || isDropzoneHovered,
            'is-parsing': isParsing,
          }"
          :aria-busy="isParsing"
          :aria-disabled="isParsing"
          aria-label="Drop Spotify JSON or ZIP here, or press Enter to browse files"
          @click="openFilePicker"
          @keydown.enter.prevent="openFilePicker"
          @keydown.space.prevent="openFilePicker"
          @pointerenter="onDropzonePointerEnter"
          @pointerleave="onDropzonePointerLeave"
        >
          <input
            ref="fileInputRef"
            type="file"
            class="visually-hidden"
            multiple
            :accept="acceptedExts"
            @change="onInputChange"
          />

          <Transition name="dropzone-swap" mode="out-in">
            <div v-if="!isParsing" key="idle" class="drop-zone-content">
              <svg
                class="drop-zone-icon"
                width="38"
                height="38"
                viewBox="0 0 38 38"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <circle cx="19" cy="19" r="17" stroke="currentColor" stroke-width="1.15" />
                <circle
                  cx="19"
                  cy="19"
                  r="11.5"
                  stroke="currentColor"
                  stroke-width="1.15"
                  stroke-dasharray="2.5 2.5"
                />
                <circle cx="19" cy="19" r="6" stroke="currentColor" stroke-width="1.15" />
                <circle cx="19" cy="19" r="1.8" fill="currentColor" />
              </svg>

              <span class="drop-zone-prompt">Drop Spotify JSON or ZIP here</span>
              <span class="drop-zone-sub">
                or browse for <code>my_spotify_data.zip</code> /
                <code>Streaming_History_Audio_*.json</code>
              </span>
            </div>

            <!-- Parsing State (DESIGN.md §5): thin concentric SVG progress ring + status + cancel -->
            <div v-else key="parsing" class="drop-zone-content">
              <svg
                class="parsing-ring-icon"
                width="36"
                height="36"
                viewBox="0 0 36 36"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  stroke="var(--border-hairline)"
                  stroke-width="1.25"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  stroke="var(--accent-terracotta)"
                  stroke-width="1.35"
                  stroke-linecap="round"
                  stroke-dasharray="62 34"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="9"
                  stroke="var(--accent-ochre)"
                  stroke-width="1.1"
                  stroke-dasharray="22 18"
                />
              </svg>
              <span class="parsing-status tabular-nums" aria-live="polite">
                {{ parseStatusMessage }}
              </span>
              <button
                type="button"
                class="cancel-parse-btn"
                @click.stop="emit('cancelParsing')"
              >
                Cancel
              </button>
            </div>
          </Transition>
        </div>

        <!-- Inline Error State (DESIGN.md §5: inline muted-terracotta message with quiet dismiss) -->
        <Transition name="feedback-reveal">
          <div v-if="errorMessage" class="drop-error-row" role="alert">
            <p class="drop-error">{{ errorMessage }}</p>
            <button
              type="button"
              class="dismiss-error-btn"
              aria-label="Dismiss notice"
              @click="emit('dismissError')"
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
        </Transition>

        <!-- Secondary Button: Explore Demo Data -->
        <button
          type="button"
          class="demo-button"
          :disabled="isParsing"
          @click="emit('exploreDemo')"
        >
          Explore Demo Data
        </button>

        <!-- Privacy Microcopy -->
        <p class="privacy-note">
          Parsed locally in your browser. Nothing leaves your device.
        </p>

        <!-- Smoothly collapsible Spotify archive FAQ / instructions -->
        <div class="archive-guide">
          <button
            type="button"
            class="archive-guide-toggle"
            :aria-expanded="showExportHelp"
            aria-controls="spotify-archive-steps"
            @click="showExportHelp = !showExportHelp"
          >
            <span>How to request your Spotify archive</span>
            <svg
              class="guide-chevron"
              :class="{ 'is-open': showExportHelp }"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M2.5 4.5L6 8L9.5 4.5"
                stroke="currentColor"
                stroke-width="1.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>

          <div
            id="spotify-archive-steps"
            class="archive-guide-drawer"
            :class="{ 'is-open': showExportHelp }"
            :inert="!showExportHelp || undefined"
          >
            <div class="archive-guide-drawer-inner">
              <ol class="archive-guide-steps">
                <li>
                  Visit
                  <a
                    href="https://www.spotify.com/account/privacy/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >Spotify Account Privacy</a>.
                </li>
                <li>
                  Request <strong>Extended streaming history</strong> (lifetime plays with album names)
                  or <strong>Account data</strong> (past 12 months).
                </li>
                <li>
                  Drop the downloaded <code>.zip</code> directly onto this page—no unzipping required.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Right 55% Live Ambient Concentric Disc Preview bleeding off the right edge -->
    <section class="preview-column">
      <AmbientVinylPreview
        :accelerated="isDraggingOver || isDropzoneHovered || isParsing"
      />
    </section>
  </main>
</template>

<style scoped>
.landing-shell {
  position: relative;
  min-height: 100dvh;
  display: grid;
  grid-template-columns: 45% 55%;
  align-items: center;
  background-color: var(--bg-paper);
  overflow: hidden;
  transition: background-color 0.22s var(--ease-out-expo);
}

.landing-theme-slot {
  position: absolute;
  top: 24px;
  right: 24px;
  z-index: 12;
}

.editorial-column {
  display: flex;
  justify-content: flex-end;
  padding: 56px 48px 56px 64px;
  z-index: 2;
}

.editorial-inner {
  width: 100%;
  max-width: 440px;
}

.hero-heading {
  font-family: var(--font-display);
  font-weight: 500;
  font-size: clamp(2.75rem, 4vw, 3.5rem);
  line-height: 1.06;
  letter-spacing: -0.01em;
  margin: 0 0 20px 0;
  color: var(--ink-primary);
  text-wrap: balance;
}

.hero-lead {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 1.0625rem;
  line-height: 1.58;
  max-width: 42ch;
  color: var(--ink-muted);
  margin: 0 0 34px 0;
}

.drop-zone {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 172px;
  padding: 28px 24px;
  border: 1px dashed var(--accent-sage);
  border-radius: 12px;
  background-color: transparent;
  cursor: pointer;
  transition:
    border-color 0.24s var(--ease-out-expo),
    background-color 0.24s var(--ease-out-expo),
    transform 0.24s var(--ease-out-expo);
}

.drop-zone.is-dragover {
  border-style: solid;
  border-color: var(--accent-terracotta);
  background-color: var(--dropzone-drag-tint);
}

.drop-zone.is-parsing {
  border-style: solid;
  border-color: var(--border-control);
  cursor: default;
}

.drop-zone-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.drop-zone-icon {
  color: var(--accent-sage);
  margin-bottom: 14px;
  transition:
    color 0.24s var(--ease-out-expo),
    transform 0.45s var(--ease-out-expo);
}

.drop-zone.is-dragover .drop-zone-icon {
  color: var(--accent-terracotta);
  transform: scale(1.06) rotate(24deg);
}

.drop-zone-prompt {
  font-family: var(--font-serif);
  font-size: 1rem;
  font-weight: 500;
  color: var(--ink-primary);
  margin-bottom: 6px;
}

.drop-zone-sub {
  font-size: 0.8125rem;
  color: var(--ink-muted);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.drop-zone-sub code,
.archive-guide-steps code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.76rem;
  color: var(--ink-primary);
}

.parsing-ring-icon {
  margin-bottom: 12px;
  animation: spin-calm 2.2s linear infinite;
}

@keyframes spin-calm {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.parsing-status {
  font-size: 0.9375rem;
  color: var(--ink-primary);
}

.cancel-parse-btn {
  margin-top: 8px;
  padding: 4px 10px;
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

.cancel-parse-btn:hover {
  color: var(--accent-terracotta);
  text-decoration-color: var(--accent-terracotta);
}

.dropzone-swap-enter-active,
.dropzone-swap-leave-active {
  transition:
    opacity 0.2s var(--ease-out-expo),
    transform 0.2s var(--ease-out-expo);
}

.dropzone-swap-enter-from,
.dropzone-swap-leave-to {
  opacity: 0;
  transform: translateY(3px);
}

.drop-error-row {
  margin-top: 10px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.drop-error {
  margin: 0;
  font-size: 0.84375rem;
  line-height: 1.48;
  color: var(--accent-terracotta);
}

.dismiss-error-btn {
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
  flex-shrink: 0;
  transition:
    color 0.18s var(--ease-out-expo),
    background-color 0.18s var(--ease-out-expo);
}

.dismiss-error-btn:hover {
  color: var(--ink-primary);
  background-color: var(--surface-hover-subtle);
}

.feedback-reveal-enter-active,
.feedback-reveal-leave-active {
  transition:
    opacity 0.24s var(--ease-out-expo),
    transform 0.24s var(--ease-out-expo);
}

.feedback-reveal-enter-from,
.feedback-reveal-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.demo-button {
  margin-top: 14px;
  width: 100%;
  padding: 11px 18px;
  border: 1px solid var(--border-control);
  border-radius: 8px;
  background-color: transparent;
  color: var(--ink-primary);
  font-size: 0.9375rem;
  cursor: pointer;
  transition:
    background-color 0.2s var(--ease-out-expo),
    border-color 0.2s var(--ease-out-expo);
}

.demo-button:hover:not(:disabled) {
  background-color: var(--surface-hover-subtle);
  border-color: var(--ink-muted);
}

.demo-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.privacy-note {
  margin: 12px 0 0 0;
  text-align: center;
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.archive-guide {
  margin-top: 30px;
  padding-top: 18px;
  border-top: 1px solid var(--border-hairline);
}

.archive-guide-toggle {
  width: 100%;
  min-height: 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font-size: 0.84375rem;
  cursor: pointer;
  transition: color 0.18s var(--ease-out-expo);
}

.archive-guide-toggle:hover {
  color: var(--ink-primary);
}

.guide-chevron {
  transition: transform 0.32s var(--ease-out-expo);
}

.guide-chevron.is-open {
  transform: rotate(180deg);
}

/* Smooth CSS Grid height accordion without child margin snap */
.archive-guide-drawer {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows 0.34s var(--ease-out-expo),
    opacity 0.26s var(--ease-out-expo);
}

.archive-guide-drawer.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.archive-guide-drawer-inner {
  min-height: 0;
  overflow: hidden;
}

.archive-guide-steps {
  margin: 0;
  padding: 0 0 0 20px;
  font-size: 0.84375rem;
  line-height: 1.55;
  color: var(--ink-muted);
  transition: padding-top 0.34s var(--ease-out-expo);
}

.archive-guide-drawer.is-open .archive-guide-steps {
  padding-top: 10px;
}

.archive-guide-steps li + li {
  margin-top: 6px;
}

.archive-guide-steps strong {
  color: var(--ink-primary);
  font-weight: 500;
}

.preview-column {
  height: 100dvh;
  display: flex;
  align-items: center;
  overflow: hidden;
}

@media (max-width: 899px) {
  .landing-theme-slot {
    top: max(16px, env(safe-area-inset-top));
    right: max(18px, env(safe-area-inset-right));
  }

  .landing-shell {
    grid-template-columns: 1fr;
    grid-template-rows: auto auto;
    align-items: start;
  }

  .editorial-column {
    justify-content: center;
    padding: calc(max(16px, env(safe-area-inset-top)) + 44px) 24px 28px;
  }

  .preview-column {
    height: 290px;
    align-items: flex-start;
    border-top: 1px solid var(--border-hairline);
  }
}

@media (max-width: 640px) {
  .editorial-column {
    padding: calc(max(16px, env(safe-area-inset-top)) + 42px) 20px 24px;
  }

  .hero-lead {
    font-size: 1rem;
    margin-bottom: 24px;
  }

  .drop-zone {
    min-height: 148px;
    padding: 22px 18px;
  }

  .demo-button,
  .archive-guide-toggle {
    min-height: 44px;
  }

  .cancel-parse-btn {
    min-height: 36px;
    padding: 6px 14px;
  }

  .dismiss-error-btn {
    width: 36px;
    height: 36px;
  }

  .preview-column {
    height: 240px;
  }
}
</style>
