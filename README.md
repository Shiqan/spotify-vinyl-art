# Spotify Vinyl Art

Turn your Spotify streaming history into a 300-DPI, vinyl-inspired archival print—parsed **locally in your browser** with zero server uploads.

Built around a concentric record metaphor: inner etched grooves trace the Top 5 artists, albums, or tracks you kept in heavy rotation, a radial peak barcode and dominant crown mark daily intensity and era shifts, a stippled grain band reflects long-tail discovery, and seven outer dot-matrix rings act as a radial `Mon–Sun` contribution calendar framed by month and year perimeter ticks.

![Spotify Vinyl Art studio view showing an example 2026 poster split diagonally between light and dark themes](docs/studio-example.png)

## Features

- **100% Client-Side & Private** — The app reads your Spotify `.zip` or `.json` files in a browser Web Worker. It saves parsed data in `IndexedDB` on your device. No data leaves your computer.
- **High-Resolution Exports** — Select one of three sizes: `12×16″` Poster (`3600 × 4800 px`), `12×12″` Vinyl Sleeve (`3600 × 3600 px`), or `9:16` 4K Wallpaper (`2160 × 3840 px`). Download the poster as a PNG file (rendered in a Web Worker) or a standalone SVG file with embedded fonts.
- **Light and Dark Themes** — Switch between light mode (`#F4EFE6` cream) and dark mode (`#171513` obsidian). The poster matches the selected theme.
- **Time Range Selection** — View one year (`HOW <YEAR> SOUNDED`) or all years (`THE YEARS IN SOUND`). The chart adjusts its spacing automatically (`weekly`, `bi-weekly`, or `monthly`).
- **Inner Groove Options** — Group the inner rings by `Top Artists` or `Top Albums`. If album data is missing, the app uses `Top Tracks`.
- **Center Label Styles** — Select `24h Clock` to show your listening hours around the center, or `Pressing Label` to show catalog metadata and curved text.
- **Printed Legends and Custom Titles** — Select `Minimal`, `Colophon` (Top-5 color key), or `Annotated` (ring labels, four listening gauges, and a volume chart). You can also enter a custom poster title.
- **Interactive View** — Move the pointer over, tap, or use the keyboard (`Enter`, Arrow keys, `Escape`) to inspect any ring or day. Select a Top-5 item in the side panel to highlight it on the disc. Press `[` to hide or show the side panel.
- **Adapter Architecture** — A Worker-safe `MusicHistoryAdapter` interface (`app/utils/adapters/types.ts`) separates file parsing from chart rendering. This lets developers add other services such as Apple Music, YouTube Music, or Last.fm.

## Getting Your Spotify Data

1. Open [Spotify Account Privacy](https://www.spotify.com/account/privacy/).
2. Request **Extended streaming history** (recommended: lifetime history including album names) or **Account data** (faster, ~12 months; automatically falls back from *Top Albums* to *Top Tracks*).
3. Once your `.zip` arrives, drop it directly onto the page (no unzipping required)—or click **Explore Demo Data** to explore a built-in 4-year synthetic archive (`2023–2026`) immediately.

## Local Development

This app uses Nuxt 4, Vue 3, TypeScript, Canvas, SVG, and `fflate`. It is configured to deploy to Cloudflare Workers using [`wrangler.jsonc`](./wrangler.jsonc).

```bash
pnpm install    # Install dependencies
pnpm dev        # Start the development server
pnpm test       # Run Vitest unit and rendering tests
pnpm typecheck  # Run type checks (vue-tsc)
pnpm build      # Build for production
```

## Documentation & Credits

- Visual design system and tokens: [`DESIGN.md`](./DESIGN.md)
- Product brief, data encoding, and adapter rules: [`PRODUCT.md`](./PRODUCT.md)
- Visual inspiration credited to [Nadieh Bremer (Visual Cinnamon)](https://www.visualcinnamon.com/), including her [GDQS Data Art Collection](https://www.visualcinnamon.com/art/) and [Sony Music data art](https://www.visualcinnamon.com/portfolio/sony-music-data-art/).

## License

This project is licensed under the [MIT License](LICENSE).
