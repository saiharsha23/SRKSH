import { useState, useMemo, useEffect } from 'react'
import {
  RotateCcw,
  Trophy,
  CheckCircle,
  Sparkles,
  ArrowLeftRight,
  PauseCircle,
  Plus,
  Minus,
  Settings2,
  Trash2,
  User,
  Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type {
  LiveMatchState,
  MatchEvent,
  MatchScoreData,
  Participant,
  Sport,
  SportMatch,
  SubMatch,
  Team,
} from '../types'
import { Modal, ColourDot, useToast } from './ui'
import { Field } from '../pages/admin/common'
import {
  calculateMatchSituation,
  calculatePlayerStatsFromEvents,
  createDefaultTableTennisSubMatches,
  createInitialLiveState,
  createSubMatch,
  createTableTennisTieState,
  detectSportKind,
  getSportConfig,
  getTableTennisServeSide,
  getTableTennisSubMatchRule,
  isSetWon,
  normalizeLiveState,
  notifyLiveMatchUpdate,
  type SportActionDef,
} from '../lib/sportScorecard'

interface SportScorerConsoleProps {
  open: boolean
  onClose: () => void
  match: SportMatch
  sport: Sport
  teams: Team[]
  participants: Participant[]
  onChanged: () => void
}

function getTeamRosterNames(team: Team | undefined, sportId: string, participants: Participant[]): string[] {
  if (!team) return []
  const partNames = participants
    .filter(p => p.sport_id === sportId && p.team_id === team.id)
    .map(p => p.player_name.trim())
    .filter(Boolean)

  const memberNames = (team.team_members ?? []).map(m => m.name.trim()).filter(Boolean)
  const combined = Array.from(new Set([...partNames, team.captain_name.trim(), ...memberNames].filter(Boolean)))
  return combined
}

export default function SportScorerConsole({
  open,
  onClose,
  match,
  sport,
  teams,
  participants,
  onChanged,
}: SportScorerConsoleProps) {
  const toast = useToast()
  const teamA = teams.find(t => t.id === match.team_a_id)
  const teamB = teams.find(t => t.id === match.team_b_id)

  const sportKind = useMemo(
    () => detectSportKind(sport.name, sport.category, match.score_data),
    [sport.name, sport.category, match.score_data]
  )
  const config = useMemo(() => getSportConfig(sportKind), [sportKind])

  const hasSavedLiveState = Boolean(match.score_data?.live_state)
  const [setupMode, setSetupMode] = useState(!hasSavedLiveState)
  const [liveState, setLiveState] = useState<LiveMatchState>(() =>
    normalizeLiveState(match, sportKind)
  )

  // Setup configuration
  const [bestOf, setBestOf] = useState<number>(
    match.score_data?.live_state?.best_of ?? config.defaultBestOf
  )
  const [pointsPerSet, setPointsPerSet] = useState<number>(
    match.score_data?.live_state?.points_per_set ?? config.defaultPointsPerSet
  )
  const [decidingSetPoints, setDecidingSetPoints] = useState<number>(
    match.score_data?.live_state?.deciding_set_points ?? config.defaultDecidingSetPoints
  )
  const [periodsCount, setPeriodsCount] = useState<number>(
    match.score_data?.live_state?.total_periods ?? config.defaultBestOf
  )
  const [servingSide, setServingSide] = useState<'a' | 'b'>(
    match.score_data?.live_state?.serving_side ?? 'a'
  )

  // Team Tie (Table Tennis Singles & Doubles checklist) configuration
  const supportsTeamTie = sportKind === 'table_tennis'
  const [teamTieMode, setTeamTieMode] = useState<boolean>(() => {
    const ls = match.score_data?.live_state
    if (ls?.is_team_tie !== undefined) return Boolean(ls.is_team_tie)
    return sportKind === 'table_tennis'
  })
  const [subMatchDrafts, setSubMatchDrafts] = useState<SubMatch[]>(() => {
    const ls = match.score_data?.live_state
    if (ls?.sub_matches?.length) return ls.sub_matches
    return createDefaultTableTennisSubMatches(3, config.defaultPointsPerSet || 11, 'a')
  })
  const [gamesPerSubMatch, setGamesPerSubMatch] = useState<number>(() => {
    const ls = match.score_data?.live_state
    return ls?.sub_matches?.[0]?.best_of_games ?? 3
  })
  const [pointsPerGame, setPointsPerGame] = useState<number>(() => {
    const ls = match.score_data?.live_state
    return ls?.sub_matches?.[0]?.points_per_game ?? (config.defaultPointsPerSet || 11)
  })

  // Player selection per team
  const [playerA, setPlayerA] = useState('')
  const [playerB, setPlayerB] = useState('')
  const [assistA, setAssistA] = useState('')
  const [assistB, setAssistB] = useState('')

  // Finish match modal
  const [finishOpen, setFinishOpen] = useState(false)
  const [finishSummary, setFinishSummary] = useState(match.score_data?.result_summary ?? '')
  const [playerOfMatch, setPlayerOfMatch] = useState(match.score_data?.player_of_match ?? '')
  const [finishWinnerId, setFinishWinnerId] = useState(match.winner_team_id ?? '')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    const nextKind = detectSportKind(sport.name, sport.category, match.score_data)
    const nextCfg = getSportConfig(nextKind)
    const normalized = normalizeLiveState(match, nextKind)
    setLiveState(normalized)
    setBestOf(normalized.best_of ?? nextCfg.defaultBestOf)
    setPointsPerSet(normalized.points_per_set ?? nextCfg.defaultPointsPerSet)
    setDecidingSetPoints(normalized.deciding_set_points ?? nextCfg.defaultDecidingSetPoints)
    setPeriodsCount(normalized.total_periods ?? nextCfg.defaultBestOf)
    setServingSide(normalized.serving_side ?? 'a')
    setTeamTieMode(
      normalized.is_team_tie !== undefined
        ? Boolean(normalized.is_team_tie)
        : nextKind === 'table_tennis'
    )
    setSubMatchDrafts(
      normalized.sub_matches?.length
        ? normalized.sub_matches
        : createDefaultTableTennisSubMatches(3, nextCfg.defaultPointsPerSet || 11, normalized.serving_side ?? 'a')
    )
    setGamesPerSubMatch(normalized.sub_matches?.[0]?.best_of_games ?? 3)
    const firstNonSingles = normalized.sub_matches?.find(s => s.match_type === 'doubles')
    setPointsPerGame(
      firstNonSingles?.points_per_game ??
        normalized.sub_matches?.[0]?.points_per_game ??
        (nextCfg.defaultPointsPerSet || 11)
    )
    setSetupMode(!match.score_data?.live_state && match.status === 'scheduled')
    setFinishSummary(match.score_data?.result_summary ?? '')
    setPlayerOfMatch(match.score_data?.player_of_match ?? '')
    setFinishWinnerId(match.winner_team_id ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, match.id])

  const rosterA = useMemo(
    () => getTeamRosterNames(teamA, sport.id, participants),
    [teamA, sport.id, participants]
  )
  const rosterB = useMemo(
    () => getTeamRosterNames(teamB, sport.id, participants),
    [teamB, sport.id, participants]
  )

  const situation = useMemo(
    () => calculateMatchSituation(liveState, match, config, teamA, teamB),
    [liveState, match, config, teamA, teamB]
  )

  const isSingleMatchPoints =
    !liveState.is_team_tie &&
    config.mode === 'sets' &&
    (liveState.best_of ?? config.defaultBestOf) === 1

  const isTeamTie = Boolean(liveState.is_team_tie && liveState.sub_matches?.length)
  const activeSubMatch = useMemo(() => {
    if (!isTeamTie || !liveState.sub_matches?.length) return null
    return (
      liveState.sub_matches.find(s => s.id === liveState.active_sub_match_id) ??
      liveState.sub_matches.find(s => s.status === 'live') ??
      liveState.sub_matches[0]
    )
  }, [isTeamTie, liveState.sub_matches, liveState.active_sub_match_id])

  // Auto-select assigned singles player when active sub-match changes
  useEffect(() => {
    if (!activeSubMatch) return
    if (activeSubMatch.match_type === 'singles') {
      setPlayerA(activeSubMatch.players_a[0] ?? '')
      setPlayerB(activeSubMatch.players_b[0] ?? '')
    } else {
      setPlayerA(prev =>
        activeSubMatch.players_a.includes(prev) ? prev : activeSubMatch.players_a[0] ?? ''
      )
      setPlayerB(prev =>
        activeSubMatch.players_b.includes(prev) ? prev : activeSubMatch.players_b[0] ?? ''
      )
    }
  }, [activeSubMatch?.id, activeSubMatch?.match_type])

  const playerStats = useMemo(
    () => calculatePlayerStatsFromEvents(liveState.events ?? [], config, teamA, teamB),
    [liveState.events, config, teamA, teamB]
  )

  // Build synced MatchScoreData payload
  function buildScoreDataPatch(nextState: LiveMatchState, extraSummary?: string): MatchScoreData {
    const base: MatchScoreData = {
      ...(match.score_data || {}),
      scoring_type: config.scoringType,
      live_state: nextState,
    }

    if (nextState.is_team_tie && nextState.sub_matches?.length) {
      const subs = nextState.sub_matches
      base.team_a_sets = subs.filter(s => s.winner_side === 'a').length
      base.team_b_sets = subs.filter(s => s.winner_side === 'b').length
      base.set_scores = subs.map(s => {
        const gA = s.games.filter(g => g.winner_side === 'a').length
        const gB = s.games.filter(g => g.winner_side === 'b').length
        return `${gA}-${gB}`
      })
    } else if (config.mode === 'sets') {
      const sets = nextState.sets ?? []
      const setsWonA = sets.filter(s => s.winner_side === 'a').length
      const setsWonB = sets.filter(s => s.winner_side === 'b').length
      base.team_a_sets = setsWonA
      base.team_b_sets = setsWonB
      base.set_scores = sets
        .filter(s => s.status !== 'upcoming' || s.team_a_points > 0 || s.team_b_points > 0)
        .map(s => `${s.team_a_points}-${s.team_b_points}`)
    } else if (config.scoringType === 'football') {
      const periods = nextState.period_scores ?? []
      base.team_a_goals = periods.reduce((s, p) => s + p.team_a, 0)
      base.team_b_goals = periods.reduce((s, p) => s + p.team_b, 0)
    } else {
      const periods = nextState.period_scores ?? []
      base.team_a_points = periods.reduce((s, p) => s + p.team_a, 0)
      base.team_b_points = periods.reduce((s, p) => s + p.team_b, 0)
    }

    if (extraSummary !== undefined) {
      base.result_summary = extraSummary || null
    }
    return base
  }

  async function persistState(
    nextState: LiveMatchState,
    matchPatch: Partial<SportMatch> = {},
    extraSummary?: string
  ) {
    setBusy(true)
    try {
      const scoreData = buildScoreDataPatch(nextState, extraSummary)
      const { error } = await supabase
        .from('sport_matches')
        .update({
          score_data: scoreData,
          updated_at: new Date().toISOString(),
          ...matchPatch,
        })
        .eq('id', match.id)
      if (error) throw error
      setLiveState(nextState)
      notifyLiveMatchUpdate(match.id, sport.id)
      onChanged()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Failed to save score')
    } finally {
      setBusy(false)
    }
  }

  function addSubMatchDraft(type: 'singles' | 'doubles') {
    const countOfType = subMatchDrafts.filter(s => s.match_type === type).length + 1
    const label = type === 'singles' ? `Singles ${countOfType}` : countOfType === 1 ? 'Doubles' : `Doubles ${countOfType}`
    setSubMatchDrafts(prev => [
      ...prev,
      createSubMatch({
        order: prev.length + 1,
        label,
        matchType: type,
        bestOfGames: gamesPerSubMatch,
        pointsPerGame,
        servingSide,
        isFirst: prev.length === 0,
      }),
    ])
  }

  function removeSubMatchDraft(id: string) {
    setSubMatchDrafts(prev =>
      prev
        .filter(s => s.id !== id)
        .map((s, idx) => ({ ...s, order: idx + 1 }))
    )
  }

  function updateSubMatchDraft(id: string, patch: Partial<SubMatch>) {
    setSubMatchDrafts(prev => prev.map(s => (s.id === id ? { ...s, ...patch } : s)))
  }

  function updateSubMatchPlayer(id: string, side: 'a' | 'b', slotIdx: number, val: string) {
    setSubMatchDrafts(prev =>
      prev.map(s => {
        if (s.id !== id) return s
        const arr = side === 'a' ? [...s.players_a] : [...s.players_b]
        arr[slotIdx] = val
        return side === 'a' ? { ...s, players_a: arr } : { ...s, players_b: arr }
      })
    )
  }

  async function handleStartLiveScoring() {
    if (supportsTeamTie && teamTieMode) {
      if (subMatchDrafts.length === 0) {
        toast('error', 'Add at least 1 Singles or Doubles match to the checklist.')
        return
      }
      const rebuilt = subMatchDrafts.map((s, idx) =>
        createSubMatch({
          id: s.id,
          order: idx + 1,
          label: s.label.trim() || (s.match_type === 'singles' ? `Singles ${idx + 1}` : 'Doubles'),
          matchType: s.match_type,
          playersA: s.players_a.map(p => p.trim()).filter(Boolean),
          playersB: s.players_b.map(p => p.trim()).filter(Boolean),
          bestOfGames: gamesPerSubMatch,
          pointsPerGame,
          servingSide,
          isFirst: idx === 0,
        })
      )
      const initial = createTableTennisTieState({
        subMatches: rebuilt,
        bestOfGames: gamesPerSubMatch,
        pointsPerGame,
        servingSide,
      })
      await persistState(initial, { status: 'live' })
      setSetupMode(false)
      toast('success', `Table Tennis team battle started (${rebuilt.length} matches)!`)
      return
    }

    const initial = createInitialLiveState(sportKind, {
      bestOf,
      pointsPerSet,
      decidingSetPoints: bestOf === 1 ? pointsPerSet : decidingSetPoints,
      servingSide,
      periodsCount,
    })
    await persistState(initial, { status: 'live' })
    setSetupMode(false)
    toast('success', `${config.label} live scoring started!`)
  }

  async function handleApplyRulesKeepScore() {
    if (supportsTeamTie && teamTieMode) {
      if (subMatchDrafts.length === 0) {
        toast('error', 'Add at least 1 Singles or Doubles match to the checklist.')
        return
      }
      const nextState: LiveMatchState = structuredClone(liveState)
      const prevMap = new Map((nextState.sub_matches ?? []).map(s => [s.id, s]))
      const mergedSubs: SubMatch[] = subMatchDrafts.map((draft, idx) => {
        const existing = prevMap.get(draft.id)
        const cleanA = draft.players_a.map(p => p.trim()).filter(Boolean)
        const cleanB = draft.players_b.map(p => p.trim()).filter(Boolean)
        const subRule = getTableTennisSubMatchRule(draft.match_type, pointsPerGame)
        if (!existing) {
          return createSubMatch({
            id: draft.id,
            order: idx + 1,
            label: draft.label.trim() || `Match ${idx + 1}`,
            matchType: draft.match_type,
            playersA: cleanA,
            playersB: cleanB,
            bestOfGames: gamesPerSubMatch,
            pointsPerGame: subRule.pointsPerGame,
            servingSide,
            isFirst: idx === 0,
          })
        }
        const games = Array.from({ length: gamesPerSubMatch }, (_, gIdx) => {
          const eg = existing.games[gIdx]
          const aPts =
            draft.match_type === 'singles'
              ? Math.min(subRule.pointsPerGame, eg?.team_a_points ?? 0)
              : eg?.team_a_points ?? 0
          const bPts =
            draft.match_type === 'singles'
              ? Math.min(subRule.pointsPerGame, eg?.team_b_points ?? 0)
              : eg?.team_b_points ?? 0
          const w = isSetWon(aPts, bPts, subRule.pointsPerGame, subRule.winByTwo)
          return {
            set_number: gIdx + 1,
            team_a_points: aPts,
            team_b_points: bPts,
            winner_side: w,
            target_points: subRule.pointsPerGame,
            status: (w ? 'completed' : gIdx === 0 || aPts > 0 || bPts > 0 ? 'live' : 'upcoming') as
              | 'upcoming'
              | 'live'
              | 'completed',
          }
        })
        const gA = games.filter(g => g.winner_side === 'a').length
        const gB = games.filter(g => g.winner_side === 'b').length
        const needed = Math.ceil(gamesPerSubMatch / 2)
        const subWinner: 'a' | 'b' | null = gA >= needed ? 'a' : gB >= needed ? 'b' : null
        const firstLiveGame = games.find(g => g.status === 'live')
        return {
          ...existing,
          order: idx + 1,
          label: draft.label.trim() || existing.label,
          match_type: draft.match_type,
          players_a: cleanA,
          players_b: cleanB,
          best_of_games: gamesPerSubMatch,
          points_per_game: subRule.pointsPerGame,
          games,
          current_game: firstLiveGame?.set_number ?? Math.min(existing.current_game || 1, gamesPerSubMatch),
          winner_side: subWinner,
          status: subWinner ? 'completed' : existing.status === 'completed' ? 'live' : existing.status,
        }
      })
      nextState.is_team_tie = true
      nextState.sub_matches = mergedSubs
      nextState.best_of = mergedSubs.length
      nextState.total_periods = mergedSubs.length
      nextState.points_per_set = pointsPerGame
      nextState.deciding_set_points = pointsPerGame
      if (!mergedSubs.some(s => s.id === nextState.active_sub_match_id)) {
        nextState.active_sub_match_id = mergedSubs[0]?.id ?? null
      }
      await persistState(nextState, { status: match.status === 'completed' ? 'live' : match.status })
      setSetupMode(false)
      toast('success', 'Checklist & rules updated while keeping current scores!')
      return
    }

    const nextState: LiveMatchState = structuredClone(liveState)
    if (config.mode === 'sets') {
      const targetDeciding = bestOf === 1 ? pointsPerSet : decidingSetPoints
      const prevSets = nextState.sets ?? []
      const updatedSets = Array.from({ length: bestOf }, (_, i) => {
        const existing = prevSets[i]
        const target = bestOf > 1 && i === bestOf - 1 ? targetDeciding : pointsPerSet
        const aPts = existing?.team_a_points ?? 0
        const bPts = existing?.team_b_points ?? 0
        const w = isSetWon(aPts, bPts, target, config.winByTwo)
        return {
          set_number: i + 1,
          team_a_points: aPts,
          team_b_points: bPts,
          winner_side: w,
          target_points: target,
          status: (w ? 'completed' : i === 0 || aPts > 0 || bPts > 0 ? 'live' : 'upcoming') as
            | 'upcoming'
            | 'live'
            | 'completed',
        }
      })
      const firstLive = updatedSets.find(s => s.status === 'live')
      nextState.is_team_tie = false
      nextState.best_of = bestOf
      nextState.points_per_set = pointsPerSet
      nextState.deciding_set_points = targetDeciding
      nextState.total_periods = bestOf
      nextState.sets = updatedSets
      nextState.current_period = firstLive?.set_number ?? 1
      if (config.hasServe) nextState.serving_side = servingSide
    } else {
      nextState.total_periods = periodsCount
    }
    await persistState(nextState, { status: match.status === 'completed' ? 'live' : match.status })
    setSetupMode(false)
    toast('success', 'Rules updated while keeping current score!')
  }

  async function handleSelectSubMatch(subId: string) {
    const nextState: LiveMatchState = structuredClone(liveState)
    const subs = nextState.sub_matches ?? []
    const target = subs.find(s => s.id === subId)
    if (!target) return
    if (target.status === 'upcoming') {
      target.status = 'live'
      if (target.games[0] && target.games[0].status === 'upcoming') {
        target.games[0].status = 'live'
      }
    }
    nextState.active_sub_match_id = subId
    nextState.serving_side = target.serving_side ?? nextState.serving_side ?? 'a'
    nextState.phase_text = target.label
    await persistState(nextState)
  }

  async function handleRecordAction(side: 'a' | 'b', action: SportActionDef) {
    const actingTeam = side === 'a' ? teamA : teamB
    const actingPlayer = (side === 'a' ? playerA : playerB).trim()
    const actingAssist = (side === 'a' ? assistA : assistB).trim()
    const nextState: LiveMatchState = structuredClone(liveState)

    let scoreAAfter = 0
    let scoreBAfter = 0
    let periodLabel = `${config.periodLabel} ${nextState.current_period}`
    let eventPeriod = nextState.current_period

    if (nextState.is_team_tie && nextState.sub_matches && nextState.sub_matches.length > 0) {
      const subs = nextState.sub_matches
      const subIdx = subs.findIndex(s => s.id === nextState.active_sub_match_id)
      const curSub = subIdx >= 0 ? subs[subIdx] : subs[0]
      if (!curSub) return

      const gIdx = curSub.games.findIndex(g => g.set_number === curSub.current_game)
      const curGame = gIdx >= 0 ? curSub.games[gIdx] : curSub.games[0]
      if (!curGame) return

      const subRule = getTableTennisSubMatchRule(
        curSub.match_type,
        curGame.target_points || curSub.points_per_game || 11
      )

      if (curGame.status === 'completed') {
        if (curSub.best_of_games === 1 && curSub.match_type !== 'singles') {
          curGame.winner_side = null
          curGame.status = 'live'
          curSub.winner_side = null
          curSub.status = 'live'
        } else {
          toast(
            'error',
            curSub.match_type === 'singles'
              ? `${curSub.label} Game ${curGame.set_number} reached the ${subRule.pointsPerGame}-point maximum.`
              : `${curSub.label} Game ${curGame.set_number} is completed. Switch to the next game or sub-match.`
          )
          return
        }
      }

      if (side === 'a') {
        curGame.team_a_points =
          curSub.match_type === 'singles'
            ? Math.min(subRule.pointsPerGame, curGame.team_a_points + action.pointsDelta)
            : curGame.team_a_points + action.pointsDelta
      } else {
        curGame.team_b_points =
          curSub.match_type === 'singles'
            ? Math.min(subRule.pointsPerGame, curGame.team_b_points + action.pointsDelta)
            : curGame.team_b_points + action.pointsDelta
      }
      curGame.status = 'live'
      curSub.status = 'live'

      // Table Tennis serve rotation: every 2 points, or every 1 point at deuce (10-10)
      const initialServe = curSub.serving_side ?? 'a'
      const nextServe = getTableTennisServeSide(
        initialServe,
        curGame.team_a_points,
        curGame.team_b_points,
        subRule.pointsPerGame
      )
      nextState.serving_side = nextServe

      scoreAAfter = curGame.team_a_points
      scoreBAfter = curGame.team_b_points
      periodLabel = `${curSub.label} · G${curGame.set_number}`
      eventPeriod = curSub.order * 100 + curGame.set_number

      const gameWinner = isSetWon(
        curGame.team_a_points,
        curGame.team_b_points,
        subRule.pointsPerGame,
        subRule.winByTwo
      )

      if (gameWinner) {
        curGame.winner_side = gameWinner
        curGame.status = 'completed'
        const gWonA = curSub.games.filter(g => g.winner_side === 'a').length
        const gWonB = curSub.games.filter(g => g.winner_side === 'b').length
        const gNeeded = Math.ceil((curSub.best_of_games || 3) / 2)
        const wTeam = gameWinner === 'a' ? teamA : teamB
        toast('success', `${wTeam?.name ?? 'Team'} won ${curSub.label} Game ${curGame.set_number} (${curGame.team_a_points}-${curGame.team_b_points})!`)

        if (gWonA >= gNeeded || gWonB >= gNeeded) {
          curSub.winner_side = gWonA >= gNeeded ? 'a' : 'b'
          curSub.status = 'completed'
          const subWinnerName = curSub.winner_side === 'a' ? teamA?.name : teamB?.name
          toast('success', `${subWinnerName ?? 'Team'} won ${curSub.label} (${gWonA}-${gWonB})!`)

          // Advance to next upcoming sub-match if available
          const nextSub = subs.find((s, idx) => idx > (subIdx >= 0 ? subIdx : 0) && s.status !== 'completed')
          if (nextSub) {
            nextSub.status = 'live'
            if (nextSub.games[0] && nextSub.games[0].status === 'upcoming') {
              nextSub.games[0].status = 'live'
            }
            nextState.active_sub_match_id = nextSub.id
            nextState.phase_text = nextSub.label
          } else if (subs.every(s => s.status === 'completed')) {
            openFinishDialogWithDefaults(nextState)
          }
        } else {
          const nextGame = curSub.games[gIdx + 1]
          if (nextGame && nextGame.status === 'upcoming') {
            nextGame.status = 'live'
            curSub.current_game = nextGame.set_number
            nextState.serving_side = nextGame.set_number % 2 === 1 ? initialServe : initialServe === 'a' ? 'b' : 'a'
          }
        }
      }
    } else if (config.mode === 'sets') {
      const sets = nextState.sets ?? []
      let curIdx = sets.findIndex(s => s.set_number === nextState.current_period)
      if (curIdx < 0) curIdx = 0
      const curSet = sets[curIdx]
      if (!curSet) return

      const isSingle = (nextState.best_of ?? config.defaultBestOf) === 1
      if (isSingle && curSet.target_points === 15) {
        curSet.target_points = 25
        nextState.points_per_set = 25
        nextState.deciding_set_points = 25
        curSet.winner_side = null
        curSet.status = 'live'
      } else if (curSet.status === 'completed') {
        if (isSingle) {
          curSet.winner_side = null
          curSet.status = 'live'
        } else {
          toast('error', `${config.periodLabel} ${curSet.set_number} is completed. Switch to or start the next ${config.periodLabel.toLowerCase()}.`)
          return
        }
      }

      if (side === 'a') curSet.team_a_points += action.pointsDelta
      else curSet.team_b_points += action.pointsDelta
      curSet.status = 'live'

      // In Volleyball / Badminton / TT, scoring team gets the serve!
      if (config.hasServe && action.pointsDelta > 0) {
        nextState.serving_side = side
      }

      scoreAAfter = curSet.team_a_points
      scoreBAfter = curSet.team_b_points
      periodLabel = `${config.periodLabel} ${curSet.set_number}`

      // Check if set is automatically won
      const setWinner = isSetWon(
        curSet.team_a_points,
        curSet.team_b_points,
        curSet.target_points || config.defaultPointsPerSet,
        config.winByTwo
      )
      if (setWinner) {
        curSet.winner_side = setWinner
        curSet.status = 'completed'
        const setsWonA = sets.filter(s => s.winner_side === 'a').length
        const setsWonB = sets.filter(s => s.winner_side === 'b').length
        const setsNeeded = Math.ceil((nextState.best_of ?? config.defaultBestOf) / 2)

        const wTeam = setWinner === 'a' ? teamA : teamB
        toast('success', `${wTeam?.name ?? 'Team'} won ${periodLabel} (${curSet.team_a_points}-${curSet.team_b_points})!`)

        if (setsWonA >= setsNeeded || setsWonB >= setsNeeded) {
          // Match won! Prompt finish
          openFinishDialogWithDefaults(nextState)
        } else {
          // Activate next set automatically
          const nextSet = sets[curIdx + 1]
          if (nextSet && nextSet.status === 'upcoming') {
            nextSet.status = 'live'
            nextState.current_period = nextSet.set_number
            nextState.phase_text = `${config.periodLabel} ${nextSet.set_number}`
          }
        }
      }
    } else {
      const periods = nextState.period_scores ?? []
      let cur = periods.find(p => p.period === nextState.current_period)
      if (!cur && periods.length > 0) cur = periods[0]
      if (!cur) return

      if (side === 'a') cur.team_a += action.pointsDelta
      else cur.team_b += action.pointsDelta
      periodLabel = cur.label
      nextState.phase_text = cur.label

      scoreAAfter = periods.reduce((s, p) => s + p.team_a, 0)
      scoreBAfter = periods.reduce((s, p) => s + p.team_b, 0)
    }

    const playerPart =
      !action.isTeamError && actingPlayer ? ` by ${actingPlayer}` : ''
    const assistPart =
      action.supportsAssist && actingAssist ? ` (Assist: ${actingAssist})` : ''
    const deltaPart = action.pointsDelta > 0 ? ` (+${action.pointsDelta})` : ''

    const commentary = `${actingTeam?.name ?? (side === 'a' ? 'Team A' : 'Team B')}: ${action.label}${playerPart}${assistPart}${deltaPart}`

    const ev: MatchEvent = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      period: eventPeriod,
      period_label: periodLabel,
      team_id: actingTeam?.id ?? null,
      team_side: side,
      player_name: !action.isTeamError && actingPlayer ? actingPlayer : null,
      assist_name: action.supportsAssist && actingAssist ? actingAssist : null,
      action_type: action.type,
      action_label: action.label,
      points_delta: action.pointsDelta,
      score_a_after: scoreAAfter,
      score_b_after: scoreBAfter,
      commentary,
    }

    if (nextState.is_team_tie && nextState.sub_matches?.length) {
      const subTarget = nextState.sub_matches.find(s => s.id === nextState.active_sub_match_id) ?? nextState.sub_matches[0]
      if (subTarget) {
        subTarget.events = [...(subTarget.events ?? []), ev]
      }
    }
    nextState.events = [...(nextState.events ?? []), ev]
    if (side === 'a') setAssistA('')
    else setAssistB('')

    await persistState(nextState, { status: match.status === 'scheduled' ? 'live' : match.status })
  }

  async function handleQuickAdjust(side: 'a' | 'b', delta: number) {
    const nextState: LiveMatchState = structuredClone(liveState)
    if (nextState.is_team_tie && nextState.sub_matches?.length) {
      const curSub =
        nextState.sub_matches.find(s => s.id === nextState.active_sub_match_id) ??
        nextState.sub_matches[0]
      if (!curSub) return
      const curGame = curSub.games.find(g => g.set_number === curSub.current_game) ?? curSub.games[0]
      if (!curGame) return
      const subRule = getTableTennisSubMatchRule(
        curSub.match_type,
        curGame.target_points || curSub.points_per_game || 11
      )
      if (delta > 0 && curSub.match_type === 'singles' && curGame.status === 'completed') {
        toast('error', `${curSub.label} Game ${curGame.set_number} reached the ${subRule.pointsPerGame}-point maximum.`)
        return
      }
      if (side === 'a') {
        const nextVal = Math.max(0, curGame.team_a_points + delta)
        curGame.team_a_points =
          curSub.match_type === 'singles' ? Math.min(subRule.pointsPerGame, nextVal) : nextVal
      } else {
        const nextVal = Math.max(0, curGame.team_b_points + delta)
        curGame.team_b_points =
          curSub.match_type === 'singles' ? Math.min(subRule.pointsPerGame, nextVal) : nextVal
      }

      const winner = isSetWon(
        curGame.team_a_points,
        curGame.team_b_points,
        subRule.pointsPerGame,
        subRule.winByTwo
      )
      curGame.winner_side = winner
      curGame.status = winner ? 'completed' : 'live'

      const gA = curSub.games.filter(g => g.winner_side === 'a').length
      const gB = curSub.games.filter(g => g.winner_side === 'b').length
      const gNeeded = Math.ceil((curSub.best_of_games || 3) / 2)
      curSub.winner_side = gA >= gNeeded ? 'a' : gB >= gNeeded ? 'b' : null
      curSub.status = curSub.winner_side ? 'completed' : 'live'
    } else if (config.mode === 'sets') {
      const sets = nextState.sets ?? []
      const curSet = sets.find(s => s.set_number === nextState.current_period) ?? sets[0]
      if (!curSet) return
      if (side === 'a') curSet.team_a_points = Math.max(0, curSet.team_a_points + delta)
      else curSet.team_b_points = Math.max(0, curSet.team_b_points + delta)
      // Re-evaluate winner if adjusted down
      const winner = isSetWon(
        curSet.team_a_points,
        curSet.team_b_points,
        curSet.target_points || config.defaultPointsPerSet,
        config.winByTwo
      )
      curSet.winner_side = winner
      curSet.status = winner ? 'completed' : 'live'
    } else {
      const periods = nextState.period_scores ?? []
      const cur = periods.find(p => p.period === nextState.current_period) ?? periods[0]
      if (!cur) return
      if (side === 'a') cur.team_a = Math.max(0, cur.team_a + delta)
      else cur.team_b = Math.max(0, cur.team_b + delta)
    }
    await persistState(nextState)
  }

  async function handleUndoLastPlay() {
    const events = liveState.events ?? []
    if (!events.length) return
    const last = events[events.length - 1]
    const nextState: LiveMatchState = structuredClone(liveState)
    nextState.events = events.slice(0, -1)

    if (nextState.is_team_tie && nextState.sub_matches?.length) {
      const targetOrder = Math.floor(last.period / 100)
      const targetGameNum = last.period % 100
      const targetSub =
        nextState.sub_matches.find(s => s.order === targetOrder) ??
        nextState.sub_matches.find(s => s.id === nextState.active_sub_match_id) ??
        nextState.sub_matches[0]
      if (targetSub) {
        const targetGame = targetSub.games.find(g => g.set_number === targetGameNum) ?? targetSub.games[0]
        if (targetGame) {
          if (last.team_side === 'a') {
            targetGame.team_a_points = Math.max(0, targetGame.team_a_points - (last.points_delta || 0))
          } else {
            targetGame.team_b_points = Math.max(0, targetGame.team_b_points - (last.points_delta || 0))
          }
          targetGame.winner_side = null
          targetGame.status = 'live'
          targetSub.current_game = targetGame.set_number
          targetSub.winner_side = null
          targetSub.status = 'live'
          targetSub.events = (targetSub.events ?? []).filter(e => e.id !== last.id)
          nextState.active_sub_match_id = targetSub.id
          nextState.phase_text = targetSub.label
          nextState.serving_side = getTableTennisServeSide(
            targetSub.serving_side ?? 'a',
            targetGame.team_a_points,
            targetGame.team_b_points,
            targetGame.target_points || targetSub.points_per_game || 11
          )
        }
      }
    } else if (config.mode === 'sets') {
      const sets = nextState.sets ?? []
      const targetSet = sets.find(s => s.set_number === last.period)
      if (targetSet) {
        if (last.team_side === 'a') {
          targetSet.team_a_points = Math.max(0, targetSet.team_a_points - (last.points_delta || 0))
        } else {
          targetSet.team_b_points = Math.max(0, targetSet.team_b_points - (last.points_delta || 0))
        }
        targetSet.winner_side = null
        targetSet.status = 'live'
        nextState.current_period = targetSet.set_number
        nextState.phase_text = `${config.periodLabel} ${targetSet.set_number}`
        // Mark any subsequent empty sets back to upcoming
        for (const s of sets) {
          if (s.set_number > targetSet.set_number && s.team_a_points === 0 && s.team_b_points === 0) {
            s.status = 'upcoming'
            s.winner_side = null
          }
        }
      }
    } else {
      const periods = nextState.period_scores ?? []
      const targetPeriod = periods.find(p => p.period === last.period)
      if (targetPeriod) {
        if (last.team_side === 'a') {
          targetPeriod.team_a = Math.max(0, targetPeriod.team_a - (last.points_delta || 0))
        } else {
          targetPeriod.team_b = Math.max(0, targetPeriod.team_b - (last.points_delta || 0))
        }
      }
    }

    await persistState(nextState)
    toast('success', 'Last play undone.')
  }

  async function handleToggleServe() {
    const nextState: LiveMatchState = structuredClone(liveState)
    const flipped: 'a' | 'b' = nextState.serving_side === 'a' ? 'b' : 'a'
    nextState.serving_side = flipped
    if (nextState.is_team_tie && nextState.sub_matches?.length) {
      const curSub = nextState.sub_matches.find(s => s.id === nextState.active_sub_match_id)
      if (curSub) curSub.serving_side = flipped
    }
    await persistState(nextState)
  }

  async function handleTimeout(side: 'a' | 'b') {
    const nextState: LiveMatchState = structuredClone(liveState)
    if (side === 'a') nextState.timeouts_a = (nextState.timeouts_a ?? 0) + 1
    else nextState.timeouts_b = (nextState.timeouts_b ?? 0) + 1

    const tName = side === 'a' ? teamA?.name ?? 'Team A' : teamB?.name ?? 'Team B'
    const ev: MatchEvent = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      period: activeSubMatch ? activeSubMatch.order * 100 + activeSubMatch.current_game : nextState.current_period,
      period_label: activeSubMatch
        ? `${activeSubMatch.label} · G${activeSubMatch.current_game}`
        : `${config.periodLabel} ${nextState.current_period}`,
      team_id: (side === 'a' ? teamA?.id : teamB?.id) ?? null,
      team_side: side,
      action_type: 'timeout',
      action_label: 'Timeout',
      points_delta: 0,
      score_a_after: config.mode === 'sets' ? situation.currentSet?.team_a_points ?? 0 : situation.totalScoreA,
      score_b_after: config.mode === 'sets' ? situation.currentSet?.team_b_points ?? 0 : situation.totalScoreB,
      commentary: `⏸️ Timeout called by ${tName}`,
    }
    nextState.events = [...(nextState.events ?? []), ev]
    await persistState(nextState)
    toast('success', `Timeout recorded for ${tName}`)
  }

  async function handleSelectSetOrPeriod(periodNum: number) {
    const nextState: LiveMatchState = structuredClone(liveState)
    if (nextState.is_team_tie && nextState.sub_matches?.length) {
      const curSub = nextState.sub_matches.find(s => s.id === nextState.active_sub_match_id)
      if (curSub) {
        curSub.current_game = periodNum
        const g = curSub.games.find(x => x.set_number === periodNum)
        if (g && g.status === 'upcoming') g.status = 'live'
      }
    } else {
      nextState.current_period = periodNum
      if (config.mode === 'sets') {
        const sets = nextState.sets ?? []
        const target = sets.find(s => s.set_number === periodNum)
        if (target && target.status === 'upcoming') target.status = 'live'
        nextState.phase_text = `${config.periodLabel} ${periodNum}`
      } else {
        const periods = nextState.period_scores ?? []
        const target = periods.find(p => p.period === periodNum)
        nextState.phase_text = target?.label ?? `${config.periodLabel} ${periodNum}`
      }
    }
    await persistState(nextState)
  }

  async function handleCompleteCurrentSetManually() {
    if (config.mode !== 'sets') return
    const nextState: LiveMatchState = structuredClone(liveState)
    if (nextState.is_team_tie && nextState.sub_matches?.length) {
      const subs = nextState.sub_matches
      const curSubIdx = subs.findIndex(s => s.id === nextState.active_sub_match_id)
      const curSub = curSubIdx >= 0 ? subs[curSubIdx] : subs[0]
      if (!curSub) return
      const curGame = curSub.games.find(g => g.set_number === curSub.current_game)
      if (!curGame) return
      if (curGame.team_a_points === curGame.team_b_points) {
        toast('error', 'Cannot close a tied game. Score the winning point first.')
        return
      }
      curGame.winner_side = curGame.team_a_points > curGame.team_b_points ? 'a' : 'b'
      curGame.status = 'completed'
      const gA = curSub.games.filter(g => g.winner_side === 'a').length
      const gB = curSub.games.filter(g => g.winner_side === 'b').length
      const needed = Math.ceil((curSub.best_of_games || 3) / 2)
      if (gA >= needed || gB >= needed) {
        curSub.winner_side = gA >= needed ? 'a' : 'b'
        curSub.status = 'completed'
        const nextSub = subs.find((s, idx) => idx > (curSubIdx >= 0 ? curSubIdx : 0) && s.status !== 'completed')
        if (nextSub) {
          nextSub.status = 'live'
          if (nextSub.games[0] && nextSub.games[0].status === 'upcoming') nextSub.games[0].status = 'live'
          nextState.active_sub_match_id = nextSub.id
          nextState.phase_text = nextSub.label
        }
      } else {
        const nextGame = curSub.games.find(g => g.set_number === curGame.set_number + 1)
        if (nextGame) {
          nextGame.status = 'live'
          curSub.current_game = nextGame.set_number
        }
      }
      await persistState(nextState)
      toast('success', `${curSub.label} Game ${curGame.set_number} marked complete.`)
      return
    }

    const sets = nextState.sets ?? []
    const cur = sets.find(s => s.set_number === nextState.current_period)
    if (!cur) return
    if (cur.team_a_points === cur.team_b_points) {
      toast('error', 'Cannot close a tied set. Score the winning point first.')
      return
    }
    cur.winner_side = cur.team_a_points > cur.team_b_points ? 'a' : 'b'
    cur.status = 'completed'
    const nextSet = sets.find(s => s.set_number === cur.set_number + 1)
    if (nextSet) {
      nextSet.status = 'live'
      nextState.current_period = nextSet.set_number
      nextState.phase_text = `${config.periodLabel} ${nextSet.set_number}`
    }
    await persistState(nextState)
    toast('success', `${config.periodLabel} ${cur.set_number} marked complete.`)
  }

  function openFinishDialogWithDefaults(stateArg: LiveMatchState = liveState) {
    const sit = calculateMatchSituation(stateArg, match, config, teamA, teamB)
    const singleMatch =
      !stateArg.is_team_tie &&
      config.mode === 'sets' &&
      (stateArg.best_of ?? config.defaultBestOf) === 1
    let wId = ''
    let sum = ''
    if (stateArg.is_team_tie && stateArg.sub_matches?.length) {
      const subParts = stateArg.sub_matches
        .filter(s => s.status !== 'upcoming' || s.winner_side)
        .map(s => {
          const gA = s.games.filter(g => g.winner_side === 'a').length
          const gB = s.games.filter(g => g.winner_side === 'b').length
          return `${s.label}: ${gA}-${gB}`
        })
        .join(', ')
      if (sit.setsWonA > sit.setsWonB && teamA) {
        wId = teamA.id
        sum = `${teamA.name} won ${sit.setsWonA}-${sit.setsWonB}${subParts ? ` (${subParts})` : ''}`
      } else if (sit.setsWonB > sit.setsWonA && teamB) {
        wId = teamB.id
        sum = `${teamB.name} won ${sit.setsWonB}-${sit.setsWonA}${subParts ? ` (${subParts})` : ''}`
      } else {
        sum = `Tie ${sit.setsWonA}-${sit.setsWonB}${subParts ? ` (${subParts})` : ''}`
      }
    } else if (config.mode === 'sets' && !singleMatch) {
      const setStr = (stateArg.sets ?? [])
        .filter(s => s.status !== 'upcoming' || s.team_a_points > 0 || s.team_b_points > 0)
        .map(s => `${s.team_a_points}-${s.team_b_points}`)
        .join(', ')
      if (sit.setsWonA > sit.setsWonB && teamA) {
        wId = teamA.id
        sum = `${teamA.name} won ${sit.setsWonA}-${sit.setsWonB}${setStr ? ` (${setStr})` : ''}`
      } else if (sit.setsWonB > sit.setsWonA && teamB) {
        wId = teamB.id
        sum = `${teamB.name} won ${sit.setsWonB}-${sit.setsWonA}${setStr ? ` (${setStr})` : ''}`
      }
    } else {
      if (sit.totalScoreA > sit.totalScoreB && teamA) {
        wId = teamA.id
        sum = `${teamA.name} won ${sit.totalScoreA}-${sit.totalScoreB}`
      } else if (sit.totalScoreB > sit.totalScoreA && teamB) {
        wId = teamB.id
        sum = `${teamB.name} won ${sit.totalScoreB}-${sit.totalScoreA}`
      } else {
        sum = `Match drawn ${sit.totalScoreA}-${sit.totalScoreB}`
      }
    }
    setFinishWinnerId(wId)
    setFinishSummary(sum)
    if (!playerOfMatch && playerStats.allPlayers[0]) {
      setPlayerOfMatch(playerStats.allPlayers[0].name)
    }
    setFinishOpen(true)
  }

  async function handleFinishMatch() {
    const nextState: LiveMatchState = structuredClone(liveState)
    nextState.phase_text = 'Full Time'
    const scoreData = buildScoreDataPatch(nextState, finishSummary.trim())
    scoreData.player_of_match = playerOfMatch.trim() || null

    setBusy(true)
    try {
      const { error } = await supabase
        .from('sport_matches')
        .update({
          status: 'completed',
          winner_team_id: finishWinnerId || null,
          score_data: scoreData,
          updated_at: new Date().toISOString(),
        })
        .eq('id', match.id)
      if (error) throw error
      notifyLiveMatchUpdate(match.id, sport.id)
      toast('success', 'Match completed and official scorecard saved!')
      setFinishOpen(false)
      onChanged()
      onClose()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not complete match')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${config.emoji} ${sport.name} Live Scorer · Match #${match.match_number}`}
      wide
    >
      {setupMode ? (
        <div className="space-y-5">
          <div className="rounded-3xl bg-[#0B1E36] p-5 text-white">
            <p className="text-xs uppercase tracking-wider text-amber-300 font-bold">
              {config.emoji} {config.label} Match Setup
            </p>
            <h3 className="mt-1 font-serif text-2xl font-bold">
              {teamA?.name ?? 'Team A'} vs {teamB?.name ?? 'Team B'}
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Configure the live rules for this {sport.name} match before starting point-by-point scoring.
            </p>
          </div>

          {supportsTeamTie && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTeamTieMode(true)}
                className={`flex-1 rounded-2xl border p-3 text-left text-xs transition ${
                  teamTieMode
                    ? 'border-bark bg-bark text-ivory font-bold shadow-sm'
                    : 'border-sand bg-white text-bark hover:bg-sand/40'
                }`}
              >
                <div className="text-sm font-bold">🏓 Team Battle Checklist (Singles &amp; Doubles)</div>
                <p className={`mt-0.5 text-[11px] ${teamTieMode ? 'text-ivory/80' : 'text-bark-soft'}`}>
                  2 Singles + 1 Doubles (or custom) inside one team battle.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setTeamTieMode(false)}
                className={`flex-1 rounded-2xl border p-3 text-left text-xs transition ${
                  !teamTieMode
                    ? 'border-bark bg-bark text-ivory font-bold shadow-sm'
                    : 'border-sand bg-white text-bark hover:bg-sand/40'
                }`}
              >
                <div className="text-sm font-bold">👤 Single Match (1 Contest)</div>
                <p className={`mt-0.5 text-[11px] ${!teamTieMode ? 'text-ivory/80' : 'text-bark-soft'}`}>
                  Score a standalone Best-of-3 / Best-of-5 match.
                </p>
              </button>
            </div>
          )}

          {supportsTeamTie && teamTieMode ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3 rounded-2xl border border-sand bg-cream/40 p-4">
                <Field label="Games per Sub-Match">
                  <select
                    className="input"
                    value={gamesPerSubMatch}
                    onChange={e => setGamesPerSubMatch(Number(e.target.value))}
                  >
                    <option value={1}>1 Game (Single Game)</option>
                    <option value={3}>Best of 3 Games</option>
                    <option value={5}>Best of 5 Games</option>
                  </select>
                </Field>
                <Field label="Points per Game (Doubles)">
                  <input
                    type="number"
                    min={1}
                    className="input"
                    value={pointsPerGame}
                    onChange={e => setPointsPerGame(Math.max(1, Number(e.target.value) || 11))}
                  />
                  <p className="mt-1 text-[11px] text-bark-soft">
                    Singles always caps at max <strong>11 pts</strong> (first to 11 wins).
                  </p>
                </Field>
                <Field label="First Serve">
                  <select
                    className="input"
                    value={servingSide}
                    onChange={e => setServingSide(e.target.value as 'a' | 'b')}
                  >
                    <option value="a">{teamA?.name ?? 'Team A'}</option>
                    <option value="b">{teamB?.name ?? 'Team B'}</option>
                  </select>
                </Field>
              </div>

              {/* Checklist Builder */}
              <div className="rounded-2xl border border-sand bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-serif text-base font-bold text-bark">
                      Team Battle Match Checklist ({subMatchDrafts.length} matches)
                    </h4>
                    <p className="text-xs text-bark-soft">
                      Assign players for each Singles and Doubles match inside this team battle.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => addSubMatchDraft('singles')}
                      className="btn-outline btn-sm text-xs flex items-center gap-1"
                    >
                      <User className="h-3.5 w-3.5" />+ Add Singles
                    </button>
                    <button
                      type="button"
                      onClick={() => addSubMatchDraft('doubles')}
                      className="btn-outline btn-sm text-xs flex items-center gap-1"
                    >
                      <Users className="h-3.5 w-3.5" />+ Add Doubles
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {subMatchDrafts.map((sub, idx) => (
                    <div
                      key={sub.id}
                      className="rounded-2xl border border-sand/80 bg-cream/30 p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-bark text-ivory text-xs font-bold">
                            {idx + 1}
                          </span>
                          <input
                            className="input py-1 px-2.5 text-xs font-bold max-w-[160px]"
                            value={sub.label}
                            onChange={e => updateSubMatchDraft(sub.id, { label: e.target.value })}
                          />
                          <select
                            className="input py-1 px-2 text-xs max-w-[175px]"
                            value={sub.match_type}
                            onChange={e => {
                              const nextType = e.target.value as 'singles' | 'doubles'
                              updateSubMatchDraft(sub.id, {
                                match_type: nextType,
                                points_per_game: getTableTennisSubMatchRule(nextType, pointsPerGame).pointsPerGame,
                              })
                            }}
                          >
                            <option value="singles">👤 Singles (Max 11 pts)</option>
                            <option value="doubles">👥 Doubles (2v2)</option>
                          </select>
                        </div>

                        {subMatchDrafts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSubMatchDraft(sub.id)}
                            className="rounded-full p-1 text-red-600 hover:bg-red-50"
                            title="Remove sub-match"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {/* Team A Players */}
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-bold text-bark flex items-center gap-1.5">
                            <ColourDot colour={teamA?.colour} />
                            {teamA?.name ?? 'Team A'} {sub.match_type === 'doubles' ? 'Pair' : 'Player'}
                          </p>
                          <input
                            list={`tt-roster-a-${match.id}`}
                            className="input py-1.5 text-xs"
                            placeholder={sub.match_type === 'doubles' ? 'Player 1 (optional)' : 'Select or type player'}
                            value={sub.players_a[0] ?? ''}
                            onChange={e => updateSubMatchPlayer(sub.id, 'a', 0, e.target.value)}
                          />
                          {sub.match_type === 'doubles' && (
                            <input
                              list={`tt-roster-a-${match.id}`}
                              className="input py-1.5 text-xs"
                              placeholder="Player 2 (partner)"
                              value={sub.players_a[1] ?? ''}
                              onChange={e => updateSubMatchPlayer(sub.id, 'a', 1, e.target.value)}
                            />
                          )}
                        </div>

                        {/* Team B Players */}
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-bold text-bark flex items-center gap-1.5">
                            <ColourDot colour={teamB?.colour} />
                            {teamB?.name ?? 'Team B'} {sub.match_type === 'doubles' ? 'Pair' : 'Player'}
                          </p>
                          <input
                            list={`tt-roster-b-${match.id}`}
                            className="input py-1.5 text-xs"
                            placeholder={sub.match_type === 'doubles' ? 'Player 1 (optional)' : 'Select or type player'}
                            value={sub.players_b[0] ?? ''}
                            onChange={e => updateSubMatchPlayer(sub.id, 'b', 0, e.target.value)}
                          />
                          {sub.match_type === 'doubles' && (
                            <input
                              list={`tt-roster-b-${match.id}`}
                              className="input py-1.5 text-xs"
                              placeholder="Player 2 (partner)"
                              value={sub.players_b[1] ?? ''}
                              onChange={e => updateSubMatchPlayer(sub.id, 'b', 1, e.target.value)}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <datalist id={`tt-roster-a-${match.id}`}>
                  {rosterA.map(n => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
                <datalist id={`tt-roster-b-${match.id}`}>
                  {rosterB.map(n => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
            </div>
          ) : config.mode === 'sets' ? (
            <div className="grid gap-4 sm:grid-cols-2 rounded-2xl border border-sand bg-cream/40 p-4">
              <Field label="Match Format">
                <select
                  className="input"
                  value={bestOf}
                  onChange={e => setBestOf(Number(e.target.value))}
                >
                  <option value={1}>Single Match (No Sets · Points Only)</option>
                  <option value={3}>Best of 3 {config.periodLabel}s</option>
                  <option value={5}>Best of 5 {config.periodLabel}s</option>
                </select>
              </Field>

              <Field label={bestOf === 1 ? 'Target Points to Win' : `Points per ${config.periodLabel}`}>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={pointsPerSet}
                  onChange={e => setPointsPerSet(Math.max(1, Number(e.target.value) || 25))}
                />
              </Field>

              {bestOf > 1 && (
                <Field label={`Deciding ${config.periodLabel} Points`}>
                  <input
                    type="number"
                    min={1}
                    className="input"
                    value={decidingSetPoints}
                    onChange={e => setDecidingSetPoints(Math.max(1, Number(e.target.value) || 15))}
                  />
                </Field>
              )}

              {config.hasServe && (
                <Field label="First Serve">
                  <select
                    className="input"
                    value={servingSide}
                    onChange={e => setServingSide(e.target.value as 'a' | 'b')}
                  >
                    <option value="a">{teamA?.name ?? 'Team A'}</option>
                    <option value="b">{teamB?.name ?? 'Team B'}</option>
                  </select>
                </Field>
              )}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 rounded-2xl border border-sand bg-cream/40 p-4">
              <Field label={`Number of ${config.periodLabel}s`}>
                <select
                  className="input"
                  value={periodsCount}
                  onChange={e => setPeriodsCount(Number(e.target.value))}
                >
                  <option value={2}>2 {config.periodLabel}s (1st / 2nd)</option>
                  <option value={3}>3 {config.periodLabel}s</option>
                  <option value={4}>4 {config.periodLabel}s (Q1 – Q4)</option>
                </select>
              </Field>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-3 border-t border-sand">
            {hasSavedLiveState ? (
              <>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setSetupMode(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-outline text-red-700"
                  onClick={() => void handleStartLiveScoring()}
                  disabled={busy}
                >
                  Reset Match (0-0)
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleApplyRulesKeepScore()}
                  disabled={busy}
                >
                  <Sparkles className="h-4 w-4" />
                  {busy ? 'Saving...' : 'Apply Rules (Keep Score)'}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleStartLiveScoring()}
                disabled={busy}
              >
                <Sparkles className="h-4 w-4" />
                {busy ? 'Starting...' : 'Start Live Scoring'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* LIVE SCOREBOARD HEADER */}
          <div className="rounded-3xl bg-[#0B1E36] p-4 text-white shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-700/60 text-xs">
              <span className="font-semibold text-slate-300">
                {config.emoji} {sport.name} · {match.round_name}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSetupMode(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
                >
                  <Settings2 className="h-3 w-3" />
                  Rules
                </button>
                {config.hasServe && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleServe()}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/30"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    Switch Serve
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || !(liveState.events?.length)}
                  onClick={() => void handleUndoLastPlay()}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20 disabled:opacity-40"
                >
                  <RotateCcw className="h-3 w-3" />
                  Undo
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openFinishDialogWithDefaults()}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
                >
                  <CheckCircle className="h-3 w-3" />
                  Finish Match
                </button>
              </div>
            </div>

            <div className="my-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <ColourDot colour={teamA?.colour} />
                  <span className="font-bold text-sm sm:text-base truncate">
                    {teamA?.name ?? 'Team A'}
                  </span>
                  {config.hasServe && liveState.serving_side === 'a' && (
                    <span className="text-xs" title="Serving">{config.emoji}</span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-sans text-3xl sm:text-4xl font-black text-[#2dd4bf]">
                    {isSingleMatchPoints
                      ? situation.currentSet?.team_a_points ?? situation.totalScoreA
                      : config.mode === 'sets'
                      ? situation.setsWonA
                      : situation.totalScoreA}
                  </span>
                  {config.mode === 'sets' && !isSingleMatchPoints && situation.currentSet && (
                    <span className="rounded-lg bg-slate-800 px-2.5 py-0.5 text-xl font-black text-white">
                      {situation.currentSet.team_a_points}
                    </span>
                  )}
                </div>
              </div>

              <div className="text-center">
                <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[10px] font-bold uppercase text-amber-300">
                  {isTeamTie && activeSubMatch
                    ? `${activeSubMatch.label} · G${activeSubMatch.current_game}`
                    : isSingleMatchPoints
                    ? 'Single Match'
                    : config.mode === 'sets' && situation.currentSet
                    ? `${config.periodLabel} ${situation.currentSet.set_number}`
                    : liveState.phase_text}
                </span>
                {isTeamTie && activeSubMatch && (
                  <p className="mt-1 text-[10px] text-slate-300">
                    {activeSubMatch.players_a.join(' & ') || teamA?.name} vs{' '}
                    {activeSubMatch.players_b.join(' & ') || teamB?.name}
                  </p>
                )}
              </div>

              <div className="text-right">
                <div className="flex items-center justify-end gap-1.5">
                  {config.hasServe && liveState.serving_side === 'b' && (
                    <span className="text-xs" title="Serving">{config.emoji}</span>
                  )}
                  <span className="font-bold text-sm sm:text-base truncate">
                    {teamB?.name ?? 'Team B'}
                  </span>
                  <ColourDot colour={teamB?.colour} />
                </div>
                <div className="mt-1 flex items-baseline justify-end gap-2">
                  {config.mode === 'sets' && !isSingleMatchPoints && situation.currentSet && (
                    <span className="rounded-lg bg-slate-800 px-2.5 py-0.5 text-xl font-black text-white">
                      {situation.currentSet.team_b_points}
                    </span>
                  )}
                  <span className="font-sans text-3xl sm:text-4xl font-black text-[#2dd4bf]">
                    {isSingleMatchPoints
                      ? situation.currentSet?.team_b_points ?? situation.totalScoreB
                      : config.mode === 'sets'
                      ? situation.setsWonB
                      : situation.totalScoreB}
                  </span>
                </div>
              </div>
            </div>

            <p className="text-xs font-semibold text-amber-300 text-center">
              {situation.situationText}
            </p>
          </div>

          {/* TEAM TIE SUB-MATCH CHECKLIST STRIP */}
          {isTeamTie && liveState.sub_matches && (
            <div className="rounded-2xl border border-sand bg-white p-3 shadow-soft space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-bark">
                  Team Battle Checklist ({liveState.sub_matches.filter(s => s.status === 'completed').length}/
                  {liveState.sub_matches.length} completed)
                </span>
                <button
                  type="button"
                  onClick={() => setSetupMode(true)}
                  className="text-xs font-semibold text-terracotta-deep hover:underline"
                >
                  + Edit Checklist / Players
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {liveState.sub_matches.map(sub => {
                  const isActive = sub.id === activeSubMatch?.id
                  const gA = sub.games.filter(g => g.winner_side === 'a').length
                  const gB = sub.games.filter(g => g.winner_side === 'b').length
                  const curG = sub.games.find(g => g.set_number === sub.current_game)
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSelectSubMatch(sub.id)}
                      className={`rounded-2xl border p-2.5 text-left text-xs transition ${
                        isActive
                          ? 'border-bark bg-bark text-ivory shadow-sm'
                          : sub.status === 'completed'
                          ? 'border-emerald-300 bg-emerald-50/70 text-bark'
                          : 'border-sand bg-cream/40 text-bark hover:bg-sand/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold truncate">
                          {sub.status === 'completed' ? '✅' : isActive ? '🔴' : '⏳'} {sub.order}. {sub.label}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            isActive ? 'bg-white/20 text-ivory' : 'bg-white text-bark-soft'
                          }`}
                        >
                          {gA}-{gB}
                        </span>
                      </div>
                      <p
                        className={`mt-1 truncate text-[10px] ${
                          isActive ? 'text-ivory/80' : 'text-bark-soft'
                        }`}
                      >
                        {sub.players_a.length || sub.players_b.length
                          ? `${sub.players_a.join(' & ') || 'TBD'} vs ${sub.players_b.join(' & ') || 'TBD'}`
                          : sub.match_type === 'doubles'
                          ? `Doubles (${sub.points_per_game || 11} pts)`
                          : `Singles (Max ${Math.min(11, sub.points_per_game || 11)} pts)`}
                      </p>
                      {curG && (sub.status === 'live' || gA > 0 || gB > 0) && (
                        <p className={`mt-0.5 text-[10px] font-semibold ${isActive ? 'text-amber-300' : 'text-terracotta-deep'}`}>
                          G{curG.set_number}: {curG.team_a_points}-{curG.team_b_points}
                        </p>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* SET / PERIOD SELECTOR BAR */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sand bg-cream/40 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {isTeamTie && activeSubMatch
                ? activeSubMatch.games.map(g => (
                    <button
                      key={g.set_number}
                      type="button"
                      onClick={() => void handleSelectSetOrPeriod(g.set_number)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                        activeSubMatch.current_game === g.set_number
                          ? 'bg-bark text-ivory'
                          : g.winner_side
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-white text-bark hover:bg-sand/50'
                      }`}
                    >
                      G{g.set_number}: {g.team_a_points}-{g.team_b_points}
                    </button>
                  ))
                : config.mode === 'sets'
                ? (liveState.sets ?? []).map(s => (
                    <button
                      key={s.set_number}
                      type="button"
                      onClick={() => void handleSelectSetOrPeriod(s.set_number)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                        liveState.current_period === s.set_number
                          ? 'bg-bark text-ivory'
                          : s.winner_side
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-white text-bark hover:bg-sand/50'
                      }`}
                    >
                      {isSingleMatchPoints
                        ? `Match: ${s.team_a_points}-${s.team_b_points}`
                        : `S${s.set_number}: ${s.team_a_points}-${s.team_b_points}`}
                    </button>
                  ))
                : (liveState.period_scores ?? []).map(p => (
                    <button
                      key={p.period}
                      type="button"
                      onClick={() => void handleSelectSetOrPeriod(p.period)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                        liveState.current_period === p.period
                          ? 'bg-bark text-ivory'
                          : 'bg-white text-bark hover:bg-sand/50'
                      }`}
                    >
                      {p.label} ({p.team_a}-{p.team_b})
                    </button>
                  ))}
            </div>

            {((isTeamTie && activeSubMatch && situation.currentSet?.status === 'live') ||
              (config.mode === 'sets' && !isSingleMatchPoints && !isTeamTie && situation.currentSet?.status === 'live')) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCompleteCurrentSetManually()}
                className="btn-outline btn-sm text-[11px] py-1"
              >
                End {isTeamTie ? `Game ${situation.currentSet?.set_number}` : `${config.periodLabel} ${situation.currentSet?.set_number}`} &rarr;
              </button>
            )}
          </div>

          {/* DUAL TEAM 1-TAP SCORING CONSOLE */}
          <div className="grid gap-4 md:grid-cols-2">
            {(
              [
                {
                  side: 'a' as const,
                  team: teamA,
                  roster: rosterA,
                  player: playerA,
                  setPlayer: setPlayerA,
                  assist: assistA,
                  setAssist: setAssistA,
                  timeouts: liveState.timeouts_a ?? 0,
                },
                {
                  side: 'b' as const,
                  team: teamB,
                  roster: rosterB,
                  player: playerB,
                  setPlayer: setPlayerB,
                  assist: assistB,
                  setAssist: setAssistB,
                  timeouts: liveState.timeouts_b ?? 0,
                },
              ] as const
            ).map(pane => (
              <div
                key={pane.side}
                className="rounded-3xl border border-sand bg-white p-4 shadow-soft space-y-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-sand/50 pb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ColourDot colour={pane.team?.colour} />
                    <h4 className="font-serif text-base font-bold text-bark truncate">
                      {pane.team?.name ?? (pane.side === 'a' ? 'Team A' : 'Team B')}
                    </h4>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickAdjust(pane.side, -1)}
                      className="rounded-full border border-sand p-1 text-bark-soft hover:bg-red-50 hover:text-red-700"
                      title="Subtract 1 point (correction)"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickAdjust(pane.side, 1)}
                      className="rounded-full border border-sand p-1 text-bark-soft hover:bg-emerald-50 hover:text-emerald-700"
                      title="Quick +1 point without commentary"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Player attribution selector */}
                <div className="space-y-2">
                  <Field label="Player (optional — tap to credit)">
                    <input
                      list={`roster-${pane.side}-${match.id}`}
                      className="input text-xs py-1.5"
                      placeholder="Team point (or pick/type player)"
                      value={pane.player}
                      onChange={e => pane.setPlayer(e.target.value)}
                    />
                    <datalist id={`roster-${pane.side}-${match.id}`}>
                      {pane.roster.map(name => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </Field>

                  {(() => {
                    const assigned = activeSubMatch
                      ? pane.side === 'a'
                        ? activeSubMatch.players_a
                        : activeSubMatch.players_b
                      : []
                    const orderedChips = Array.from(new Set([...assigned, ...pane.roster]))
                    return orderedChips.length > 0 ? (
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {orderedChips.slice(0, 8).map(name => {
                          const isAssigned = assigned.includes(name)
                          return (
                            <button
                              key={name}
                              type="button"
                              onClick={() => pane.setPlayer(pane.player === name ? '' : name)}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                                pane.player === name
                                  ? 'bg-bark text-ivory'
                                  : isAssigned
                                  ? 'bg-saffron-soft text-bark ring-1 ring-saffron/60'
                                  : 'bg-cream text-bark-soft hover:bg-sand/70'
                              }`}
                            >
                              {isAssigned ? `★ ${name}` : name}
                            </button>
                          )
                        })}
                      </div>
                    ) : null
                  })()}

                  {config.actions.some(a => a.supportsAssist) && (
                    <input
                      list={`roster-${pane.side}-${match.id}`}
                      className="input text-xs py-1"
                      placeholder="Assist by (optional)"
                      value={pane.assist}
                      onChange={e => pane.setAssist(e.target.value)}
                    />
                  )}
                </div>

                {/* Action buttons */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {config.actions.map(act => (
                    <button
                      key={act.type}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRecordAction(pane.side, act)}
                      className={`rounded-2xl px-3 py-2.5 text-xs font-bold shadow-xs transition active:scale-95 disabled:opacity-50 ${act.badgeClass}`}
                    >
                      {act.label}
                    </button>
                  ))}

                  {config.hasTimeouts && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTimeout(pane.side)}
                      className="rounded-2xl border border-sand bg-cream/70 px-3 py-2.5 text-xs font-bold text-bark hover:bg-sand/60 flex items-center justify-center gap-1"
                    >
                      <PauseCircle className="h-3.5 w-3.5 text-terracotta" />
                      Timeout ({pane.timeouts})
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* LIVE COMMENTARY MINI FEED */}
          <div className="rounded-2xl border border-sand bg-cream/30 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-bark">
              <span>Live Play-by-Play ({liveState.events?.length ?? 0} plays)</span>
              <span className="text-[11px] font-normal text-bark-soft">Auto-syncs to public scorecard</span>
            </div>
            {!(liveState.events?.length) ? (
              <p className="text-xs text-bark-soft italic">
                Tap any scoring button above to record the first play!
              </p>
            ) : (
              <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs">
                {[...(liveState.events ?? [])].reverse().slice(0, 12).map(ev => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5 border border-sand/60"
                  >
                    <span className="truncate text-bark">
                      <strong>[{ev.period_label}]</strong> {ev.commentary}
                    </span>
                    <span className="font-bold text-terracotta-deep shrink-0">
                      {ev.score_a_after}-{ev.score_b_after}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FINISH MATCH DIALOG */}
      <Modal
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        title="Complete Match & Save Official Scorecard"
      >
        <div className="space-y-4">
          <Field label="Official Match Winner">
            <select
              className="input font-semibold"
              value={finishWinnerId}
              onChange={e => setFinishWinnerId(e.target.value)}
            >
              <option value="">— Draw / No Winner —</option>
              {teamA && <option value={teamA.id}>🏆 {teamA.name}</option>}
              {teamB && <option value={teamB.id}>🏆 {teamB.name}</option>}
            </select>
          </Field>

          <Field label="Result Summary">
            <input
              className="input"
              value={finishSummary}
              onChange={e => setFinishSummary(e.target.value)}
              placeholder="e.g. Tigers won 2-1 (25-21, 22-25, 15-11)"
            />
          </Field>

          <Field label="Player of the Match (optional)">
            <input
              className="input"
              value={playerOfMatch}
              onChange={e => setPlayerOfMatch(e.target.value)}
              placeholder="e.g. Arjun (14 pts, 4 aces)"
            />
          </Field>

          <div className="flex justify-end gap-3 pt-3 border-t border-sand">
            <button
              type="button"
              className="btn-outline"
              onClick={() => setFinishOpen(false)}
              disabled={busy}
            >
              Keep Scoring
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleFinishMatch()}
              disabled={busy}
            >
              <Trophy className="h-4 w-4" />
              {busy ? 'Saving...' : 'Confirm & Finish Match'}
            </button>
          </div>
        </div>
      </Modal>
    </Modal>
  )
}
