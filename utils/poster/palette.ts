export type PosterTheme = 'light' | 'dark'
export type PosterStockPreference = 'auto' | PosterTheme

export interface PosterColorPalette {
  readonly paper: string
  readonly paperElevated: string
  readonly paperRecessed: string
  readonly inkPrimary: string
  readonly inkMuted: string
  readonly borderHairline: string
  readonly borderControl: string
  readonly terracotta: string
  readonly plum: string
  readonly ochre: string
  readonly sage: string
}

export interface ArchivalInkSpec {
  readonly rank: 1 | 2 | 3 | 4 | 5
  readonly name: string
  readonly hex: string
}

export const LIGHT_POSTER_COLORS: PosterColorPalette = {
  paper: '#F4EFE6',
  paperElevated: '#EFE8DC',
  paperRecessed: '#EAE2D3',
  inkPrimary: '#2A2622',
  inkMuted: '#6E665E',
  borderHairline: '#D8D0C4',
  borderControl: '#C9C0B3',
  terracotta: '#B55D4C',
  plum: '#7B5D8A',
  ochre: '#C99A3B',
  sage: '#6A8478',
} as const

/**
 * Dark Mode ("Night Pressing"): deep warm obsidian lacquer stock (#171513, never pure #000000)
 * paired with bone primary ink and luminous mineral screenprint accents.
 */
export const DARK_POSTER_COLORS: PosterColorPalette = {
  paper: '#171513',
  paperElevated: '#201D1A',
  paperRecessed: '#110F0E',
  inkPrimary: '#EDE6DA',
  inkMuted: '#AEA498',
  borderHairline: '#2E2A25',
  borderControl: '#3F3933',
  terracotta: '#D1725F',
  plum: '#A282B3',
  ochre: '#DDA94B',
  sage: '#82A395',
} as const

/** Backwards-compatible default light palette alias */
export const POSTER_COLORS = LIGHT_POSTER_COLORS

export const LIGHT_TOP_FIVE_INKS: readonly ArchivalInkSpec[] = [
  { rank: 1, name: 'Ochre', hex: LIGHT_POSTER_COLORS.ochre },
  { rank: 2, name: 'Terracotta', hex: LIGHT_POSTER_COLORS.terracotta },
  { rank: 3, name: 'Sage', hex: LIGHT_POSTER_COLORS.sage },
  { rank: 4, name: 'Plum', hex: LIGHT_POSTER_COLORS.plum },
  { rank: 5, name: 'Charcoal', hex: LIGHT_POSTER_COLORS.inkPrimary },
] as const

export const DARK_TOP_FIVE_INKS: readonly ArchivalInkSpec[] = [
  { rank: 1, name: 'Ochre', hex: DARK_POSTER_COLORS.ochre },
  { rank: 2, name: 'Terracotta', hex: DARK_POSTER_COLORS.terracotta },
  { rank: 3, name: 'Sage', hex: DARK_POSTER_COLORS.sage },
  { rank: 4, name: 'Plum', hex: DARK_POSTER_COLORS.plum },
  { rank: 5, name: 'Bone', hex: '#D8CFC2' },
] as const

/** Backwards-compatible default light Top-5 inks alias */
export const TOP_FIVE_INKS = LIGHT_TOP_FIVE_INKS

export function getPosterPalette(theme: PosterTheme = 'light'): PosterColorPalette {
  return theme === 'dark' ? DARK_POSTER_COLORS : LIGHT_POSTER_COLORS
}

export function getTopFiveInks(theme: PosterTheme = 'light'): readonly ArchivalInkSpec[] {
  return theme === 'dark' ? DARK_TOP_FIVE_INKS : LIGHT_TOP_FIVE_INKS
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  const clamped = Math.max(0, Math.min(1, alpha))
  return `rgba(${r}, ${g}, ${b}, ${clamped.toFixed(4)})`
}

/**
 * Shift a hex color's luminance by `factor` (< 1 deepens ink on light paper; > 1 brightens on dark stock).
 */
export function adjustHexLuminance(hex: string, factor: number): string {
  const clean = hex.replace('#', '')
  const r = Math.max(0, Math.min(255, Math.round(Number.parseInt(clean.slice(0, 2), 16) * factor)))
  const g = Math.max(0, Math.min(255, Math.round(Number.parseInt(clean.slice(2, 4), 16) * factor)))
  const b = Math.max(0, Math.min(255, Math.round(Number.parseInt(clean.slice(4, 6), 16) * factor)))
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}
