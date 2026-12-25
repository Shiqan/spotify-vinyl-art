import { describe, expect, it } from 'vitest'
import type { NormalizedArchive, NormalizedPlay } from '../utils/adapters/types'
import { aggregatePosterData } from '../utils/poster/aggregate'
import {
  POSTER_FORMAT_LIST,
  computePerimeterElements,
  computePosterLayout,
  type LegendMode,
} from '../utils/poster/layout'
import type { PosterTheme } from '../utils/poster/palette'
import { renderVinylArtwork } from '../utils/poster/renderVinylPoster'

interface FillTextCall {
  text: string
  x: number
  y: number
  maxWidth?: number
  font: string
  textAlign: CanvasTextAlign
  globalAlpha: number
}

interface RectCall {
  x: number
  y: number
  w: number
  h: number
}

interface MockCanvasState {
  fillStyle: string | CanvasGradient | CanvasPattern
  strokeStyle: string | CanvasGradient | CanvasPattern
  lineWidth: number
  globalAlpha: number
  font: string
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
}

interface MockCanvasRecorder {
  ctx: CanvasRenderingContext2D
  fillTextCalls: FillTextCall[]
  clearRectCalls: RectCall[]
  fillRectCalls: RectCall[]
  strokeRectCalls: RectCall[]
  arcCalls: number
  moveToCalls: number
  lineToCalls: number
  rectCalls: number
  dimmedDrawCalls: number
  nonFiniteCalls: string[]
}

function createMockCanvasContext2D(): MockCanvasRecorder {
  const fillTextCalls: FillTextCall[] = []
  const clearRectCalls: RectCall[] = []
  const fillRectCalls: RectCall[] = []
  const strokeRectCalls: RectCall[] = []
  const nonFiniteCalls: string[] = []
  const stateStack: MockCanvasState[] = []

  const state: MockCanvasState = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
  }

  let arcCalls = 0
  let moveToCalls = 0
  let lineToCalls = 0
  let rectCalls = 0
  let dimmedDrawCalls = 0

  const checkFinite = (method: string, values: readonly number[]) => {
    for (let i = 0; i < values.length; i++) {
      if (!Number.isFinite(values[i])) {
        nonFiniteCalls.push(`${method}(arg[${i}]=${String(values[i])})`)
      }
    }
  }

  type MockedContext2DKeys =
    | 'fillStyle'
    | 'strokeStyle'
    | 'lineWidth'
    | 'globalAlpha'
    | 'font'
    | 'textAlign'
    | 'textBaseline'
    | 'save'
    | 'restore'
    | 'clearRect'
    | 'fillRect'
    | 'strokeRect'
    | 'beginPath'
    | 'closePath'
    | 'moveTo'
    | 'lineTo'
    | 'arc'
    | 'rect'
    | 'fill'
    | 'stroke'
    | 'translate'
    | 'rotate'
    | 'scale'
    | 'measureText'
    | 'fillText'
    | 'createPattern'

  const mock: Pick<CanvasRenderingContext2D, MockedContext2DKeys> = {
    get fillStyle() {
      return state.fillStyle
    },
    set fillStyle(val) {
      state.fillStyle = val
    },
    get strokeStyle() {
      return state.strokeStyle
    },
    set strokeStyle(val) {
      state.strokeStyle = val
    },
    get lineWidth() {
      return state.lineWidth
    },
    set lineWidth(val) {
      state.lineWidth = val
    },
    get globalAlpha() {
      return state.globalAlpha
    },
    set globalAlpha(val) {
      state.globalAlpha = val
    },
    get font() {
      return state.font
    },
    set font(val) {
      state.font = val
    },
    get textAlign() {
      return state.textAlign
    },
    set textAlign(val) {
      state.textAlign = val
    },
    get textBaseline() {
      return state.textBaseline
    },
    set textBaseline(val) {
      state.textBaseline = val
    },

    save() {
      stateStack.push({ ...state })
    },
    restore() {
      const prev = stateStack.pop()
      if (prev) {
        Object.assign(state, prev)
      }
    },
    clearRect(x: number, y: number, w: number, h: number) {
      checkFinite('clearRect', [x, y, w, h])
      clearRectCalls.push({ x, y, w, h })
    },
    fillRect(x: number, y: number, w: number, h: number) {
      checkFinite('fillRect', [x, y, w, h])
      fillRectCalls.push({ x, y, w, h })
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      checkFinite('strokeRect', [x, y, w, h])
      strokeRectCalls.push({ x, y, w, h })
    },
    beginPath() {},
    closePath() {},
    moveTo(x: number, y: number) {
      checkFinite('moveTo', [x, y])
      moveToCalls++
    },
    lineTo(x: number, y: number) {
      checkFinite('lineTo', [x, y])
      lineToCalls++
    },
    arc(
      x: number,
      y: number,
      radius: number,
      startAngle: number,
      endAngle: number,
      _counterclockwise?: boolean,
    ) {
      checkFinite('arc', [x, y, radius, startAngle, endAngle])
      arcCalls++
    },
    rect(x: number, y: number, w: number, h: number) {
      checkFinite('rect', [x, y, w, h])
      rectCalls++
    },
    fill() {
      if (state.globalAlpha < 1) dimmedDrawCalls++
    },
    stroke() {
      if (state.globalAlpha < 1) dimmedDrawCalls++
    },
    translate(x: number, y: number) {
      checkFinite('translate', [x, y])
    },
    rotate(angle: number) {
      checkFinite('rotate', [angle])
    },
    scale(x: number, y: number) {
      checkFinite('scale', [x, y])
    },
    measureText(text: string): TextMetrics {
      return { width: text.length * 8 } as TextMetrics
    },
    fillText(text: string, x: number, y: number, maxWidth?: number) {
      checkFinite('fillText', maxWidth !== undefined ? [x, y, maxWidth] : [x, y])
      if (state.globalAlpha < 1) dimmedDrawCalls++
      fillTextCalls.push({
        text,
        x,
        y,
        maxWidth,
        font: state.font,
        textAlign: state.textAlign,
        globalAlpha: state.globalAlpha,
      })
    },
    createPattern() {
      return null
    },
  }

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    fillTextCalls,
    clearRectCalls,
    fillRectCalls,
    strokeRectCalls,
    get arcCalls() {
      return arcCalls
    },
    get moveToCalls() {
      return moveToCalls
    },
    get lineToCalls() {
      return lineToCalls
    },
    get rectCalls() {
      return rectCalls
    },
    get dimmedDrawCalls() {
      return dimmedDrawCalls
    },
    nonFiniteCalls,
  }
}

function makePlay(
  monthZeroBased: number,
  day: number,
  artistName: string,
  minutes = 12,
  hour = 14,
): NormalizedPlay {
  return {
    ts: new Date(2026, monthZeroBased, day, hour, 0, 0).getTime(),
    msPlayed: minutes * 60_000,
    artistName,
    trackName: `${artistName} Track ${day}`,
    albumName: `${artistName} Album`,
  }
}

function makeArchive(plays: NormalizedPlay[], availableYears: number[]): NormalizedArchive {
  const totalMinutes = Math.round(plays.reduce((sum, p) => sum + p.msPlayed, 0) / 60_000)
  return {
    id: 'render-test-archive',
    platformId: 'spotify',
    platformName: 'Spotify',
    importedAt: Date.UTC(2026, 11, 31),
    sourceLabel: 'Synthetic Render Archive',
    hasAlbumMetadata: plays.some((p) => p.albumName !== null),
    availableYears,
    plays,
    stats: {
      totalPlays: plays.length,
      totalMinutes,
      skippedFilteredCount: 0,
      nonMusicFilteredCount: 0,
    },
  }
}

function buildSamplePosterData() {
  const plays: NormalizedPlay[] = [
    // Distinct Top-5 + long-tail artists across the year so grooves, debuts, era shifts, and peaks populate
    makePlay(0, 5, 'Radiohead', 45, 22),
    makePlay(0, 14, 'Radiohead', 38, 21),
    makePlay(1, 3, 'Portishead', 36, 23),
    makePlay(2, 11, 'Radiohead', 50, 15),
    makePlay(3, 8, 'Boards of Canada', 32, 19),
    makePlay(4, 19, 'Portishead', 30, 10),
    makePlay(5, 22, 'Massive Attack', 28, 20),
    makePlay(6, 10, 'Björk', 25, 16),
    makePlay(7, 15, 'Four Tet', 18, 12),
    makePlay(8, 7, 'Boards of Canada', 24, 18),
    makePlay(9, 25, 'Massive Attack', 22, 22),
    makePlay(10, 12, 'Björk', 20, 14),
    makePlay(11, 4, 'Caribou', 10, 11),
  ]
  return aggregatePosterData(makeArchive(plays, [2026]), 2026, 'artists', 'light')
}

describe('utils/poster/renderVinylPoster.ts', () => {
  const sampleData = buildSamplePosterData()
  const emptyData = aggregatePosterData(makeArchive([], []), 2026, 'artists', 'light')

  it('renders every POSTER_FORMAT_LIST preset × LegendMode × theme with finite coordinates', () => {
    const legendModes: readonly LegendMode[] = ['minimal', 'colophon', 'annotated']
    const themes: readonly PosterTheme[] = ['light', 'dark']

    for (const formatSpec of POSTER_FORMAT_LIST) {
      for (const legendMode of legendModes) {
        for (const theme of themes) {
          const recorder = createMockCanvasContext2D()
          renderVinylArtwork(recorder.ctx, sampleData, {
            width: formatSpec.viewBoxWidth,
            mode: 'poster',
            format: formatSpec.id,
            legendMode,
            theme,
          })

          expect(recorder.nonFiniteCalls).toEqual([])
          expect(recorder.clearRectCalls).toEqual([
            { x: 0, y: 0, w: formatSpec.viewBoxWidth, h: formatSpec.viewBoxHeight },
          ])
          expect(recorder.fillRectCalls).toEqual([
            { x: 0, y: 0, w: formatSpec.viewBoxWidth, h: formatSpec.viewBoxHeight },
          ])
          expect(recorder.strokeRectCalls).toHaveLength(1)
          expect(recorder.arcCalls).toBeGreaterThan(0)
          expect(recorder.moveToCalls).toBeGreaterThan(0)
          expect(recorder.lineToCalls).toBeGreaterThan(0)
          expect(recorder.rectCalls).toBeGreaterThan(0)

          const allTexts = recorder.fillTextCalls.map((c) => c.text)
          const joinedText = allTexts.join('')
          expect(joinedText).toContain(sampleData.headerTitle.toUpperCase())
          expect(joinedText).toContain(sampleData.footerSubtitle.toUpperCase())

          if (legendMode === 'colophon') {
            expect(allTexts.some((t) => t.includes('Radiohead'))).toBe(true)
          }
          if (legendMode === 'annotated') {
            expect(allTexts).toContain('TOP-5 GROOVES')
            expect(allTexts).toContain('DISCOVERY BAND')
            expect(allTexts).toContain('replay loyalty')
            expect(allTexts.some((t) => t.startsWith('PEAK VOLUME · '))).toBe(true)
            expect(allTexts.some((t) => t.includes('Radiohead'))).toBe(true)
          }
        }
      }
    }
  })

  it("renders mode: 'disc-only' with paperGrain: false cleanly without poster frame or background fill", () => {
    const recorder = createMockCanvasContext2D()
    renderVinylArtwork(recorder.ctx, sampleData, {
      width: 1000,
      mode: 'disc-only',
      paperGrain: false,
    })

    expect(recorder.nonFiniteCalls).toEqual([])
    expect(recorder.clearRectCalls).toEqual([{ x: 0, y: 0, w: 1000, h: 1000 }])
    expect(recorder.fillRectCalls).toHaveLength(0)
    expect(recorder.strokeRectCalls).toHaveLength(0)
    expect(recorder.arcCalls).toBeGreaterThan(0)
    expect(recorder.moveToCalls).toBeGreaterThan(0)
    expect(recorder.lineToCalls).toBeGreaterThan(0)
    expect(recorder.rectCalls).toBeGreaterThan(0)
  })

  it('omits all fillText calls when includeTypographyAndTicks is false and draws header, footer, and perimeter labels when true', () => {
    const omittedRecorder = createMockCanvasContext2D()
    renderVinylArtwork(omittedRecorder.ctx, sampleData, {
      width: 1200,
      mode: 'poster',
      format: 'poster-3-4',
      legendMode: 'annotated',
      includeTypographyAndTicks: false,
    })

    expect(omittedRecorder.nonFiniteCalls).toEqual([])
    expect(omittedRecorder.fillTextCalls).toHaveLength(0)
    expect(omittedRecorder.strokeRectCalls).toHaveLength(0)
    expect(omittedRecorder.arcCalls).toBeGreaterThan(0)

    const includedRecorder = createMockCanvasContext2D()
    renderVinylArtwork(includedRecorder.ctx, sampleData, {
      width: 1200,
      mode: 'poster',
      format: 'poster-3-4',
      legendMode: 'minimal',
      includeTypographyAndTicks: true,
    })

    expect(includedRecorder.nonFiniteCalls).toEqual([])
    expect(includedRecorder.fillTextCalls.length).toBeGreaterThan(0)
    expect(includedRecorder.strokeRectCalls).toHaveLength(1)

    const layout = computePosterLayout(1200, 'poster', 'minimal', 'poster-3-4')
    const headerCalls = includedRecorder.fillTextCalls.filter(
      (c) => Math.abs(c.y - layout.header.y) < 0.01,
    )
    const footerCalls = includedRecorder.fillTextCalls.filter(
      (c) => Math.abs(c.y - layout.footer.y) < 0.01,
    )
    expect(headerCalls.map((c) => c.text).join('')).toBe(sampleData.headerTitle.toUpperCase())
    expect(footerCalls.map((c) => c.text).join('')).toBe(sampleData.footerSubtitle.toUpperCase())

    const { labels } = computePerimeterElements(
      sampleData,
      layout.cx,
      layout.cy,
      layout.discRadius,
      layout.unit,
    )
    const joinedAll = includedRecorder.fillTextCalls.map((c) => c.text).join('')
    expect(labels.length).toBeGreaterThan(0)
    for (const lbl of labels) {
      expect(joinedAll).toContain(lbl.text)
    }
    // Seam micro-labels at 12 o'clock
    for (const seamText of ['M', 'S', '#1', '#5']) {
      expect(includedRecorder.fillTextCalls.some((c) => c.text === seamText)).toBe(true)
    }
  })

  it('supports highlightedRankIdx soloing (0 vs null) without non-finite coordinates', () => {
    const unhighlighted = createMockCanvasContext2D()
    renderVinylArtwork(unhighlighted.ctx, sampleData, {
      width: 1200,
      mode: 'poster',
      highlightedRankIdx: null,
    })

    const soloed = createMockCanvasContext2D()
    renderVinylArtwork(soloed.ctx, sampleData, {
      width: 1200,
      mode: 'poster',
      highlightedRankIdx: 0,
    })

    expect(unhighlighted.nonFiniteCalls).toEqual([])
    expect(soloed.nonFiniteCalls).toEqual([])
    expect(unhighlighted.dimmedDrawCalls).toBe(0)
    expect(soloed.dimmedDrawCalls).toBeGreaterThan(0)
  })

  it('renders an empty archive (0 plays) cleanly with zero NaN coordinates across modes and legend presets', () => {
    const legendModes: readonly LegendMode[] = ['minimal', 'colophon', 'annotated']

    for (const legendMode of legendModes) {
      for (const theme of ['light', 'dark'] as const) {
        const posterRecorder = createMockCanvasContext2D()
        expect(() =>
          renderVinylArtwork(posterRecorder.ctx, emptyData, {
            width: 1200,
            mode: 'poster',
            format: 'poster-3-4',
            legendMode,
            theme,
          }),
        ).not.toThrow()

        expect(posterRecorder.nonFiniteCalls).toEqual([])
        expect(posterRecorder.arcCalls).toBeGreaterThan(0)
        expect(posterRecorder.fillTextCalls.map((c) => c.text).join('')).toContain(
          '0 SONGS · 0 MINUTES',
        )
      }
    }

    const discRecorder = createMockCanvasContext2D()
    expect(() =>
      renderVinylArtwork(discRecorder.ctx, emptyData, {
        width: 800,
        mode: 'disc-only',
        paperGrain: false,
        highlightedRankIdx: 0,
      }),
    ).not.toThrow()

    expect(discRecorder.nonFiniteCalls).toEqual([])
    expect(discRecorder.arcCalls).toBeGreaterThan(0)
  })
})
