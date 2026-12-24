# Spotify Vinyl Art

Turn your Spotify streaming history into a 300-DPI, vinyl-inspired archival poster—parsed **locally in your browser** with zero server uploads.

Built around a concentric record metaphor: inner etched grooves trace the Top 5 artists or albums you kept in heavy rotation, a radial barcode ring marks daily peak sessions, a stippled grain band reflects long-tail discovery, and seven outer dot-matrix rings act as a radial `Mon–Sun` contribution calendar framed by month and year perimeter ticks.

---

## Features

- **100% Client-Side & Private** — Drag and drop your full Spotify export `.zip`, Extended History `Streaming_History_Audio_*.json`, or Account Data `StreamingHistory_music_*.json`. Parsing runs in a browser Web Worker, fonts are self-hosted, and normalized data is cached locally in `IndexedDB`. Nothing leaves your device.
- **Archival Vinyl Layout** — Canvas + SVG hybrid stage on screen paired with a `3600 × 4800 px` (`12 × 16″` @ 300 DPI) print-ready PNG exporter on warm `#F4EFE6` archival paper stock.
- **Single-Year & Multi-Year Timelines** — Defaults to your latest active year (`360° = Jan–Dec`) and toggles seamlessly to a continuous multi-year timeline that automatically adapts angular resolution (`weekly` → `bi-weekly` → `monthly`) so multi-year archives stay razor-sharp.
- **Generic Platform Adapter Architecture** — Normalized `MusicHistoryAdapter` pipeline separates raw export parsing from radial aggregation and rendering. See [`ADAPTERS.md`](./ADAPTERS.md) to add Apple Music, Google/YouTube Music, or Last.fm.

---

## Development

Requires **Node.js 20+** and **pnpm**:

```bash
pnpm install
pnpm dev
```

Run tests and typechecks:

```bash
pnpm test
pnpm typecheck
```

---

## Deploying to Cloudflare Pages

The project is pre-configured with Nuxt's `cloudflare-pages-static` Nitro preset and [`wrangler.jsonc`](./wrangler.jsonc):

- **Build command:** `pnpm generate`
- **Build output directory:** `dist`

---

## Getting Your Spotify Data

1. Open [Spotify Account Privacy](https://www.spotify.com/account/privacy/).
2. Request **Extended streaming history** (recommended: lifetime history including album names) or **Account data** (faster, ~12 months; gracefully falls back from *Top Albums* to *Top Tracks*).
3. Once your `.zip` arrives, drop it directly onto the landing page—or click **Explore Demo Data** to inspect a 4-year synthetic archive immediately.

---

## Design & Credits

- Visual design system and tokens: [`DESIGN.md`](./DESIGN.md)
- Product rules and data encoding spec: [`PRODUCT.md`](./PRODUCT.md)
- Platform adapter authoring guide: [`ADAPTERS.md`](./ADAPTERS.md)
- Visual inspiration credited to [Nadieh Bremer (Visual Cinnamon)](https://www.visualcinnamon.com/), including her [GDQS Data Art Collection](https://www.visualcinnamon.com/art/) and [Sony Music data art](https://www.visualcinnamon.com/portfolio/sony-music-data-art/).

---

## License

This project is licensed under the [MIT License](LICENSE).
