import type {
  CustomSubMatchResult,
  LiveMatchState,
  MatchEvent,
  MatchScoreData,
  PeriodScore,
  ScoringType,
  SetDetail,
  SportKind,
  SportMatch,
  SubMatch,
  Team,
} from '../types'

export interface SportActionDef {
  type: string
  label: string
  shortBadge: string
  pointsDelta: number
  badgeClass: string
  statKey: string
  isTeamError?: boolean
  supportsAssist?: boolean
}

export interface SportConfig {
  kind: SportKind
  label: string
  emoji: string
  scoringType: ScoringType
  mode: 'sets' | 'periods'
  defaultBestOf: number
  defaultPointsPerSet: number
  defaultDecidingSetPoints: number
  winByTwo: boolean
  hasServe: boolean
  hasTimeouts: boolean
  resultOnly?: boolean
  periodLabel: string
  defaultPeriodNames: string[]
  actions: SportActionDef[]
  statColumns: Array<{ key: string; label: string; title: string }>
  spotlightTitles: [
    { title: string; badge: string; statKey: string; unit: string },
    { title: string; badge: string; statKey: string; unit: string },
    { title: string; badge: string; statKey: string; unit: string }
  ]
}

export function detectSportKind(
  sportName: string,
  category?: string | null,
  scoreData?: MatchScoreData | null
): SportKind {
  if (scoreData?.live_state?.sport_kind) {
    return scoreData.live_state.sport_kind
  }
  const combined = `${sportName} ${category ?? ''}`.toLowerCase()
  if (combined.includes('cricket')) return 'cricket'
  if (combined.includes('volleyball') || combined.includes('volley ball')) return 'volleyball'
  if (combined.includes('throwball') || combined.includes('throw ball')) return 'throwball'
  if (combined.includes('badminton') || combined.includes('shuttle')) return 'badminton'
  if (combined.includes('table tennis') || combined.includes('ping pong') || /\btt\b/.test(combined)) {
    return 'table_tennis'
  }
  if (combined.includes('tennis')) return 'tennis'
  if (combined.includes('football') || combined.includes('soccer') || combined.includes('futsal')) {
    return 'football'
  }
  if (combined.includes('hockey')) return 'hockey'
  if (combined.includes('kabaddi')) return 'kabaddi'
  if (combined.includes('basketball')) return 'basketball'
  if (combined.includes('kho kho') || combined.includes('kho-kho')) return 'kho_kho'
  if (combined.includes('tug of war') || combined.includes('tug-of-war')) return 'tug_of_war'
  if (combined.includes('carrom')) return 'carrom'

  // Fallback by scoring_type if set manually
  if (scoreData?.scoring_type === 'cricket') return 'cricket'
  if (scoreData?.scoring_type === 'football') return 'football'
  if (scoreData?.scoring_type === 'sets') return 'volleyball'
  if (scoreData?.scoring_type === 'custom') return 'carrom'
  return 'generic'
}

const VOLLEYBALL_ACTIONS: SportActionDef[] = [
  {
    type: 'spike',
    label: 'Spike / Kill',
    shortBadge: 'SPK',
    pointsDelta: 1,
    badgeClass: 'bg-emerald-600 text-white',
    statKey: 'spikes',
  },
  {
    type: 'ace',
    label: 'Service Ace',
    shortBadge: 'ACE',
    pointsDelta: 1,
    badgeClass: 'bg-amber-500 text-white',
    statKey: 'aces',
  },
  {
    type: 'block',
    label: 'Block Point',
    shortBadge: 'BLK',
    pointsDelta: 1,
    badgeClass: 'bg-sky-600 text-white',
    statKey: 'blocks',
  },
  {
    type: 'tip',
    label: 'Tip / Placement',
    shortBadge: 'TIP',
    pointsDelta: 1,
    badgeClass: 'bg-purple-600 text-white',
    statKey: 'tips',
  },
  {
    type: 'opp_error',
    label: 'Opponent Error',
    shortBadge: 'ERR',
    pointsDelta: 1,
    badgeClass: 'bg-slate-600 text-white',
    statKey: 'errors',
    isTeamError: true,
  },
]

const RACKET_ACTIONS: SportActionDef[] = [
  {
    type: 'smash',
    label: 'Smash Winner',
    shortBadge: 'SMS',
    pointsDelta: 1,
    badgeClass: 'bg-emerald-600 text-white',
    statKey: 'smashes',
  },
  {
    type: 'ace',
    label: 'Service Ace',
    shortBadge: 'ACE',
    pointsDelta: 1,
    badgeClass: 'bg-amber-500 text-white',
    statKey: 'aces',
  },
  {
    type: 'drop',
    label: 'Drop / Net Shot',
    shortBadge: 'DRP',
    pointsDelta: 1,
    badgeClass: 'bg-sky-600 text-white',
    statKey: 'drops',
  },
  {
    type: 'rally',
    label: 'Rally Winner',
    shortBadge: 'PT',
    pointsDelta: 1,
    badgeClass: 'bg-purple-600 text-white',
    statKey: 'rallies',
  },
  {
    type: 'opp_error',
    label: 'Opponent Error',
    shortBadge: 'ERR',
    pointsDelta: 1,
    badgeClass: 'bg-slate-600 text-white',
    statKey: 'errors',
    isTeamError: true,
  },
]

const FOOTBALL_ACTIONS: SportActionDef[] = [
  {
    type: 'goal',
    label: 'Goal!',
    shortBadge: '⚽',
    pointsDelta: 1,
    badgeClass: 'bg-emerald-600 text-white',
    statKey: 'goals',
    supportsAssist: true,
  },
  {
    type: 'penalty_goal',
    label: 'Penalty Goal',
    shortBadge: 'PEN',
    pointsDelta: 1,
    badgeClass: 'bg-sky-600 text-white',
    statKey: 'goals',
  },
  {
    type: 'save',
    label: 'Key Save',
    shortBadge: 'SAV',
    pointsDelta: 0,
    badgeClass: 'bg-indigo-600 text-white',
    statKey: 'saves',
  },
  {
    type: 'yellow_card',
    label: 'Yellow Card',
    shortBadge: 'YC',
    pointsDelta: 0,
    badgeClass: 'bg-amber-400 text-slate-950',
    statKey: 'yellowCards',
  },
  {
    type: 'red_card',
    label: 'Red Card',
    shortBadge: 'RC',
    pointsDelta: 0,
    badgeClass: 'bg-red-600 text-white',
    statKey: 'redCards',
  },
]

const KABADDI_ACTIONS: SportActionDef[] = [
  {
    type: 'raid',
    label: 'Raid Point (+1)',
    shortBadge: 'R+1',
    pointsDelta: 1,
    badgeClass: 'bg-emerald-600 text-white',
    statKey: 'raids',
  },
  {
    type: 'bonus',
    label: 'Bonus Point (+1)',
    shortBadge: 'BON',
    pointsDelta: 1,
    badgeClass: 'bg-amber-500 text-white',
    statKey: 'bonus',
  },
  {
    type: 'super_raid',
    label: 'Super Raid (+3)',
    shortBadge: 'SR+3',
    pointsDelta: 3,
    badgeClass: 'bg-purple-600 text-white',
    statKey: 'raids',
  },
  {
    type: 'tackle',
    label: 'Tackle Point (+1)',
    shortBadge: 'TKL',
    pointsDelta: 1,
    badgeClass: 'bg-sky-600 text-white',
    statKey: 'tackles',
  },
  {
    type: 'super_tackle',
    label: 'Super Tackle (+2)',
    shortBadge: 'ST+2',
    pointsDelta: 2,
    badgeClass: 'bg-blue-700 text-white',
    statKey: 'tackles',
  },
  {
    type: 'all_out',
    label: 'All Out (+2)',
    shortBadge: 'AO+2',
    pointsDelta: 2,
    badgeClass: 'bg-red-600 text-white',
    statKey: 'allOuts',
    isTeamError: true,
  },
]

const BASKETBALL_ACTIONS: SportActionDef[] = [
  {
    type: 'two_pt',
    label: 'Field Goal (+2)',
    shortBadge: '+2',
    pointsDelta: 2,
    badgeClass: 'bg-emerald-600 text-white',
    statKey: 'twoPts',
  },
  {
    type: 'three_pt',
    label: 'Three-Pointer (+3)',
    shortBadge: '+3',
    pointsDelta: 3,
    badgeClass: 'bg-purple-600 text-white',
    statKey: 'threePts',
  },
  {
    type: 'free_throw',
    label: 'Free Throw (+1)',
    shortBadge: '+1',
    pointsDelta: 1,
    badgeClass: 'bg-sky-600 text-white',
    statKey: 'freeThrows',
  },
  {
    type: 'steal_block',
    label: 'Steal / Block',
    shortBadge: 'DEF',
    pointsDelta: 0,
    badgeClass: 'bg-amber-500 text-white',
    statKey: 'defense',
  },
  {
    type: 'foul',
    label: 'Foul',
    shortBadge: 'FL',
    pointsDelta: 0,
    badgeClass: 'bg-red-600 text-white',
    statKey: 'fouls',
  },
]

const GENERIC_ACTIONS: SportActionDef[] = [
  {
    type: 'point_1',
    label: 'Point (+1)',
    shortBadge: '+1',
    pointsDelta: 1,
    badgeClass: 'bg-emerald-600 text-white',
    statKey: 'points1',
  },
  {
    type: 'point_2',
    label: 'Bonus / Double (+2)',
    shortBadge: '+2',
    pointsDelta: 2,
    badgeClass: 'bg-sky-600 text-white',
    statKey: 'points2',
  },
  {
    type: 'point_3',
    label: 'Major Play (+3)',
    shortBadge: '+3',
    pointsDelta: 3,
    badgeClass: 'bg-purple-600 text-white',
    statKey: 'points3',
  },
  {
    type: 'point_5',
    label: 'Round Bonus (+5)',
    shortBadge: '+5',
    pointsDelta: 5,
    badgeClass: 'bg-amber-500 text-white',
    statKey: 'points5',
  },
  {
    type: 'highlight',
    label: 'Highlight / Foul',
    shortBadge: 'NOTE',
    pointsDelta: 0,
    badgeClass: 'bg-slate-600 text-white',
    statKey: 'highlights',
  },
]

export function getSportConfig(kind: SportKind): SportConfig {
  switch (kind) {
    case 'volleyball':
      return {
        kind: 'volleyball',
        label: 'Volleyball',
        emoji: '🏐',
        scoringType: 'sets',
        mode: 'sets',
        defaultBestOf: 3,
        defaultPointsPerSet: 25,
        defaultDecidingSetPoints: 15,
        winByTwo: true,
        hasServe: true,
        hasTimeouts: true,
        periodLabel: 'Set',
        defaultPeriodNames: ['Set 1', 'Set 2', 'Set 3', 'Set 4', 'Set 5'],
        actions: VOLLEYBALL_ACTIONS,
        statColumns: [
          { key: 'spikes', label: 'SPK', title: 'Spikes / Kills' },
          { key: 'aces', label: 'ACE', title: 'Service Aces' },
          { key: 'blocks', label: 'BLK', title: 'Blocks' },
          { key: 'tips', label: 'TIP', title: 'Tips / Placements' },
        ],
        spotlightTitles: [
          { title: 'Top Scorer', badge: 'Most Points', statKey: 'points', unit: 'pts' },
          { title: 'Ace King', badge: 'Service Aces', statKey: 'aces', unit: 'aces' },
          { title: 'Net Wall', badge: 'Blocks & Kills', statKey: 'spikes', unit: 'kills' },
        ],
      }
    case 'throwball':
      return {
        kind: 'throwball',
        label: 'Throwball',
        emoji: '🏐',
        scoringType: 'sets',
        mode: 'sets',
        defaultBestOf: 3,
        defaultPointsPerSet: 25,
        defaultDecidingSetPoints: 15,
        winByTwo: true,
        hasServe: true,
        hasTimeouts: true,
        periodLabel: 'Set',
        defaultPeriodNames: ['Set 1', 'Set 2', 'Set 3', 'Set 4', 'Set 5'],
        actions: VOLLEYBALL_ACTIONS,
        statColumns: [
          { key: 'spikes', label: 'THR', title: 'Attack Throws' },
          { key: 'aces', label: 'ACE', title: 'Service Aces' },
          { key: 'blocks', label: 'BLK', title: 'Blocks / Catches' },
          { key: 'tips', label: 'DRP', title: 'Drops / Placements' },
        ],
        spotlightTitles: [
          { title: 'Top Scorer', badge: 'Most Points', statKey: 'points', unit: 'pts' },
          { title: 'Ace Leader', badge: 'Service Aces', statKey: 'aces', unit: 'aces' },
          { title: 'Attack Star', badge: 'Attack Points', statKey: 'spikes', unit: 'pts' },
        ],
      }
    case 'badminton':
      return {
        kind: 'badminton',
        label: 'Badminton',
        emoji: '🏸',
        scoringType: 'sets',
        mode: 'sets',
        defaultBestOf: 3,
        defaultPointsPerSet: 21,
        defaultDecidingSetPoints: 21,
        winByTwo: true,
        hasServe: true,
        hasTimeouts: false,
        periodLabel: 'Game',
        defaultPeriodNames: ['Game 1', 'Game 2', 'Game 3'],
        actions: RACKET_ACTIONS,
        statColumns: [
          { key: 'smashes', label: 'SMS', title: 'Smashes' },
          { key: 'aces', label: 'ACE', title: 'Service Aces' },
          { key: 'drops', label: 'DRP', title: 'Drops / Net' },
          { key: 'rallies', label: 'RAL', title: 'Rally Winners' },
        ],
        spotlightTitles: [
          { title: 'Top Scorer', badge: 'Most Points', statKey: 'points', unit: 'pts' },
          { title: 'Smash King', badge: 'Smashes', statKey: 'smashes', unit: 'smashes' },
          { title: 'Ace Leader', badge: 'Service Aces', statKey: 'aces', unit: 'aces' },
        ],
      }
    case 'table_tennis':
      return {
        kind: 'table_tennis',
        label: 'Table Tennis',
        emoji: '🏓',
        scoringType: 'sets',
        mode: 'sets',
        defaultBestOf: 3,
        defaultPointsPerSet: 11,
        defaultDecidingSetPoints: 11,
        winByTwo: true,
        hasServe: true,
        hasTimeouts: true,
        periodLabel: 'Game',
        defaultPeriodNames: ['Game 1', 'Game 2', 'Game 3', 'Game 4', 'Game 5'],
        actions: RACKET_ACTIONS,
        statColumns: [
          { key: 'smashes', label: 'SMS', title: 'Forehand / Smashes' },
          { key: 'aces', label: 'ACE', title: 'Service Aces' },
          { key: 'drops', label: 'DRP', title: 'Drops / Spin' },
          { key: 'rallies', label: 'RAL', title: 'Rally Winners' },
        ],
        spotlightTitles: [
          { title: 'Top Scorer', badge: 'Most Points', statKey: 'points', unit: 'pts' },
          { title: 'Smash Star', badge: 'Smashes', statKey: 'smashes', unit: 'smashes' },
          { title: 'Spin Ace', badge: 'Service Aces', statKey: 'aces', unit: 'aces' },
        ],
      }
    case 'tennis':
      return {
        kind: 'tennis',
        label: 'Tennis',
        emoji: '🎾',
        scoringType: 'sets',
        mode: 'sets',
        defaultBestOf: 3,
        defaultPointsPerSet: 6,
        defaultDecidingSetPoints: 6,
        winByTwo: true,
        hasServe: true,
        hasTimeouts: false,
        periodLabel: 'Set',
        defaultPeriodNames: ['Set 1', 'Set 2', 'Set 3'],
        actions: RACKET_ACTIONS,
        statColumns: [
          { key: 'smashes', label: 'WIN', title: 'Winners' },
          { key: 'aces', label: 'ACE', title: 'Aces' },
          { key: 'drops', label: 'VOL', title: 'Volleys / Drops' },
          { key: 'rallies', label: 'RAL', title: 'Rallies' },
        ],
        spotlightTitles: [
          { title: 'Points Leader', badge: 'Most Games/Pts', statKey: 'points', unit: 'pts' },
          { title: 'Ace Leader', badge: 'Aces', statKey: 'aces', unit: 'aces' },
          { title: 'Winner Star', badge: 'Winners', statKey: 'smashes', unit: 'wins' },
        ],
      }
    case 'football':
      return {
        kind: 'football',
        label: 'Football',
        emoji: '⚽',
        scoringType: 'football',
        mode: 'periods',
        defaultBestOf: 2,
        defaultPointsPerSet: 0,
        defaultDecidingSetPoints: 0,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: false,
        periodLabel: 'Half',
        defaultPeriodNames: ['1st Half', '2nd Half', 'Extra Time'],
        actions: FOOTBALL_ACTIONS,
        statColumns: [
          { key: 'goals', label: 'G', title: 'Goals' },
          { key: 'assists', label: 'A', title: 'Assists' },
          { key: 'saves', label: 'SAV', title: 'Saves' },
          { key: 'yellowCards', label: 'YC', title: 'Yellow Cards' },
          { key: 'redCards', label: 'RC', title: 'Red Cards' },
        ],
        spotlightTitles: [
          { title: 'Golden Boot', badge: 'Top Scorer', statKey: 'goals', unit: 'goals' },
          { title: 'Playmaker', badge: 'Most Assists', statKey: 'assists', unit: 'assists' },
          { title: 'Golden Glove', badge: 'Key Saves', statKey: 'saves', unit: 'saves' },
        ],
      }
    case 'hockey':
      return {
        kind: 'hockey',
        label: 'Hockey',
        emoji: '🏑',
        scoringType: 'football',
        mode: 'periods',
        defaultBestOf: 4,
        defaultPointsPerSet: 0,
        defaultDecidingSetPoints: 0,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: false,
        periodLabel: 'Quarter',
        defaultPeriodNames: ['Q1', 'Q2', 'Q3', 'Q4'],
        actions: FOOTBALL_ACTIONS,
        statColumns: [
          { key: 'goals', label: 'G', title: 'Goals' },
          { key: 'assists', label: 'A', title: 'Assists' },
          { key: 'saves', label: 'SAV', title: 'Saves' },
          { key: 'yellowCards', label: 'YC', title: 'Cards' },
        ],
        spotlightTitles: [
          { title: 'Top Scorer', badge: 'Most Goals', statKey: 'goals', unit: 'goals' },
          { title: 'Playmaker', badge: 'Most Assists', statKey: 'assists', unit: 'assists' },
          { title: 'Keeper Star', badge: 'Saves', statKey: 'saves', unit: 'saves' },
        ],
      }
    case 'kabaddi':
      return {
        kind: 'kabaddi',
        label: 'Kabaddi',
        emoji: '🤼',
        scoringType: 'points',
        mode: 'periods',
        defaultBestOf: 2,
        defaultPointsPerSet: 0,
        defaultDecidingSetPoints: 0,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: true,
        periodLabel: 'Half',
        defaultPeriodNames: ['1st Half', '2nd Half'],
        actions: KABADDI_ACTIONS,
        statColumns: [
          { key: 'raids', label: 'RAID', title: 'Raid Points' },
          { key: 'bonus', label: 'BON', title: 'Bonus Points' },
          { key: 'tackles', label: 'TKL', title: 'Tackle Points' },
        ],
        spotlightTitles: [
          { title: 'MVP Scorer', badge: 'Total Points', statKey: 'points', unit: 'pts' },
          { title: 'Best Raider', badge: 'Raid Points', statKey: 'raids', unit: 'raid pts' },
          { title: 'Best Defender', badge: 'Tackle Points', statKey: 'tackles', unit: 'tackles' },
        ],
      }
    case 'basketball':
      return {
        kind: 'basketball',
        label: 'Basketball',
        emoji: '🏀',
        scoringType: 'points',
        mode: 'periods',
        defaultBestOf: 4,
        defaultPointsPerSet: 0,
        defaultDecidingSetPoints: 0,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: true,
        periodLabel: 'Quarter',
        defaultPeriodNames: ['Q1', 'Q2', 'Q3', 'Q4'],
        actions: BASKETBALL_ACTIONS,
        statColumns: [
          { key: 'twoPts', label: '2P', title: '2-Point Field Goals' },
          { key: 'threePts', label: '3P', title: '3-Pointers' },
          { key: 'freeThrows', label: 'FT', title: 'Free Throws' },
          { key: 'fouls', label: 'FL', title: 'Fouls' },
        ],
        spotlightTitles: [
          { title: 'Scoring Leader', badge: 'Most Points', statKey: 'points', unit: 'pts' },
          { title: '3-Point King', badge: '3-Pointers', statKey: 'threePts', unit: '3PM' },
          { title: 'Defense Star', badge: 'Steals & Blocks', statKey: 'defense', unit: 'def' },
        ],
      }
    case 'kho_kho':
      return {
        kind: 'kho_kho',
        label: 'Kho Kho',
        emoji: '🏃',
        scoringType: 'points',
        mode: 'periods',
        defaultBestOf: 2,
        defaultPointsPerSet: 0,
        defaultDecidingSetPoints: 0,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: false,
        periodLabel: 'Innings',
        defaultPeriodNames: ['Innings 1', 'Innings 2'],
        actions: [
          {
            type: 'tag',
            label: 'Tag / Out (+1)',
            shortBadge: 'TAG',
            pointsDelta: 1,
            badgeClass: 'bg-emerald-600 text-white',
            statKey: 'tags',
          },
          {
            type: 'dive',
            label: 'Pole / Sky Dive (+1)',
            shortBadge: 'DIV',
            pointsDelta: 1,
            badgeClass: 'bg-sky-600 text-white',
            statKey: 'dives',
          },
          {
            type: 'bonus',
            label: 'Defender Bonus (+1)',
            shortBadge: 'BON',
            pointsDelta: 1,
            badgeClass: 'bg-amber-500 text-white',
            statKey: 'bonus',
          },
        ],
        statColumns: [
          { key: 'tags', label: 'TAG', title: 'Tags / Outs' },
          { key: 'dives', label: 'DIV', title: 'Pole / Sky Dives' },
          { key: 'bonus', label: 'BON', title: 'Bonus' },
        ],
        spotlightTitles: [
          { title: 'Top Chaser', badge: 'Most Points', statKey: 'points', unit: 'pts' },
          { title: 'Most Tags', badge: 'Tags', statKey: 'tags', unit: 'tags' },
          { title: 'Dive Star', badge: 'Dives', statKey: 'dives', unit: 'dives' },
        ],
      }
    case 'tug_of_war':
      return {
        kind: 'tug_of_war',
        label: 'Tug of War',
        emoji: '🪢',
        scoringType: 'sets',
        mode: 'sets',
        defaultBestOf: 3,
        defaultPointsPerSet: 1,
        defaultDecidingSetPoints: 1,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: false,
        periodLabel: 'Pull',
        defaultPeriodNames: ['Pull 1', 'Pull 2', 'Pull 3'],
        actions: [
          {
            type: 'pull_win',
            label: 'Pull Win (+1)',
            shortBadge: 'WIN',
            pointsDelta: 1,
            badgeClass: 'bg-emerald-600 text-white',
            statKey: 'pulls',
            isTeamError: true,
          },
        ],
        statColumns: [{ key: 'pulls', label: 'PULL', title: 'Pull Wins' }],
        spotlightTitles: [
          { title: 'Top Anchor', badge: 'Points', statKey: 'points', unit: 'pts' },
          { title: 'Pull Leader', badge: 'Pulls', statKey: 'pulls', unit: 'pulls' },
          { title: 'Match MVP', badge: 'Impact', statKey: 'points', unit: 'pts' },
        ],
      }
    case 'carrom':
      return {
        kind: 'carrom',
        label: 'Carrom',
        emoji: '🎯',
        scoringType: 'custom',
        mode: 'periods',
        defaultBestOf: 1,
        defaultPointsPerSet: 0,
        defaultDecidingSetPoints: 0,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: false,
        resultOnly: true,
        periodLabel: 'Match',
        defaultPeriodNames: ['Match'],
        actions: [],
        statColumns: [],
        spotlightTitles: [
          { title: 'Winner', badge: 'Win', statKey: 'points', unit: 'wins' },
          { title: 'Matches', badge: 'Played', statKey: 'actions', unit: 'matches' },
          { title: 'Standings', badge: 'Pts', statKey: 'points', unit: 'pts' },
        ],
      }
    default:
      return {
        kind: 'generic',
        label: 'Match',
        emoji: '🏆',
        scoringType: 'points',
        mode: 'periods',
        defaultBestOf: 2,
        defaultPointsPerSet: 0,
        defaultDecidingSetPoints: 0,
        winByTwo: false,
        hasServe: false,
        hasTimeouts: true,
        periodLabel: 'Round',
        defaultPeriodNames: ['Round 1', 'Round 2', 'Round 3'],
        actions: GENERIC_ACTIONS,
        statColumns: [
          { key: 'points1', label: '+1', title: '1-Point Plays' },
          { key: 'points2', label: '+2', title: '2-Point Plays' },
          { key: 'points3', label: '+3', title: '3-Point Plays' },
        ],
        spotlightTitles: [
          { title: 'Top Scorer', badge: 'Most Points', statKey: 'points', unit: 'pts' },
          { title: 'Impact Player', badge: 'Events', statKey: 'actions', unit: 'plays' },
          { title: 'Major Plays', badge: '+2/+3 Plays', statKey: 'points2', unit: 'plays' },
        ],
      }
  }
}

export function getTableTennisSubMatchRule(
  matchType: 'singles' | 'doubles',
  configuredPoints = 11
): { pointsPerGame: number; winByTwo: boolean } {
  const safePts = Math.max(1, Number(configuredPoints) || 11)
  if (matchType === 'singles') {
    return {
      pointsPerGame: Math.min(11, safePts),
      winByTwo: false, // 11 is the strict maximum score for singles (e.g. 11-10 wins)
    }
  }
  return {
    pointsPerGame: safePts,
    winByTwo: true,
  }
}

export function createSubMatch(params: {
  id?: string
  order: number
  label: string
  matchType: 'singles' | 'doubles'
  playersA?: string[]
  playersB?: string[]
  bestOfGames?: number
  pointsPerGame?: number
  servingSide?: 'a' | 'b'
  isFirst?: boolean
}): SubMatch {
  const bestOfGames = params.bestOfGames ?? 3
  const { pointsPerGame } = getTableTennisSubMatchRule(params.matchType, params.pointsPerGame ?? 11)
  const games: SetDetail[] = Array.from({ length: bestOfGames }, (_, idx) => ({
    set_number: idx + 1,
    team_a_points: 0,
    team_b_points: 0,
    winner_side: null,
    target_points: pointsPerGame,
    status: idx === 0 && params.isFirst ? 'live' : 'upcoming',
  }))

  return {
    id: params.id ?? crypto.randomUUID(),
    order: params.order,
    label: params.label,
    match_type: params.matchType,
    players_a: params.playersA ?? [],
    players_b: params.playersB ?? [],
    best_of_games: bestOfGames,
    points_per_game: pointsPerGame,
    current_game: 1,
    games,
    serving_side: params.servingSide ?? 'a',
    winner_side: null,
    status: params.isFirst ? 'live' : 'upcoming',
    events: [],
  }
}

export function createDefaultTableTennisSubMatches(
  bestOfGames = 3,
  pointsPerGame = 11,
  servingSide: 'a' | 'b' = 'a'
): SubMatch[] {
  return [
    createSubMatch({
      order: 1,
      label: 'Singles 1',
      matchType: 'singles',
      bestOfGames,
      pointsPerGame,
      servingSide,
      isFirst: true,
    }),
    createSubMatch({
      order: 2,
      label: 'Doubles',
      matchType: 'doubles',
      bestOfGames,
      pointsPerGame,
      servingSide,
      isFirst: false,
    }),
    createSubMatch({
      order: 3,
      label: 'Singles 2',
      matchType: 'singles',
      bestOfGames,
      pointsPerGame,
      servingSide,
      isFirst: false,
    }),
  ]
}

export function createTableTennisTieState(options?: {
  subMatches?: SubMatch[]
  bestOfGames?: number
  pointsPerGame?: number
  servingSide?: 'a' | 'b'
}): LiveMatchState {
  const bestOfGames = options?.bestOfGames ?? 3
  const pointsPerGame = options?.pointsPerGame ?? 11
  const servingSide = options?.servingSide ?? 'a'
  const subs =
    options?.subMatches && options.subMatches.length > 0
      ? options.subMatches
      : createDefaultTableTennisSubMatches(bestOfGames, pointsPerGame, servingSide)

  return {
    sport_kind: 'table_tennis',
    is_team_tie: true,
    sub_matches: subs,
    active_sub_match_id: subs[0]?.id ?? null,
    best_of: subs.length,
    points_per_set: pointsPerGame,
    deciding_set_points: pointsPerGame,
    period_label: 'Match',
    total_periods: subs.length,
    current_period: 1,
    serving_side: servingSide,
    timeouts_a: 0,
    timeouts_b: 0,
    phase_text: subs[0]?.label ?? 'Singles 1',
    events: [],
  }
}

export function getTableTennisServeSide(
  initialServe: 'a' | 'b',
  ptsA: number,
  ptsB: number,
  targetPoints: number
): 'a' | 'b' {
  const total = ptsA + ptsB
  const isDeuce = ptsA >= targetPoints - 1 && ptsB >= targetPoints - 1
  const flips = isDeuce ? total : Math.floor(total / 2)
  return flips % 2 === 0 ? initialServe : initialServe === 'a' ? 'b' : 'a'
}

export function createInitialLiveState(
  kind: SportKind,
  options?: {
    bestOf?: number
    pointsPerSet?: number
    decidingSetPoints?: number
    servingSide?: 'a' | 'b'
    periodsCount?: number
  }
): LiveMatchState {
  const cfg = getSportConfig(kind)
  if (cfg.mode === 'sets') {
    const bestOf = options?.bestOf ?? cfg.defaultBestOf
    const pts = options?.pointsPerSet ?? cfg.defaultPointsPerSet
    const decidingPts =
      bestOf === 1 ? pts : options?.decidingSetPoints ?? cfg.defaultDecidingSetPoints
    const sets: SetDetail[] = Array.from({ length: bestOf }, (_, i) => ({
      set_number: i + 1,
      team_a_points: 0,
      team_b_points: 0,
      winner_side: null,
      target_points: bestOf > 1 && i === bestOf - 1 ? decidingPts : pts,
      status: i === 0 ? 'live' : 'upcoming',
    }))
    return {
      sport_kind: kind,
      best_of: bestOf,
      points_per_set: pts,
      deciding_set_points: decidingPts,
      period_label: cfg.periodLabel,
      total_periods: bestOf,
      current_period: 1,
      sets,
      serving_side: cfg.hasServe ? options?.servingSide ?? 'a' : null,
      timeouts_a: 0,
      timeouts_b: 0,
      phase_text: `${cfg.periodLabel} 1`,
      events: [],
    }
  } else {
    const periodsCount = options?.periodsCount ?? cfg.defaultBestOf
    const period_scores: PeriodScore[] = Array.from({ length: periodsCount }, (_, i) => ({
      period: i + 1,
      label: cfg.defaultPeriodNames[i] ?? `${cfg.periodLabel} ${i + 1}`,
      team_a: 0,
      team_b: 0,
    }))
    return {
      sport_kind: kind,
      period_label: cfg.periodLabel,
      total_periods: periodsCount,
      current_period: 1,
      period_scores,
      timeouts_a: 0,
      timeouts_b: 0,
      phase_text: period_scores[0]?.label ?? `${cfg.periodLabel} 1`,
      events: [],
    }
  }
}

export function parseSetScorePair(raw: string): [number, number] | null {
  const parts = raw.trim().split(/[-:]/).map(s => Number(s.trim()))
  if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return [parts[0], parts[1]]
  }
  return null
}

/**
 * Ensures we always have a rich LiveMatchState to render, even for matches
 * entered via the simple MatchScorerModal without live_state.
 */
export function normalizeLiveState(match: SportMatch, kind: SportKind): LiveMatchState {
  const cfg = getSportConfig(kind)
  const d = match.score_data || {}
  if (d.live_state) {
    const ls = {
      ...d.live_state,
      events: d.live_state.events ?? [],
    }
    // Upgrade legacy single-match state that was initialized with 15 pts to 25 pts
    if (
      cfg.mode === 'sets' &&
      ls.best_of === 1 &&
      ls.sets &&
      ls.sets.length === 1 &&
      ls.sets[0].target_points === 15 &&
      match.status !== 'completed'
    ) {
      const target = 25
      const s0 = ls.sets[0]
      const w = isSetWon(s0.team_a_points, s0.team_b_points, target, cfg.winByTwo)
      ls.points_per_set = target
      ls.deciding_set_points = target
      ls.sets = [
        {
          ...s0,
          target_points: target,
          winner_side: w,
          status: w ? 'completed' : 'live',
        },
      ]
    }
    if (ls.is_team_tie && Array.isArray(ls.sub_matches) && match.status !== 'completed') {
      ls.sub_matches = ls.sub_matches.map(sm => {
        if (sm.match_type !== 'singles') return sm
        const rule = getTableTennisSubMatchRule('singles', sm.points_per_game || 11)
        const games = sm.games.map(g => {
          const t = Math.min(11, g.target_points || rule.pointsPerGame)
          if (g.status === 'completed' && g.winner_side) return { ...g, target_points: t }
          const w = isSetWon(g.team_a_points, g.team_b_points, t, rule.winByTwo)
          return {
            ...g,
            target_points: t,
            winner_side: w,
            status: (w ? 'completed' : g.status) as SetDetail['status'],
          }
        })
        return {
          ...sm,
          points_per_game: rule.pointsPerGame,
          games,
        }
      })
    }
    return ls
  }

  if (cfg.mode === 'sets') {
    const parsedSets = (d.set_scores ?? [])
      .map(parseSetScorePair)
      .filter((p): p is [number, number] => p !== null)

    const isExplicitPoints =
      d.scoring_type === 'points' &&
      parsedSets.length === 0 &&
      ((d.team_a_points !== undefined && d.team_a_points !== '') ||
        (d.team_b_points !== undefined && d.team_b_points !== ''))

    if (isExplicitPoints) {
      const pA = Number(d.team_a_points) || 0
      const pB = Number(d.team_b_points) || 0
      const winner: 'a' | 'b' | null =
        match.winner_team_id && match.winner_team_id === match.team_a_id
          ? 'a'
          : match.winner_team_id && match.winner_team_id === match.team_b_id
          ? 'b'
          : pA > pB
          ? 'a'
          : pB > pA
          ? 'b'
          : null
      return {
        sport_kind: kind,
        best_of: 1,
        points_per_set: cfg.defaultPointsPerSet,
        deciding_set_points: cfg.defaultPointsPerSet,
        period_label: 'Match',
        total_periods: 1,
        current_period: 1,
        sets: [
          {
            set_number: 1,
            team_a_points: pA,
            team_b_points: pB,
            winner_side: winner,
            target_points: cfg.defaultPointsPerSet,
            status: match.status === 'completed' ? 'completed' : 'live',
          },
        ],
        serving_side: cfg.hasServe ? 'a' : null,
        timeouts_a: 0,
        timeouts_b: 0,
        phase_text: match.status === 'completed' ? 'Full Time' : 'Single Match',
        events: [],
      }
    }

    const bestOf = Math.max(cfg.defaultBestOf, parsedSets.length || cfg.defaultBestOf)
    const sets: SetDetail[] = Array.from({ length: bestOf }, (_, idx) => {
      const pair = parsedSets[idx]
      const target =
        bestOf > 1 && idx === bestOf - 1 ? cfg.defaultDecidingSetPoints : cfg.defaultPointsPerSet
      if (pair) {
        const winner: 'a' | 'b' | null =
          pair[0] > pair[1] ? 'a' : pair[1] > pair[0] ? 'b' : null
        return {
          set_number: idx + 1,
          team_a_points: pair[0],
          team_b_points: pair[1],
          winner_side: winner,
          target_points: target,
          status: match.status === 'completed' || winner ? 'completed' : 'live',
        }
      }
      return {
        set_number: idx + 1,
        team_a_points: 0,
        team_b_points: 0,
        winner_side: null,
        target_points: target,
        status: idx === 0 && match.status === 'live' ? 'live' : 'upcoming',
      }
    })

    const currentSetIdx = Math.max(
      0,
      sets.findIndex(s => s.status === 'live')
    )

    return {
      sport_kind: kind,
      best_of: bestOf,
      points_per_set: cfg.defaultPointsPerSet,
      deciding_set_points: cfg.defaultDecidingSetPoints,
      period_label: cfg.periodLabel,
      total_periods: bestOf,
      current_period: currentSetIdx + 1,
      sets,
      serving_side: cfg.hasServe ? 'a' : null,
      timeouts_a: 0,
      timeouts_b: 0,
      phase_text:
        match.status === 'completed'
          ? 'Full Time'
          : `${cfg.periodLabel} ${currentSetIdx + 1}`,
      events: [],
    }
  }

  // Periods mode (football, hockey, kabaddi, basketball, generic)
  const scoreA =
    cfg.scoringType === 'football'
      ? Number(d.team_a_goals) || 0
      : Number(d.team_a_points) || 0
  const scoreB =
    cfg.scoringType === 'football'
      ? Number(d.team_b_goals) || 0
      : Number(d.team_b_points) || 0

  const periodCount = cfg.defaultBestOf
  const period_scores: PeriodScore[] = Array.from({ length: periodCount }, (_, idx) => ({
    period: idx + 1,
    label: cfg.defaultPeriodNames[idx] ?? `${cfg.periodLabel} ${idx + 1}`,
    team_a: idx === 0 ? scoreA : 0,
    team_b: idx === 0 ? scoreB : 0,
  }))

  return {
    sport_kind: kind,
    period_label: cfg.periodLabel,
    total_periods: periodCount,
    current_period: 1,
    period_scores,
    timeouts_a: 0,
    timeouts_b: 0,
    phase_text: match.status === 'completed' ? 'Full Time' : period_scores[0]?.label,
    events: [],
  }
}

export interface MatchSituation {
  setsWonA: number
  setsWonB: number
  totalScoreA: number
  totalScoreB: number
  currentSet: SetDetail | null
  isSetPointA: boolean
  isSetPointB: boolean
  isMatchPointA: boolean
  isMatchPointB: boolean
  situationText: string
  winProbA: number
  winProbB: number
}

export function isSetWon(
  aPts: number,
  bPts: number,
  target: number,
  winByTwo: boolean
): 'a' | 'b' | null {
  const lead = Math.abs(aPts - bPts)
  const minLead = winByTwo ? 2 : 1
  if (aPts >= target && lead >= minLead) return 'a'
  if (bPts >= target && lead >= minLead) return 'b'
  return null
}

export function calculateMatchSituation(
  state: LiveMatchState,
  match: SportMatch,
  config: SportConfig,
  teamA?: Team,
  teamB?: Team
): MatchSituation {
  const nameA = teamA?.name ?? 'Team A'
  const nameB = teamB?.name ?? 'Team B'

  if (state.is_team_tie && state.sub_matches && state.sub_matches.length > 0) {
    const subs = state.sub_matches
    const rubbersWonA = subs.filter(s => s.winner_side === 'a').length
    const rubbersWonB = subs.filter(s => s.winner_side === 'b').length
    const activeSub =
      subs.find(s => s.id === state.active_sub_match_id) ??
      subs.find(s => s.status === 'live') ??
      subs[subs.length - 1] ??
      subs[0]

    const activeGame =
      activeSub?.games.find(g => g.set_number === activeSub.current_game) ??
      activeSub?.games.find(g => g.status === 'live') ??
      activeSub?.games[activeSub.games.length - 1] ??
      null

    const totalScoreA = subs.reduce(
      (sum, s) => sum + s.games.reduce((gs, g) => gs + g.team_a_points, 0),
      0
    )
    const totalScoreB = subs.reduce(
      (sum, s) => sum + s.games.reduce((gs, g) => gs + g.team_b_points, 0),
      0
    )

    let isSetPointA = false
    let isSetPointB = false
    let isMatchPointA = false
    let isMatchPointB = false

    if (activeSub && activeGame && activeGame.status === 'live' && !activeGame.winner_side) {
      const subRule = getTableTennisSubMatchRule(
        activeSub.match_type,
        activeGame.target_points || activeSub.points_per_game || 11
      )
      const t = subRule.pointsPerGame
      const minLead = subRule.winByTwo ? 2 : 1
      const gamesWonA = activeSub.games.filter(g => g.winner_side === 'a').length
      const gamesWonB = activeSub.games.filter(g => g.winner_side === 'b').length
      const gamesNeeded = Math.ceil((activeSub.best_of_games || 3) / 2)
      if (activeGame.team_a_points + 1 >= t && activeGame.team_a_points + 1 - activeGame.team_b_points >= minLead) {
        isSetPointA = true
        if (gamesWonA + 1 >= gamesNeeded) isMatchPointA = true
      }
      if (activeGame.team_b_points + 1 >= t && activeGame.team_b_points + 1 - activeGame.team_a_points >= minLead) {
        isSetPointB = true
        if (gamesWonB + 1 >= gamesNeeded) isMatchPointB = true
      }
    }

    let situationText = `${config.label} Team Battle (${subs.length} matches)`
    if (match.status === 'completed') {
      situationText =
        match.score_data?.result_summary ||
        (match.winner_team_id === teamA?.id
          ? `${nameA} won ${rubbersWonA}-${rubbersWonB}`
          : match.winner_team_id === teamB?.id
          ? `${nameB} won ${rubbersWonB}-${rubbersWonA}`
          : `Tie ${rubbersWonA}-${rubbersWonB}`)
    } else if (isMatchPointA && activeSub) {
      situationText = `🏆 ${activeSub.label.toUpperCase()} MATCH POINT — ${nameA}`
    } else if (isMatchPointB && activeSub) {
      situationText = `🏆 ${activeSub.label.toUpperCase()} MATCH POINT — ${nameB}`
    } else if (isSetPointA && activeSub) {
      situationText = `🔥 ${activeSub.label} Game Point — ${nameA}`
    } else if (isSetPointB && activeSub) {
      situationText = `🔥 ${activeSub.label} Game Point — ${nameB}`
    } else if (activeSub && activeGame) {
      situationText = `${activeSub.label} · Game ${activeGame.set_number}: ${activeGame.team_a_points}-${activeGame.team_b_points}`
    }

    let winProbA = 50
    if (match.winner_team_id) {
      winProbA = match.winner_team_id === teamA?.id ? 100 : 0
    } else {
      const rubberDiff = rubbersWonA - rubbersWonB
      const gameDiff = activeSub
        ? activeSub.games.filter(g => g.winner_side === 'a').length -
          activeSub.games.filter(g => g.winner_side === 'b').length
        : 0
      const ptDiff = activeGame ? activeGame.team_a_points - activeGame.team_b_points : 0
      winProbA = Math.max(
        4,
        Math.min(96, Math.round(50 + rubberDiff * (40 / Math.max(1, Math.ceil(subs.length / 2))) + gameDiff * 8 + ptDiff * 1.5))
      )
    }

    return {
      setsWonA: rubbersWonA,
      setsWonB: rubbersWonB,
      totalScoreA,
      totalScoreB,
      currentSet: activeGame,
      isSetPointA,
      isSetPointB,
      isMatchPointA,
      isMatchPointB,
      situationText,
      winProbA,
      winProbB: 100 - winProbA,
    }
  }

  if (config.mode === 'sets') {
    const sets = state.sets ?? []
    const setsToWin = Math.ceil((state.best_of ?? config.defaultBestOf) / 2)
    const setsWonA = sets.filter(s => s.winner_side === 'a').length
    const setsWonB = sets.filter(s => s.winner_side === 'b').length
    const totalScoreA = sets.reduce((sum, s) => sum + s.team_a_points, 0)
    const totalScoreB = sets.reduce((sum, s) => sum + s.team_b_points, 0)
    const currentSet =
      sets.find(s => s.set_number === state.current_period) ??
      sets.find(s => s.status === 'live') ??
      sets[sets.length - 1] ??
      null

    let isSetPointA = false
    let isSetPointB = false
    let isMatchPointA = false
    let isMatchPointB = false

    if (currentSet && currentSet.status === 'live' && !currentSet.winner_side) {
      const t = currentSet.target_points || config.defaultPointsPerSet
      const winMargin = config.winByTwo ? 2 : 1
      if (currentSet.team_a_points + 1 >= t && currentSet.team_a_points + 1 - currentSet.team_b_points >= winMargin) {
        isSetPointA = true
        if (setsWonA + 1 >= setsToWin) isMatchPointA = true
      }
      if (currentSet.team_b_points + 1 >= t && currentSet.team_b_points + 1 - currentSet.team_a_points >= winMargin) {
        isSetPointB = true
        if (setsWonB + 1 >= setsToWin) isMatchPointB = true
      }
    }

    const isSingleMatch = (state.best_of ?? config.defaultBestOf) === 1
    let situationText = isSingleMatch
      ? `${config.label} · Single Match (${currentSet?.target_points ?? state.points_per_set ?? config.defaultPointsPerSet} pts)`
      : `${config.label} · Best of ${state.best_of ?? config.defaultBestOf} ${config.periodLabel}s`
    if (match.status === 'completed') {
      situationText =
        match.score_data?.result_summary ||
        (isSingleMatch
          ? match.winner_team_id === teamA?.id
            ? `${nameA} won ${totalScoreA}-${totalScoreB}`
            : match.winner_team_id === teamB?.id
            ? `${nameB} won ${totalScoreB}-${totalScoreA}`
            : 'Match Completed'
          : match.winner_team_id === teamA?.id
          ? `${nameA} won ${setsWonA}-${setsWonB}`
          : match.winner_team_id === teamB?.id
          ? `${nameB} won ${setsWonB}-${setsWonA}`
          : 'Match Completed')
    } else if (isMatchPointA) {
      situationText = `🏆 MATCH POINT — ${nameA}`
    } else if (isMatchPointB) {
      situationText = `🏆 MATCH POINT — ${nameB}`
    } else if (isSetPointA) {
      situationText = isSingleMatch
        ? `🏆 MATCH POINT — ${nameA}`
        : `🔥 ${config.periodLabel.toUpperCase()} POINT — ${nameA}`
    } else if (isSetPointB) {
      situationText = isSingleMatch
        ? `🏆 MATCH POINT — ${nameB}`
        : `🔥 ${config.periodLabel.toUpperCase()} POINT — ${nameB}`
    } else if (currentSet && currentSet.status === 'live') {
      const diff = currentSet.team_a_points - currentSet.team_b_points
      const leadLabel = isSingleMatch ? 'match' : `${config.periodLabel} ${currentSet.set_number}`
      if (diff > 0) situationText = `${nameA} lead ${leadLabel} by ${diff}`
      else if (diff < 0) situationText = `${nameB} lead ${leadLabel} by ${Math.abs(diff)}`
      else situationText = `${isSingleMatch ? 'Match' : `${config.periodLabel} ${currentSet.set_number}`} tied at ${currentSet.team_a_points}-${currentSet.team_b_points}`
    }

    // Win probability
    let winProbA = 50
    if (match.winner_team_id) {
      winProbA = match.winner_team_id === teamA?.id ? 100 : 0
    } else {
      const setDiff = setsWonA - setsWonB
      const curDiff = currentSet ? currentSet.team_a_points - currentSet.team_b_points : 0
      const target = currentSet?.target_points || config.defaultPointsPerSet || 25
      winProbA = 50 + setDiff * (38 / Math.max(1, setsToWin)) + (curDiff / Math.max(5, target)) * 32
      winProbA = Math.max(4, Math.min(96, Math.round(winProbA)))
    }

    return {
      setsWonA,
      setsWonB,
      totalScoreA,
      totalScoreB,
      currentSet,
      isSetPointA,
      isSetPointB,
      isMatchPointA,
      isMatchPointB,
      situationText,
      winProbA,
      winProbB: 100 - winProbA,
    }
  }

  if (config.resultOnly || match.score_data?.scoring_type === 'custom') {
    const wonA = Boolean(match.winner_team_id && teamA && match.winner_team_id === teamA.id)
    const wonB = Boolean(match.winner_team_id && teamB && match.winner_team_id === teamB.id)
    const situationText =
      match.score_data?.result_summary ||
      (wonA
        ? `🏆 ${nameA} won`
        : wonB
        ? `🏆 ${nameB} won`
        : match.status === 'completed'
        ? 'Match drawn'
        : match.status === 'live'
        ? 'Match in progress'
        : 'Match scheduled')
    const winProbA = wonA ? 100 : wonB ? 0 : 50
    return {
      setsWonA: wonA ? 1 : 0,
      setsWonB: wonB ? 1 : 0,
      totalScoreA: wonA ? 1 : 0,
      totalScoreB: wonB ? 1 : 0,
      currentSet: null,
      isSetPointA: false,
      isSetPointB: false,
      isMatchPointA: false,
      isMatchPointB: false,
      situationText,
      winProbA,
      winProbB: 100 - winProbA,
    }
  }

  // Periods mode
  const periods = state.period_scores ?? []
  const totalScoreA = periods.reduce((s, p) => s + p.team_a, 0)
  const totalScoreB = periods.reduce((s, p) => s + p.team_b, 0)

  let situationText = state.phase_text || config.label
  if (match.status === 'completed') {
    situationText =
      match.score_data?.result_summary ||
      (match.winner_team_id === teamA?.id
        ? `${nameA} won ${totalScoreA}-${totalScoreB}`
        : match.winner_team_id === teamB?.id
        ? `${nameB} won ${totalScoreB}-${totalScoreA}`
        : `Drawn ${totalScoreA}-${totalScoreB}`)
  } else {
    const diff = totalScoreA - totalScoreB
    if (diff > 0) situationText = `${nameA} lead by ${diff} ${config.scoringType === 'football' ? 'goal' : 'pt'}${diff === 1 ? '' : 's'}`
    else if (diff < 0) situationText = `${nameB} lead by ${Math.abs(diff)} ${config.scoringType === 'football' ? 'goal' : 'pt'}${Math.abs(diff) === 1 ? '' : 's'}`
    else situationText = `Scores level at ${totalScoreA}-${totalScoreB}`
  }

  let winProbA = 50
  if (match.winner_team_id) {
    winProbA = match.winner_team_id === teamA?.id ? 100 : 0
  } else {
    const diff = totalScoreA - totalScoreB
    const scale = config.scoringType === 'football' ? 16 : config.kind === 'basketball' ? 2.5 : 4
    winProbA = Math.max(5, Math.min(95, Math.round(50 + diff * scale)))
  }

  return {
    setsWonA: totalScoreA,
    setsWonB: totalScoreB,
    totalScoreA,
    totalScoreB,
    currentSet: null,
    isSetPointA: false,
    isSetPointB: false,
    isMatchPointA: false,
    isMatchPointB: false,
    situationText,
    winProbA,
    winProbB: 100 - winProbA,
  }
}

export interface PlayerScoreStat {
  name: string
  teamSide: 'a' | 'b'
  teamId: string | null
  teamName: string
  teamColour: string | null
  points: number
  actions: number
  stats: Record<string, number>
}

export function calculatePlayerStatsFromEvents(
  events: MatchEvent[],
  config: SportConfig,
  teamA?: Team,
  teamB?: Team
): {
  teamAPlayers: PlayerScoreStat[]
  teamBPlayers: PlayerScoreStat[]
  allPlayers: PlayerScoreStat[]
} {
  const map = new Map<string, PlayerScoreStat>()
  const actionMap = new Map(config.actions.map(a => [a.type, a]))

  const getOrCreate = (name: string, side: 'a' | 'b') => {
    const clean = name.trim()
    const key = `${side}:${clean.toLowerCase()}`
    const existing = map.get(key)
    if (existing) return existing
    const team = side === 'a' ? teamA : teamB
    const row: PlayerScoreStat = {
      name: clean,
      teamSide: side,
      teamId: team?.id ?? null,
      teamName: team?.name ?? (side === 'a' ? 'Team A' : 'Team B'),
      teamColour: team?.colour ?? null,
      points: 0,
      actions: 0,
      stats: {},
    }
    map.set(key, row)
    return row
  }

  for (const ev of events) {
    const def = actionMap.get(ev.action_type)
    if (ev.player_name && ev.player_name.trim()) {
      const p = getOrCreate(ev.player_name, ev.team_side)
      p.points += ev.points_delta || 0
      p.actions += 1
      if (def?.statKey) {
        p.stats[def.statKey] = (p.stats[def.statKey] ?? 0) + (def.pointsDelta > 1 && def.statKey !== 'raids' ? 1 : def.statKey === 'raids' ? ev.points_delta : 1)
      }
    }
    if (ev.assist_name && ev.assist_name.trim()) {
      const ap = getOrCreate(ev.assist_name, ev.team_side)
      ap.actions += 1
      ap.stats.assists = (ap.stats.assists ?? 0) + 1
    }
  }

  const all = Array.from(map.values()).sort((x, y) => y.points - x.points || y.actions - x.actions)
  return {
    teamAPlayers: all.filter(p => p.teamSide === 'a'),
    teamBPlayers: all.filter(p => p.teamSide === 'b'),
    allPlayers: all,
  }
}

export function calculateActionBreakdown(events: MatchEvent[], config: SportConfig) {
  return config.actions.map(act => {
    const aCount = events.filter(e => e.team_side === 'a' && e.action_type === act.type).length
    const bCount = events.filter(e => e.team_side === 'b' && e.action_type === act.type).length
    const aPts = events
      .filter(e => e.team_side === 'a' && e.action_type === act.type)
      .reduce((s, e) => s + (e.points_delta || 0), 0)
    const bPts = events
      .filter(e => e.team_side === 'b' && e.action_type === act.type)
      .reduce((s, e) => s + (e.points_delta || 0), 0)
    return {
      action: act,
      aCount,
      bCount,
      aPts,
      bPts,
    }
  })
}

export function getCustomSubMatchPoints(
  sub: Pick<CustomSubMatchResult, 'match_number' | 'points'>
): number {
  if (typeof sub.points === 'number' && Number.isFinite(sub.points) && sub.points > 0) {
    return sub.points
  }
  return sub.match_number === 1 ? 2 : 1
}

export function summarizeCustomSubMatches(subs: CustomSubMatchResult[]): {
  decidedCount: number
  winsA: number
  winsB: number
  draws: number
  ptsA: number
  ptsB: number
} {
  let decidedCount = 0
  let winsA = 0
  let winsB = 0
  let draws = 0
  let ptsA = 0
  let ptsB = 0
  for (const s of subs) {
    if (s.winner_side == null) continue
    decidedCount += 1
    const p = getCustomSubMatchPoints(s)
    if (s.winner_side === 'a') {
      winsA += 1
      ptsA += p
    } else if (s.winner_side === 'b') {
      winsB += 1
      ptsB += p
    } else if (s.winner_side === 'draw') {
      draws += 1
      ptsA += p / 2
      ptsB += p / 2
    }
  }
  return { decidedCount, winsA, winsB, draws, ptsA, ptsB }
}

export interface SportStandingRow {
  team: Team
  played: number
  won: number
  lost: number
  tied: number
  forVal: number
  againstVal: number
  diff: number
  points: number
  subFor: number
  subAgainst: number
  pointBreakdown?: number[]
  matchHistory?: Array<{
    matchNumber: number
    roundName: string
    opponentName: string
    pointsEarned: number
    oppPointsEarned: number
    outcome: 'WIN' | 'LOSE' | 'DRAW'
  }>
}

export function calculateSportTournamentStandings(
  matches: SportMatch[],
  teams: Team[],
  config: SportConfig
): SportStandingRow[] {
  const map = new Map<string, SportStandingRow>()

  const getRow = (teamId: string): SportStandingRow | null => {
    const existing = map.get(teamId)
    if (existing) return existing
    const team = teams.find(t => t.id === teamId)
    if (!team) return null
    const row: SportStandingRow = {
      team,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      forVal: 0,
      againstVal: 0,
      diff: 0,
      points: 0,
      subFor: 0,
      subAgainst: 0,
      pointBreakdown: [],
      matchHistory: [],
    }
    map.set(teamId, row)
    return row
  }

  for (const m of matches) {
    if (m.status === 'cancelled' || !m.team_a_id || !m.team_b_id) continue
    const isCustomResult = Boolean(config.resultOnly) || m.score_data?.scoring_type === 'custom'
    const subResults = m.score_data?.custom_sub_results ?? []
    const decidedSubs = subResults.filter(r => r.winner_side != null)

    if (isCustomResult) {
      if (m.status !== 'completed' && decidedSubs.length === 0) continue
    } else if (m.status !== 'completed') {
      continue
    }

    const rowA = getRow(m.team_a_id)
    const rowB = getRow(m.team_b_id)
    if (!rowA || !rowB) continue

    if (isCustomResult) {
      rowA.played += 1
      rowB.played += 1

      if (decidedSubs.length > 0) {
        const { winsA: wA, winsB: wB, draws, ptsA, ptsB } = summarizeCustomSubMatches(decidedSubs)
        rowA.won += wA
        rowA.lost += wB
        rowA.tied += draws
        rowA.points += ptsA
        rowA.forVal += wA
        rowA.againstVal += wB

        rowB.won += wB
        rowB.lost += wA
        rowB.tied += draws
        rowB.points += ptsB
        rowB.forVal += wB
        rowB.againstVal += wA

        rowA.pointBreakdown!.push(ptsA)
        rowB.pointBreakdown!.push(ptsB)
        rowA.matchHistory!.push({
          matchNumber: m.match_number,
          roundName: m.round_name,
          opponentName: rowB.team.name,
          pointsEarned: ptsA,
          oppPointsEarned: ptsB,
          outcome: ptsA > ptsB ? 'WIN' : ptsB > ptsA ? 'LOSE' : 'DRAW',
        })
        rowB.matchHistory!.push({
          matchNumber: m.match_number,
          roundName: m.round_name,
          opponentName: rowA.team.name,
          pointsEarned: ptsB,
          oppPointsEarned: ptsA,
          outcome: ptsB > ptsA ? 'WIN' : ptsA > ptsB ? 'LOSE' : 'DRAW',
        })
      } else {
        const wonA = m.winner_team_id === rowA.team.id
        const wonB = m.winner_team_id === rowB.team.id
        const isDraw = !wonA && !wonB
        const ptsA = wonA ? 2 : isDraw ? 1 : 0
        const ptsB = wonB ? 2 : isDraw ? 1 : 0
        if (wonA) {
          rowA.won += 1
          rowA.points += 2
          rowB.lost += 1
        } else if (wonB) {
          rowB.won += 1
          rowB.points += 2
          rowA.lost += 1
        } else {
          rowA.tied += 1
          rowB.tied += 1
          rowA.points += 1
          rowB.points += 1
        }
        rowA.pointBreakdown!.push(ptsA)
        rowB.pointBreakdown!.push(ptsB)
        rowA.matchHistory!.push({
          matchNumber: m.match_number,
          roundName: m.round_name,
          opponentName: rowB.team.name,
          pointsEarned: ptsA,
          oppPointsEarned: ptsB,
          outcome: wonA ? 'WIN' : wonB ? 'LOSE' : 'DRAW',
        })
        rowB.matchHistory!.push({
          matchNumber: m.match_number,
          roundName: m.round_name,
          opponentName: rowA.team.name,
          pointsEarned: ptsB,
          oppPointsEarned: ptsA,
          outcome: wonB ? 'WIN' : wonA ? 'LOSE' : 'DRAW',
        })
      }
      continue
    }

    const state = normalizeLiveState(m, config.kind)
    const sit = calculateMatchSituation(state, m, config, rowA.team, rowB.team)

    rowA.played += 1
    rowB.played += 1

    if (config.mode === 'sets') {
      rowA.forVal += sit.setsWonA
      rowA.againstVal += sit.setsWonB
      rowB.forVal += sit.setsWonB
      rowB.againstVal += sit.setsWonA
      rowA.subFor += sit.totalScoreA
      rowA.subAgainst += sit.totalScoreB
      rowB.subFor += sit.totalScoreB
      rowB.subAgainst += sit.totalScoreA
    } else {
      rowA.forVal += sit.totalScoreA
      rowA.againstVal += sit.totalScoreB
      rowB.forVal += sit.totalScoreB
      rowB.againstVal += sit.totalScoreA
    }

    if (m.winner_team_id === rowA.team.id) {
      rowA.won += 1
      rowA.points += 2
      rowB.lost += 1
    } else if (m.winner_team_id === rowB.team.id) {
      rowB.won += 1
      rowB.points += 2
      rowA.lost += 1
    } else {
      rowA.tied += 1
      rowB.tied += 1
      rowA.points += 1
      rowB.points += 1
    }
  }

  const rows = Array.from(map.values())
  for (const r of rows) {
    r.diff = r.forVal - r.againstVal
  }
  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.won - a.won ||
      b.diff - a.diff ||
      b.subFor - b.subAgainst - (a.subFor - a.subAgainst) ||
      b.forVal - a.forVal
  )
}

export function calculateTournamentPlayerLeaders(
  matches: SportMatch[],
  teams: Team[],
  config: SportConfig
): PlayerScoreStat[] {
  const agg = new Map<string, PlayerScoreStat>()

  for (const m of matches) {
    const events = m.score_data?.live_state?.events ?? []
    if (!events.length) continue
    const teamA = teams.find(t => t.id === m.team_a_id)
    const teamB = teams.find(t => t.id === m.team_b_id)
    const perMatch = calculatePlayerStatsFromEvents(events, config, teamA, teamB)

    for (const p of perMatch.allPlayers) {
      const key = `${p.teamId ?? p.teamName}:${p.name.toLowerCase()}`
      const existing = agg.get(key)
      if (!existing) {
        agg.set(key, { ...p, stats: { ...p.stats } })
      } else {
        existing.points += p.points
        existing.actions += p.actions
        for (const [k, v] of Object.entries(p.stats)) {
          existing.stats[k] = (existing.stats[k] ?? 0) + v
        }
      }
    }
  }

  return Array.from(agg.values()).sort((a, b) => b.points - a.points || b.actions - a.actions)
}

const LIVE_CHANNEL_NAME = 'srksh_live_matches'

export function notifyLiveMatchUpdate(matchId: string, sportId: string) {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(LIVE_CHANNEL_NAME)
      ch.postMessage({ matchId, sportId, ts: Date.now() })
      ch.close()
    }
  } catch {
    // ignore if unsupported
  }
}

export function subscribeLiveMatchUpdates(
  handler: (payload: { matchId: string; sportId: string }) => void
): () => void {
  try {
    if (typeof BroadcastChannel === 'undefined') return () => {}
    const ch = new BroadcastChannel(LIVE_CHANNEL_NAME)
    ch.onmessage = (ev: MessageEvent<{ matchId: string; sportId: string }>) => {
      if (ev.data) handler(ev.data)
    }
    return () => ch.close()
  } catch {
    return () => {}
  }
}
