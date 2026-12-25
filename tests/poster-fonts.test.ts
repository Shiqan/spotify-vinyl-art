import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  extractWoff2Url,
  isRelevantUnicodeRange,
  loadEmbeddedPosterFontCss,
  loadPosterFontAssets,
  resetPosterFontCache,
} from '../utils/poster/fonts'

describe('utils/poster/fonts.ts', () => {
  const origDoc = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const origFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch')
  const origCssRule = Object.getOwnPropertyDescriptor(globalThis, 'CSSRule')

  afterEach(() => {
    resetPosterFontCache()
    if (origDoc) Object.defineProperty(globalThis, 'document', origDoc)
    else delete (globalThis as { document?: unknown }).document
    if (origWin) Object.defineProperty(globalThis, 'window', origWin)
    else delete (globalThis as { window?: unknown }).window
    if (origFetch) Object.defineProperty(globalThis, 'fetch', origFetch)
    else delete (globalThis as { fetch?: unknown }).fetch
    if (origCssRule) Object.defineProperty(globalThis, 'CSSRule', origCssRule)
    else delete (globalThis as { CSSRule?: unknown }).CSSRule
  })

  it('matches Basic Latin and Latin-Ext unicode-ranges across raw @fontsource, Vite minified CSS, and browser CSSOM', () => {
    // Raw @fontsource
    expect(
      isRelevantUnicodeRange(
        'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+2000-206F,U+20AC,U+2122',
      ),
    ).toBe(true)
    expect(
      isRelevantUnicodeRange('U+0100-02BA,U+02BD-02C5,U+1E00-1E9F,U+2020'),
    ).toBe(true)

    // Vite / esbuild minified production CSS (`u+00??`)
    expect(
      isRelevantUnicodeRange(
        'u+00??,u+0131,u+0152-0153,u+02bb-02bc,u+2000-206f,u+feff,u+fffd',
      ),
    ).toBe(true)
    expect(
      isRelevantUnicodeRange('u+0100-02ba,u+02bd-02c5,u+1d00-1dbf,u+1e00-1e9f'),
    ).toBe(true)

    // Blink / WebKit CSSOM stripped leading zeros (`U+0-FF`, `U+100-2BA`)
    expect(isRelevantUnicodeRange('U+0-FF, U+131, U+152-153, U+2000-206F')).toBe(true)
    expect(isRelevantUnicodeRange('U+100-2BA, U+1E00-1E9F')).toBe(true)

    // Empty unicode-range -> full font
    expect(isRelevantUnicodeRange('')).toBe(true)
    expect(isRelevantUnicodeRange('   ')).toBe(true)

    // Non-Latin subsets excluded so SVG embeds remain compact
    expect(isRelevantUnicodeRange('U+0460-052F,U+1C80-1C8A,U+20B4')).toBe(false) // cyrillic-ext
    expect(isRelevantUnicodeRange('U+0301,U+0400-045F,U+0490-0491')).toBe(false) // cyrillic
    expect(isRelevantUnicodeRange('U+0370-0377,U+037A-037F,U+0384-038A')).toBe(false) // greek
    expect(
      isRelevantUnicodeRange('U+0102-0103,U+0110-0111,U+0128-0129,U+1EA0-1EF9'),
    ).toBe(false) // vietnamese
  })

  it('extracts WOFF2 URLs from relative paths, query strings, and inline base64 data URIs', () => {
    expect(
      extractWoff2Url(
        'url(./files/cormorant-garamond-latin-500-normal.woff2) format("woff2"), url(./files/fallback.woff) format("woff")',
        'https://vinyl.example/_nuxt/entry.css',
      ),
    ).toBe('https://vinyl.example/_nuxt/files/cormorant-garamond-latin-500-normal.woff2')

    expect(
      extractWoff2Url(
        'url("/_nuxt/source-serif-4.woff2?v=123") format("woff2")',
        'https://vinyl.example/',
      ),
    ).toBe('https://vinyl.example/_nuxt/source-serif-4.woff2?v=123')

    const inlineUri = 'data:font/woff2;base64,d09GMgABAAAAAA=='
    expect(
      extractWoff2Url(`url("${inlineUri}") format("woff2")`, 'https://vinyl.example/'),
    ).toBe(inlineUri)

    expect(
      extractWoff2Url('url("./legacy.woff") format("woff")', 'https://vinyl.example/'),
    ).toBeNull()
  })

  it('discovers poster font faces, embeds base64 @font-face CSS, and recovers if stylesheets populate later', async () => {
    const styleSheets: unknown[] = []
    Object.defineProperty(globalThis, 'CSSRule', {
      value: { FONT_FACE_RULE: 5 },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'window', {
      value: { location: { href: 'https://vinyl.example/' } },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'document', {
      value: { styleSheets },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'fetch', {
      value: vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array([0x77, 0x4f, 0x46, 0x32]).buffer,
      })),
      configurable: true,
    })

    // 1. Before stylesheets finish loading -> returns [] without poisoning cache
    expect(await loadPosterFontAssets()).toEqual([])
    expect(await loadEmbeddedPosterFontCss()).toBe('')

    // 2. Populate stylesheet with minified `u+00??` and CSSOM `U+100-2BA` rules + non-matching italic/cyrillic rules
    const makeRule = (family: string, weight: string, style: string, range: string, file: string) => ({
      type: 5,
      style: {
        getPropertyValue(prop: string) {
          if (prop === 'font-family') return `"${family}"`
          if (prop === 'font-weight') return weight
          if (prop === 'font-style') return style
          if (prop === 'unicode-range') return range
          if (prop === 'src') return `url("/_nuxt/${file}") format("woff2")`
          return ''
        },
      },
    })

    styleSheets.push({
      href: 'https://vinyl.example/_nuxt/entry.css',
      cssRules: [
        makeRule('Cormorant Garamond', '500', 'normal', 'u+00??,u+0131', 'cg-latin-500.woff2'),
        makeRule('Cormorant Garamond', '500', 'normal', 'U+0400-045F', 'cg-cyrillic-500.woff2'),
        makeRule('Source Serif 4', '400', 'normal', 'U+0-FF', 'ss4-latin-400.woff2'),
        makeRule('Source Serif 4', '400', 'italic', 'U+0-FF', 'ss4-italic-400.woff2'),
        makeRule('Source Serif 4', '500', 'normal', 'U+100-2BA', 'ss4-latin-ext-500.woff2'),
      ],
    })

    const assets = await loadPosterFontAssets()
    expect(assets).toHaveLength(3)
    expect(assets.map((a) => `${a.family}:${a.weight}`)).toEqual([
      'Cormorant Garamond:500',
      'Source Serif 4:400',
      'Source Serif 4:500',
    ])

    const css = await loadEmbeddedPosterFontCss()
    expect(css).toContain('font-family: "Cormorant Garamond"')
    expect(css).toContain('font-family: "Source Serif 4"')
    expect(css).toContain('data:font/woff2;base64,d09GMg==')
  })
})
