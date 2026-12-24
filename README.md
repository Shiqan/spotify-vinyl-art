# Spotify Vinyl Art

Turn your Spotify streaming history into a printable, vinyl-inspired archival poster—parsed **locally in your browser** with zero uploads.

Built around a concentric record metaphor: inner grooves capture genre and artist share across time, outer dot-matrix rings act like a radial GitHub contribution graph for listening frequency, and perimeter ticks mark months and years.


## Features

- **100% Client-Side & Private** — Drag and drop your `Streaming_History_Audio_*.json`, `StreamingHistory_music_*.json`, or full Spotify export `.zip`. Nothing leaves your device.
- **Vinyl-Inspired Generative Layout** — Concentric genre rings, stippled grain bands, radial dot-matrix frequency rings, and perimeter date ticks rendered via D3.js + HTML5 Canvas/SVG.
- **Generic Schema** — Normalization layer separates raw Spotify export parsing from rendering, making it straightforward to add Last.fm, Apple Music, or mock data later.
- **Export Ready** — High-DPI PNG / SVG poster export designed for framing on warm archival paper.


## Getting Your Spotify Data

1. Open [Spotify Account Privacy](https://www.spotify.com/account/privacy/).
2. Request **Account data** (faster, ~12 months) or **Extended streaming history** (lifetime history; takes longer to arrive).
3. Once your ZIP arrives, drop it directly into the app—or use the built-in mock dataset to explore immediately.

> **Note on genres:** Spotify's data export does not include genre tags. The default view groups by **Artist** or **Album**, with an optional offline/local genre enrichment step (e.g., via MusicBrainz or Last.fm tags cached in `localStorage`).


## Design & Credits

Visual system and archival print tokens are documented in [`DESIGN.md`](./DESIGN.md).  
Inspired by the generative data art of [Nadieh Bremer (Visual Cinnamon)](https://www.visualcinnamon.com/), including her [GDQS Data Art Collection](https://www.visualcinnamon.com/art/) and [Sony Music data art](https://www.visualcinnamon.com/portfolio/sony-music-data-art/).


## License

This project is licensed under the [MIT License](LICENSE).