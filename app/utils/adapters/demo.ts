import type { NormalizedArchive, NormalizedPlay } from './types'
import { deterministicHash } from '../poster/layout'

interface CatalogArtist {
  name: string
  albums: {
    title: string
    tracks: string[]
    peakMonths: number[]
    activeYears: number[]
    weight: number
  }[]
}

const DEMO_CATALOG: CatalogArtist[] = [
  {
    name: 'Biffy Clyro',
    albums: [
      {
        title: 'Futique',
        tracks: ['Two People In Love', 'A Little Love', 'Goodbye', 'True Believer', 'Shot One', 'Woe Is Me, Wow Is You', "It's Chemical!"],
        peakMonths: [0, 5, 8, 9, 10],
        activeYears: [2025, 2026],
        weight: 2.05,
      },
      {
        title: 'Only Revolutions',
        tracks: ['Many of Horror', 'Bubbles', 'Mountains', 'The Captain', 'God & Satan', 'Know Your Quarry'],
        peakMonths: [2, 4, 7, 8, 9],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 1.35,
      },
    ],
  },
  {
    name: 'YUNGBLUD',
    albums: [
      {
        title: 'Idols',
        tracks: ['Zombie', 'Hello Heaven, Hello', 'Ghosts', 'War', 'Suburban Requiem', 'War Pt. II'],
        peakMonths: [1, 7, 8, 10, 11],
        activeYears: [2025, 2026],
        weight: 1.25,
      },
      {
        title: 'YUNGBLUD',
        tracks: ['Tissues', 'The Funeral', 'The Boy In The Black Dress', 'Memories (with WILLOW)', 'Cruel Kids', 'Sex Not Violence'],
        peakMonths: [1, 2, 7, 8, 9],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.95,
      },
    ],
  },
  {
    name: 'Teddy Swims',
    albums: [
      {
        title: "I've Tried Everything But Therapy (Part 1)",
        tracks: ['The Door', "Some Things I'll Never Know", 'Lose Control', 'What More Can I Say', "Goodbye's Been Good to You", 'Suitcase'],
        peakMonths: [0, 1, 2, 4, 9],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 1.5,
      },
      {
        title: "I've Tried Everything But Therapy (Part 2)",
        tracks: ['Funeral', 'Bad Dreams', 'Guilty', 'Not Your Man', 'Northern Lights', 'She Loves the Rain'],
        peakMonths: [1, 2, 3, 5, 7],
        activeYears: [2025, 2026],
        weight: 1.05,
      },
    ],
  },
  {
    name: 'RAYE',
    albums: [
      {
        title: 'THIS MUSIC MAY CONTAIN HOPE.',
        tracks: ["I Know You're Hurting.", 'Click Clack Symphony.', 'I Will Overcome.', 'Nightingale Lane.', 'Winter Woman.', 'Life Boat.'],
        peakMonths: [2, 3, 5, 7, 9],
        activeYears: [2026],
        weight: 1.85,
      },
      {
        title: 'My 21st Century Symphony.',
        tracks: ['Escapism. - Live at the Royal Albert Hall', 'Oscar Winning Tears.', 'Black Mascara.', 'Ice Cream Man.', 'Worth It.'],
        peakMonths: [1, 2, 3, 4, 7],
        activeYears: [2024, 2025, 2026],
        weight: 1.1,
      },
    ],
  },
  {
    name: 'Lewis Capaldi',
    albums: [
      {
        title: 'Broken By Desire To Be Heavenly Sent',
        tracks: ['Wish You The Best', 'Forget Me', 'Heavenly Kind Of State Of Mind', 'Pointless', 'Strangers', 'A Cure For Minds Unwell'],
        peakMonths: [0, 1, 6, 7, 10],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 1.05,
      },
      {
        title: 'Divinely Uninspired To A Hellish Extent',
        tracks: ['Before You Go', 'Someone You Loved', 'Bruises', 'Grace', 'Forever', 'Hold Me While You Wait'],
        peakMonths: [0, 1, 5, 10, 11],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.75,
      },
    ],
  },
  {
    name: 'Panic! At The Disco',
    albums: [
      {
        title: 'Pray for the Wicked',
        tracks: ['High Hopes', 'Hey Look Ma, I Made It', 'Say Amen (Saturday Night)', "Dancing's Not a Crime", 'King of the Clouds', 'Dying in LA'],
        peakMonths: [1, 2, 3, 4, 5],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.64,
      },
      {
        title: "A Fever You Can't Sweat Out",
        tracks: ['I Write Sins Not Tragedies', 'I Constantly Thank God for Esteban', "But It's Better If You Do", 'Nails for Breakfast, Tacks for Snacks', 'Camisado'],
        peakMonths: [1, 2, 4, 5, 6],
        activeYears: [2025, 2026],
        weight: 0.48,
      },
    ],
  },
  {
    name: 'Linkin Park',
    albums: [
      {
        title: 'From Zero',
        tracks: ['The Emptiness Machine', 'Good Things Go', 'Over Each Other', 'Heavy Is the Crown', 'Up From the Bottom', 'Stained'],
        peakMonths: [0, 1, 4, 7, 8],
        activeYears: [2024, 2025, 2026],
        weight: 0.88,
      },
      {
        title: 'Minutes to Midnight',
        tracks: ['Leave Out All The Rest', 'Shadow of the Day', "What I've Done", 'Bleed It Out', 'The Little Things Give You Away'],
        peakMonths: [0, 4, 5, 7, 8],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.56,
      },
    ],
  },
  {
    name: 'Dua Lipa',
    albums: [
      {
        title: 'Radical Optimism',
        tracks: ['Happy For You', 'These Walls', 'Falling Forever', 'Training Season', 'Houdini', 'Illusion', 'Maria'],
        peakMonths: [1, 2, 3, 4, 9],
        activeYears: [2024, 2025, 2026],
        weight: 0.78,
      },
    ],
  },
  {
    name: 'Dean Lewis',
    albums: [
      {
        title: 'The Epilogue',
        tracks: ['All Your Lies', 'Empire', 'I Still Do', 'All I Ever Wanted', 'Memories', 'Truth'],
        peakMonths: [0, 1, 2, 7, 11],
        activeYears: [2024, 2025, 2026],
        weight: 0.68,
      },
      {
        title: 'The Hardest Love',
        tracks: ['Looks Like Me', 'Hurtless', 'How Do I Say Goodbye', 'All For You', 'Small Disasters'],
        peakMonths: [0, 1, 3, 5, 10],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.52,
      },
    ],
  },
  {
    name: 'Ed Sheeran',
    albums: [
      {
        title: '=',
        tracks: ['Shivers', 'Bad Habits', 'Visiting Hours', '2step', 'Overpass Graffiti', 'First Times'],
        peakMonths: [0, 1, 3, 10, 11],
        activeYears: [2023, 2024, 2025],
        weight: 0.64,
      },
    ],
  },
  {
    name: 'Alex Warren',
    albums: [
      {
        title: "You'll Be Alright, Kid (Chapter 1)",
        tracks: ['Troubled Waters', 'Ordinary', 'Burning Down', 'Before You Leave Me', 'Save You a Seat', 'Carry You Home'],
        peakMonths: [2, 4, 5, 9, 10],
        activeYears: [2024, 2025, 2026],
        weight: 0.62,
      },
    ],
  },
  {
    name: 'Nothing But Thieves',
    albums: [
      {
        title: 'Broken Machine (Deluxe)',
        tracks: ['Sorry', 'Amsterdam', 'Particles', 'Particles - Piano Version', 'Reset Me', 'I Was Just a Kid'],
        peakMonths: [0, 4, 5, 7, 8],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.58,
      },
      {
        title: 'Stray Dogs',
        tracks: ['#5', 'I Needed You Then, I Need You Now', 'Stray Dogs', "If You Don't Have Someone to Love"],
        peakMonths: [6, 8, 9, 10, 11],
        activeYears: [2026],
        weight: 0.54,
      },
    ],
  },
  {
    name: 'Tate McRae',
    albums: [
      {
        title: 'So Close To What',
        tracks: ['Siren sounds (bonus)', 'Revolving door', 'Sports car', 'Nostalgia', '2 hands', 'Dear god'],
        peakMonths: [1, 2, 3, 4, 9],
        activeYears: [2025, 2026],
        weight: 0.56,
      },
    ],
  },
  {
    name: 'Dermot Kennedy',
    albums: [
      {
        title: 'Sonder',
        tracks: ["Don't Forget Me", 'Kiss Me', 'One Life', 'Blossom', 'Better Days', 'Something to Someone'],
        peakMonths: [0, 1, 2, 5, 9],
        activeYears: [2023, 2024, 2025, 2026],
        weight: 0.54,
      },
    ],
  },
]

function pickWeighted<T extends { score: number }>(
  candidates: readonly T[],
  totalScore: number,
  rng: () => number,
): T {
  let roll = rng() * totalScore
  for (const candidate of candidates) {
    roll -= candidate.score
    if (roll <= 0) return candidate
  }
  return candidates[0]!
}

let cachedDemoArchive: NormalizedArchive | null = null

export function createDemoArchive(): NormalizedArchive {
  if (cachedDemoArchive) return cachedDemoArchive

  const rng = deterministicHash(20261224)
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
      const dow = cursor.getDay()
      const dayOfYear = Math.floor((cursor.getTime() - startOfYear.getTime()) / 86_400_000)

      const vacationDip = dayOfYear >= 210 && dayOfYear <= 216 ? 0.65 : 0.08
      if (rng() < vacationDip) continue

      const isWeekend = dow === 0 || dow === 5 || dow === 6
      const seasonalWave = 1 + 0.25 * Math.sin((dayOfYear / 365) * Math.PI * 2)
      const baseSessions = isWeekend ? 14 : 9
      const trackCount = Math.max(
        1,
        Math.round(baseSessions * seasonalWave * (0.45 + rng() * 1.15)),
      )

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

      const moodPick = pickWeighted(candidates, totalScore, rng)

      let minuteCursor = 8 * 60 + Math.floor(rng() * 180)

      for (let t = 0; t < trackCount; t++) {
        let artistName: string
        let albumName: string
        let trackName: string

        const modeRoll = rng()
        if (modeRoll < 0.58) {
          artistName = moodPick.artist
          albumName = moodPick.album
          trackName = moodPick.tracks[Math.floor(rng() * moodPick.tracks.length)]!
        } else if (modeRoll < 0.88) {
          const chosen = pickWeighted(candidates, totalScore, rng)
          artistName = chosen.artist
          albumName = chosen.album
          trackName = chosen.tracks[Math.floor(rng() * chosen.tracks.length)]!
        } else {
          const discoveryIdx = Math.floor(rng() * 48) + 1
          artistName = `Archive Discovery ${discoveryIdx}`
          albumName = `Pressing Vol. ${(discoveryIdx % 12) + 1}`
          trackName = `Etude No. ${(t % 9) + 1}`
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
