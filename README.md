# Spotify Vinyl Art

Turn your Spotify streaming history into a 300-DPI, vinyl-inspired archival print—parsed **locally in your browser** with zero server uploads.

Built around a concentric record metaphor: inner etched grooves trace the Top 5 artists, albums, or tracks you kept in heavy rotation, a radial peak barcode and dominant crown mark daily intensity and era shifts, a stippled grain band reflects long-tail discovery, and seven outer dot-matrix rings act as a radial `Mon–Sun` contribution calendar framed by month and year perimeter ticks.

![Spotify Vinyl Art studio view showing an example 2026 poster](docs/studio-example.png)

## Features

- **100% Client-Side & Private** — Drop your full Spotify export `.zip`, Extended History `Streaming_History_Audio_*.json`, Account Data `StreamingHistory_music_*.json`, or legacy `endsong_*.json`. Parsing runs in a browser Web Worker, fonts are self-hosted, and normalized archives are cached locally in `IndexedDB`. Nothing ever leaves your device.
- **Archival Print & Wallpaper Exports** — Choose from three presets (`12×16″` 300-DPI Poster at `3600 × 4800 px`, `12×12″` 300-DPI Vinyl Sleeve at `3600 × 3600 px`, or `9:16` 4K Wallpaper at `2160 × 3840 px`) and export either a high-resolution **PNG** (rendered off-main-thread via `OffscreenCanvas`) or a standalone **Vector SVG** with embedded WOFF2 fonts.
- **Cream & Obsidian Pressings** — Supports light (`#F4EFE6` archival cream) and dark (`#171513` obsidian cotton-rag) themes with an independent per-poster **Print Stock** selector (`Match UI`, `Cream`, or `Obsidian`).
- **Flexible Timelines & Adaptive Resolution** — Defaults to your latest active year (`HOW <YEAR> SOUNDED`), switches to a rolling `Last 12M` window (`THE LAST 12 MONTHS`), or spans `All Years` (`THE YEARS IN SOUND`) with automatic angular resolution (`weekly` → `bi-weekly` → `monthly`).
- **Printed Legends & Custom Titles** — Toggle between `Minimal`, `Colophon` (Top-5 archival ink key), and `Annotated` (ring callouts, 4 listening-fingerprint gauges, and a macro volume sparkline), plus an editable custom poster title.
- **Interactive Exhibition Studio** — Inspect any ring, groove, or day via pointer hover, touch tap, or keyboard navigation (`Enter` / Arrow keys / `Escape`), click any Top-5 ink in the ledger to isolate it on the disc, run the `Play Timeline` radial sweep, or press `[` to collapse the press ledger into a centered gallery view.
- **Generic Platform Adapter Architecture** — A pure, Worker-safe `MusicHistoryAdapter` contract (`app/utils/adapters/types.ts`) separates raw export parsing from radial aggregation and rendering, making it straightforward to add Apple Music, YouTube/Google Music, or Last.fm.

## Getting Your Spotify Data

1. Open [Spotify Account Privacy](https://www.spotify.com/account/privacy/).
2. Request **Extended streaming history** (recommended: lifetime history including album names) or **Account data** (faster, ~12 months; automatically falls back from *Top Albums* to *Top Tracks*).
3. Once your `.zip` arrives, drop it directly onto the page (no unzipping required)—or click **Explore Demo Data** to explore a built-in 4-year synthetic archive (`2023–2026`) immediately.

## Local Development

Built with Nuxt 4, Vue 3, TypeScript, Canvas + SVG, and `fflate` (configured for Cloudflare Workers static/module deployment).

```bash
pnpm install
pnpm dev
```

Useful scripts:

```bash
pnpm test       # Run Vitest unit & rendering tests
pnpm typecheck  # Run nuxt typecheck (vue-tsc)
pnpm build      # Build for production
```

## Documentation & Credits

- Visual design system and tokens: [`DESIGN.md`](./DESIGN.md)
- Product brief, data encoding, and adapter rules: [`PRODUCT.md`](./PRODUCT.md)
- Visual inspiration credited to [Nadieh Bremer (Visual Cinnamon)](https://www.visualcinnamon.com/), including her [GDQS Data Art Collection](https://www.visualcinnamon.com/art/) and [Sony Music data art](https://www.visualcinnamon.com/portfolio/sony-music-data-art/).

## License

This project is licensed under the [MIT License](LICENSE).
