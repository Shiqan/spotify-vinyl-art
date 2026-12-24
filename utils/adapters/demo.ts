import type { NormalizedArchive, NormalizedPlay } from './types'

interface CatalogArtist {
  name: string
  albums: {
    title: string
    tracks: string[]
    peakMonths: number[] // 0-11 seasonal affinity
    activeYears: number[]
    weight: number
  }[]
}

const DEMO_CATALOG: CatalogArtist[] = [
  {
    name: 'Khruangbin',
    albums: [
      {
        title: 'A LA SALA',
        tracks: ['Fifteen Fifty-Three', 'May Ninth', 'Ada Jean', 'Pon Pón', 'Todavía Viva', 'Juegos y Nubes'],
        peakMonths: [3, 4, 5, 6, 7],
        activeYears: [2024, 2025, 2026],
        weight: 1.45,
      },
      {
        title: 'Con Todo El Mundo',
        tracks: ['Cómo Me Quieres', 'Lady and Man', 'Maria También', 'Evan Finds the Third Room'],
        peakMonths: [5, 6, 7, 8],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 1.15,
      },
    ],
  },
  {
    name: 'Radiohead',
    albums: [
      {
        title: 'In Rainbows',
        tracks: ['15 Step', 'Bodysnatchers', 'Nude', 'Weird Fishes/Arpeggi', 'All I Need', 'Reckoner', 'Jigsaw Falling Into Place'],
        peakMonths: [0, 1, 9, 10, 11],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 1.38,
      },
      {
        title: 'Kid A',
        tracks: ['Everything In Its Right Place', 'The National Anthem', 'How to Disappear Completely', 'Idioteque'],
        peakMonths: [10, 11, 0, 1],
        activeYears: [2023, 2025, 2026],
        weight: 0.85,
      },
    ],
  },
  {
    name: 'Floating Points',
    albums: [
      {
        title: 'Cascade',
        tracks: ['Vocoder', 'Key103', 'Birth4000', 'Del Oro', 'Fast Forward', 'Ocotillo'],
        peakMonths: [1, 2, 3, 8, 9],
        activeYears: [2024, 2025, 2026],
        weight: 1.25,
      },
      {
        title: 'Promises',
        tracks: ['Movement 1', 'Movement 3', 'Movement 6', 'Movement 7'],
        peakMonths: [0, 10, 11],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.92,
      },
    ],
  },
  {
    name: 'Nala Sinephro',
    albums: [
      {
        title: 'Endlessness',
        tracks: ['Continuum 1', 'Continuum 2', 'Continuum 3', 'Continuum 6', 'Continuum 10'],
        peakMonths: [7, 8, 9, 10],
        activeYears: [2024, 2025, 2026],
        weight: 1.22,
      },
      {
        title: 'Space 1.8',
        tracks: ['Space 1', 'Space 2', 'Space 4', 'Space 6', 'Space 8'],
        peakMonths: [1, 2, 10, 11],
        activeYears: [2023, 2024, 2026],
        weight: 0.82,
      },
    ],
  },
  {
    name: 'Beth Gibbons',
    albums: [
      {
        title: 'Lives Outgrown',
        tracks: ['Tell Me Who You Are Today', 'Floating On A Moment', 'Burden Of Life', 'Lost Changes', 'Reaching Out'],
        peakMonths: [3, 4, 9, 10, 11],
        activeYears: [2024, 2025, 2026],
        weight: 1.12,
      },
    ],
  },
  {
    name: 'Four Tet',
    albums: [
      {
        title: 'Three',
        tracks: ['Loved', 'Gliding Through Everything', 'Storm Crystals', 'Daydream Repeat', 'Three Drums'],
        peakMonths: [2, 3, 4, 6],
        activeYears: [2024, 2025, 2026],
        weight: 0.72,
      },
    ],
  },
  {
    name: 'aroop roy',
    albums: [
      {
        title: 'Brasil Overdubs',
        tracks: ['Quem Vai Querer', 'Tudo Que Voce Podia Ser', 'Reza'],
        peakMonths: [5, 6, 7],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.55,
      },
    ],
  },
  {
    name: 'Sufjan Stevens',
    albums: [
      {
        title: 'Javelin',
        tracks: ['Goodbye Evergreen', 'Will Anybody Ever Love Me?', 'Everything That Rises', 'Shit Talk'],
        peakMonths: [9, 10, 11, 0],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.68,
      },
    ],
  },
  {
    name: 'Boards of Canada',
    albums: [
      {
        title: 'Music Has the Right to Children',
        tracks: ['Roygbiv', 'Turquoise Hexagon Sun', 'Aquarius', 'Olson'],
        peakMonths: [0, 1, 2, 11],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.6,
      },
    ],
  },
  {
    name: 'Little Simz',
    albums: [
      {
        title: 'NO THANK YOU',
        tracks: ['Angel', 'Gorilla', 'Silhouette', 'Heart on Fire'],
        peakMonths: [2, 3, 7, 8],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.64,
      },
    ],
  },
  {
    name: 'Nils Frahm',
    albums: [
      {
        title: 'All Melody',
        tracks: ['Sunson', 'A Place', 'My Friend the Forest', 'Momentum'],
        peakMonths: [0, 1, 10, 11],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.58,
      },
    ],
  },
  {
    name: 'Japanese Breakfast',
    albums: [
      {
        title: 'Jubilee',
        tracks: ['Paprika', 'Be Sweet', 'Kokomo, IN', 'Slide Tackle'],
        peakMonths: [4, 5, 6, 7],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.54,
      },
    ],
  },
  {
    name: 'Miles Davis',
    albums: [
      {
        title: 'In a Silent Way',
        tracks: ['Shhh/Peaceful', 'In a Silent Way/It’s About That Time'],
        peakMonths: [1, 8, 9, 11],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.52,
      },
    ],
  },
  {
    name: 'Mount Kimbie',
    albums: [
      {
        title: 'The Sunset Violent',
        tracks: ['Dumb Guitar', 'Shipwreck', 'Fishbrain', 'Empty And Silent'],
        peakMonths: [3, 4, 5, 8],
        activeYears: [2024, 2025, 2026],
        weight: 0.56,
      },
    ],
  },
]

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let cachedDemoArchive: NormalizedArchive | null = null

/**
 * Deterministically generate a rich 4-year (2023–2026) synthetic listening archive
 * with realistic seasonal rotations, weekend surges, quiet travel gaps, and discovery bursts.
 */
export function createDemoArchive(): NormalizedArchive {
  if (cachedDemoArchive) return cachedDemoArchive

  const rng = mulberry32(20261224)
  const years = [2023, 2024, 2025, 2026]
  const plays: NormalizedPlay[] = []

  for (const year of years) {
    const startOfYear = new Date(year, 0, 1)
    const endOfYear = year === 2026 ? new Date(2026, 11, 24) : new Date(year, 11, 31)

    for (
      let cursor = new Date(startOfYear);
      cursor <= endOfYear;
      cursor.setDate(cursor.getDate() + 1)
    ) {
      const month = cursor.getMonth()
      const dow = cursor.getDay() // 0 Sun .. 6 Sat
      const dayOfYear = Math.floor((cursor.getTime() - startOfYear.getTime()) / 86_400_000)

      // Occasional unplugged days (~9% of days) so the 7-ring contribution matrix looks organic
      const vacationDip = dayOfYear >= 210 && dayOfYear <= 216 ? 0.65 : 0.08
      if (rng() < vacationDip) continue

      const isWeekend = dow === 0 || dow === 5 || dow === 6
      const seasonalWave = 1 + 0.25 * Math.sin((dayOfYear / 365) * Math.PI * 2)
      const baseSessions = isWeekend ? 14 : 9
      const trackCount = Math.max(
        1,
        Math.round(baseSessions * seasonalWave * (0.45 + rng() * 1.15)),
      )

      // Build candidate pool weighted by year & seasonal affinity
      const candidates: {
        artist: string
        album: string
        tracks: string[]
        score: number
      }[] = []
      let totalScore = 0

      for (const artist of DEMO_CATALOG) {
        for (const album of artist.albums) {
          if (!album.activeYears.includes(year)) continue
          const isPeakMonth = album.peakMonths.includes(month)
          const monthFactor = isPeakMonth ? 2.4 : 0.55
          // Add subtle obsession wave per artist across the year
          const score = album.weight * monthFactor * (0.7 + rng() * 0.6)
          candidates.push({
            artist: artist.name,
            album: album.title,
            tracks: album.tracks,
            score,
          })
          totalScore += score
        }
      }

      if (candidates.length === 0) continue

      // Pick a "daily mood" primary album for realistic album/artist streaks
      let pickRoll = rng() * totalScore
      let moodPick = candidates[0]!
      for (const c of candidates) {
        pickRoll -= c.score
        if (pickRoll <= 0) {
          moodPick = c
          break
        }
      }

      let minuteCursor = 8 * 60 + Math.floor(rng() * 180)

      for (let t = 0; t < trackCount; t++) {
        // 58% chance to stay on the day's primary rotation, 30% weighted catalog, 12% long-tail discovery
        let artistName: string
        let albumName: string
        let trackName: string

        const modeRoll = rng()
        if (modeRoll < 0.58) {
          artistName = moodPick.artist
          albumName = moodPick.album
          trackName = moodPick.tracks[Math.floor(rng() * moodPick.tracks.length)]!
        } else if (modeRoll < 0.88) {
          let r = rng() * totalScore
          let chosen = candidates[0]!
          for (const c of candidates) {
            r -= c.score
            if (r <= 0) {
              chosen = c
              break
            }
          }
          artistName = chosen.artist
          albumName = chosen.album
          trackName = chosen.tracks[Math.floor(rng() * chosen.tracks.length)]!
        } else {
          const discoveryIdx = Math.floor(rng() * 48) + 1
          artistName = `Archive Discovery ${discoveryIdx}`
          albumName = ` Pressing Vol. ${(discoveryIdx % 12) + 1}`.trim()
          trackName = ` Etude No. ${(t % 9) + 1}`.trim()
        }

        const durationMs = Math.round((165 + rng() * 195) * 1000)
        const playDate = new Date(
          year,
          month,
          cursor.getDate(),
          Math.min(23, Math.floor(minuteCursor / 60)),
          minuteCursor % 60,
          Math.floor(rng() * 59),
        )
        minuteCursor += Math.ceil(durationMs / 60_000) + Math.floor(rng() * 14)

        plays.push({
          ts: playDate.getTime(),
          msPlayed: durationMs,
          artistName,
          trackName,
          albumName,
        })
      }
    }
  }

  plays.sort((a, b) => a.ts - b.ts)
  const totalMs = plays.reduce((acc, p) => acc + p.msPlayed, 0)

  cachedDemoArchive = {
    id: 'demo-archive-2023-2026',
    platformId: 'spotify',
    platformName: 'Demo Archive',
    importedAt: Date.now(),
    sourceLabel: 'Demo Listening Archive (2023–2026)',
    hasAlbumMetadata: true,
    availableYears: years,
    plays,
    stats: {
      totalPlays: plays.length,
      totalMinutes: Math.round(totalMs / 60_000),
      skippedFilteredCount: 0,
      nonMusicFilteredCount: 0,
    },
    isDemo: true,
  }

  return cachedDemoArchive
}
