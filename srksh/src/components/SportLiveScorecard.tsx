import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  RotateCw,
  Calendar,
  MapPin,
  Clock,
  TrendingUp,
  BarChart2,
  Printer,
  Trophy,
  Sparkles,
  Award,
  Activity,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Participant, Sport, SportMatch, Team } from '../types'
import { Modal, ColourDot, Spinner } from './ui'
import {
  calculateActionBreakdown,
  calculateMatchSituation,
  calculatePlayerStatsFromEvents,
  detectSportKind,
  getCustomSubMatchPoints,
  getSportConfig,
  normalizeLiveState,
  subscribeLiveMatchUpdates,
  summarizeCustomSubMatches,
} from '../lib/sportScorecard'

interface SportLiveScorecardProps {
  open: boolean
  onClose: () => void
  match: SportMatch
  sport?: Sport
  sportName?: string
  teams: Team[]
  participants?: Participant[]
}

function PlayerAvatar({
  name,
  colour,
  emoji,
}: {
  name: string
  colour?: string | null
  emoji: string
}) {
  const initials = (name || '?')
    .split(' ')
    .filter(Boolean)
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white shadow-md font-bold text-xs ring-2 ring-white/20 select-none"
      style={{
        background: colour
          ? `linear-gradient(135deg, ${colour}, #1e293b)`
          : 'linear-gradient(135deg, #0284c7, #0f172a)',
      }}
    >
      <span>{initials || emoji}</span>
      <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-[9px] text-white ring-1 ring-white/60">
        {emoji}
      </span>
    </div>
  )
}

export default function SportLiveScorecard({
  open,
  onClose,
  match,
  sport,
  sportName,
  teams,
  participants = [],
}: SportLiveScorecardProps) {
  const teamA = teams.find(t => t.id === match.team_a_id)
  const teamB = teams.find(t => t.id === match.team_b_id)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [liveMatch, setLiveMatch] = useState<SportMatch>(match)
  const [activeTab, setActiveTab] = useState<'info' | 'live' | 'scorecard' | 'charts'>('live')
  const [selectedTeamSide, setSelectedTeamSide] = useState<'a' | 'b'>('a')
  const [probViewMode, setProbViewMode] = useState<'% View' | 'Number View'>('% View')
  const [chartPeriodFilter, setChartPeriodFilter] = useState<number | 'all'>('all')

  const resolvedSportName = sport?.name || sportName || 'Match'

  useEffect(() => {
    setLiveMatch(match)
  }, [match])

  const loadData = useCallback(async () => {
    try {
      const { data: sm } = await supabase
        .from('sport_matches')
        .select('*')
        .eq('id', match.id)
        .maybeSingle()
      if (sm) {
        setLiveMatch(sm as SportMatch)
      }
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }, [match.id])

  const handleManualRefresh = async () => {
    setRefreshing(true)
    await loadData()
    setTimeout(() => setRefreshing(false), 350)
  }

  useEffect(() => {
    if (!open) return
    void loadData()

    const channel = supabase
      .channel(`sport_live_${match.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sport_matches', filter: `id=eq.${match.id}` },
        payload => {
          if (payload.new) {
            setLiveMatch(payload.new as SportMatch)
          }
          void loadData()
        }
      )
      .subscribe()

    const pollTimer = setInterval(() => {
      void loadData()
    }, 2000)

    const unsubscribeBroadcast = subscribeLiveMatchUpdates(({ matchId }) => {
      if (matchId === match.id) void loadData()
    })

    return () => {
      clearInterval(pollTimer)
      unsubscribeBroadcast()
      void supabase.removeChannel(channel)
    }
  }, [open, match.id, loadData])

  const sportKind = useMemo(
    () => detectSportKind(resolvedSportName, sport?.category, liveMatch.score_data),
    [resolvedSportName, sport?.category, liveMatch.score_data]
  )
  const config = useMemo(() => getSportConfig(sportKind), [sportKind])
  const liveState = useMemo(() => normalizeLiveState(liveMatch, sportKind), [liveMatch, sportKind])
  const situation = useMemo(
    () => calculateMatchSituation(liveState, liveMatch, config, teamA, teamB),
    [liveState, liveMatch, config, teamA, teamB]
  )

  const eventsChronological = useMemo(() => liveState.events ?? [], [liveState.events])
  const eventsLatestFirst = useMemo(() => [...eventsChronological].reverse(), [eventsChronological])

  const playerStats = useMemo(
    () => calculatePlayerStatsFromEvents(eventsChronological, config, teamA, teamB),
    [eventsChronological, config, teamA, teamB]
  )

  const actionBreakdown = useMemo(
    () => calculateActionBreakdown(eventsChronological, config),
    [eventsChronological, config]
  )

  const recentEvents = useMemo(() => eventsChronological.slice(-12), [eventsChronological])

  // Squad list for selected team in Scorecard tab
  const displayedTeam = selectedTeamSide === 'a' ? teamA : teamB
  const displayedPlayerStats =
    selectedTeamSide === 'a' ? playerStats.teamAPlayers : playerStats.teamBPlayers

  const squadRoster = useMemo(() => {
    if (!displayedTeam) return []
    const sportParts = participants.filter(
      p => p.team_id === displayedTeam.id && (!sport || p.sport_id === sport.id)
    )
    if (sportParts.length > 0) {
      return sportParts.map(p => ({ id: p.id, name: p.player_name }))
    }
    const members = displayedTeam.team_members ?? []
    const hasCap = members.some(
      m => m.name.trim().toLowerCase() === displayedTeam.captain_name.trim().toLowerCase()
    )
    const list = hasCap
      ? members.map(m => ({ id: m.id, name: m.name }))
      : [
          { id: `cap-${displayedTeam.id}`, name: `${displayedTeam.captain_name} (C)` },
          ...members.map(m => ({ id: m.id, name: m.name })),
        ]
    return list
  }, [displayedTeam, participants, sport])

  // Chart data: Worm progression
  const wormPoints = useMemo(() => {
    const filtered =
      chartPeriodFilter === 'all'
        ? eventsChronological
        : eventsChronological.filter(e => e.period === chartPeriodFilter)

    const pts: Array<{ step: number; a: number; b: number; label: string }> = [
      { step: 0, a: 0, b: 0, label: 'Start' },
    ]
    let cumA = 0
    let cumB = 0
    filtered.forEach((ev, idx) => {
      if (chartPeriodFilter === 'all') {
        if (ev.team_side === 'a') cumA += ev.points_delta || 0
        else cumB += ev.points_delta || 0
        pts.push({
          step: idx + 1,
          a: cumA,
          b: cumB,
          label: `${ev.period_label} · ${ev.action_label}`,
        })
      } else {
        pts.push({
          step: idx + 1,
          a: ev.score_a_after,
          b: ev.score_b_after,
          label: `${ev.period_label} · ${ev.action_label}`,
        })
      }
    })
    return pts
  }, [eventsChronological, chartPeriodFilter])

  const maxWormVal = useMemo(() => {
    const maxP = wormPoints.reduce((m, p) => Math.max(m, p.a, p.b), 0)
    return Math.max(maxP, config.mode === 'sets' ? config.defaultPointsPerSet || 25 : 10)
  }, [wormPoints, config])

  const isResultOnly =
    Boolean(config.resultOnly) || liveMatch.score_data?.scoring_type === 'custom'
  const effectiveTab = isResultOnly ? 'info' : activeTab
  const customSubResults = liveMatch.score_data?.custom_sub_results ?? []
  const { ptsA: customWinsA, ptsB: customWinsB, decidedCount } =
    summarizeCustomSubMatches(customSubResults)
  const hasCustomSubs = decidedCount > 0
  const sets = liveState.sets ?? []
  const periods = liveState.period_scores ?? []
  const isTeamTie =
    Boolean(liveState.is_team_tie) &&
    Array.isArray(liveState.sub_matches) &&
    liveState.sub_matches.length > 0
  const subMatches = liveState.sub_matches ?? []
  const activeSubMatch = isTeamTie
    ? subMatches.find(sm => sm.id === liveState.active_sub_match_id) ??
      subMatches.find(sm => sm.status === 'live') ??
      subMatches[0] ??
      null
    : null
  const displayedSets = isTeamTie && activeSubMatch ? activeSubMatch.games : sets
  const isSingleMatchPoints =
    !isTeamTie &&
    config.mode === 'sets' &&
    (liveState.best_of ?? config.defaultBestOf) === 1
  const actionMap = useMemo(() => new Map(config.actions.map(a => [a.type, a])), [config.actions])

  const svgWidth = 620
  const svgHeight = 220
  const padL = 40
  const padR = 20
  const padT = 20
  const padB = 30
  const chartW = svgWidth - padL - padR
  const chartH = svgHeight - padT - padB

  const colorA = teamA?.colour || '#0284c7'
  const colorB = teamB?.colour || '#dc2626'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${config.emoji} ${resolvedSportName} · Match #${liveMatch.match_number}`}
      wide
    >
      {loading ? (
        <div className="py-12 text-center">
          <Spinner />
          <p className="mt-2 text-sm text-bark-soft">Loading live {resolvedSportName} scorecard...</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* ========================================================= */}
          {/* 1. HERO HEADER (CRICBUZZ MODERN NAVY THEME)               */}
          {/* ========================================================= */}
          <div className="rounded-3xl bg-[#0B1E36] p-5 text-white shadow-xl border border-slate-800">
            {/* Top Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/60 pb-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-300 font-medium truncate max-w-xs sm:max-w-md">
                  {config.emoji} {resolvedSportName} · {liveMatch.round_name} · Match #{liveMatch.match_number}
                </span>
                {liveMatch.status === 'live' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white animate-pulse">
                    <span className="h-2 w-2 rounded-full bg-white" />
                    LIVE
                  </span>
                ) : liveMatch.status === 'completed' ? (
                  <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold uppercase text-white">
                    Final
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-700 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                    Scheduled
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <div
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300"
                  title="Scores update automatically without clicking refresh"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span>Live Auto-Sync</span>
                </div>

                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => void handleManualRefresh()}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-600 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-white/20 active:scale-95 transition cursor-pointer"
                  title="Sync latest score immediately"
                >
                  <RotateCw className={`h-3 w-3 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
                  <span className="hidden sm:inline">{refreshing ? 'Syncing...' : 'Sync'}</span>
                </button>
              </div>
            </div>

            {/* Middle Main Row: Big Head-to-Head Score Display */}
            <div className="my-4 grid items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
              {/* Team A */}
              <div className="flex items-center gap-3.5">
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white font-bold text-lg shadow-lg ring-2 ring-white/20"
                  style={{ backgroundColor: colorA }}
                >
                  {teamA?.name?.slice(0, 2).toUpperCase() || 'A'}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-sans text-lg sm:text-xl font-black text-white truncate">
                      {teamA?.name ?? 'Team A'}
                    </h3>
                    {config.hasServe && liveState.serving_side === 'a' && liveMatch.status === 'live' && (
                      <span
                        className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-300"
                        title="Currently Serving"
                      >
                        {config.emoji} Serving
                      </span>
                    )}
                    {liveMatch.winner_team_id && liveMatch.winner_team_id === teamA?.id && (
                      <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
                    )}
                  </div>

                  {isResultOnly ? (
                    <div className="flex items-baseline gap-2 mt-1">
                      <span
                        className={`rounded-xl px-3 py-1 font-sans text-2xl sm:text-3xl font-black tracking-tight ${
                          (hasCustomSubs ? customWinsA > customWinsB : liveMatch.winner_team_id === teamA?.id)
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : (hasCustomSubs ? customWinsB > customWinsA : liveMatch.winner_team_id === teamB?.id)
                            ? 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                            : liveMatch.status === 'completed' || hasCustomSubs
                            ? 'bg-slate-800 text-amber-200 border border-slate-700'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {hasCustomSubs
                          ? customWinsA > customWinsB
                            ? `WIN (${customWinsA}-${customWinsB})`
                            : customWinsB > customWinsA
                            ? `LOSE (${customWinsA}-${customWinsB})`
                            : `SPLIT (${customWinsA}-${customWinsB})`
                          : liveMatch.winner_team_id === teamA?.id
                          ? 'WIN'
                          : liveMatch.winner_team_id === teamB?.id
                          ? 'LOSE'
                          : liveMatch.status === 'completed'
                          ? 'DRAW'
                          : liveMatch.status === 'live'
                          ? 'IN PLAY'
                          : 'PENDING'}
                      </span>
                    </div>
                  ) : config.mode === 'sets' && !isSingleMatchPoints ? (
                    <div className="flex items-baseline gap-2.5 mt-0.5">
                      <span className="font-sans text-4xl sm:text-5xl font-black tracking-tight text-[#2dd4bf]">
                        {situation.setsWonA}
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {isTeamTie
                          ? situation.setsWonA === 1
                            ? 'Match'
                            : 'Matches'
                          : situation.setsWonA === 1
                          ? config.periodLabel
                          : `${config.periodLabel}s`}
                      </span>
                      {situation.currentSet && (
                        <span className="ml-1 rounded-lg bg-slate-800/90 border border-slate-700 px-2.5 py-0.5 text-lg font-extrabold text-white">
                          {situation.currentSet.team_a_points}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="font-sans text-4xl sm:text-5xl font-black tracking-tight text-[#2dd4bf]">
                        {isSingleMatchPoints
                          ? situation.currentSet?.team_a_points ?? situation.totalScoreA
                          : situation.totalScoreA}
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {config.scoringType === 'football' ? 'Goals' : 'Points'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Center VS & Set/Period Pills */}
              <div className="flex flex-col items-center justify-center text-center px-2">
                <span className="rounded-full bg-slate-800 border border-slate-700 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-slate-300">
                  {isResultOnly
                    ? liveMatch.round_name
                    : isTeamTie && activeSubMatch
                    ? `${activeSubMatch.label} · G${situation.currentSet?.set_number ?? 1}`
                    : isSingleMatchPoints
                    ? 'Single Match'
                    : config.mode === 'sets' && situation.currentSet
                    ? `${config.periodLabel} ${situation.currentSet.set_number}`
                    : liveState.phase_text || config.label}
                </span>

                {isTeamTie ? (
                  <div className="mt-2 flex flex-col items-center gap-1.5">
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {subMatches.map(sm => {
                        const isLiveSub = activeSubMatch?.id === sm.id && liveMatch.status === 'live'
                        const gWonA = sm.games.filter(g => g.winner_side === 'a').length
                        const gWonB = sm.games.filter(g => g.winner_side === 'b').length
                        const hasActivity =
                          sm.status !== 'upcoming' ||
                          sm.games.some(g => g.team_a_points > 0 || g.team_b_points > 0)
                        return (
                          <span
                            key={sm.id}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              isLiveSub
                                ? 'bg-red-500/20 text-red-200 border border-red-400/40'
                                : sm.winner_side
                                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {sm.label}:{' '}
                            {hasActivity ? `${gWonA}-${gWonB}` : '—'}
                          </span>
                        )
                      })}
                    </div>
                    {activeSubMatch &&
                      (activeSubMatch.players_a.length > 0 ||
                        activeSubMatch.players_b.length > 0) && (
                        <span className="text-[11px] text-slate-300 font-medium">
                          {activeSubMatch.players_a.filter(Boolean).join(' & ') ||
                            teamA?.name ||
                            'Team A'}{' '}
                          vs{' '}
                          {activeSubMatch.players_b.filter(Boolean).join(' & ') ||
                            teamB?.name ||
                            'Team B'}
                        </span>
                      )}
                  </div>
                ) : isSingleMatchPoints ? (
                  <span className="mt-2 rounded-md bg-slate-800 text-slate-300 border border-slate-700 px-2.5 py-0.5 text-[11px] font-bold">
                    Target: {situation.currentSet?.target_points ?? liveState.points_per_set ?? config.defaultPointsPerSet} pts
                  </span>
                ) : (
                  config.mode === 'sets' && sets.length > 0 && (
                    <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                      {sets
                        .filter(s => s.status !== 'upcoming' || s.team_a_points > 0 || s.team_b_points > 0)
                        .map(s => (
                          <span
                            key={s.set_number}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              s.status === 'live'
                                ? 'bg-red-500/20 text-red-200 border border-red-400/40'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {s.team_a_points}-{s.team_b_points}
                          </span>
                        ))}
                    </div>
                  )
                )}

                {config.scoringType === 'football' &&
                  liveMatch.score_data?.penalty_shootout &&
                  (liveMatch.score_data.penalty_shootout.team_a !== '' ||
                    liveMatch.score_data.penalty_shootout.team_b !== '') && (
                    <span className="mt-1.5 text-[11px] font-bold text-amber-300">
                      Pens: {liveMatch.score_data.penalty_shootout.team_a} -{' '}
                      {liveMatch.score_data.penalty_shootout.team_b}
                    </span>
                  )}
              </div>

              {/* Team B */}
              <div className="flex items-center gap-3.5 md:flex-row-reverse md:text-right">
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white font-bold text-lg shadow-lg ring-2 ring-white/20"
                  style={{ backgroundColor: colorB }}
                >
                  {teamB?.name?.slice(0, 2).toUpperCase() || 'B'}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap md:justify-end">
                    {liveMatch.winner_team_id && liveMatch.winner_team_id === teamB?.id && (
                      <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
                    )}
                    {config.hasServe && liveState.serving_side === 'b' && liveMatch.status === 'live' && (
                      <span
                        className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-300"
                        title="Currently Serving"
                      >
                        {config.emoji} Serving
                      </span>
                    )}
                    <h3 className="font-sans text-lg sm:text-xl font-black text-white truncate">
                      {teamB?.name ?? 'Team B'}
                    </h3>
                  </div>

                  {isResultOnly ? (
                    <div className="flex items-baseline gap-2 mt-1 md:justify-end">
                      <span
                        className={`rounded-xl px-3 py-1 font-sans text-2xl sm:text-3xl font-black tracking-tight ${
                          (hasCustomSubs ? customWinsB > customWinsA : liveMatch.winner_team_id === teamB?.id)
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : (hasCustomSubs ? customWinsA > customWinsB : liveMatch.winner_team_id === teamA?.id)
                            ? 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                            : liveMatch.status === 'completed' || hasCustomSubs
                            ? 'bg-slate-800 text-amber-200 border border-slate-700'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {hasCustomSubs
                          ? customWinsB > customWinsA
                            ? `WIN (${customWinsB}-${customWinsA})`
                            : customWinsA > customWinsB
                            ? `LOSE (${customWinsB}-${customWinsA})`
                            : `SPLIT (${customWinsB}-${customWinsA})`
                          : liveMatch.winner_team_id === teamB?.id
                          ? 'WIN'
                          : liveMatch.winner_team_id === teamA?.id
                          ? 'LOSE'
                          : liveMatch.status === 'completed'
                          ? 'DRAW'
                          : liveMatch.status === 'live'
                          ? 'IN PLAY'
                          : 'PENDING'}
                      </span>
                    </div>
                  ) : config.mode === 'sets' && !isSingleMatchPoints ? (
                    <div className="flex items-baseline gap-2.5 mt-0.5 md:justify-end">
                      {situation.currentSet && (
                        <span className="mr-1 rounded-lg bg-slate-800/90 border border-slate-700 px-2.5 py-0.5 text-lg font-extrabold text-white">
                          {situation.currentSet.team_b_points}
                        </span>
                      )}
                      <span className="font-sans text-4xl sm:text-5xl font-black tracking-tight text-[#2dd4bf]">
                        {situation.setsWonB}
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {isTeamTie
                          ? situation.setsWonB === 1
                            ? 'Match'
                            : 'Matches'
                          : situation.setsWonB === 1
                          ? config.periodLabel
                          : `${config.periodLabel}s`}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-baseline gap-2 mt-0.5 md:justify-end">
                      <span className="font-sans text-4xl sm:text-5xl font-black tracking-tight text-[#2dd4bf]">
                        {isSingleMatchPoints
                          ? situation.currentSet?.team_b_points ?? situation.totalScoreB
                          : situation.totalScoreB}
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {config.scoringType === 'football' ? 'Goals' : 'Points'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Callout Strip */}
            <div className="pt-2.5 border-t border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#fbbf24]">{situation.situationText}</span>

              <div className="flex flex-wrap items-center gap-3 text-slate-300">
                {liveMatch.score_data?.player_of_match && (
                  <span className="font-semibold text-emerald-300">
                    ⭐ POTM: {liveMatch.score_data.player_of_match}
                  </span>
                )}
                <span>Venue: {liveMatch.venue || 'Main Court'}</span>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* 2. SUB-NAVIGATION TABS                                    */}
          {/* ========================================================= */}
          <div className="flex items-center gap-1 border-b border-sand pb-1 text-sm overflow-x-auto">
            {(isResultOnly
              ? [{ id: 'info', label: 'Match Result & Info' }]
              : [
                  { id: 'info', label: 'Match info' },
                  { id: 'live', label: 'Live' },
                  { id: 'scorecard', label: 'Scorecard' },
                  { id: 'charts', label: 'Momentum & Charts' },
                ]
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`relative px-4 py-2 font-bold transition text-xs sm:text-sm cursor-pointer whitespace-nowrap ${
                  effectiveTab === tab.id ? 'text-bark' : 'text-bark-soft hover:text-bark'
                }`}
              >
                {tab.label}
                {effectiveTab === tab.id && (
                  <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-red-600 rounded-full" />
                )}
              </button>
            ))}
          </div>

          {/* ========================================================= */}
          {/* 3. TAB CONTENT: LIVE                                      */}
          {/* ========================================================= */}
          {effectiveTab === 'live' && (
            <div className="grid gap-4 lg:grid-cols-12 items-start">
              {/* LEFT 7/12 */}
              <div className="lg:col-span-7 space-y-4">
                {/* TEAM BATTLE CHECKLIST (TABLE TENNIS SINGLES & DOUBLES) */}
                {isTeamTie && (
                  <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="font-serif text-sm font-bold text-bark">
                        Team Battle Checklist
                      </h4>
                      <span className="text-[11px] font-semibold text-bark-soft">
                        {subMatches.filter(sm => sm.winner_side).length}/{subMatches.length} Completed
                      </span>
                    </div>
                    <div className="space-y-2">
                      {subMatches.map(sm => {
                        const isActiveSub = activeSubMatch?.id === sm.id
                        const gWonA = sm.games.filter(g => g.winner_side === 'a').length
                        const gWonB = sm.games.filter(g => g.winner_side === 'b').length
                        const pLabelA = sm.players_a.filter(Boolean).join(' & ')
                        const pLabelB = sm.players_b.filter(Boolean).join(' & ')
                        const startedGames = sm.games.filter(
                          g => g.status !== 'upcoming' || g.team_a_points > 0 || g.team_b_points > 0
                        )
                        const winnerLabel =
                          sm.winner_side === 'a'
                            ? teamA?.name ?? 'Team A'
                            : sm.winner_side === 'b'
                            ? teamB?.name ?? 'Team B'
                            : null
                        return (
                          <div
                            key={sm.id}
                            className={`rounded-2xl border p-2.5 text-xs transition ${
                              isActiveSub
                                ? 'border-amber-400 bg-amber-50/60'
                                : sm.winner_side
                                ? 'border-emerald-200 bg-emerald-50/40'
                                : 'border-sand/70 bg-cream/25'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-bark">
                                  #{sm.order} {sm.label}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    sm.match_type === 'doubles'
                                      ? 'bg-sky-100 text-sky-800'
                                      : 'bg-cream text-bark-soft border border-sand'
                                  }`}
                                >
                                  {sm.match_type}
                                </span>
                                {isActiveSub && liveMatch.status === 'live' && (
                                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                    LIVE
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-serif text-sm font-black text-terracotta-deep">
                                  {gWonA} - {gWonB}
                                </span>
                                {winnerLabel && (
                                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                    ✓ {winnerLabel}
                                  </span>
                                )}
                              </div>
                            </div>

                            {(pLabelA || pLabelB || startedGames.length > 0) && (
                              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-bark-soft">
                                <span>
                                  {pLabelA || teamA?.name || 'Team A'} vs{' '}
                                  {pLabelB || teamB?.name || 'Team B'}
                                </span>
                                {startedGames.length > 0 && (
                                  <span className="font-semibold text-bark">
                                    {startedGames
                                      .map(g => `${g.team_a_points}-${g.team_b_points}`)
                                      .join(', ')}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* SET / PERIOD MATRIX TABLE */}
                <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft overflow-x-auto">
                  <div className="flex items-center justify-between mb-2.5">
                    <h4 className="font-serif text-sm font-bold text-bark">
                      {isTeamTie && activeSubMatch
                        ? `${activeSubMatch.label} · Game-by-Game`
                        : isSingleMatchPoints
                        ? 'Match Scoreboard'
                        : config.mode === 'sets'
                        ? `${config.periodLabel}-by-${config.periodLabel} Scoreboard`
                        : `${config.periodLabel} Breakdown`}
                    </h4>
                    <span className="text-[11px] font-semibold text-bark-soft">
                      {isTeamTie && activeSubMatch
                        ? `Best of ${activeSubMatch.best_of_games} (${activeSubMatch.points_per_game} pts)`
                        : isSingleMatchPoints
                        ? `Single Match (${liveState.points_per_set ?? config.defaultPointsPerSet} pts)`
                        : config.mode === 'sets'
                        ? `Best of ${liveState.best_of ?? config.defaultBestOf} (${liveState.points_per_set ?? config.defaultPointsPerSet} pts)`
                        : `${periods.length} ${config.periodLabel}s`}
                    </span>
                  </div>

                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-sand bg-cream/40 text-[11px] uppercase text-bark-soft">
                      <tr>
                        <th className="px-2.5 py-2">Team</th>
                        {config.mode === 'sets'
                          ? displayedSets.map(s => (
                              <th
                                key={s.set_number}
                                className={`px-2 py-2 text-center ${
                                  s.status === 'live' ? 'text-red-600 font-bold' : ''
                                }`}
                              >
                                {isSingleMatchPoints ? 'Match' : isTeamTie ? `G${s.set_number}` : `S${s.set_number}`}
                                {s.status === 'live' ? '●' : ''}
                              </th>
                            ))
                          : periods.map(p => (
                              <th
                                key={p.period}
                                className={`px-2 py-2 text-center ${
                                  liveState.current_period === p.period && liveMatch.status === 'live'
                                    ? 'text-red-600 font-bold'
                                    : ''
                                }`}
                              >
                                {p.label}
                              </th>
                            ))}
                        <th className="px-2.5 py-2 text-right font-bold text-bark">
                          {isTeamTie ? 'Games' : isSingleMatchPoints ? 'Points' : config.mode === 'sets' ? 'Sets' : 'Total'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sand/40">
                      <tr>
                        <td className="px-2.5 py-2.5 font-bold text-bark flex items-center gap-2">
                          <ColourDot colour={teamA?.colour} />
                          <span className="truncate max-w-[130px]">{teamA?.name ?? 'Team A'}</span>
                          {config.hasServe && liveState.serving_side === 'a' && liveMatch.status === 'live' && (
                            <span title="Serving">{config.emoji}</span>
                          )}
                        </td>
                        {config.mode === 'sets'
                          ? displayedSets.map(s => (
                              <td
                                key={s.set_number}
                                className={`px-2 py-2.5 text-center font-serif text-sm ${
                                  s.winner_side === 'a'
                                    ? 'font-black text-emerald-700 bg-emerald-50/60'
                                    : s.status === 'live'
                                    ? 'font-bold text-bark bg-amber-50/50'
                                    : 'text-bark-soft'
                                }`}
                              >
                                {s.status === 'upcoming' && s.team_a_points === 0 && s.team_b_points === 0
                                  ? '—'
                                  : s.team_a_points}
                              </td>
                            ))
                          : periods.map(p => (
                              <td key={p.period} className="px-2 py-2.5 text-center font-serif text-sm text-bark">
                                {p.team_a}
                              </td>
                            ))}
                        <td className="px-2.5 py-2.5 text-right font-serif text-base font-black text-terracotta-deep">
                          {isTeamTie && activeSubMatch
                            ? activeSubMatch.games.filter(g => g.winner_side === 'a').length
                            : isSingleMatchPoints
                            ? situation.totalScoreA
                            : config.mode === 'sets'
                            ? situation.setsWonA
                            : situation.totalScoreA}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-2.5 font-bold text-bark flex items-center gap-2">
                          <ColourDot colour={teamB?.colour} />
                          <span className="truncate max-w-[130px]">{teamB?.name ?? 'Team B'}</span>
                          {config.hasServe && liveState.serving_side === 'b' && liveMatch.status === 'live' && (
                            <span title="Serving">{config.emoji}</span>
                          )}
                        </td>
                        {config.mode === 'sets'
                          ? displayedSets.map(s => (
                              <td
                                key={s.set_number}
                                className={`px-2 py-2.5 text-center font-serif text-sm ${
                                  s.winner_side === 'b'
                                    ? 'font-black text-emerald-700 bg-emerald-50/60'
                                    : s.status === 'live'
                                    ? 'font-bold text-bark bg-amber-50/50'
                                    : 'text-bark-soft'
                                }`}
                              >
                                {s.status === 'upcoming' && s.team_a_points === 0 && s.team_b_points === 0
                                  ? '—'
                                  : s.team_b_points}
                              </td>
                            ))
                          : periods.map(p => (
                              <td key={p.period} className="px-2 py-2.5 text-center font-serif text-sm text-bark">
                                {p.team_b}
                              </td>
                            ))}
                        <td className="px-2.5 py-2.5 text-right font-serif text-base font-black text-terracotta-deep">
                          {isTeamTie && activeSubMatch
                            ? activeSubMatch.games.filter(g => g.winner_side === 'b').length
                            : isSingleMatchPoints
                            ? situation.totalScoreB
                            : config.mode === 'sets'
                            ? situation.setsWonB
                            : situation.totalScoreB}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* TOP PERFORMERS ON COURT (CRICKET BATTER/BOWLER STYLE CARDS) */}
                {playerStats.allPlayers.length > 0 && (
                  <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft">
                    <h4 className="font-serif text-sm font-bold text-bark mb-3 flex items-center gap-1.5">
                      <Award className="h-4 w-4 text-saffron-deep" />
                      Top Performers in Match
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {playerStats.allPlayers.slice(0, 3).map(p => (
                        <div
                          key={`${p.teamSide}:${p.name}`}
                          className="rounded-2xl border border-sand/70 bg-cream/30 p-3 flex flex-col justify-between"
                        >
                          <div className="flex items-start gap-2.5">
                            <PlayerAvatar
                              name={p.name}
                              colour={p.teamColour}
                              emoji={config.emoji}
                            />
                            <div className="min-w-0 flex-1">
                              <span className="font-bold text-bark text-xs truncate block" title={p.name}>
                                {p.name}
                              </span>
                              <span className="text-[10px] text-bark-soft truncate block">
                                {p.teamName}
                              </span>
                              <div className="mt-0.5 flex items-baseline gap-1">
                                <span className="font-serif text-lg font-black text-terracotta-deep">
                                  {p.points}
                                </span>
                                <span className="text-[11px] text-bark-soft">
                                  {config.scoringType === 'football' ? 'goals' : 'pts'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="mt-2 pt-2 border-t border-sand/40 flex items-center justify-between text-[10px] text-bark-soft">
                            {config.statColumns.slice(0, 3).map(col => (
                              <span key={col.key}>
                                {col.label}: <strong>{p.stats[col.key] ?? 0}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* RECENT PLAYS TIMELINE BAR (CRICKET RECENT OVERS STYLE) */}
                <div className="rounded-2xl border border-sand bg-white p-3.5 shadow-soft">
                  <div className="flex items-center gap-3 overflow-x-auto py-1">
                    <span className="font-bold text-xs text-bark whitespace-nowrap">
                      Recent Plays
                    </span>
                    <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                      {recentEvents.length === 0 ? (
                        <span className="text-xs text-bark-faint italic">
                          Waiting for live plays...
                        </span>
                      ) : (
                        recentEvents.map(ev => {
                          const def = actionMap.get(ev.action_type)
                          const teamTag = ev.team_side === 'a' ? teamA?.name?.slice(0, 2).toUpperCase() || 'A' : teamB?.name?.slice(0, 2).toUpperCase() || 'B'
                          return (
                            <span
                              key={ev.id}
                              title={`${ev.period_label}: ${ev.commentary}`}
                              className={`inline-flex h-7 items-center justify-center gap-1 rounded-full px-2.5 text-[11px] font-bold shadow-xs whitespace-nowrap ${
                                def?.badgeClass ?? 'bg-bark text-ivory'
                              }`}
                            >
                              <span className="opacity-80">{teamTag}:</span>
                              <span>{def?.shortBadge ?? ev.action_type}</span>
                            </span>
                          )
                        })
                      )}
                    </div>
                  </div>
                </div>

                {/* PLAY-BY-PLAY COMMENTARY FEED */}
                <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft space-y-3">
                  <h4 className="font-serif text-sm font-bold text-bark flex items-center justify-between">
                    <span>Play-by-Play Commentary</span>
                    <span className="text-xs font-sans text-bark-soft font-normal">
                      {eventsLatestFirst.length} event{eventsLatestFirst.length === 1 ? '' : 's'}
                    </span>
                  </h4>

                  {!eventsLatestFirst.length ? (
                    <p className="text-xs text-bark-soft italic py-6 text-center">
                      No live play-by-play events recorded yet. Updates appear here automatically as points are scored!
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                      {eventsLatestFirst.slice(0, 40).map(ev => {
                        const def = actionMap.get(ev.action_type)
                        const evTeam = ev.team_side === 'a' ? teamA : teamB
                        return (
                          <div
                            key={ev.id}
                            className="flex items-start gap-3 rounded-2xl border border-sand/60 bg-cream/30 p-2.5 text-xs"
                          >
                            <span
                              className={`mt-0.5 inline-flex h-6 min-w-[2.25rem] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                                def?.badgeClass ?? 'bg-bark text-white'
                              }`}
                            >
                              {def?.shortBadge ?? '+1'}
                            </span>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 text-bark-soft">
                                <span className="font-bold text-bark flex items-center gap-1.5 truncate">
                                  <ColourDot colour={evTeam?.colour} />
                                  <span>{evTeam?.name ?? (ev.team_side === 'a' ? 'Team A' : 'Team B')}</span>
                                  {ev.player_name && <span>· {ev.player_name}</span>}
                                </span>
                                <span className="text-[10px] font-semibold whitespace-nowrap">
                                  {ev.period_label} · {ev.score_a_after}-{ev.score_b_after}
                                </span>
                              </div>
                              <p className="mt-0.5 text-bark">{ev.commentary}</p>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT 5/12 */}
              <div className="lg:col-span-5 space-y-4">
                {/* WIN PROBABILITY CARD */}
                <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-serif text-base font-bold text-bark">Win Probability</h4>
                    <div className="flex rounded-lg border border-sand bg-cream/50 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setProbViewMode('% View')}
                        className={`rounded-md px-2.5 py-0.5 font-semibold transition ${
                          probViewMode === '% View'
                            ? 'bg-white shadow-xs text-bark'
                            : 'text-bark-soft hover:text-bark'
                        }`}
                      >
                        % View
                      </button>
                      <button
                        type="button"
                        onClick={() => setProbViewMode('Number View')}
                        className={`rounded-md px-2.5 py-0.5 font-semibold transition ${
                          probViewMode === 'Number View'
                            ? 'bg-white shadow-xs text-bark'
                            : 'text-bark-soft hover:text-bark'
                        }`}
                      >
                        Number View
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs font-bold text-bark">
                      <span className="flex items-center gap-1.5">
                        <ColourDot colour={teamA?.colour} />
                        {teamA?.name ?? 'Team A'}
                      </span>
                      <span className="font-serif text-sm">
                        {probViewMode === '% View' ? `${situation.winProbA}%` : situation.winProbA}
                      </span>
                    </div>

                    <div className="h-2.5 w-full rounded-full bg-sand/40 overflow-hidden flex">
                      <div
                        className="h-full transition-all duration-500"
                        style={{ width: `${situation.winProbA}%`, backgroundColor: colorA }}
                      />
                      <div
                        className="h-full transition-all duration-500"
                        style={{ width: `${situation.winProbB}%`, backgroundColor: colorB }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs font-bold text-bark">
                      <span className="flex items-center gap-1.5">
                        <ColourDot colour={teamB?.colour} />
                        {teamB?.name ?? 'Team B'}
                      </span>
                      <span className="font-serif text-sm">
                        {probViewMode === '% View' ? `${situation.winProbB}%` : situation.winProbB}
                      </span>
                    </div>
                  </div>

                  {/* Aggregate Points Summary */}
                  <div className="pt-3 border-t border-sand/60 grid grid-cols-2 gap-2 text-center text-xs">
                    <div className="rounded-xl border border-sand bg-cream/40 p-2">
                      <p className="text-[10px] text-bark-soft uppercase">Total Pts ({teamA?.name?.slice(0, 8) || 'A'})</p>
                      <p className="font-serif text-base font-bold text-bark">{situation.totalScoreA}</p>
                    </div>
                    <div className="rounded-xl border border-sand bg-cream/40 p-2">
                      <p className="text-[10px] text-bark-soft uppercase">Total Pts ({teamB?.name?.slice(0, 8) || 'B'})</p>
                      <p className="font-serif text-base font-bold text-bark">{situation.totalScoreB}</p>
                    </div>
                  </div>
                </div>

                {/* TEAM ACTION BREAKDOWN */}
                <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft space-y-3">
                  <h4 className="font-serif text-sm font-bold text-bark flex items-center gap-1.5">
                    <Activity className="h-4 w-4 text-terracotta" />
                    Team Scoring Breakdown
                  </h4>
                  {eventsChronological.length === 0 ? (
                    <p className="text-xs text-bark-soft italic">
                      Action breakdown (e.g. {config.actions.slice(0, 3).map(a => a.label).join(', ')}) appears once live scoring starts.
                    </p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {actionBreakdown.map(({ action, aCount, bCount }) => {
                        const maxC = Math.max(1, aCount + bCount)
                        const aPct = Math.round((aCount / maxC) * 100)
                        const bPct = Math.round((bCount / maxC) * 100)
                        return (
                          <div key={action.type} className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className="font-bold text-bark">{aCount}</span>
                              <span className="text-bark-soft">{action.label}</span>
                              <span className="font-bold text-bark">{bCount}</span>
                            </div>
                            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-sand/40">
                              <div style={{ width: `${aPct}%`, backgroundColor: colorA }} />
                              <div style={{ width: `${bPct}%`, backgroundColor: colorB }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* MATCH SITUATION */}
                <div className="rounded-3xl border border-sand bg-cream/30 p-4 shadow-soft space-y-2 text-xs">
                  <h4 className="font-serif text-sm font-bold text-bark">Match Situation</h4>
                  <p className="text-bark font-semibold">{situation.situationText}</p>
                  {config.hasTimeouts && (
                    <p className="text-[11px] text-bark-soft">
                      Timeouts Taken: <strong>{teamA?.name}: {liveState.timeouts_a ?? 0}</strong> ·{' '}
                      <strong>{teamB?.name}: {liveState.timeouts_b ?? 0}</strong>
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 4. TAB CONTENT: SCORECARD                                 */}
          {/* ========================================================= */}
          {effectiveTab === 'scorecard' && (
            <div className="space-y-4">
              {/* Team Toggle Buttons */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedTeamSide('a')}
                  className={`flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-xs sm:text-sm font-bold transition shadow-xs cursor-pointer ${
                    selectedTeamSide === 'a'
                      ? 'border-sky-500 bg-white ring-2 ring-sky-500/30 text-bark'
                      : 'border-sand bg-cream/50 text-bark-soft hover:bg-white'
                  }`}
                >
                  <ColourDot colour={teamA?.colour} />
                  <span>{teamA?.name ?? 'Team A'}</span>
                  <span className="font-serif font-black text-terracotta-deep">
                    {isTeamTie
                      ? `${situation.setsWonA} wins`
                      : isSingleMatchPoints
                      ? `${situation.totalScoreA} pts`
                      : config.mode === 'sets'
                      ? `${situation.setsWonA} sets`
                      : situation.totalScoreA}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTeamSide('b')}
                  className={`flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-xs sm:text-sm font-bold transition shadow-xs cursor-pointer ${
                    selectedTeamSide === 'b'
                      ? 'border-sky-500 bg-white ring-2 ring-sky-500/30 text-bark'
                      : 'border-sand bg-cream/50 text-bark-soft hover:bg-white'
                  }`}
                >
                  <ColourDot colour={teamB?.colour} />
                  <span>{teamB?.name ?? 'Team B'}</span>
                  <span className="font-serif font-black text-terracotta-deep">
                    {isTeamTie
                      ? `${situation.setsWonB} wins`
                      : isSingleMatchPoints
                      ? `${situation.totalScoreB} pts`
                      : config.mode === 'sets'
                      ? `${situation.setsWonB} sets`
                      : situation.totalScoreB}
                  </span>
                </button>
              </div>

              <div className="grid gap-4 lg:grid-cols-12 items-start">
                <div className="lg:col-span-8 space-y-4">
                  {/* Player Stats Table */}
                  <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft">
                    <h3 className="font-sans text-base font-black uppercase tracking-wider text-bark mb-3">
                      {displayedTeam?.name ?? 'TEAM'} · PLAYER STATS
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-sand bg-cream/40 text-[11px] font-semibold text-bark-soft">
                          <tr>
                            <th className="px-3 py-2.5">Player</th>
                            <th className="px-3 py-2.5 text-right font-bold">
                              {config.scoringType === 'football' ? 'Goals' : 'Pts'}
                            </th>
                            {config.statColumns.map(col => (
                              <th key={col.key} className="px-3 py-2.5 text-right" title={col.title}>
                                {col.label}
                              </th>
                            ))}
                            <th className="px-3 py-2.5 text-right">Plays</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sand/40">
                          {!displayedPlayerStats.length ? (
                            <tr>
                              <td
                                colSpan={config.statColumns.length + 3}
                                className="px-3 py-5 text-center text-bark-soft italic"
                              >
                                No individual player stats recorded for {displayedTeam?.name ?? 'this team'} yet.
                              </td>
                            </tr>
                          ) : (
                            displayedPlayerStats.map(p => (
                              <tr key={p.name} className="hover:bg-cream/20 transition">
                                <td className="px-3 py-2.5 font-bold text-bark">{p.name}</td>
                                <td className="px-3 py-2.5 text-right font-black text-terracotta-deep text-sm">
                                  {p.points}
                                </td>
                                {config.statColumns.map(col => (
                                  <td key={col.key} className="px-3 py-2.5 text-right text-bark">
                                    {p.stats[col.key] ?? 0}
                                  </td>
                                ))}
                                <td className="px-3 py-2.5 text-right text-bark-soft">{p.actions}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Set / Period Summary Table */}
                  <div className="rounded-3xl border border-sand bg-white p-4 shadow-soft">
                    <h3 className="font-sans text-base font-black uppercase tracking-wider text-bark mb-3">
                      {isTeamTie
                        ? 'TEAM BATTLE CHECKLIST BREAKDOWN'
                        : config.mode === 'sets'
                        ? 'SET-BY-SET SUMMARY'
                        : 'PERIOD SUMMARY'}
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-sand bg-cream/40 text-[11px] font-semibold text-bark-soft">
                          <tr>
                            <th className="px-3 py-2">{isTeamTie ? 'Match' : config.periodLabel}</th>
                            <th className="px-3 py-2 text-right">{teamA?.name ?? 'Team A'}</th>
                            <th className="px-3 py-2 text-right">{teamB?.name ?? 'Team B'}</th>
                            <th className="px-3 py-2 text-right">
                              {isTeamTie ? 'Winner / Game Scores' : 'Winner / Margin'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sand/40">
                          {isTeamTie
                            ? subMatches.map(sm => {
                                const gWonA = sm.games.filter(g => g.winner_side === 'a').length
                                const gWonB = sm.games.filter(g => g.winner_side === 'b').length
                                const pLabelA = sm.players_a.filter(Boolean).join(' & ')
                                const pLabelB = sm.players_b.filter(Boolean).join(' & ')
                                const wName =
                                  sm.winner_side === 'a'
                                    ? teamA?.name ?? 'Team A'
                                    : sm.winner_side === 'b'
                                    ? teamB?.name ?? 'Team B'
                                    : sm.status === 'live'
                                    ? 'In Progress'
                                    : 'Upcoming'
                                const gScores = sm.games
                                  .filter(
                                    g =>
                                      g.status !== 'upcoming' ||
                                      g.team_a_points > 0 ||
                                      g.team_b_points > 0
                                  )
                                  .map(g => `${g.team_a_points}-${g.team_b_points}`)
                                  .join(', ')
                                return (
                                  <tr key={sm.id}>
                                    <td className="px-3 py-2">
                                      <div className="font-bold text-bark">
                                        #{sm.order} {sm.label}{' '}
                                        <span className="ml-1 rounded bg-cream px-1.5 py-0.5 text-[10px] uppercase text-bark-soft">
                                          {sm.match_type}
                                        </span>
                                      </div>
                                      {(pLabelA || pLabelB) && (
                                        <div className="text-[11px] text-bark-soft mt-0.5">
                                          {pLabelA || teamA?.name} vs {pLabelB || teamB?.name}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold">
                                      {gWonA}
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold">
                                      {gWonB}
                                    </td>
                                    <td className="px-3 py-2 text-right text-bark-soft">
                                      {wName}
                                      {gScores ? ` (${gScores})` : ''}
                                    </td>
                                  </tr>
                                )
                              })
                            : config.mode === 'sets'
                            ? sets.map(s => {
                                const wName =
                                  s.winner_side === 'a'
                                    ? teamA?.name ?? 'Team A'
                                    : s.winner_side === 'b'
                                    ? teamB?.name ?? 'Team B'
                                    : s.status === 'live'
                                    ? 'In Progress'
                                    : 'Upcoming'
                                const diff = Math.abs(s.team_a_points - s.team_b_points)
                                return (
                                  <tr key={s.set_number}>
                                    <td className="px-3 py-2 font-bold text-bark">
                                      {config.periodLabel} {s.set_number}
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold">{s.team_a_points}</td>
                                    <td className="px-3 py-2 text-right font-semibold">{s.team_b_points}</td>
                                    <td className="px-3 py-2 text-right text-bark-soft">
                                      {s.winner_side ? `${wName} (+${diff})` : wName}
                                    </td>
                                  </tr>
                                )
                              })
                            : periods.map(p => (
                                <tr key={p.period}>
                                  <td className="px-3 py-2 font-bold text-bark">{p.label}</td>
                                  <td className="px-3 py-2 text-right font-semibold">{p.team_a}</td>
                                  <td className="px-3 py-2 text-right font-semibold">{p.team_b}</td>
                                  <td className="px-3 py-2 text-right text-bark-soft">
                                    {p.team_a > p.team_b
                                      ? `${teamA?.name} (+${p.team_a - p.team_b})`
                                      : p.team_b > p.team_a
                                      ? `${teamB?.name} (+${p.team_b - p.team_a})`
                                      : 'Level'}
                                  </td>
                                </tr>
                              ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* RIGHT 4/12: SQUAD ROSTER */}
                <div className="lg:col-span-4 rounded-3xl border border-sand bg-white p-4 shadow-soft space-y-3">
                  <h3 className="font-sans text-base font-black uppercase tracking-wider text-bark">
                    SQUAD ROSTER
                  </h3>
                  {!squadRoster.length ? (
                    <p className="text-xs text-bark-soft italic py-4">
                      No roster players listed for {displayedTeam?.name ?? 'this team'} yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {squadRoster.map(p => {
                        const stat = displayedPlayerStats.find(
                          s => s.name.toLowerCase() === p.name.replace(' (C)', '').toLowerCase()
                        )
                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 rounded-2xl border border-sand/60 bg-cream/20 p-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlayerAvatar
                                name={p.name}
                                colour={displayedTeam?.colour}
                                emoji={config.emoji}
                              />
                              <span className="font-bold text-xs text-bark truncate">{p.name}</span>
                            </div>
                            <span className="text-xs font-black text-terracotta-deep shrink-0">
                              {stat ? `${stat.points} pts` : '—'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 5. TAB CONTENT: CHARTS & MOMENTUM                         */}
          {/* ========================================================= */}
          {effectiveTab === 'charts' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand pb-3">
                <div>
                  <h4 className="font-serif text-base font-bold text-bark flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-terracotta" />
                    Momentum, Point Worm & Breakdown
                  </h4>
                  <p className="text-xs text-bark-soft">
                    Live score progression worm and {config.mode === 'sets' ? 'set-by-set' : 'period-by-period'} comparison.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-outline btn-sm text-xs font-semibold flex items-center gap-1.5"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / Save PDF
                </button>
              </div>

              {/* Point Worm Chart */}
              <div className="rounded-2xl border border-sand bg-white p-4 shadow-soft">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-3 border-b border-sand/40">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-saffron" />
                    <h5 className="font-serif text-sm font-bold text-bark">Point Progression Worm</h5>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      className="input py-1 px-2 text-xs"
                      value={chartPeriodFilter}
                      onChange={e =>
                        setChartPeriodFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                      }
                    >
                      <option value="all">Full Match Cumulative</option>
                      {isTeamTie
                        ? subMatches.flatMap(sm =>
                            sm.games.map(g => {
                              const code = sm.order * 100 + g.set_number
                              return (
                                <option key={code} value={code}>
                                  {sm.label} · Game {g.set_number}
                                </option>
                              )
                            })
                          )
                        : (config.mode === 'sets' ? sets : periods).map(item => {
                            const num = 'set_number' in item ? item.set_number : item.period
                            const lbl =
                              'label' in item ? item.label : `${config.periodLabel} ${item.set_number}`
                            return (
                              <option key={num} value={num}>
                                {lbl}
                              </option>
                            )
                          })}
                    </select>
                  </div>
                </div>

                {wormPoints.length <= 1 ? (
                  <p className="py-8 text-center text-xs text-bark-soft italic">
                    Play-by-play point events are needed to render the progression worm chart.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full min-w-[520px] h-52">
                      {[0, 0.25, 0.5, 0.75, 1].map(frac => {
                        const val = Math.round(maxWormVal * frac)
                        const y = padT + chartH - frac * chartH
                        return (
                          <g key={frac}>
                            <line
                              x1={padL}
                              y1={y}
                              x2={padL + chartW}
                              y2={y}
                              stroke="#E6DFD5"
                              strokeDasharray="3 3"
                            />
                            <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#7A6F68">
                              {val}
                            </text>
                          </g>
                        )
                      })}

                      {/* Team A curve */}
                      <path
                        d={wormPoints
                          .map((p, idx) => {
                            const x = padL + (idx / Math.max(1, wormPoints.length - 1)) * chartW
                            const y = padT + chartH - (p.a / maxWormVal) * chartH
                            return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`
                          })
                          .join(' ')}
                        fill="none"
                        stroke={colorA}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />

                      {/* Team B curve */}
                      <path
                        d={wormPoints
                          .map((p, idx) => {
                            const x = padL + (idx / Math.max(1, wormPoints.length - 1)) * chartW
                            const y = padT + chartH - (p.b / maxWormVal) * chartH
                            return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`
                          })
                          .join(' ')}
                        fill="none"
                        stroke={colorB}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                )}

                <div className="mt-2 flex items-center justify-center gap-5 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-bark">
                    <span className="h-2 w-4 rounded" style={{ backgroundColor: colorA }} />
                    {teamA?.name ?? 'Team A'}
                  </span>
                  <span className="flex items-center gap-1.5 font-semibold text-bark">
                    <span className="h-2 w-4 rounded" style={{ backgroundColor: colorB }} />
                    {teamB?.name ?? 'Team B'}
                  </span>
                </div>
              </div>

              {/* Set / Period Bar Comparison */}
              <div className="rounded-2xl border border-sand bg-white p-4 shadow-soft">
                <div className="flex items-center gap-2 pb-2 mb-3 border-b border-sand/40">
                  <BarChart2 className="h-4 w-4 text-terracotta" />
                  <h5 className="font-serif text-sm font-bold text-bark">
                    {config.mode === 'sets' ? `${config.periodLabel} Points Comparison` : `${config.periodLabel} Scoring Comparison`}
                  </h5>
                </div>

                <div className="space-y-3">
                  {(isTeamTie
                    ? subMatches.flatMap(sm =>
                        sm.games
                          .filter(
                            g =>
                              g.status !== 'upcoming' ||
                              g.team_a_points > 0 ||
                              g.team_b_points > 0
                          )
                          .map(g => ({
                            label: `${sm.label} · G${g.set_number}`,
                            a: g.team_a_points,
                            b: g.team_b_points,
                          }))
                      )
                    : config.mode === 'sets'
                    ? sets.map(s => ({
                        label: `${config.periodLabel} ${s.set_number}`,
                        a: s.team_a_points,
                        b: s.team_b_points,
                      }))
                    : periods.map(p => ({ label: p.label, a: p.team_a, b: p.team_b }))
                  ).map(row => {
                    const maxRow = Math.max(
                      1,
                      row.a,
                      row.b,
                      config.mode === 'sets'
                        ? liveState.points_per_set ?? config.defaultPointsPerSet ?? 25
                        : 10
                    )
                    return (
                      <div key={row.label} className="space-y-1 text-xs">
                        <div className="flex justify-between font-semibold text-bark">
                          <span>{row.label}</span>
                          <span>
                            {row.a} – {row.b}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex items-center gap-2">
                            <div className="h-2.5 flex-1 rounded-full bg-sand/30 overflow-hidden flex justify-end">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.round((row.a / maxRow) * 100)}%`,
                                  backgroundColor: colorA,
                                }}
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="h-2.5 flex-1 rounded-full bg-sand/30 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.round((row.b / maxRow) * 100)}%`,
                                  backgroundColor: colorB,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 6. TAB CONTENT: MATCH INFO                                */}
          {/* ========================================================= */}
          {effectiveTab === 'info' && (
            <div className="rounded-3xl border border-sand bg-white p-5 space-y-4 text-xs shadow-soft">
              <h4 className="font-serif text-base font-bold text-bark">
                {isResultOnly ? 'Match Result & Info' : 'Tournament & Match Info'}
              </h4>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-sand/60 p-3 bg-cream/30">
                  <span className="text-bark-soft block text-[11px] uppercase">Sport & Format</span>
                  <p className="font-bold text-bark mt-1">
                    {config.emoji} {resolvedSportName} ·{' '}
                    {isResultOnly
                      ? 'Win / Lose Result Only'
                      : isTeamTie
                      ? `Team Battle (${subMatches.length} Matches · Best of ${liveState.best_of ?? config.defaultBestOf}, ${liveState.points_per_set ?? config.defaultPointsPerSet} pts)`
                      : isSingleMatchPoints
                      ? `Single Match (${liveState.points_per_set ?? config.defaultPointsPerSet} pts)`
                      : config.mode === 'sets'
                      ? `Best of ${liveState.best_of ?? config.defaultBestOf} ${config.periodLabel}s (${liveState.points_per_set ?? config.defaultPointsPerSet} pts)`
                      : `${periods.length} ${config.periodLabel}s`}
                  </p>
                </div>
                <div className="rounded-2xl border border-sand/60 p-3 bg-cream/30">
                  <span className="text-bark-soft block text-[11px] uppercase">Match Fixture</span>
                  <p className="font-bold text-bark mt-1">
                    Match #{liveMatch.match_number} ({liveMatch.round_name})
                  </p>
                </div>
                <div className="rounded-2xl border border-sand/60 p-3 bg-cream/30">
                  <span className="text-bark-soft block text-[11px] uppercase flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> Venue
                  </span>
                  <p className="font-bold text-bark mt-1">{liveMatch.venue || 'Main Court / Ground'}</p>
                </div>
                <div className="rounded-2xl border border-sand/60 p-3 bg-cream/30">
                  <span className="text-bark-soft block text-[11px] uppercase flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> Schedule
                  </span>
                  <p className="font-bold text-bark mt-1 flex items-center gap-2">
                    <span>{liveMatch.scheduled_date || 'TBD'}</span>
                    {liveMatch.scheduled_time && (
                      <span className="inline-flex items-center gap-1 text-bark-soft font-normal">
                        <Clock className="h-3 w-3" />
                        {liveMatch.scheduled_time}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {isResultOnly && customSubResults.length > 0 && (
                <div className="rounded-2xl border border-sand/60 p-3.5 bg-cream/20 space-y-2">
                  <span className="text-bark-soft block text-[11px] uppercase font-semibold">
                    Inner Matches (Win / Lose Breakdown)
                  </span>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {customSubResults.map(sub => {
                      const subPts = getCustomSubMatchPoints(sub)
                      const winLabel =
                        sub.winner_side === 'a'
                          ? `${teamA?.name ?? 'Team A'} Won (+${subPts} pt${subPts === 1 ? '' : 's'})`
                          : sub.winner_side === 'b'
                          ? `${teamB?.name ?? 'Team B'} Won (+${subPts} pt${subPts === 1 ? '' : 's'})`
                          : sub.winner_side === 'draw'
                          ? `Draw (+${subPts / 2} pt)`
                          : 'Pending'
                      return (
                        <div
                          key={sub.match_number}
                          className="flex items-center justify-between rounded-xl border border-sand/60 bg-white px-3 py-2"
                        >
                          <span className="font-bold text-bark">
                            {sub.label}{' '}
                            <span className="text-[10px] font-semibold text-bark-soft">
                              ({subPts} pt{subPts === 1 ? '' : 's'})
                            </span>
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              sub.winner_side === 'a' || sub.winner_side === 'b'
                                ? 'bg-emerald-100 text-emerald-800'
                                : sub.winner_side === 'draw'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-cream text-bark-soft'
                            }`}
                          >
                            {winLabel}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {isResultOnly && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { team: teamA, side: 'a' as const },
                    { team: teamB, side: 'b' as const },
                  ].map(({ team, side }) => {
                    const isWin = Boolean(liveMatch.winner_team_id && team && liveMatch.winner_team_id === team.id)
                    const isLose = Boolean(liveMatch.winner_team_id && team && liveMatch.winner_team_id !== team.id)
                    const roster = team
                      ? participants.filter(p => p.team_id === team.id && (!sport || p.sport_id === sport.id))
                      : []
                    return (
                      <div
                        key={side}
                        className={`rounded-2xl border p-3.5 ${
                          isWin
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : isLose
                            ? 'border-rose-200 bg-rose-50/30'
                            : 'border-sand/60 bg-cream/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 font-bold text-sm text-bark">
                            <ColourDot colour={team?.colour} />
                            {team?.name ?? (side === 'a' ? 'Team A' : 'Team B')}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                              isWin
                                ? 'bg-emerald-100 text-emerald-800'
                                : isLose
                                ? 'bg-rose-100 text-rose-800'
                                : liveMatch.status === 'completed'
                                ? 'bg-sand text-bark'
                                : 'bg-cream text-bark-soft'
                            }`}
                          >
                            {isWin
                              ? 'Win'
                              : isLose
                              ? 'Lose'
                              : liveMatch.status === 'completed'
                              ? 'Draw'
                              : 'Pending'}
                          </span>
                        </div>
                        {roster.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {roster.map(p => (
                              <span
                                key={p.id}
                                className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-bark border border-sand/70"
                              >
                                {p.player_name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {liveMatch.score_data?.notes && (
                <div className="rounded-2xl border border-sand/60 p-3 bg-cream/20">
                  <span className="text-bark-soft block text-[11px] uppercase">Match Notes</span>
                  <p className="mt-1 text-bark">{liveMatch.score_data.notes}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
