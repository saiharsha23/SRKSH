import type { Team, SportMatch, ScoringType, MatchScoreData } from '../types'
import { getCustomSubMatchPoints, summarizeCustomSubMatches } from './sportScorecard'

/**
 * Detects the best scoring engine for a given sport name or category.
 */
export function detectScoringType(sportName: string, category?: string | null): ScoringType {
  const combined = `${sportName} ${category ?? ''}`.toLowerCase()
  if (combined.includes('cricket')) return 'cricket'
  if (
    combined.includes('football') ||
    combined.includes('soccer') ||
    combined.includes('futsal') ||
    combined.includes('hockey')
  ) {
    return 'football'
  }
  if (
    combined.includes('volleyball') ||
    combined.includes('volley ball') ||
    combined.includes('volley') ||
    combined.includes('badminton') ||
    combined.includes('table tennis') ||
    combined.includes('tennis') ||
    combined.includes('throwball') ||
    combined.includes('throw ball')
  ) {
    return 'sets'
  }
  if (combined.includes('carrom')) return 'custom'
  if (
    combined.includes('kabaddi') ||
    combined.includes('basketball') ||
    combined.includes('tug of war') ||
    combined.includes('kho kho') ||
    combined.includes('dodgeball') ||
    combined.includes('chess')
  ) {
    return 'points'
  }
  return 'points'
}

type FixtureDraft = Omit<SportMatch, 'id' | 'created_at' | 'updated_at'>

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

function sameUnorderedPair(
  aId: string | null | undefined,
  bId: string | null | undefined,
  pair?: [string, string] | null
): boolean {
  if (!aId || !bId || !pair) return false
  return (aId === pair[0] && bId === pair[1]) || (aId === pair[1] && bId === pair[0])
}

/**
 * Generates balanced, randomized, dispute-free Round-Robin (League) matches.
 *
 * Improvements over raw Berger order:
 * 1. Shuffles team seeding randomly each time so Match #1 and round pairings vary every generation.
 * 2. Mixes match order so no single team always plays first in every round.
 * 3. Balances Team A / Team B sides fairly for every team.
 * 4. Optimizes round and in-round match order so teams get fair rest breaks and
 *    avoids back-to-back matches (0 back-to-backs for 5+ teams; evenly distributed when unavoidable for 3-4 teams).
 */
export function generateRoundRobinFixtures(
  teams: Team[],
  sportId: string,
  defaultVenue?: string | null,
  scoringType: ScoringType = 'points',
  options?: { avoidFirstPair?: [string, string] | null }
): FixtureDraft[] {
  if (teams.length < 2) return []

  const buildOnce = (shuffledTeams: Team[]): FixtureDraft[] => {
    const list: (Team | null)[] = [...shuffledTeams]
    if (list.length % 2 !== 0) {
      list.push(null)
    }

    const n = list.length
    const totalRounds = n - 1
    const matchesPerRound = n / 2

    // 1. Build base Berger rounds (each round has disjoint pairings)
    const rawRounds: Array<Array<[Team, Team]>> = []
    for (let r = 0; r < totalRounds; r++) {
      const roundPairs: Array<[Team, Team]> = []
      for (let m = 0; m < matchesPerRound; m++) {
        const tA = list[m]
        const tB = list[n - 1 - m]
        if (!tA || !tB) continue
        if (m === 0 && r % 2 === 1) {
          roundPairs.push([tB, tA])
        } else {
          roundPairs.push([tA, tB])
        }
      }
      rawRounds.push(roundPairs)

      const fixed = list[0]
      const rotated = [fixed, list[n - 1], ...list.slice(1, n - 1)]
      for (let i = 0; i < n; i++) {
        list[i] = rotated[i]
      }
    }

    function getOrderCandidates(pairs: Array<[Team, Team]>): Array<Array<[Team, Team]>> {
      if (pairs.length <= 1) return [pairs]
      if (pairs.length <= 4) {
        const results: Array<Array<[Team, Team]>> = []
        const used = new Array<boolean>(pairs.length).fill(false)
        const cur: Array<[Team, Team]> = []
        const bt = () => {
          if (cur.length === pairs.length) {
            results.push([...cur])
            return
          }
          for (let i = 0; i < pairs.length; i++) {
            if (used[i]) continue
            used[i] = true
            cur.push(pairs[i])
            bt()
            cur.pop()
            used[i] = false
          }
        }
        bt()
        return shuffleArray(results)
      }
      const cands: Array<Array<[Team, Team]>> = []
      for (let shift = 0; shift < pairs.length; shift++) {
        const rot = [...pairs.slice(shift), ...pairs.slice(0, shift)]
        cands.push(rot)
        cands.push([...rot].reverse())
      }
      return shuffleArray(cands)
    }

    // Score a partial or full sequence of rounds for fairness & dispute-free breaks
    function scoreSchedule(orderedRounds: Array<Array<[Team, Team]>>): number {
      const lastIdx = new Map<string, number>()
      const b2bCount = new Map<string, number>()
      const gapsByTeam = new Map<string, number[]>()
      const firstSlotCount = new Map<string, number>()
      const slotCount = new Map<string, number>()

      let matchIdx = 0
      for (let r = 0; r < orderedRounds.length; r++) {
        const rMatches = orderedRounds[r]
        for (let m = 0; m < rMatches.length; m++) {
          const [a, b] = rMatches[m]
          if (m === 0) {
            firstSlotCount.set(a.id, (firstSlotCount.get(a.id) ?? 0) + 1)
            firstSlotCount.set(b.id, (firstSlotCount.get(b.id) ?? 0) + 1)
          }
          const keyA = `${a.id}:${m}`
          const keyB = `${b.id}:${m}`
          slotCount.set(keyA, (slotCount.get(keyA) ?? 0) + 1)
          slotCount.set(keyB, (slotCount.get(keyB) ?? 0) + 1)
          for (const t of [a, b]) {
            const prev = lastIdx.get(t.id)
            if (prev !== undefined) {
              const gap = matchIdx - prev - 1 // 0 means back-to-back!
              if (gap === 0) {
                b2bCount.set(t.id, (b2bCount.get(t.id) ?? 0) + 1)
              }
              const arr = gapsByTeam.get(t.id) ?? []
              arr.push(gap)
              gapsByTeam.set(t.id, arr)
            }
            lastIdx.set(t.id, matchIdx)
          }
          matchIdx++
        }
      }

      let totalB2B = 0
      let maxB2B = 0
      for (const c of b2bCount.values()) {
        totalB2B += c
        if (c > maxB2B) maxB2B = c
      }

      let minGap = Infinity
      let maxGap = 0
      let gapSpreadSum = 0
      for (const gaps of gapsByTeam.values()) {
        const tMin = Math.min(...gaps)
        const tMax = Math.max(...gaps)
        if (tMin < minGap) minGap = tMin
        if (tMax > maxGap) maxGap = tMax
        gapSpreadSum += tMax - tMin
      }
      if (minGap === Infinity) minGap = 0

      let maxFirstSlot = 0
      for (const c of firstSlotCount.values()) {
        if (c > maxFirstSlot) maxFirstSlot = c
      }

      let maxSlotRepeat = 0
      let slotVar = 0
      for (const c of slotCount.values()) {
        if (c > maxSlotRepeat) maxSlotRepeat = c
        slotVar += c * c
      }

      return (
        maxB2B * 50000 +
        totalB2B * 10000 +
        (maxGap - minGap) * 1500 +
        gapSpreadSum * 300 +
        maxFirstSlot * 900 +
        maxSlotRepeat * 300 +
        slotVar * 50
      )
    }

    // 2. Beam search over round order & in-round match order (ties broken randomly)
    const roundCandidates = rawRounds.map(getOrderCandidates)
    interface BeamNode {
      used: boolean[]
      rounds: Array<Array<[Team, Team]>>
      score: number
      jitter: number
    }

    let beam: BeamNode[] = []
    for (let r = 0; r < rawRounds.length; r++) {
      for (const ord of roundCandidates[r]) {
        const used = new Array<boolean>(rawRounds.length).fill(false)
        used[r] = true
        const nodeRounds = [ord]
        beam.push({
          used,
          rounds: nodeRounds,
          score: scoreSchedule(nodeRounds),
          jitter: Math.random(),
        })
      }
    }
    beam.sort((a, b) => a.score - b.score || a.jitter - b.jitter)
    beam = beam.slice(0, 120)

    for (let step = 1; step < rawRounds.length; step++) {
      const nextBeam: BeamNode[] = []
      for (const node of beam) {
        for (let r = 0; r < rawRounds.length; r++) {
          if (node.used[r]) continue
          for (const ord of roundCandidates[r]) {
            const nextUsed = [...node.used]
            nextUsed[r] = true
            const nextRounds = [...node.rounds, ord]
            nextBeam.push({
              used: nextUsed,
              rounds: nextRounds,
              score: scoreSchedule(nextRounds),
              jitter: Math.random(),
            })
          }
        }
      }
      nextBeam.sort((a, b) => a.score - b.score || a.jitter - b.jitter)
      beam = nextBeam.slice(0, 120)
    }

    const bestRounds = beam[0]?.rounds ?? rawRounds

    // 3. Balance Team A vs Team B sides fairly across the finalized match sequence
    const sideACount = new Map<string, number>()
    const sideBCount = new Map<string, number>()
    const fixtures: FixtureDraft[] = []
    let matchCounter = 1

    bestRounds.forEach((roundMatches, rIdx) => {
      roundMatches.forEach(([t1, t2]) => {
        const a1 = sideACount.get(t1.id) ?? 0
        const b1 = sideBCount.get(t1.id) ?? 0
        const a2 = sideACount.get(t2.id) ?? 0
        const b2 = sideBCount.get(t2.id) ?? 0

        const keepScore = Math.abs(a1 + 1 - b1) + Math.abs(a2 - (b2 + 1))
        const swapScore = Math.abs(a1 - (b1 + 1)) + Math.abs(a2 + 1 - b2)
        const [teamA, teamB] =
          swapScore < keepScore || (swapScore === keepScore && Math.random() < 0.5)
            ? [t2, t1]
            : [t1, t2]

        sideACount.set(teamA.id, (sideACount.get(teamA.id) ?? 0) + 1)
        sideBCount.set(teamB.id, (sideBCount.get(teamB.id) ?? 0) + 1)

        fixtures.push({
          sport_id: sportId,
          team_a_id: teamA.id,
          team_b_id: teamB.id,
          round_name: `Round ${rIdx + 1}`,
          match_number: matchCounter++,
          scheduled_date: null,
          scheduled_time: null,
          venue: defaultVenue || null,
          status: 'scheduled',
          winner_team_id: null,
          score_data: { scoring_type: scoringType },
        })
      })
    })

    return fixtures
  }

  let bestFixtures = buildOnce(shuffleArray(teams))
  if (options?.avoidFirstPair && teams.length >= 3) {
    for (let attempt = 0; attempt < 8; attempt++) {
      if (!sameUnorderedPair(bestFixtures[0]?.team_a_id, bestFixtures[0]?.team_b_id, options.avoidFirstPair)) {
        break
      }
      bestFixtures = buildOnce(shuffleArray(teams))
    }
  }
  return bestFixtures
}

/**
 * Generates randomized Knockout (Bracket / Single Elimination) fixtures.
 */
export function generateKnockoutFixtures(
  teams: Team[],
  sportId: string,
  includeThirdPlace: boolean = true,
  defaultVenue?: string | null,
  scoringType: ScoringType = 'points',
  options?: { avoidFirstPair?: [string, string] | null }
): FixtureDraft[] {
  if (teams.length < 2) return []

  const buildKnockout = (seededTeams: Team[]): FixtureDraft[] => {
    const fixtures: FixtureDraft[] = []
    let matchCounter = 1

    if (seededTeams.length === 2) {
      fixtures.push({
        sport_id: sportId,
        team_a_id: seededTeams[0].id,
        team_b_id: seededTeams[1].id,
        round_name: 'Final',
        match_number: matchCounter++,
        scheduled_date: null,
        scheduled_time: null,
        venue: defaultVenue || null,
        status: 'scheduled',
        winner_team_id: null,
        score_data: { scoring_type: scoringType },
      })
      return fixtures
    }

    if (seededTeams.length <= 4) {
      const [t1, t2, t3, t4] = seededTeams
      fixtures.push({
        sport_id: sportId,
        team_a_id: t1.id,
        team_b_id: t4 ? t4.id : t2.id,
        round_name: 'Semi-Final 1',
        match_number: matchCounter++,
        scheduled_date: null,
        scheduled_time: null,
        venue: defaultVenue || null,
        status: 'scheduled',
        winner_team_id: null,
        score_data: { scoring_type: scoringType },
      })

      fixtures.push({
        sport_id: sportId,
        team_a_id: t4 ? t2.id : t3.id,
        team_b_id: t4 ? t3.id : null,
        round_name: 'Semi-Final 2',
        match_number: matchCounter++,
        scheduled_date: null,
        scheduled_time: null,
        venue: defaultVenue || null,
        status: 'scheduled',
        winner_team_id: null,
        score_data: { scoring_type: scoringType },
      })

      if (includeThirdPlace) {
        fixtures.push({
          sport_id: sportId,
          team_a_id: null,
          team_b_id: null,
          round_name: '3rd Place Playoff',
          match_number: matchCounter++,
          scheduled_date: null,
          scheduled_time: null,
          venue: defaultVenue || null,
          status: 'scheduled',
          winner_team_id: null,
          score_data: { scoring_type: scoringType, notes: 'Loser SF1 vs Loser SF2' },
        })
      }

      fixtures.push({
        sport_id: sportId,
        team_a_id: null,
        team_b_id: null,
        round_name: 'Final',
        match_number: matchCounter++,
        scheduled_date: null,
        scheduled_time: null,
        venue: defaultVenue || null,
        status: 'scheduled',
        winner_team_id: null,
        score_data: { scoring_type: scoringType, notes: 'Winner SF1 vs Winner SF2' },
      })

      return fixtures
    }

    const quarterCount = 4
    for (let q = 0; q < quarterCount; q++) {
      const a = seededTeams[q] ?? null
      const b = seededTeams[7 - q] ?? seededTeams[quarterCount + q] ?? null
      fixtures.push({
        sport_id: sportId,
        team_a_id: a?.id ?? null,
        team_b_id: b?.id ?? null,
        round_name: `Quarter-Final ${q + 1}`,
        match_number: matchCounter++,
        scheduled_date: null,
        scheduled_time: null,
        venue: defaultVenue || null,
        status: 'scheduled',
        winner_team_id: null,
        score_data: { scoring_type: scoringType },
      })
    }

    fixtures.push({
      sport_id: sportId,
      team_a_id: null,
      team_b_id: null,
      round_name: 'Semi-Final 1',
      match_number: matchCounter++,
      scheduled_date: null,
      scheduled_time: null,
      venue: defaultVenue || null,
      status: 'scheduled',
      winner_team_id: null,
      score_data: { scoring_type: scoringType, notes: 'Winner QF1 vs Winner QF2' },
    })

    fixtures.push({
      sport_id: sportId,
      team_a_id: null,
      team_b_id: null,
      round_name: 'Semi-Final 2',
      match_number: matchCounter++,
      scheduled_date: null,
      scheduled_time: null,
      venue: defaultVenue || null,
      status: 'scheduled',
      winner_team_id: null,
      score_data: { scoring_type: scoringType, notes: 'Winner QF3 vs Winner QF4' },
    })

    if (includeThirdPlace) {
      fixtures.push({
        sport_id: sportId,
        team_a_id: null,
        team_b_id: null,
        round_name: '3rd Place Playoff',
        match_number: matchCounter++,
        scheduled_date: null,
        scheduled_time: null,
        venue: defaultVenue || null,
        status: 'scheduled',
        winner_team_id: null,
        score_data: { scoring_type: scoringType, notes: 'Loser SF1 vs Loser SF2' },
      })
    }

    fixtures.push({
      sport_id: sportId,
      team_a_id: null,
      team_b_id: null,
      round_name: 'Final',
      match_number: matchCounter++,
      scheduled_date: null,
      scheduled_time: null,
      venue: defaultVenue || null,
      status: 'scheduled',
      winner_team_id: null,
      score_data: { scoring_type: scoringType, notes: 'Winner SF1 vs Winner SF2' },
    })

    return fixtures
  }

  let bestKnockout = buildKnockout(shuffleArray(teams))
  if (options?.avoidFirstPair && teams.length >= 3) {
    for (let attempt = 0; attempt < 8; attempt++) {
      if (!sameUnorderedPair(bestKnockout[0]?.team_a_id, bestKnockout[0]?.team_b_id, options.avoidFirstPair)) {
        break
      }
      bestKnockout = buildKnockout(shuffleArray(teams))
    }
  }
  return bestKnockout
}

/**
 * Formats scores nicely based on scoring_type (cricket, football, sets, points, custom).
 */
export function formatMatchScoreDisplay(
  match: SportMatch,
  teamA?: Team | null,
  teamB?: Team | null,
  sportName?: string | null
): {
  aScore: string
  bScore: string
  summary: string
  tossText?: string | null
  playerOfMatch?: string | null
} {
  const d: MatchScoreData = match.score_data || {}
  const hasSavedPoints =
    (d.team_a_points !== undefined && d.team_a_points !== '') ||
    (d.team_b_points !== undefined && d.team_b_points !== '') ||
    Boolean(d.live_state?.events?.length)
  const isDetectedCustom = Boolean(sportName && detectScoringType(sportName) === 'custom')
  const type =
    d.scoring_type === 'custom' || (isDetectedCustom && !hasSavedPoints)
      ? 'custom'
      : d.scoring_type || 'points'
  const winner = match.winner_team_id
    ? match.winner_team_id === teamA?.id
      ? teamA
      : match.winner_team_id === teamB?.id
      ? teamB
      : null
    : null

  let aScore = ''
  let bScore = ''
  let defaultSummary = ''
  let tossText: string | null = null

  if (type === 'cricket') {
    const cA = d.team_a_cricket
    const cB = d.team_b_cricket

    if (cA && cA.runs !== '' && cA.runs != null) {
      const wkts = cA.wickets !== '' && cA.wickets != null ? `/${cA.wickets}` : ''
      const ov = cA.overs !== '' && cA.overs != null ? ` (${cA.overs} ov)` : ''
      aScore = `${cA.runs}${wkts}${ov}`
    }

    if (cB && cB.runs !== '' && cB.runs != null) {
      const wkts = cB.wickets !== '' && cB.wickets != null ? `/${cB.wickets}` : ''
      const ov = cB.overs !== '' && cB.overs != null ? ` (${cB.overs} ov)` : ''
      bScore = `${cB.runs}${wkts}${ov}`
    }

    if (d.toss_winner_team_id && d.toss_decision) {
      const tWinner = d.toss_winner_team_id === teamA?.id ? teamA?.name : teamB?.name
      tossText = `${tWinner || 'Toss winner'} chose to ${d.toss_decision}`
    }

    if (winner) {
      defaultSummary = `${winner.name} won`
    }
  } else if (type === 'football') {
    const gA = d.team_a_goals
    const gB = d.team_b_goals
    if (gA != null && gA !== '') aScore = String(gA)
    if (gB != null && gB !== '') bScore = String(gB)

    if (d.penalty_shootout && (d.penalty_shootout.team_a !== '' || d.penalty_shootout.team_b !== '')) {
      const pens = `(${d.penalty_shootout.team_a ?? 0} - ${d.penalty_shootout.team_b ?? 0} pens)`
      defaultSummary = winner ? `${winner.name} won ${pens}` : pens
    } else if (winner) {
      defaultSummary = `${winner.name} won`
    }
  } else if (type === 'sets') {
    const sA = d.team_a_sets
    const sB = d.team_b_sets
    const liveState = d.live_state
    if (liveState?.is_team_tie && liveState.sub_matches?.length) {
      const rubbers = liveState.sub_matches
      const rA = rubbers.filter(r => r.winner_side === 'a').length
      const rB = rubbers.filter(r => r.winner_side === 'b').length
      const activeSub =
        rubbers.find(r => r.id === liveState.active_sub_match_id) ??
        rubbers.find(r => r.status === 'live') ??
        rubbers[0]
      const activeGame =
        activeSub?.games.find(g => g.set_number === activeSub.current_game) ??
        activeSub?.games.find(g => g.status === 'live')

      if (match.status === 'live' && activeGame) {
        aScore = `${rA} (${activeGame.team_a_points})`
        bScore = `${rB} (${activeGame.team_b_points})`
      } else {
        aScore = `${rA} ${rA === 1 ? 'win' : 'wins'}`
        bScore = `${rB} ${rB === 1 ? 'win' : 'wins'}`
      }

      const subSummaries = rubbers
        .filter(r => r.status !== 'upcoming' || r.winner_side || r.games.some(g => g.team_a_points > 0 || g.team_b_points > 0))
        .map(r => {
          const gA = r.games.filter(g => g.winner_side === 'a').length
          const gB = r.games.filter(g => g.winner_side === 'b').length
          const tag = r.match_type === 'doubles' ? 'D' : 'S'
          return `${tag}: ${gA}-${gB}`
        })
        .join(', ')

      if (winner) {
        defaultSummary = `${winner.name} won ${Math.max(rA, rB)}-${Math.min(rA, rB)}${subSummaries ? ` (${subSummaries})` : ''}`
      } else if (match.status === 'live' && activeSub && activeGame) {
        defaultSummary = `${activeSub.label} G${activeGame.set_number}: ${activeGame.team_a_points}-${activeGame.team_b_points}${subSummaries ? ` · ${subSummaries}` : ''}`
      } else if (subSummaries) {
        defaultSummary = subSummaries
      }
    } else {
      const liveSets = liveState?.sets ?? []
      const isSingleMatch = liveState?.best_of === 1
      const currentSet = liveSets.find(s => s.status === 'live') ?? liveSets[Math.max(0, (liveState?.current_period ?? 1) - 1)]

      if (isSingleMatch && currentSet) {
        aScore = `${currentSet.team_a_points} pts`
        bScore = `${currentSet.team_b_points} pts`
        if (winner) {
          const wPts = winner.id === teamA?.id ? currentSet.team_a_points : currentSet.team_b_points
          const lPts = winner.id === teamA?.id ? currentSet.team_b_points : currentSet.team_a_points
          defaultSummary = `${winner.name} won ${wPts}-${lPts}`
        } else if (match.status === 'live') {
          defaultSummary = `Live: ${currentSet.team_a_points} - ${currentSet.team_b_points}`
        }
      } else {
        if (match.status === 'live' && currentSet) {
          const setsWonA = sA != null && sA !== '' ? `${sA}` : '0'
          const setsWonB = sB != null && sB !== '' ? `${sB}` : '0'
          aScore = `${setsWonA} (${currentSet.team_a_points})`
          bScore = `${setsWonB} (${currentSet.team_b_points})`
        } else {
          if (sA != null && sA !== '') aScore = `${sA} ${Number(sA) === 1 ? 'set' : 'sets'}`
          if (sB != null && sB !== '') bScore = `${sB} ${Number(sB) === 1 ? 'set' : 'sets'}`
        }

        if (d.set_scores && d.set_scores.length > 0) {
          const validSets = d.set_scores.filter(Boolean).join(', ')
          if (validSets) {
            defaultSummary = winner
              ? `${winner.name} won (${validSets})`
              : match.status === 'live' && currentSet
              ? `Set ${currentSet.set_number} Live: ${currentSet.team_a_points}-${currentSet.team_b_points} · Sets: ${validSets}`
              : validSets
          }
        } else if (match.status === 'live' && currentSet) {
          defaultSummary = `Set ${currentSet.set_number} Live: ${currentSet.team_a_points} - ${currentSet.team_b_points}`
        } else if (winner) {
          defaultSummary = `${winner.name} won`
        }
      }
    }
  } else if (type === 'custom') {
    // Result-only (Win / Lose) sports such as Carrom (supports 2 inner matches)
    const subResults = d.custom_sub_results ?? []
    const decidedSubs = subResults.filter(r => r.winner_side != null)
    if (decidedSubs.length > 0) {
      const { ptsA, ptsB } = summarizeCustomSubMatches(decidedSubs)
      if (ptsA > ptsB) {
        aScore = `WIN (${ptsA}-${ptsB})`
        bScore = `LOSE (${ptsB}-${ptsA})`
      } else if (ptsB > ptsA) {
        aScore = `LOSE (${ptsA}-${ptsB})`
        bScore = `WIN (${ptsB}-${ptsA})`
      } else {
        aScore = `SPLIT (${ptsA}-${ptsB})`
        bScore = `SPLIT (${ptsB}-${ptsA})`
      }
      defaultSummary = decidedSubs
        .map(r => {
          const pts = getCustomSubMatchPoints(r)
          const wName =
            r.winner_side === 'a'
              ? teamA?.name || 'Team A'
              : r.winner_side === 'b'
              ? teamB?.name || 'Team B'
              : null
          return wName ? `${r.label}: ${wName} Won (+${pts})` : `${r.label}: Draw (+${pts / 2})`
        })
        .join(' · ')
    } else if (winner && teamA && winner.id === teamA.id) {
      aScore = 'WIN'
      bScore = 'LOSE'
      defaultSummary = `${teamA.name} won`
    } else if (winner && teamB && winner.id === teamB.id) {
      aScore = 'LOSE'
      bScore = 'WIN'
      defaultSummary = `${teamB.name} won`
    } else if (match.status === 'completed') {
      aScore = 'DRAW'
      bScore = 'DRAW'
      defaultSummary = 'Match drawn'
    } else if (match.status === 'live') {
      defaultSummary = 'Match in progress'
    }
  } else {
    // points / generic
    const pA = d.team_a_points
    const pB = d.team_b_points
    if (pA != null && pA !== '') aScore = `${pA} pts`
    if (pB != null && pB !== '') bScore = `${pB} pts`

    if (winner) {
      defaultSummary = `${winner.name} won`
    }
  }

  const summary = d.result_summary?.trim() || defaultSummary

  return {
    aScore,
    bScore,
    summary,
    tossText,
    playerOfMatch: d.player_of_match || null,
  }
}

