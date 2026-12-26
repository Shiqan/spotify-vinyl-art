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
  | { type: 'success'; blob: Blob }
  | { type: 'error'; message: string }

interface WorkerGlobalWithFonts {
  fonts?: {
    add(font: FontFace): void
    ready?: Promise<unknown>
  }
}

async function registerWorkerFonts(fonts: readonly WorkerFontPayload[]): Promise<void> {
  const scope = self as unknown as WorkerGlobalWithFonts
  if (!scope.fonts || typeof FontFace === 'undefined' || fonts.length === 0) return

  await Promise.all(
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
  )

  if (scope.fonts.ready) {
    await scope.fonts.ready
  }
}

self.onmessage = async (event: MessageEvent<ExportPngWorkerRequest>) => {
  const msg = event.data
  if (!msg || msg.type !== 'export-png') return

  try {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('OffscreenCanvas is unavailable in this worker.')
    }

    await registerWorkerFonts(msg.fonts)

    const spec = POSTER_FORMATS[msg.format]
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
    })

    const blob = await canvas.convertToBlob({ type: 'image/png' })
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
