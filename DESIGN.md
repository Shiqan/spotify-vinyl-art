# DESIGN.md — `Spotify Vinyl Art`

UI and visual design system for the **Years in Rotation** poster generator and landing/upload experience.  
Aesthetic direction: **archival printmaking meets vinyl record plaque**—quiet, tactile, warm cream paper, crisp hairlines, and structured concentric data marks with zero dashboard clutter.  
Visual inspiration credited to [Nadieh Bremer (Visual Cinnamon)](https://www.visualcinnamon.com/).

---

## 1. Principles

1. **Print-First Restraint** — Generous negative space, flat front-facing composition, no heavy drop shadows, no neon gradients, and no card-heavy dashboard chrome.
2. **Data as Physical Texture** — Treat listening history like engraved vinyl grooves and stippled ink dots rather than conventional bar/line charts.
3. **Zero Outer Waves** — Keep the circular centerpiece perimeter crisp and geometric; visual energy comes from density, dot sizing, and subtle layered opacity inside the circle.
4. **Legible Time Structure** — Every visualization includes clear perimeter date markers (month ticks and year labels) so the artwork reads as both a poster and a personal timeline.

---

## 2. Color Tokens

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--bg-paper` | `#F4EFE6` | Warm cream archival paper canvas (optional subtle grain overlay at ~3% opacity) |
| `--ink-primary` | `#2A2622` | Display headings, primary copy, active ticks |
| `--ink-muted` | `#6E665E` | Captions, microcopy, secondary labels |
| `--border-hairline` | `#D8D0C4` | `1px` poster frame, dividers, subtle inner rings |
| `--accent-terracotta` | `#B55D4C` | Primary genre/ring hue & active drop-zone focus |
| `--accent-plum` | `#7B5D8A` | Secondary genre/ring hue |
| `--accent-ochre` | `#C99A3B` | Highlight genre/ring hue & warm metallic accent |
| `--accent-sage` | `#6A8478` | Secondary genre/ring hue & default dashed border |

> Avoid pure `#000000` or pure `#FFFFFF`. Keep overlapping rings at `0.18–0.85` opacity depending on data density.

---

## 3. Typography

| Role | Font Family | Weight | Size | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Poster / Hero Title | `Cormorant Garamond` | `500` | `44–56px` | Uppercase tracked (`0.06em`) for poster headers; sentence case for landing `<h1>` |
| Poster Subtitle / Caption | `Source Serif 4` | `400` | `14–16px` | Quiet uppercase tracking (`0.08em`) beneath the disc |
| Body Copy | `Source Serif 4` | `400` | `16–18px` | `line-height: 1.55`, `max-width: 42ch` |
| Perimeter Dates & Microcopy | `Source Serif 4` or clean mono | `400` | `10–12px` | `JAN`–`DEC` ticks, year markers (`2023`, `2024`, `2025`, `2026`), privacy note |

---

## 4. Poster Anatomy (Core Visualization)

Rendered inside a `3:4` aspect-ratio frame with a `1px solid var(--border-hairline)` outer border:

1. **Header:** Centered `YEARS IN ROTATION` (`Cormorant Garamond`).
2. **Centerpiece Disc (from center outward):**
   - **Spindle & Label Core:** Recessed warm cream circle with fine concentric hairline rings.
   - **Inner Genre Bands:** Stepped concentric arcs and stippled grain bands encoding genre/artist share over time.
   - **Outer Contribution Dot Matrix:** Structured radial rings of evenly spaced dots (inspired by the GitHub contribution graph). Dot radius and opacity scale with listening frequency per day/week; color maps to dominant genre.
   - **Perimeter Calendar Axis:** Clean outer hairline circle with short daily/weekly ticks, medium month ticks (`JAN`–`DEC`), and longer year dividers (`2023`, `2024`, `2025`, `2026`).
3. **Footer:** Centered `FREQUENCY & GENRE ARCHIVE` (`Source Serif 4`).

---

## 5. Landing / Upload Screen UI System

- **Desktop Layout:** Two-column asymmetric split (`45%` editorial upload block / `55%` live ambient concentric disc preview bleeding off the right edge).
- **Mobile (`< 900px`):** Stacked layout with the upload block on top and a cropped arc of the disc subtly anchored at the bottom.

### Components & States

- **Drop Zone (Default):** `1px dashed var(--accent-sage)`, `12px` radius, transparent fill over `--bg-paper`, minimal concentric ring icon + `"Drop Spotify JSON or ZIP here"`.
- **Drop Zone (Drag-Over / Hover):** Border shifts to `1px solid var(--accent-terracotta)` with a faint tint (`rgba(181, 93, 76, 0.05)`). Preview disc rotates slightly faster as tactile feedback.
- **Parsing State:** Replace prompt text with a thin concentric SVG progress ring and a single status line (`"Reading 24,180 plays locally…"`).
- **Error State:** Inline muted-terracotta message below the drop zone (`"Expected Streaming_History_Audio_*.json or your Spotify ZIP."`). No modal popups or red alert banners.
- **Secondary Button (`Explore Demo Data`):** Full-width under the drop zone, `1px solid #C9C0B3`, `8px` radius, transparent/cream fill, subtle darken on hover.
- **Privacy Microcopy:** `12px` centered beneath the button in `--ink-muted`: `"Parsed locally in your browser. Nothing leaves your device."`

---

## 6. Motion & Rendering Guidelines

- **Canvas + SVG Split:** Draw high-density dot matrices, stippled bands, and concentric arcs on `<canvas>` (scaled by `window.devicePixelRatio`) for smooth transitions and crisp 300-DPI exports; keep perimeter ticks, year labels, and poster titles in `<svg>` or HTML for razor-sharp typography.
- **Ambient Motion:** Slow, calm idle rotation (~`0.05 deg/frame`) on the landing preview; pause automatically when `prefers-reduced-motion: reduce` is enabled.