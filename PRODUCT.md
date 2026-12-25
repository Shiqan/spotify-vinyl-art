# PRODUCT.md — Spotify Vinyl Art

## Overview
A 100% client-side generative print studio that transforms personal music streaming archives into high-resolution (`3600 × 4800 px`, `12 × 16"` @ 300 DPI) archival vinyl posters. Built on a generic TypeScript `MusicHistoryAdapter` contract so any music history source (Apple Music, YouTube/Google Music, Last.fm) can plug into the visualization pipeline, shipping v1 with comprehensive Spotify archive support and built-in synthetic demo data.

## Core Decisions & Product Rules
- **Strict Local Privacy & Self-Hosted Assets:** Parsing runs locally in the browser (Web Worker for `.zip` and multi-file `.json` archives). Fonts (`Cormorant Garamond` and `Source Serif 4`) are self-hosted; zero analytics or external metadata/genre API calls ever fire.
- **Upload Safety, Timeouts & Recovery:**
  - Upfront guards reject unsupported extensions, dropped folders, empty `0-byte` files, raw uploads over `500 MB`, and zip-bomb payloads exceeding `500 MB` uncompressed JSON.
  - File reading (`30s`) and background parsing (`45s` inactivity heartbeat / `2m` max deadline) run inside `withParseTimeout` watchdogs that automatically terminate hung Workers, alongside an explicit user `Cancel` action and dismissible inline notices.
- **Persistence:** Normalized listening archives are cached locally in browser `IndexedDB` so page reloads preserve the user's poster immediately, paired with an explicit `Clear data` action. Demo data stays ephemeral in memory and never overwrites a real cached archive.
- **Light & Dark Pressings (`Cream Stock` & `Obsidian Stock`):**
  - Supports system `prefers-color-scheme` with a zero-FOUC boot script and one-click toggle persisted to `localStorage`.
  - **Light Stock (`#F4EFE6`):** Warm archival paper with `#2A2622` primary ink, `#6E665E` muted ink, and archival inks (`#1` Ochre `#C99A3B`, `#2` Terracotta `#B55D4C`, `#3` Sage `#6A8478`, `#4` Plum `#7B5D8A`, `#5` Charcoal `#2A2622`).
  - **Dark Stock (`#171513`):** Deep warm obsidian cotton-rag stock (never pure `#000000`) with `#EDE6DA` bone primary ink, `#AEA498` WCAG-AA muted ink, and calibrated mineral screenprint pigments (`#1` Ochre `#DDA94B`, `#2` Terracotta `#D1725F`, `#3` Sage `#82A395`, `#4` Plum `#A282B3`, `#5` Bone `#D8CFC2`). 300-DPI PNG downloads automatically match the active theme (`-dark-300dpi.png` in dark mode).
- **Spotify Adapter Rules (v1):**
  - Accepts full Spotify `.zip` exports, Extended Streaming History (`Streaming_History_Audio_*.json`), and basic 1-year Account Data (`StreamingHistory_music_*.json` / `StreamingHistory*.json`).
  - Automatically excludes podcasts, audiobooks, macOS `__MACOSX`/`._*` forks, malformed entries, and brief plays under `30 seconds` (`< 30,000 ms`).
  - Converts UTC timestamps to the user's local browser timezone with DST-safe calendar-day math.
  - Ranks and weights all visual marks by **total listening time (minutes played)**.
  - Gracefully switches the `Top Albums` grouping option to `Top Tracks` when basic 1-year Account Data lacks album metadata.
- **Concentric Data Encoding & Interactive Hover Inspection (Outside → In):**
  1. **Perimeter Calendar Axis:** Clean geometric circle (`12 o'clock` = start of period, advancing clockwise) with month/year dividers and fine sub-ticks.
  2. **7-Ring Radial Contribution Calendar:** `7` concentric rings (`Mon`–`Sun`) across angular time buckets (weekly up to 3 years, bi-weekly for 4–6 years, monthly for 7+ years). Dot radius and opacity scale with minutes played; dot color reflects the dominant Top-5 Artist/Album played that day (or warm muted ink when listening outside the Top 5).
  3. **Dominant Rotation Crown & Ruler:** Segmented blocks crowning whichever Top-5 favorite led each period.
  4. **Radial Peak Barcode Ring:** Fine radial strokes around 360° encoding daily/bucket total listening volume peaks.
  5. **Top-5 Concentric Vinyl Grooves:** Deterministic mapping to the 5 archival inks, where arc density and multi-groove etching encode each Top-5 artist/album's rotation over time.
  6. **Stippled Discovery Band:** Organic stippled grain encoding rest-of-library breadth and unique artist/track exploration.
  7. **Recessed Vinyl Label & Spindle:** Geometric core with crisp concentric hairlines.
  - Hovering (or tapping on touch screens) anywhere on the disc highlights the active concentric band, time-slice sector, or daily dot on the vector SVG overlay and displays a museum placard explaining that layer and its live metrics.
- **Poster Typography & Studio Restraint:**
  - Landing & Studio title: `How Your Years Sounded`.
  - Dynamic poster header: `HOW <YEAR> SOUNDED` (single year) or `THE YEARS IN SOUND` (multi-year).
  - Live stat footer: `<PLAYS> SONGS · <MINUTES> MINUTES`, with a toggleable minimalist archival colophon legend naming the 5 ink-coded Top Artists/Albums.
  - Collapsible press ledger (`[` shortcut or header button) smoothly expands the poster into a centered gallery view.
