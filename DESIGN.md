
# DESIGN.md — Spotify Vinyl Art

 Visual inspiration credited to  [Nadieh Bremer — Visual Cinnamon](https://www.visualcinnamon.com/)

## 1. Design Principles

Apply these principles to all screens and visualizations.

1. **Print-first design**
   - Use generous negative space.
   - Use flat, front-facing compositions.
   - Do not use heavy drop shadows.
   - Do not use neon gradients.
   - Do not use unnecessary dashboard cards.

2. **Represent data as physical texture**
   - Use concentric rings to represent listening data.
   - Use dots and stippled patterns to represent data density.
   - Do not use conventional bar or line charts.

3. **Keep the outer perimeter clear**
   - Keep the outer edge of the disc crisp and geometric.
   - Do not add waves outside the disc.
   - Use dot density, dot size, and opacity to create visual variation inside the disc.

4. **Show the time structure**
   - Include date markers in every visualization.
   - Show month ticks and year labels.
   - Make the timeline easy to read.

## 2. Color System

Use the colors below throughout the application and poster.

![Color Palette](docs/color-palette.svg)

### 2.1 Core Colors

| Token | Hex | Purpose |
|:---|:---|:---|
| `--bg-paper` | `#F4EFE6` | Main background. Use warm cream. |
| `--ink-primary` | `#2A2622` | Main text, headings, and active ticks. |
| `--ink-muted` | `#6E665E` | Captions and secondary text. |
| `--border-hairline` | `#D8D0C4` | Frames, dividers, and inner rings. |

### 2.2 Accent Colors

| Token | Hex | Purpose |
|:---|:---|:---|
| `--accent-terracotta` | `#B55D4C` | Primary genre color and active drop-zone border. |
| `--accent-plum` | `#7B5D8A` | Secondary genre color. |
| `--accent-ochre` | `#C99A3B` | Highlight genre color and metallic accent. |
| `--accent-sage` | `#6A8478` | Secondary genre color and default drop-zone border. |

### 2.3 Color Rules

- Use `--bg-paper` as the main background color.
- Use `--ink-primary` for primary text.
- Use `--ink-muted` for secondary text.
- Use accent colors to identify genres and data groups.
- Use `--border-hairline` for subtle visual separation.
- Do not use pure black (`#000000`) or pure white (`#FFFFFF`).
- Set overlapping ring opacity between `0.18` and `0.85`, based on data density.
- Keep the color assignments consistent across the application.

## 3. Typography

Use the following font families and sizes.

| Role | Font Family | Weight | Size | Requirements |
|:---|:---|:---|:---|:---|
| Poster / Hero Title | `Cormorant Garamond` | `500` | `44–56px` | Use uppercase and `0.06em` letter spacing for poster titles. Use sentence case for the landing page `<h1>`. |
| Poster Subtitle / Caption | `Source Serif 4` | `400` | `14–16px` | Use uppercase and `0.08em` letter spacing. |
| Body Copy | `Source Serif 4` | `400` | `16–18px` | Use `line-height: 1.55` and `max-width: 42ch`. |
| Dates and Microcopy | `Source Serif 4` or a clean monospace font | `400` | `10–12px` | Use for month ticks, year labels, and privacy text. |

### 3.1 Typography Rules

- Use Cormorant Garamond for display headings.
- Use Source Serif 4 for body text and captions.
- Use consistent font weights.
- Keep secondary text visually distinct from primary text.
- Keep all small text readable at the final display size.
- Do not add font families without a clear requirement.

## 4. Poster Design

### 4.1 Frame

Render the poster inside a `3:4` aspect-ratio frame.

Apply the following border:

`1px solid var(--border-hairline)`

### 4.2 Header

- Center the title above the disc.
- Use the text `YEARS IN ROTATION`.
- Use Cormorant Garamond.
- Use uppercase letters and `0.06em` letter spacing.

### 4.3 Centerpiece Disc

Build the disc from the center outward.

**A. Spindle and label core**

- Use a recessed warm cream circle.
- Add fine concentric hairline rings.

**B. Inner genre bands**

- Use stepped concentric arcs.
- Use stippled patterns to represent genre and artist share over time.
- Use the accent palette to identify data groups.

**C. Outer contribution dot matrix**

- Arrange dots in structured radial rings.
- Use the GitHub contribution graph as a visual reference.
- Change dot radius and opacity according to listening frequency per day or week.
- Use color to identify the dominant genre.

**D. Perimeter calendar axis**

- Use a clear outer circle.
- Add short daily or weekly ticks.
- Add medium-length month ticks (`JAN`–`DEC`).
- Add long year dividers.
- Display year labels, including `2023`, `2024`, `2025`, and `2026`, where applicable.

### 4.4 Footer

- Center the text `FREQUENCY & GENRE ARCHIVE` below the disc.
- Use Source Serif 4.
- Use small uppercase text.
- Keep the footer visually separate from the disc.

## 5. Landing and Upload Screen

### 5.1 Desktop Layout

Use a two-column layout.

- Allocate `45%` of the width to the editorial upload section.
- Allocate `55%` of the width to the disc preview.
- Allow the disc preview to extend beyond the right edge.
- Keep the upload controls visible and easy to use.

### 5.2 Mobile Layout

Apply the mobile layout below `900px`.

- Stack the upload section above the disc preview.
- Keep the upload controls near the top.
- Anchor a cropped section of the disc at the bottom.
- Keep all controls accessible.
- Preserve the visual hierarchy.

### 5.3 Drop Zone — Default State

Apply these settings:

- Border: `1px dashed var(--accent-sage)`.
- Border radius: `12px`.
- Background: transparent over `--bg-paper`.
- Icon: minimal concentric ring.
- Text: `Drop Spotify JSON or ZIP here`.

### 5.4 Drop Zone — Drag-Over State

When the user drags a file over the drop zone:

- Change the border to `1px solid var(--accent-terracotta)`.
- Apply a subtle background tint: `rgba(181, 93, 76, 0.05)`.
- Increase the rotation speed of the preview disc slightly.

### 5.5 Parsing State

When the application reads a file:

- Replace the drop-zone prompt with a thin concentric SVG progress ring.
- Display one status line.
- Keep the user informed about the parsing operation.

Example:

`Reading 24,180 plays locally…`

### 5.6 Error State

When the application cannot read a file:

- Display an error message below the drop zone.
- Use a muted terracotta color.
- Do not display a modal.
- Do not use a red alert banner.

Example:

`Expected Streaming_History_Audio_*.json or your Spotify ZIP.`

### 5.7 Secondary Button

Use the label `Explore Demo Data`.

Apply these settings:

- Width: `100%`.
- Border: `1px solid #C9C0B3`.
- Border radius: `8px`.
- Background: transparent or cream.
- Hover state: slightly darker background.

Place the button below the drop zone.

### 5.8 Privacy Text

Display the following text below the secondary button:

`Parsed locally in your browser. Nothing leaves your device.`

Apply these settings:

- Font size: `12px`.
- Alignment: centered.
- Color: `var(--ink-muted)`.

## 6. Motion and Rendering

### 6.1 Canvas and SVG

Use Canvas for elements with a high number of visual details:

- Contribution dot matrices.
- Stippled bands.
- Concentric arcs.
- Animated data elements.

Scale the Canvas using `window.devicePixelRatio`.

This is required for smooth rendering and high-resolution poster exports.

Use SVG or HTML for elements that require precise geometry or text:

- Perimeter ticks.
- Month markers.
- Year labels.
- Poster titles.
- Captions.
- Fine geometric details.

Keep text and date labels separate from the Canvas data layer.

### 6.2 Ambient Motion

Apply slow rotation to the landing page disc preview.

- Target rotation: approximately `0.05 deg/frame`.
- Keep the movement subtle.
- Do not use distracting animations.
- Pause animation when `prefers-reduced-motion: reduce` is enabled.
- Do not add unnecessary motion to the exported poster.

## 7. Accessibility and Responsiveness

Apply the following requirements:

- Respect `prefers-reduced-motion`.
- Maintain readable text contrast.
- Do not use color as the only way to identify data.
- Make all interactive controls keyboard accessible.
- Support mobile and desktop layouts.
- Keep the poster aspect ratio consistent.
- Maintain clear text and geometric details at print resolution.
- Provide clear feedback for upload, parsing, and error states.

## 8. Design Acceptance Criteria

A design is compliant when it meets all the following requirements:

- [ ] The interface uses the defined color tokens.
- [ ] The interface uses the defined font families.
- [ ] The poster uses a `3:4` aspect ratio.
- [ ] The poster has a clear concentric disc structure.
- [ ] The perimeter includes month and year markers.
- [ ] The disc has no decorative outer waves.
- [ ] The upload screen uses the defined desktop and mobile layouts.
- [ ] The drop zone supports default, drag-over, parsing, and error states.
- [ ] The interface respects reduced-motion preferences.
- [ ] The poster remains clear at print resolution.

## 9. Overall Design Requirement

The application must present listening history as a personal archival artwork.

The poster must resemble a combination of:

- A vinyl record.
- An archival print.
- An editorial data visualization.

Do not present the application as a conventional analytics dashboard.

Keep all visual elements consistent with the defined color, typography, and layout rules.
