import type { AggregatedPosterData } from '../utils/poster/aggregate'
import {
  POSTER_FORMATS,
  type CenterLabelStyle,
  type LegendMode,
  type PosterFormat,
} from '../utils/poster/layout'
import { renderVinylArtwork } from '../utils/poster/renderVinylPoster'

export interface WorkerFontPayload {
  family: string
  weight: string
  style: string
  unicodeRange: string
  buffer: ArrayBuffer
}

export interface ExportPngWorkerRequest {
  type: 'export-png'
  data: AggregatedPosterData
  legendMode: LegendMode
  format: PosterFormat
  centerStyle?: CenterLabelStyle
  fonts: WorkerFontPayload[]
}

export type ExportPngWorkerResponse =
  | { type: 'progress'; percent: number; message: string }
  | { type: 'success'; blob: Blob }
  | { type: 'error'; message: string }

interface WorkerGlobalWithFonts {
  fonts?: {
    add(font: FontFace): void
    ready?: Promise<unknown>
  }
}

function postProgress(percent: number, message: string): void {
  const res: ExportPngWorkerResponse = { type: 'progress', percent, message }
  self.postMessage(res)
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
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

async function registerWorkerFonts(fonts: readonly WorkerFontPayload[]): Promise<void> {
  const scope = self as unknown as WorkerGlobalWithFonts
  if (!scope.fonts || typeof FontFace === 'undefined' || fonts.length === 0) return

  await withTimeout(
    Promise.all(
      fonts.map(async (f) => {
        try {
          const descriptors: FontFaceDescriptors = {
            weight: f.weight,
            style: f.style,
            ...(f.unicodeRange ? { unicodeRange: f.unicodeRange } : {}),
          }
          const face = new FontFace(f.family, f.buffer, descriptors)
          const loaded = await face.load()
          scope.fonts!.add(loaded)
        } catch {
          // Use fallback serif fonts if a font file fails to load.
        }
      }),
    ),
    4000,
  )

  if (scope.fonts.ready) {
    await withTimeout(scope.fonts.ready, 2000)
  }
}

self.onmessage = async (event: MessageEvent<ExportPngWorkerRequest>) => {
  const msg = event.data
  if (!msg || msg.type !== 'export-png') return

  try {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('OffscreenCanvas is unavailable in this worker.')
    }

    postProgress(18, 'Loading archival fonts…')
    await registerWorkerFonts(msg.fonts)

    const spec = POSTER_FORMATS[msg.format]
    postProgress(30, `Preparing ${spec.exportWidth}×${spec.exportHeight} canvas…`)
    const canvas = new OffscreenCanvas(spec.exportWidth, spec.exportHeight)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Could not initialize OffscreenCanvas 2D context.')
    }

    renderVinylArtwork(ctx, msg.data, {
      width: spec.exportWidth,
      mode: 'poster',
      format: msg.format,
      theme: msg.data.theme,
      legendMode: msg.legendMode,
      centerStyle: msg.centerStyle ?? 'clock',
      paperGrain: true,
      onProgress: postProgress,
    })

    postProgress(88, 'Encoding high-resolution PNG…')
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    if (!blob || blob.size === 0) {
      throw new Error('Encoded PNG was empty.')
    }
    postProgress(98, 'Starting download…')
    const res: ExportPngWorkerResponse = { type: 'success', blob }
    self.postMessage(res)
  } catch (err) {
    const res: ExportPngWorkerResponse = {
      type: 'error',
      message: err instanceof Error ? err.message : 'Offscreen PNG render failed.',
    }
    self.postMessage(res)
  }
}
