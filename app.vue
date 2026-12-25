<script setup lang="ts">
import { onMounted } from 'vue'
import { useArchiveSession } from '~/composables/useArchiveSession'
import { useThemeMode } from '~/composables/useThemeMode'

const { initThemeClient } = useThemeMode()

const {
  activeArchive,
  selectedScope,
  selectedGrouping,
  legendMode,
  selectedFormat,
  posterStockPreference,
  customTitle,
  defaultPosterTitle,
  posterData,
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

onMounted(() => {
  initThemeClient()
  hydrateFromIndexedDB()
})
</script>

<template>
  <div class="app-root">
    <Transition name="sheet-fade" mode="out-in">
      <PosterStudioView
        v-if="activeArchive && posterData"
        key="studio"
        v-model:selected-scope="selectedScope"
        v-model:selected-grouping="selectedGrouping"
        v-model:legend-mode="legendMode"
        v-model:selected-format="selectedFormat"
        v-model:poster-stock-preference="posterStockPreference"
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

.sheet-fade-enter-active,
.sheet-fade-leave-active {
  transition: opacity 0.3s var(--ease-out-expo);
}

.sheet-fade-enter-from,
.sheet-fade-leave-to {
  opacity: 0;
}
</style>
