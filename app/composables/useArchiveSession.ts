import { ref, computed, shallowRef } from 'vue'
import { createDemoArchive } from '~/utils/adapters/demo'
import {
  getRegisteredAdapters,
  parseFilesWithAdapters,
} from '~/utils/adapters/registry'
import {
  AdapterParseError,
  DEFAULT_EXPECTED_FORMAT_HINT,
  type NormalizedArchive,
} from '~/utils/adapters/types'
import {
  DEFAULT_FILE_READ_TIMEOUT_MS,
  filterAcceptedFiles,
  validateCandidateFiles,
  withParseTimeout,
} from '~/utils/adapters/uploadGuard'
import {
  aggregatePosterData,
  applyPosterPresentation,
  pickDefaultYear,
  type AggregatedPosterData,
  type GroupingDimension,
  type TimeScope,
} from '~/utils/poster/aggregate'
import type { CenterLabelStyle, LegendMode, PosterFormat } from '~/utils/poster/layout'
import {
  clearArchiveCache,
  hasCachedArchiveHint,
  loadArchiveFromCache,
  saveArchiveToCache,
} from '~/utils/storage/archiveStore'
import { useThemeMode } from '~/composables/useThemeMode'
import type { WorkerParseRequest, WorkerParseResponse } from '~/workers/parseArchive.worker'

const activeArchive = shallowRef<NormalizedArchive | null>(null)
const selectedScope = ref<TimeScope>(2026)
const selectedGrouping = ref<GroupingDimension>('artists')
const legendMode = ref<LegendMode>('minimal')
const centerStyle = ref<CenterLabelStyle>('clock')
const selectedFormat = ref<PosterFormat>('poster-3-4')
const customTitle = ref<string>('')

const isHydratingArchive = ref<boolean>(false)
const isParsing = ref<boolean>(false)
const parseStatusMessage = ref<string>('')
const parseErrorMessage = ref<string>('')

let activeParseGeneration = 0
let currentWorker: Worker | null = null

export { pickDefaultYear }

function terminateCurrentWorker(): void {
  if (currentWorker) {
    currentWorker.terminate()
    currentWorker = null
  }
}

function applyLoadedArchive(archive: NormalizedArchive): void {
  activeArchive.value = archive
  selectedScope.value = pickDefaultYear(archive)
  selectedGrouping.value = 'artists'
  customTitle.value = ''
  parseErrorMessage.value = ''
}

async function readFilesWithGuard(
  files: File[],
  heartbeat: () => void,
): Promise<{ name: string; buffer: ArrayBuffer }[]> {
  const results: { name: string; buffer: ArrayBuffer }[] = []
  for (const file of files) {
    if (file.size === 0) continue
    try {
      const buffer = await file.arrayBuffer()
      heartbeat()
      results.push({ name: file.name, buffer })
    } catch {
      throw new AdapterParseError(
        `Could not read “${file.name}”. Make sure the file is downloaded locally on your device (not a folder or offline cloud placeholder) and try again.`,
      )
    }
  }
  return results
}

export function useArchiveSession() {
  const { resolvedTheme } = useThemeMode()

  // Calculate play totals only when the archive, time scope, or group mode changes.
  const basePosterData = computed<AggregatedPosterData | null>(() => {
    if (!activeArchive.value) return null
    return aggregatePosterData(
      activeArchive.value,
      selectedScope.value,
      selectedGrouping.value,
      'light',
    )
  })

  const defaultPosterTitle = computed<string>(
    () => basePosterData.value?.headerTitle ?? '',
  )

  const posterData = computed<AggregatedPosterData | null>(() => {
    if (!basePosterData.value) return null
    return applyPosterPresentation(
      basePosterData.value,
      resolvedTheme.value,
      customTitle.value,
    )
  })

  async function hydrateFromIndexedDB(): Promise<void> {
    if (typeof window === 'undefined') return
    const generation = activeParseGeneration
    if (hasCachedArchiveHint() && !activeArchive.value && !isParsing.value) {
      isHydratingArchive.value = true
    }
    try {
      const cached = await loadArchiveFromCache()
      if (
        cached &&
        generation === activeParseGeneration &&
        !activeArchive.value &&
        !isParsing.value
      ) {
        applyLoadedArchive(cached)
      }
    } finally {
      if (generation === activeParseGeneration) {
        isHydratingArchive.value = false
      }
    }
  }

  function cancelParsing(showNotice = true): void {
    if (!isParsing.value) return
    activeParseGeneration++
    terminateCurrentWorker()
    isParsing.value = false
    parseStatusMessage.value = ''
    if (showNotice) {
      parseErrorMessage.value = 'Upload cancelled.'
    }
  }

  function dismissParseError(): void {
    parseErrorMessage.value = ''
  }

  async function parseUploadedFiles(fileList: FileList | File[]): Promise<void> {
    const files = Array.from(fileList)
    if (files.length === 0) return

    // Stop any active worker so older results cannot overwrite the new upload.
    const generation = ++activeParseGeneration
    terminateCurrentWorker()

    isHydratingArchive.value = false
    parseErrorMessage.value = ''
    isParsing.value = true
    parseStatusMessage.value = 'Inspecting selected archive…'

    try {
      const acceptedExts = getRegisteredAdapters().flatMap((a) => a.acceptedExtensions)
      validateCandidateFiles(
        files.map((f) => ({ name: f.name, size: f.size })),
        acceptedExts,
      )

      const matchingFiles = filterAcceptedFiles(files, acceptedExts).filter((f) => f.size > 0)

      parseStatusMessage.value = 'Reading archive locally…'

      const buffers = await withParseTimeout(
        (heartbeat) => readFilesWithGuard(matchingFiles, heartbeat),
        {
          inactivityMs: DEFAULT_FILE_READ_TIMEOUT_MS,
          maxTotalMs: DEFAULT_FILE_READ_TIMEOUT_MS * 2,
          timeoutMessage:
            'Reading the file timed out. Make sure the archive is stored locally on your device (not waiting on cloud sync) and try again.',
        },
      )

      if (generation !== activeParseGeneration) return

      const archive = await withParseTimeout(
        (heartbeat) =>
          runWorkerOrFallback(buffers, (msg) => {
            heartbeat()
            if (generation === activeParseGeneration) {
              parseStatusMessage.value = msg
            }
          }),
        {
          onTimeout: () => {
            terminateCurrentWorker()
          },
        },
      )

      if (generation !== activeParseGeneration) return

      applyLoadedArchive(archive)
      await saveArchiveToCache(archive)
    } catch (err) {
      if (generation !== activeParseGeneration) return
      parseErrorMessage.value =
        err instanceof Error && err.message
          ? err.message
          : DEFAULT_EXPECTED_FORMAT_HINT
    } finally {
      if (generation === activeParseGeneration) {
        isParsing.value = false
        parseStatusMessage.value = ''
      }
    }
  }

  function loadDemoData(): void {
    cancelParsing(false)
    activeParseGeneration++
    isHydratingArchive.value = false
    parseErrorMessage.value = ''
    const demo = createDemoArchive()
    applyLoadedArchive(demo)
  }

  async function clearSessionData(): Promise<void> {
    cancelParsing(false)
    const generation = ++activeParseGeneration
    const wasDemo = Boolean(activeArchive.value?.isDemo)
    isHydratingArchive.value = false
    activeArchive.value = null
    parseErrorMessage.value = ''

    if (wasDemo) {
      // Restore the saved user archive after the user exits demo mode.
      const cached = await loadArchiveFromCache()
      if (
        cached &&
        generation === activeParseGeneration &&
        !activeArchive.value &&
        !isParsing.value
      ) {
        applyLoadedArchive(cached)
      }
      return
    }

    await clearArchiveCache()
  }

  return {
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
  }
}

function runWorkerOrFallback(
  files: { name: string; buffer: ArrayBuffer }[],
  onStatus: (message: string) => void,
): Promise<NormalizedArchive> {
  if (typeof Worker !== 'undefined') {
    return new Promise<NormalizedArchive>((resolve, reject) => {
      let worker: Worker
      try {
        worker = new Worker(
          new URL('../workers/parseArchive.worker.ts', import.meta.url),
          { type: 'module' },
        )
        currentWorker = worker
      } catch {
        // Run the parser on the main thread if the browser blocks module workers.
        parseFilesWithAdapters(
          files.map((f) => ({ name: f.name, data: new Uint8Array(f.buffer) })),
          (p) => onStatus(p.message),
        )
          .then(resolve)
          .catch(reject)
        return
      }

      worker.onmessage = (e: MessageEvent<WorkerParseResponse>) => {
        const res = e.data
        if (res.type === 'progress') {
          onStatus(res.progress.message)
        } else if (res.type === 'success') {
          if (currentWorker === worker) currentWorker = null
          worker.terminate()
          resolve(res.archive)
        } else if (res.type === 'error') {
          if (currentWorker === worker) currentWorker = null
          worker.terminate()
          reject(new AdapterParseError(res.message))
        }
      }

      worker.onmessageerror = () => {
        if (currentWorker === worker) currentWorker = null
        worker.terminate()
        reject(
          new AdapterParseError(
            'Could not transfer parsed archive from background worker. Try dropping fewer JSON files at once.',
          ),
        )
      }

      worker.onerror = (event) => {
        if (currentWorker === worker) currentWorker = null
        worker.terminate()
        const detail = event.message ? ` (${event.message})` : ''
        reject(
          new AdapterParseError(
            `Background parser encountered an unexpected error${detail}. Try unzipping and dropping Streaming_History_Audio_*.json directly.`,
          ),
        )
      }

      const transferables = files.map((f) => f.buffer)
      const req: WorkerParseRequest = { type: 'parse', files }
      worker.postMessage(req, transferables)
    })
  }

  return parseFilesWithAdapters(
    files.map((f) => ({ name: f.name, data: new Uint8Array(f.buffer) })),
    (p) => onStatus(p.message),
  )
}
