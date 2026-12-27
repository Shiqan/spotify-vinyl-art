<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted } from 'vue'
import { useArchiveSession } from '~/composables/useArchiveSession'
import { useThemeMode } from '~/composables/useThemeMode'

const PosterStudioView = defineAsyncComponent(
  () => import('~/components/PosterStudioView.vue'),
)

const { initThemeClient } = useThemeMode()

const {
  activeArchive,
  selectedScope,
  selectedGrouping,
  legendMode,
  centerStyle,
  selectedFormat,
  customTitle,
  defaultPosterTitle,
  posterData,
  isHydratingArchive,
  isParsing,
  parseStatusMessage,
  parseErrorMessage,
  hydrateFromIndexedDB,
  parseUploadedFiles,
  cancelParsing,
  dismissParseError,
  loadDemoData,
  clearSessionData,
} = useArchiveSession()

const transitionName = computed(() =>
  isHydratingArchive.value ? 'instant-swap' : 'sheet-fade',
)

const isStudioView = computed(() => Boolean(activeArchive.value && posterData.value))

onMounted(() => {
  initThemeClient()
  hydrateFromIndexedDB()
})
</script>

<template>
  <div class="app-root">
    <div class="global-theme-slot" :class="{ 'is-studio': isStudioView }">
      <ThemeToggleButton floating />
    </div>

    <Transition :name="transitionName" mode="out-in">
      <PosterStudioView
        v-if="activeArchive && posterData"
        key="studio"
        v-model:selected-scope="selectedScope"
        v-model:selected-grouping="selectedGrouping"
        v-model:legend-mode="legendMode"
        v-model:center-style="centerStyle"
        v-model:selected-format="selectedFormat"
        v-model:custom-title="customTitle"
        :default-poster-title="defaultPosterTitle"
        :archive="activeArchive"
        :poster-data="posterData"
        :is-parsing="isParsing"
        :parse-status-message="parseStatusMessage"
        :parse-error-message="parseErrorMessage"
        @replace-files="parseUploadedFiles"
        @cancel-parsing="cancelParsing"
        @dismiss-error="dismissParseError"
        @clear-data="clearSessionData"
      />

      <div
        v-else-if="isHydratingArchive"
        key="hydrating"
        class="hydrating-shell"
        aria-live="polite"
        aria-label="Loading saved archive"
      >
        <div class="hydrating-indicator">
          <svg
            class="hydrating-ring"
            width="42"
            height="42"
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
              stroke-width="1.15"
            />
            <circle
              cx="18"
              cy="18"
              r="15"
              stroke="var(--accent-terracotta)"
              stroke-width="1.25"
              stroke-linecap="round"
              stroke-dasharray="56 40"
            />
            <circle
              cx="18"
              cy="18"
              r="9"
              stroke="var(--accent-ochre)"
              stroke-width="1.05"
              stroke-dasharray="20 20"
            />
          </svg>
        </div>
      </div>

      <LandingUploadView
        v-else
        key="landing"
        :is-parsing="isParsing"
        :parse-status-message="parseStatusMessage"
        :error-message="parseErrorMessage"
        @files-selected="parseUploadedFiles"
        @cancel-parsing="cancelParsing"
        @dismiss-error="dismissParseError"
        @explore-demo="loadDemoData"
      />
    </Transition>
  </div>
</template>

<style scoped>
.app-root {
  min-height: 100dvh;
  background-color: var(--bg-paper);
  transition: background-color 0.22s var(--ease-out-expo);
}

.global-theme-slot {
  position: fixed;
  top: 24px;
  right: 24px;
  z-index: 40;
}

@media (max-width: 960px) {
  .global-theme-slot.is-studio {
    display: none;
  }
}

@media (max-width: 899px) {
  .global-theme-slot {
    top: max(16px, env(safe-area-inset-top));
    right: max(18px, env(safe-area-inset-right));
  }
}

.hydrating-shell {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--bg-paper);
}

/* Delay revealing the spinner so fast IndexedDB reads glide straight into the studio. */
.hydrating-indicator {
  opacity: 0;
  animation: hydrating-reveal 0.28s var(--ease-out-expo) 0.18s forwards;
}

.hydrating-ring {
  display: block;
  animation: hydrating-spin 2.2s linear infinite;
}

@keyframes hydrating-reveal {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes hydrating-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.sheet-fade-enter-active {
  transition:
    opacity 0.44s var(--ease-out-expo),
    transform 0.44s var(--ease-out-expo);
}

.sheet-fade-leave-active {
  transition: opacity 0.18s var(--ease-out-expo);
}

.sheet-fade-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.sheet-fade-leave-to {
  opacity: 0;
}

.instant-swap-enter-active,
.instant-swap-leave-active {
  transition: none;
}
</style>
