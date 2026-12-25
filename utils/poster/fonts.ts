/**
 * Self-hosted poster font discovery and caching for:
 * 1. Standalone SVG export (`@font-face` WOFF2 data-URI embedding)
 * 2. OffscreenCanvas Web Worker PNG export (`FontFace` ArrayBuffer transfer)
 */

export interface PosterFontAsset {
  family: string
  weight: string
  style: string
  unicodeRange: string
  buffer: ArrayBuffer
}

interface DiscoveredFontFace {
  family: string
  weight: string
  style: string
  unicodeRange: string
  url: string
}

const REQUIRED_POSTER_FACES: ReadonlyArray<{ family: string; weight: string }> = [
  { family: 'Cormorant Garamond', weight: '500' },
  { family: 'Source Serif 4', weight: '400' },
  { family: 'Source Serif 4', weight: '500' },
]

let cachedFontAssetsPromise: Promise<PosterFontAsset[]> | null = null
let cachedEmbeddedSvgCssPromise: Promise<string> | null = null

function normalizeFamily(raw: string): string {
  return raw.trim().replace(/^['"]|['"]$/g, '')
}

function isRelevantUnicodeRange(range: string): boolean {
  const trimmed = range.trim()
  if (!trimmed) return true
  const upper = trimmed.toUpperCase()
  // Include Latin (U+0000-00FF) and Latin-Extended (U+0100-02BA) subsets for archival typography
  return upper.includes('U+0000') || upper.includes('U+0100')
}

function extractWoff2Url(srcValue: string, baseHref: string): string | null {
  const woff2Match = /url\(\s*['"]?([^'")]+?\.woff2(?:\?[^'")]+)?)['"]?\s*\)/i.exec(srcValue)
  if (!woff2Match?.[1]) return null
  try {
    return new URL(woff2Match[1], baseHref).href
  } catch {
    return null
  }
}

function discoverLoadedPosterFontFaces(): DiscoveredFontFace[] {
  if (typeof document === 'undefined' || typeof window === 'undefined') return []

  const found: DiscoveredFontFace[] = []
  const seenUrls = new Set<string>()
  const sheets = Array.from(document.styleSheets)

  for (const sheet of sheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }

    const baseHref = sheet.href || window.location.href

    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i]
      if (!rule || rule.type !== CSSRule.FONT_FACE_RULE) continue
      const style = (rule as CSSFontFaceRule).style
      const family = normalizeFamily(style.getPropertyValue('font-family'))
      const weight = style.getPropertyValue('font-weight').trim() || '400'
      const fontStyle = style.getPropertyValue('font-style').trim() || 'normal'
      if (fontStyle !== 'normal') continue

      const matchesRequired = REQUIRED_POSTER_FACES.some(
        (req) => req.family === family && req.weight === weight,
      )
      if (!matchesRequired) continue

      const unicodeRange = style.getPropertyValue('unicode-range').trim()
      if (!isRelevantUnicodeRange(unicodeRange)) continue

      const url = extractWoff2Url(style.getPropertyValue('src'), baseHref)
      if (!url || seenUrls.has(url)) continue
      seenUrls.add(url)

      found.push({
        family,
        weight,
        style: fontStyle,
        unicodeRange,
        url,
      })
    }
  }

  return found
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

/**
 * Fetch and cache the self-hosted WOFF2 buffers for the poster's Cormorant Garamond
 * and Source Serif 4 faces so they can be embedded in SVGs or transferred to workers.
 */
export function loadPosterFontAssets(): Promise<PosterFontAsset[]> {
  if (typeof document === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve([])
  }
  if (cachedFontAssetsPromise) return cachedFontAssetsPromise

  cachedFontAssetsPromise = (async () => {
    const faces = discoverLoadedPosterFontFaces()
    if (faces.length === 0) return []

    const settled = await Promise.all(
      faces.map(async (face): Promise<PosterFontAsset | null> => {
        try {
          const response = await fetch(face.url)
          if (!response.ok) return null
          const buffer = await response.arrayBuffer()
          if (buffer.byteLength === 0) return null
          return {
            family: face.family,
            weight: face.weight,
            style: face.style,
            unicodeRange: face.unicodeRange,
            buffer,
          }
        } catch {
          return null
        }
      }),
    )

    const loaded = settled.filter((item): item is PosterFontAsset => item !== null)
    if (loaded.length === 0) {
      cachedFontAssetsPromise = null
    }
    return loaded
  })()

  return cachedFontAssetsPromise
}

/**
 * Build a self-contained `@font-face` CSS block with base64-encoded WOFF2 data URIs
 * so downloaded SVGs render identically in Illustrator, Inkscape, and browsers offline.
 */
export function loadEmbeddedPosterFontCss(): Promise<string> {
  if (typeof document === 'undefined' || typeof btoa === 'undefined') {
    return Promise.resolve('')
  }
  if (cachedEmbeddedSvgCssPromise) return cachedEmbeddedSvgCssPromise

  cachedEmbeddedSvgCssPromise = (async () => {
    const assets = await loadPosterFontAssets()
    if (assets.length === 0) {
      cachedEmbeddedSvgCssPromise = null
      return ''
    }

    return assets
      .map((asset) => {
        const b64 = arrayBufferToBase64(asset.buffer)
        const rangeLine = asset.unicodeRange
          ? ` unicode-range: ${asset.unicodeRange};`
          : ''
        return `@font-face { font-family: "${asset.family}"; font-style: ${asset.style}; font-weight: ${asset.weight}; src: url("data:font/woff2;base64,${b64}") format("woff2");${rangeLine} }`
      })
      .join('\n')
  })()

  return cachedEmbeddedSvgCssPromise
}
