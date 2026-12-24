# Writing a Platform Adapter (`ADAPTERS.md`)

`Spotify Vinyl Art` separates platform-specific file parsing from radial data aggregation and 300-DPI vinyl poster rendering. Any streaming service or scrobbler (Apple Music, Google / YouTube Music, Last.fm, Tidal, Plexamp) can plug into the app by implementing `MusicHistoryAdapter`.

---

## 1. Architecture Overview

```text
Raw Archive (.zip / .json / .csv)
        │
        ▼  (runs inside Web Worker: workers/parseArchive.worker.ts)
MusicHistoryAdapter.parse()
        │
        ▼
NormalizedArchive (cached locally in IndexedDB)
        │
        ▼
aggregatePosterData()  ──►  renderVinylArtwork() (Canvas + SVG + 300-DPI PNG)
```

Key files:
- [`utils/adapters/types.ts`](./utils/adapters/types.ts) — Canonical `NormalizedPlay`, `NormalizedArchive`, and `MusicHistoryAdapter` interfaces.
- [`utils/adapters/spotify.ts`](./utils/adapters/spotify.ts) — Reference production implementation (handles `.zip` archives, Extended History JSON, and 1-year Account Data JSON).
- [`utils/adapters/registry.ts`](./utils/adapters/registry.ts) — Adapter registry (`registerAdapter`, `parseFilesWithAdapters`, `getAcceptedFileExtensions`).

---

## 2. The `MusicHistoryAdapter` Contract

```ts
export interface NormalizedPlay {
  /** Unix epoch timestamp in milliseconds (UTC instant; bucketed in local browser time) */
  ts: number
  /** Playback duration in milliseconds (must be >= 30,000 ms) */
  msPlayed: number
  /** Primary artist name */
  artistName: string
  /** Track title */
  trackName: string
  /** Album title, or null if the source export omits album metadata */
  albumName: string | null
}
```

Every adapter implements four properties and two pure functions:

```ts
export interface MusicHistoryAdapter {
  readonly id: string
  readonly name: string
  readonly acceptedExtensions: readonly string[]
  readonly expectedFormatHint: string

  canHandle(files: readonly { name: string }[]): boolean

  parse(
    files: readonly AdapterInputFile[],
    onProgress?: AdapterProgressCallback,
  ): Promise<NormalizedArchive> | NormalizedArchive
}
```

### Normalization Rules for All Adapters

To ensure consistent visual density across platforms, every adapter must uphold these rules:

1. **Web Worker Purity:** `parse()` runs inside `workers/parseArchive.worker.ts`. Do not access `window`, `document`, or `FileReader`; operate on `AdapterInputFile.data` (`Uint8Array`) using `fflate` (`unzipSync`, `strFromU8`) or `TextDecoder`.
2. **Minimum 30-Second Threshold:** Exclude brief skips where `msPlayed < 30_000` (`MIN_PLAY_DURATION_MS`) and increment `stats.skippedFilteredCount`.
3. **Music Only:** Exclude podcasts, audiobooks, music videos (unless desired), and malformed rows missing artist or track titles, incrementing `stats.nonMusicFilteredCount`.
4. **UTC Epoch Timestamps (`ts`):** Store `ts` as Unix epoch milliseconds (`number`). Downstream aggregation converts `new Date(play.ts)` into the user's browser local timezone so late-night listens land on the right local weekday and year.
5. **Album Fallback (`hasAlbumMetadata`):** Set `hasAlbumMetadata: true` when at least 15% of plays include a non-null `albumName`. When `false`, the studio UI automatically switches its second toggle from **Top Albums** to **Top Tracks**.
6. **Chronological Sort:** Sort `plays` ascending by `ts` (`plays.sort((a, b) => a.ts - b.ts)`), and populate `availableYears` sorted ascending.

---

## 3. Step-by-Step: Adding a New Platform

### Example A — Apple Music (`Apple Music Play Activity.csv`)

Apple's privacy export (`privacy.apple.com`) provides `Apple Music - Play Activity.csv` inside a `.zip` archive with columns such as `Artist Name`, `Song Name`, `Album Name`, `Play Duration Milliseconds`, and `Event End Timestamp` (ISO-8601 UTC).

Create `utils/adapters/appleMusic.ts`:

```ts
import { strFromU8, unzipSync } from 'fflate'
import {
  AdapterParseError,
  type AdapterInputFile,
  type MusicHistoryAdapter,
  type NormalizedArchive,
  type NormalizedPlay,
} from './types'
import { MIN_PLAY_DURATION_MS } from './spotify'

export const appleMusicAdapter: MusicHistoryAdapter = {
  id: 'apple-music',
  name: 'Apple Music',
  acceptedExtensions: ['.csv', '.zip'],
  expectedFormatHint: 'Expected Apple Music Play Activity.csv or your Apple Media Services ZIP.',

  canHandle(files) {
    return files.some((f) => /play.?activity.*\.csv$|\.zip$/i.test(f.name))
  },

  parse(files): NormalizedArchive {
    const csvTexts: string[] = []

    for (const file of files) {
      if (file.name.toLowerCase().endsWith('.zip')) {
        const entries = unzipSync(file.data, {
          filter: (e) => /apple music.*play activity\.csv$/i.test(e.name),
        })
        for (const bytes of Object.values(entries)) {
          csvTexts.push(strFromU8(bytes))
        }
      } else if (file.name.toLowerCase().endsWith('.csv')) {
        csvTexts.push(strFromU8(file.data))
      }
    }

    if (csvTexts.length === 0) {
      throw new AdapterParseError(this.expectedFormatHint)
    }

    const plays: NormalizedPlay[] = []
    let skippedFilteredCount = 0
    let nonMusicFilteredCount = 0

    for (const csv of csvTexts) {
      // Parse CSV rows (use a RFC-4180 CSV parser for quoted commas)
      const rows = parseCsvObjects(csv)
      for (const row of rows) {
        const msPlayed = Number(row['Play Duration Milliseconds'] ?? 0)
        if (!Number.isFinite(msPlayed) || msPlayed < MIN_PLAY_DURATION_MS) {
          skippedFilteredCount++
          continue
        }

        const artistName = (row['Artist Name'] ?? '').trim()
        const trackName = (row['Song Name'] ?? row['Content Name'] ?? '').trim()
        if (!artistName || !trackName) {
          nonMusicFilteredCount++
          continue
        }

        const ts = Date.parse(row['Event End Timestamp'] ?? '')
        if (!Number.isFinite(ts)) continue

        const albumRaw = (row['Album Name'] ?? '').trim()
        plays.push({
          ts,
          msPlayed,
          artistName,
          trackName,
          albumName: albumRaw || null,
        })
      }
    }

    if (plays.length === 0) {
      throw new AdapterParseError(this.expectedFormatHint)
    }

    plays.sort((a, b) => a.ts - b.ts)
    const years = Array.from(new Set(plays.map((p) => new Date(p.ts).getFullYear()))).sort(
      (a, b) => a - b,
    )
    const totalMs = plays.reduce((sum, p) => sum + p.msPlayed, 0)
    const withAlbum = plays.filter((p) => p.albumName !== null).length

    return {
      id: `apple-music-${Date.now()}`,
      platformId: this.id,
      platformName: this.name,
      importedAt: Date.now(),
      sourceLabel: 'Apple Music Play Activity',
      hasAlbumMetadata: withAlbum / plays.length >= 0.15,
      availableYears: years,
      plays,
      stats: {
        totalPlays: plays.length,
        totalMinutes: Math.round(totalMs / 60_000),
        skippedFilteredCount,
        nonMusicFilteredCount,
      },
    }
  },
}
```

### Example B — Google / YouTube Music (`watch-history.json` via Google Takeout)

Google Takeout exports YouTube Music plays in `Takeout/YouTube and YouTube Music/history/watch-history.json`:
- Filter entries where `header === "YouTube Music"`.
- Extract `trackName` by stripping the leading `"Watched "` prefix from `title`.
- Extract `artistName` by stripping any trailing `" - Topic"` suffix from `subtitles[0].name`.
- Parse `time` (ISO-8601 UTC). Note: Google Takeout does not record exact `ms_played` per play, so assign a conservative default track duration (e.g. `210_000` ms = 3.5 min) or enrich durations offline, and set `albumName: null` (`hasAlbumMetadata: false`).

---

## 4. Registering Your Adapter

Open [`utils/adapters/registry.ts`](./utils/adapters/registry.ts) and add your adapter to `registeredAdapters` (or call `registerAdapter()`):

```ts
import { spotifyAdapter } from './spotify'
import { appleMusicAdapter } from './appleMusic'

const registeredAdapters: MusicHistoryAdapter[] = [
  spotifyAdapter,
  appleMusicAdapter,
]
```

Once registered:
1. `<input type="file">` automatically accepts any new extensions declared in `acceptedExtensions`.
2. `workers/parseArchive.worker.ts` automatically routes matching files to your adapter.
3. IndexedDB caching, single-year / multi-year radial aggregation, Top-5 ink grooves, and 300-DPI PNG export work with zero UI or renderer changes.
