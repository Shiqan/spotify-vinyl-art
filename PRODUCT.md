# PRODUCT.md — Spotify Vinyl Art

## Overview
A 100% client-side generative print studio that transforms personal music streaming archives into print-ready archival vinyl posters (`12×16″` 300-DPI Poster, `12×12″` 300-DPI Vinyl Sleeve, and `9:16` 4K Wallpaper), exportable as both high-resolution **PNG** and standalone **Vector SVG**. Built on a pure, Worker-safe TypeScript `MusicHistoryAdapter` contract (`utils/adapters/types.ts`) so any music history source (Apple Music, YouTube/Google Music, Last.fm) can plug into the visualization pipeline, shipping v1 with comprehensive Spotify archive support and a built-in 4-year synthetic demo archive (`2023–2026`).

## Core Decisions & Product Rules

### 1. Strict Local Privacy & Self-Hosted Assets
- All file unpacking, JSON parsing, normalization, aggregation, and rendering execute locally in the browser (dedicated Web Workers for archive parsing and `OffscreenCanvas` PNG rendering, with main-thread fallbacks).
- Typography (`Cormorant Garamond` and `Source Serif 4`) is self-hosted via `@fontsource` and embedded as base64 WOFF2 inside exported SVGs.
- Zero external metadata/genre API calls, zero telemetry, and zero server uploads ever fire.

### 2. Upload Safety, Watchdogs & Recovery
- **Upfront validation (`utils/adapters/uploadGuard.ts`):** Rejects unsupported extensions, dropped OS folders, empty `0-byte` files, combined raw uploads over `500 MB`, and zip-bomb payloads exceeding `500 MB` of cumulative uncompressed JSON.
- **Timeout watchdogs (`withParseTimeout`):** File reading (`30s` inactivity / `60s` total) and background parsing (`45s` inactivity heartbeat / `2m` hard ceiling) automatically terminate hung Workers and surface actionable recovery copy.
- **User control:** Provides an explicit `Cancel parsing` action during long parses and dismissible inline notices (never blocking modals).

### 3. Local Persistence & Demo Semantics
- Normalized real user archives are cached locally in browser `IndexedDB` (`spotify-vinyl-art-db`) so page reloads immediately restore the studio.
- Clearing a real archive requires an inline two-step confirmation (`Confirm clear?` / `Cancel`, auto-resetting after `5s`).
- Synthetic demo data stays ephemeral in memory, never overwrites a real cached archive, and `Exit demo` immediately restores any cached real archive from `IndexedDB`.

### 4. Themes, Print Stock & Export Naming
- **App Theme:** Follows system `prefers-color-scheme` with a zero-FOUC inline boot script and one-click toggle persisted to `localStorage` (`vinyl-theme-preference`).
- **Independent Print Stock:** Users can keep the poster synced to the UI (`Match UI`) or lock it independently to **Cream Stock** (`#F4EFE6` archival paper, `#2A2622` primary ink, `#6E665E` muted ink, Top-5 inks: Ochre `#C99A3B`, Terracotta `#B55D4C`, Sage `#6A8478`, Plum `#7B5D8A`, Charcoal `#2A2622`) or **Obsidian Stock** (`#171513` deep cotton-rag stock, `#EDE6DA` primary ink, `#AEA498` muted ink, Top-5 inks: Ochre `#DDA94B`, Terracotta `#D1725F`, Sage `#82A395`, Plum `#A282B3`, Bone `#D8CFC2`). Note: Light-mode UI controls deepen `--accent-terracotta` to `#9B4737` for WCAG AA text contrast.
- **Format Presets & Export Filenames:**
  - `12×16″ Poster` (`3600 × 4800 px`, `3:4`), `12×12″ Sleeve` (`3600 × 3600 px`, `1:1`, `-sleeve`), `9:16 Wallpaper` (`2160 × 3840 px`, `9:16`, `-wallpaper`).
  - Deterministic filenames encode scope, format, stock, and output type—e.g. `how-2026-sounded-300dpi.png`, `the-years-in-sound-sleeve-dark-300dpi.png`, `the-last-12-months-wallpaper-4k.png`, or `how-2026-sounded-vector.svg`.

### 5. Spotify Adapter Rules (v1)
- Accepts full Spotify `.zip` exports, Extended Streaming History (`Streaming_History_Audio_*.json`), basic 1-year Account Data (`StreamingHistory_music_*.json` / `StreamingHistory*.json`), and legacy `endsong_*.json`.
- Automatically excludes podcasts, audiobooks, video history files, macOS `__MACOSX`/dotfile forks, malformed records, and brief plays under `30 seconds` (`< 30,000 ms`).
- Deterministically sorts and deduplicates identical plays when overlapping JSON files are dropped together.
- Converts UTC timestamps to the user's local browser timezone using DST-safe calendar-day math (`localCalendarDayDiff`).
- Extracts skip signals (`skipped` / `reason_end` `fwdbtn` or `backbtn`) when present for listening-fingerprint metrics.
- Ranks and weights all visual marks strictly by **total listening time (minutes played)**.
- Automatically switches the second grouping dimension from `Top Albums` to `Top Tracks` when fewer than `15%` of plays include album metadata (such as basic 1-year Account Data).

### 6. Timeline Scopes & Adaptive Resolution
- **Single Year (default):** Picks the most recent calendar year with at least `20` qualifying plays (`360° = Jan–Dec`, weekly columns).
- **Last 12M (`rolling12`):** Rolling 12-month calendar window anchored to the archive's latest play (`weekly` columns).
- **All Years (`all`):** Continuous multi-year timeline spanning the full archive, automatically adapting angular column density (`weekly` for 1–3 years, `bi-weekly` for 4–6 years, `monthly` for 7+ years) so dense archives stay crisp.

### 7. Concentric Data Encoding (Outside → In)
Every disc includes an open `5.5°` 12 o'clock radial index seam with quiet scale micro-labels (`M`, `S`, `#1`, `#5`):
1. **Perimeter Calendar Axis:** Clean geometric baseline (`12 o'clock` = start of period, advancing clockwise) with minor ticks, month ticks/labels, and year dividers.
2. **7-Ring Radial Contribution Calendar:** `7` concentric rings (`Mon` outermost to `Sun` innermost) across angular buckets. Dot radius and opacity scale with minutes played (95th-percentile normalized); dot color reflects the dominant Top-5 favorite played that day (or muted ink outside the Top 5). The top 3 highest-minute days receive concentric peak-day rings.
3. **Dominant Rotation Crown:** Segmented blocks crowning whichever Top-5 favorite led each angular bucket.
4. **Radial Peak Barcode Ring & Era-Transition Hatches:** Fine radial needles around 360° encoding listening volume peaks, punctuated by diagonal 11-stroke hatch wedges at year boundaries and sustained Top-5 crown shifts.
5. **Top-5 Concentric Vinyl Grooves:** Deterministic mapping (`#1` outermost to `#5` innermost) to the 5 archival inks, rendered as tapered Catmull-Rom micro-groove runs encoding rotation intensity over time, with diamond markers noting each favorite's first-ever play in the scoped period.
6. **Stippled Discovery Band:** Deterministic organic stippled grain encoding rest-of-library breadth and distinct artist/track exploration.
7. **Recessed Vinyl Label & Spindle:** Geometric core with concentric hairlines and 8 radial tick marks.

### 8. Interactive Studio, Legend Modes & Customization
- **Pointer, Touch & Keyboard Inspection:** Hovering, tapping, or navigating by keyboard (`Enter` / Arrow keys across 11 rings × 12 slices; `Escape` to dismiss) highlights the active ring, sector, or daily dot on the vector SVG overlay and displays a museum placard with live metrics and layer explanations.
- **Top-5 Ink Cross-Highlighting:** Hovering or clicking any entity in the ledger's Top-5 list isolates its groove band and calendar dots on the record while dimming non-matching marks (`Show all` or `Escape` resets).
- **Play Timeline Sweep:** Animates a hairline terracotta needle clockwise around the record over 18 seconds (12 discrete steps under `prefers-reduced-motion: reduce`), reading out each period's dominant rotation live.
- **Printed Legend Modes:**
  - `Minimal`: stat footer only (`<PLAYS> SONGS · <MINUTES> MINUTES`).
  - `Colophon`: adds a centered hairline rule and two-row Top-5 archival ink key.
  - `Annotated`: adds 4 corner callouts (`7-RING CALENDAR`, `PEAK WAVEFORM`, `TOP-5 GROOVES`, `DISCOVERY BAND`), a hatched divider, 4 hatched listening-fingerprint gauges (`replay loyalty`, `discovery breadth`, `track completion`, `night listening`), a macro volume sparkline with peak callout, and the colophon key.
- **Poster Typography & Restraint:**
  - App title: `How Your Years Sounded`.
  - Dynamic poster headers: `HOW <YEAR> SOUNDED`, `THE LAST 12 MONTHS`, or `THE YEARS IN SOUND`, with an optional editable custom title (`maxlength="48"`).
  - Collapsible press ledger (`[` shortcut or header button) expands the poster into a centered gallery view.

## Non-Goals (v1)
- **No Spotify OAuth or live API integration:** Eliminates backend servers, API quotas, and user credentials in favor of permanent offline export files.
- **No user accounts, cloud storage, or analytics:** All state stays strictly on-device.
- **No conventional BI dashboards:** Every visual element serves the archival vinyl print metaphor.
