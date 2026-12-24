import { parseFilesWithAdapters } from '../utils/adapters/registry'
import type {
  AdapterInputFile,
  AdapterParseProgress,
  NormalizedArchive,
} from '../utils/adapters/types'

export interface WorkerParseRequest {
  type: 'parse'
  files: { name: string; buffer: ArrayBuffer }[]
}

export type WorkerParseResponse =
  | { type: 'progress'; progress: AdapterParseProgress }
  | { type: 'success'; archive: NormalizedArchive }
  | { type: 'error'; message: string }

self.onmessage = async (event: MessageEvent<WorkerParseRequest>) => {
  const payload = event.data
  if (!payload || payload.type !== 'parse') return

  try {
    const inputFiles: AdapterInputFile[] = payload.files.map((f) => ({
      name: f.name,
      data: new Uint8Array(f.buffer),
    }))

    const archive = await parseFilesWithAdapters(inputFiles, (progress) => {
      const msg: WorkerParseResponse = { type: 'progress', progress }
      self.postMessage(msg)
    })

    const done: WorkerParseResponse = { type: 'success', archive }
    self.postMessage(done)
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Expected Streaming_History_Audio_*.json or your Spotify ZIP.'
    const fail: WorkerParseResponse = { type: 'error', message }
    self.postMessage(fail)
  }
}
