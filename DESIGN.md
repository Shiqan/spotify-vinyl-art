# DESIGN.md — Spotify Vinyl Art

Visual inspiration credited to [Nadieh Bremer — Visual Cinnamon](https://www.visualcinnamon.com/).

## 1. Design Principles

Apply these principles to all screens and visualizations.

1. **Print-first design**
   - Use generous negative space and flat, front-facing archival compositions.
   - Avoid heavy drop shadows, neon gradients, and conventional dashboard cards.

2. **Represent data as physical texture**
   - Use concentric grooves, radial needles, stippled grain, and dot matrices to represent listening density.
   - Do not use conventional bar, pie, or line charts in the studio UI (the only exception is the minimalist archival macro sparkline inside the optional `Annotated` print footer).

3. **Keep the outer perimeter clear**
   - Keep the outer edge of the disc crisp and geometric, interrupted only by the open 12 o'clock radial index seam and perimeter calendar ticks.
   - Do not add decorative waves outside the disc; convey density through dot radius, groove thickness, and opacity inside the disc.

4. **Show the time structure**
   - Anchor every disc at 12 o'clock advancing clockwise, with clear sub-ticks, month markers, and year dividers.
   - Keep all date and scale labels legible at both screen and print resolutions.

## 2. Color System

Use the tokens below throughout the application and poster.

![Color Palette](docs/color-palette.svg)

### 2.1 Core Surface & Ink Tokens (Light & Dark Stock)

| Token | Light Stock (`Cream`) | Dark Stock (`Obsidian`) | Purpose |
|:---|:---|:---|:---|
| `--bg-paper` | `#F4EFE6` | `#171513` | Main background (warm cream or deep obsidian cotton-rag; never `#000000` or `#FFFFFF`). |
| `--bg-paper-elevated` | `#EFE8DC` | `#201D1A` | Recessed vinyl label fill and subtle elevated surfaces. |
| `--bg-paper-recessed` | `#EAE2D3` | `#110F0E` | Spindle core fill and subtle recessed controls. |
| `--bg-loupe` | `#FAF6EE` | `#221F1B` | Floating/pinned museum inspection placard surface. |
| `--ink-primary` | `#2A2622` | `#EDE6DA` | Main text, headings, hairline frame, and active ticks. |
| `--ink-muted` | `#6E665E` | `#AEA498` | Captions, secondary text, and non-Top-5 data marks. |
| `--border-hairline` | `#D8D0C4` | `#2E2A25` | Section dividers and inner label rings. |
| `--border-control` | `#C9C0B3` | `#3F3933` | Interactive button, select, and input borders. |

### 2.2 Accent Colors (Top-5 Archival Inks)

| Rank & Token | Light Stock (`Cream`) | Dark Stock (`Obsidian`) | Purpose |
|:---|:---|:---|:---|
| `#1` `--accent-ochre` | `#C99A3B` | `#DDA94B` | Top-1 artist/album/track ink and metallic accent. |
| `#2` `--accent-terracotta` | `#B55D4C` (poster) / `#9B4737` (UI) | `#D1725F` | Top-2 artist/album/track ink, active drop-zone border, focus ring, and error text. |
| `#3` `--accent-sage` | `#6A8478` | `#82A395` | Top-3 artist/album/track ink and default drop-zone border. |
| `#4` `--accent-plum` | `#7B5D8A` | `#A282B3` | Top-4 artist/album/track ink. |
| `#5` Charcoal / Bone | `#2A2622` | `#D8CFC2` | Top-5 artist/album/track ink. |

> [!NOTE]
> On Light Stock, the UI token `--accent-terracotta` (`#9B4737` in `assets/css/main.css`) is intentionally deepened relative to the printmaking ink (`#B55D4C` in `utils/poster/palette.ts`) so inline error notices, links, and focus outlines exceed WCAG AA contrast against `#F4EFE6`.

### 2.3 Color Rules

- Use `--bg-paper` as the main surface and never use pure black (`#000000`) or pure white (`#FFFFFF`).
- Assign the 5 archival inks deterministically by rank (`#1`–`#5`) across the poster, ink key, colophon, and inspection placard.
- Modulate overlapping groove and dot opacity between `0.18` and `0.85` based on listening intensity.
- Use `--dropzone-drag-tint` (`rgba(181, 93, 76, 0.05)` light / `rgba(209, 114, 95, 0.09)` dark) for active drag-over tinting.

## 3. Typography

Self-hosted via `@fontsource` (zero external font requests).

| Role | Font Family | Loaded Weights | Size | Requirements |
|:---|:---|:---|:---|:---|
| Poster / Hero Title | `Cormorant Garamond` | `400`, `500`, `600` | `44–56px` | Weight `500`. Uppercase with `0.06em` letter spacing on posters; sentence case with `text-wrap: balance` on landing/studio headings. |
| Poster Subtitle / Caption | `Source Serif 4` | `400`, `400i`, `500` | `14–20px` | Uppercase with `0.08em` letter spacing and `tabular-nums` for stat footers. |
| Body Copy | `Source Serif 4` | `400`, `500` | `16–18px` | `line-height: 1.55–1.58`, `max-width: 42ch`. |
| Dates, Metrics & Microcopy | `Source Serif 4` | `400`, `500` | `10–14px` | Apply `font-variant-numeric: tabular-nums` to counts, durations, percentages, and years. |
| Filenames / Code | System monospace | `400` | `12px` | Used strictly for file patterns (e.g., `Streaming_History_Audio_*.json`). |

### 3.1 Typography Rules

- Use `Cormorant Garamond` for display headings and poster titles; use `Source Serif 4` for all UI controls, body copy, captions, and date labels.
- Keep wide tracked poster headers and footers clamped to `84%` of the frame width via uniform scaling so long custom titles never clip.
- Do not introduce additional font families without an explicit requirement.

## 4. Poster Design

### 4.1 Print Formats & Frame

Support three archival print/screen presets, each framed by a `1px` inset hairline rectangle (`stroke: --ink-primary`, `stroke-opacity: 0.58`):

| Format | Aspect Ratio | ViewBox | Export Resolution | Target Use |
|:---|:---|:---|:---|:---|
| `12×16″ Poster` (default) | `3:4` | `1200 × 1600` | `3600 × 4800 px` (300 DPI) | Framed archival wall print. |
| `12×12″ Sleeve` | `1:1` | `1200 × 1200` | `3600 × 3600 px` (300 DPI) | Square vinyl jacket pressing. |
| `9:16 Wallpaper` | `9:16` | `1080 × 1920` | `2160 × 3840 px` (4K) | Mobile lock/home screen. |

### 4.2 Header

- Center the title above the disc in uppercase `Cormorant Garamond` (`0.06em` letter spacing):
  - Single year: `HOW <YEAR> SOUNDED`
  - Rolling 12 months: `THE LAST 12 MONTHS`
  - Multi-year (`All Years`): `THE YEARS IN SOUND`
  - Custom user title: optional override up to `48` characters, auto-scaled to fit the frame.

### 4.3 Centerpiece Disc (Center Outward)

Build the disc concentrically around an open `5.5°` 12 o'clock radial index seam carrying quiet scale micro-labels (`M`, `S`, `#1`, `#5`):

**A. Spindle and label core (`0` – `0.304 R`)**
- Recessed `--bg-paper-elevated` label circle with fine concentric hairline rings, 8 radial tick marks, and a `--bg-paper-recessed` spindle hole (`0.028 R`).

**B. Stippled discovery band (`0.324` – `0.378 R`)**
- Organic deterministic stippled grain representing rest-of-library breadth and unique artist/track exploration.

**C. Top-5 concentric vinyl grooves (`0.416` – `0.720 R`)**
- Five stepped radial bands (`#5` innermost to `#1` outermost) rendered as tapered Catmull-Rom micro-groove runs in the 5 archival inks.
- Mark each Top-5 entity's first-ever play in the scoped period with a subtle diamond debut marker.

**D. Radial peak barcode ring & era-transition hatches (`0.726` – `0.774 R`)**
- Fine radial needles around 360° encoding daily/bucket total listening peaks.
- Diagonal 11-stroke hatch wedges marking year boundaries and sustained Top-5 crown leadership shifts.

**E. Dominant rotation crown (`0.798 R`)**
- Segmented radial crown blocks indicating whichever Top-5 favorite led each angular bucket.

**F. Outer 7-ring contribution dot matrix (`0.838` – `0.970 R`)**
- Seven concentric rings (`Mon` outermost to `Sun` innermost) inspired by the GitHub contribution graph.
- Scale dot radius and opacity with listening minutes; color by the dominant Top-5 favorite (or `--ink-muted` outside the Top 5). Highlight the top 3 highest-minute peak days with crisp concentric rings.

**G. Perimeter calendar axis (`1.0 R`)**
- Crisp open baseline arc (`12 o'clock` = start of period, advancing clockwise) with short minor ticks, medium month ticks (`JAN`–`DEC`), and long year dividers flanking the 12 o'clock seam and internal year boundaries.

### 4.4 Footer & Printed Legend Modes

Center `<PLAYS> SONGS · <MINUTES> MINUTES` below the disc in uppercase `Source Serif 4` (`0.08em` tracking, `tabular-nums`), supporting three printed legend modes:

1. **Minimal** — Stat footer only; maximizes disc scale and negative space.
2. **Colophon** — Adds a centered hairline rule and two-row Top-5 archival ink key (`swatch · Name · duration`) beneath the stat footer.
3. **Annotated** — Scales the disc slightly to accommodate 4 hairline corner callouts (`7-RING CALENDAR`, `PEAK WAVEFORM`, `TOP-5 GROOVES`, `DISCOVERY BAND`), a hatched horizontal divider, 4 hatched 18-tick listening-fingerprint gauges (`replay loyalty`, `discovery breadth`, `track completion`, `night listening`), a macro volume sparkline with peak callout, and the colophon key.

## 5. Landing and Upload Screen

### 5.1 Desktop Layout

- Two-column grid: `45%` left editorial upload column (`max-width: 440px` inner block) and `55%` right live ambient disc preview bleeding cleanly past the right viewport edge.
- Floating `ThemeToggleButton` anchored at top-right (`24px` inset).

### 5.2 Mobile Layout (`< 900px`)

- Stack the editorial column above a cropped bottom disc preview (`290px` height; `240px` at `<= 640px`) separated by a `1px solid var(--border-hairline)` divider.
- Respect `env(safe-area-inset-*)` and enforce `44px` minimum touch targets at `<= 640px`.

### 5.3 Drop Zone States

- **Default:** `1px dashed var(--accent-sage)`, `12px` radius, transparent over `--bg-paper`, minimal concentric ring icon, prompt `Drop Spotify JSON or ZIP here` with accepted filename hint.
- **Drag-Over / Hover:** `1px solid var(--accent-terracotta)`, background `var(--dropzone-drag-tint)`, icon subtly rotates/scales, and the ambient preview disc smoothly accelerates.
- **Parsing:** Replace the prompt with a thin rotating concentric SVG progress ring, live `tabular-nums` status line (e.g., `Reading 24,180 plays locally…`), and a quiet `Cancel parsing` link below the drop zone.
- **Error:** Inline `--accent-terracotta` message below the drop zone with a quiet dismiss (`×`) button—never a modal or harsh red alert banner (e.g., `Expected Streaming_History_Audio_*.json or your Spotify ZIP.`).

### 5.4 Secondary Controls & Archive Guide

- **Secondary button:** Full-width `Explore Demo Data` button (`1px solid var(--border-control)`, `8px` radius, subtle hover tint) directly below the drop zone.
- **Privacy microcopy:** Centered `12px` `--ink-muted` line: `Parsed locally in your browser. Nothing leaves your device.`
- **Archive guide:** Smooth CSS-grid accordion (`How to request your Spotify archive`) below a hairline divider with 3 concise steps linking to Spotify Account Privacy.

## 6. Poster Studio & Exhibition Screen

### 6.1 Layout & Collapsible Press Ledger

- **Desktop:** Full-height (`100dvh`) two-column shell with a `336px` scrollable left **Press Ledger** (`border-right: 1px solid var(--border-hairline)`) and a centered **Exhibition Table** displaying the live poster.
- **Gallery Collapse:** Pressing `[` or the header collapse button smoothly animates the ledger to `0px`, centering the poster and revealing a discreet top-left floating bar (`Options` pill + `ThemeToggleButton`).
- **Mobile (`<= 960px`):** Moves the poster exhibition stage above the press ledger (`order: -1`), collapses the ledger vertically (`grid-template-rows: 0fr`), and enforces `44px` minimum touch targets (`46px` on export buttons) at `<= 640px`.
- **Studio-wide Drop:** Dragging a new archive anywhere onto the studio shell outlines the viewport with `2px dashed var(--accent-terracotta)` for instant archive replacement.

### 6.2 Press Ledger Controls

1. **Pressing period:** `All Years`, `Last 12M`, and year pills (automatically compacting into a `<select>` dropdown when more than 4 years are present).
2. **Inner groove encoding:** Segmented toggle for `Top Artists` vs `Top Albums` (automatically switching to `Top Tracks` when album metadata is absent).
3. **Printed legend:** 3-way toggle (`Minimal` / `Colophon` / `Annotated`) with a one-line contextual hint.
4. **Print format:** 3-way toggle (`12×16″` / `12×12″` / `9:16`).
5. **Print stock & Poster title:** 3-way stock override (`Match UI` / `Cream` / `Obsidian`) plus an editable title input (`maxlength="48"`) with a one-click reset button.
6. **Top-5 Ink Key:** Interactive ranked list showing swatch, title/sublabel, and duration; hovering or clicking isolates that favorite's groove and dots on the disc (dimming others), with `Show all` / `Escape` to reset.
7. **Export & Archive Actions:** Primary PNG export button (`Download 300-DPI PNG` / `Download 4K PNG`) paired with a compact `SVG` vector button, live export spec readout, transient status/error notices, `Upload new archive`, and `Clear data` (inline 2-step `Confirm clear?` / `Cancel` guard with 5-second auto-reset for real archives; immediate `Exit demo` for demo data).

### 6.3 Interactive Inspection & Timeline Sweep

- **Hover, Tap & Keyboard Inspection:** Moving a pointer, tapping on touch, or focusing the poster (`Enter` / Arrow keys across 11 rings × 12 angular slices; `Escape` to dismiss) highlights the active ring, annular sector, or daily dot on the SVG overlay and presents a museum placard (`--bg-loupe`, `--shadow-loupe`) explaining that layer and its live metrics.
- **Play Timeline Sweep:** Optional button beneath the poster sweeps a hairline terracotta needle clockwise across 360° over 18 seconds (stepping in 12 discrete stops every 1.2s under `prefers-reduced-motion: reduce`), updating the inspection placard in real time.

## 7. Motion and Rendering

### 7.1 Hybrid Canvas + Vector SVG Pipeline

- **Canvas layer (screen):** Renders high-density visual data (subtle ~3% archival paper grain, stippled discovery band, Catmull-Rom vinyl grooves, peak needles, crown blocks, and 7-ring dot matrix), scaled by `window.devicePixelRatio` (capped at `2.5` on the studio stage and `2` on the ambient preview).
- **SVG layer (screen):** Renders razor-sharp geometry and typography (1px frame, open perimeter arc, ticks, month/year labels, seam micro-labels, header, footer, colophon/annotated callouts, and interactive inspection highlights).
- **Exports:**
  - **PNG:** Rendered off-main-thread in an `OffscreenCanvas` Web Worker (with main-thread fallback) using loaded self-hosted fonts and ~3% archival paper grain.
  - **Vector SVG:** Standalone `.svg` generated from the same shared layout math (`utils/poster/layout.ts`) with embedded base64 WOFF2 `@font-face` rules so print shops and vector editors render typography identically offline.

### 7.2 Ambient & Sweep Motion

- **Landing preview disc:** Smooth continuous rotation at `0.05 deg/frame` idle, easing to `0.22 deg/frame` when the drop zone is hovered, dragged over, or parsing.
- **Reduced motion & visibility:** Pause ambient rotation immediately when `prefers-reduced-motion: reduce` is enabled or `document.hidden` is true; switch the `Play Timeline` sweep to discrete stepped intervals under reduced motion. Never add motion to exported files.

## 8. Accessibility and Responsiveness

- Respect `prefers-reduced-motion` across CSS transitions, ambient disc rotation, and timeline sweep.
- Maintain WCAG AA text contrast in both Cream and Obsidian themes (including the darkened `#9B4737` UI terracotta on Light Stock).
- Never rely on color alone: pair every Top-5 ink with rank position, concentric groove band, text label, and interactive placard readout.
- Ensure full keyboard accessibility: focusable drop zone, `[` ledger toggle, `Escape` dismissal, `inert` on collapsed drawers/sidebars, and full keyboard ring/slice inspection with `aria-live` announcements.
- Preserve print clarity and exact aspect ratios across desktop, tablet, and mobile viewports.

## 9. Design Compliance Criteria

A build is compliant with this design system when all of the following hold:

- Uses only defined Cream and Obsidian surface, ink, and Top-5 archival tokens (no `#000000` or `#FFFFFF`).
- Loads self-hosted `Cormorant Garamond` and `Source Serif 4` with `tabular-nums` on metrics and clamped header/footer widths.
- Supports all three print/screen formats (`3:4`, `1:1`, `9:16`) and all three legend modes (`Minimal`, `Colophon`, `Annotated`) identically across screen stage, PNG export, and SVG export.
- Maintains a crisp concentric disc with the `5.5°` 12 o'clock seam, month/year perimeter markers, and no decorative outer waves.
- Implements all landing drop-zone states (default, drag-over, parsing with cancel, inline error with dismiss) and responsive layouts (`< 900px`, `<= 640px` touch targets).
- Implements the collapsible studio press ledger, interactive pointer/touch/keyboard inspection, Top-5 cross-highlighting, and `Play Timeline` sweep.
- Honors `prefers-reduced-motion` and tab visibility pausing.

## 10. Overall Design Requirement

The application must present listening history as a personal archival artwork—combining the physical craft of a **vinyl record**, an **archival letterpress print**, and an **editorial data visualization**—never as a generic analytics dashboard.
