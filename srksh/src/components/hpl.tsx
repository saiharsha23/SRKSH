import { useState, useEffect } from 'react'
import { Activity, Calendar, ChevronDown, Clock, Crown, MapPin, Medal, TrendingUp, Trophy, Users, RotateCw } from 'lucide-react'
import type { LeaderRow, Participant, Placement, Sport, SportResult, SportTeam, Team, SportMatch } from '../types'
import type { SportBundle } from '../lib/data'
import { imageUrl, supabase } from '../lib/supabase'
import { fmtDateTime, fmtPoints, isDeadlinePassed, ordinal } from '../lib/format'
import { Badge, ColourDot, EmptyState, Img } from './ui'
import { formatMatchScoreDisplay } from '../lib/tournament'
import CricketLiveScorecard from './CricketLiveScorecard'
import CricketTournamentStats from './CricketTournamentStats'
import SportLiveScorecard from './SportLiveScorecard'
import SportTournamentStats from './SportTournamentStats'
import {
  calculateSportTournamentStandings,
  detectSportKind,
  getSportConfig,
  subscribeLiveMatchUpdates,
} from '../lib/sportScorecard'

export function TeamCard({ team, row }: { team: Team; row?: LeaderRow }) {
  const [open, setOpen] = useState(false)
  const members = team.team_members ?? []
  const logo = imageUrl(team.logo_path)
  const cap = imageUrl(team.captain_photo_path)
  const colour = team.colour || '#C2A15A'
  const anyPoints = row && Number(row.total_points) > 0
  return (
    <article className="overflow-hidden rounded-3xl bg-white/70 shadow-soft ring-1 ring-sand transition duration-300 hover:-translate-y-1">
      <div className="h-2" style={{ background: colour }} />
      <div className="p-6">
        <header className="flex items-start gap-4">
          {logo ? <Img src={logo} alt={`${team.name} logo`} className="h-14 w-14 rounded-2xl object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-2xl font-serif text-2xl font-bold text-white" style={{ background: colour }} aria-hidden>{team.name.charAt(0)}</span>}
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-3xl font-semibold">{team.name}</h3>
            {team.description && <p className="mt-1 line-clamp-2 text-sm text-bark-soft">{team.description}</p>}
          </div>
        </header>
        <div className="mt-5 flex items-center gap-4 rounded-2xl bg-cream/80 p-3">
          {cap ? <Img src={cap} alt={`Captain ${team.captain_name}`} className="h-16 w-16 rounded-full object-cover ring-2 ring-saffron" /> : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-sand font-serif text-2xl text-bark-soft" aria-hidden>{team.captain_name.charAt(0)}</span>}
          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-terracotta"><Crown className="h-3 w-3" />Captain</p>
            <p className="font-serif text-2xl font-semibold leading-tight">{team.captain_name}</p>
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-ivory p-3 ring-1 ring-sand"><dt className="text-[10px] uppercase tracking-wider text-bark-soft">Members</dt><dd className="font-serif text-2xl font-bold">{members.length}</dd></div>
          <div className="rounded-2xl bg-ivory p-3 ring-1 ring-sand"><dt className="text-[10px] uppercase tracking-wider text-bark-soft">Points</dt><dd className="font-serif text-2xl font-bold text-terracotta-deep">{fmtPoints(row?.total_points ?? 0)}</dd></div>
          <div className="rounded-2xl bg-ivory p-3 ring-1 ring-sand"><dt className="text-[10px] uppercase tracking-wider text-bark-soft">Position</dt><dd className="font-serif text-2xl font-bold">{anyPoints && row ? ordinal(row.rank) : '—'}</dd></div>
        </dl>
        <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="mt-5 flex w-full items-center justify-between rounded-full border border-bark/20 px-5 py-2.5 text-sm font-medium hover:bg-bark hover:text-ivory">
          {open ? 'Hide roster' : 'View full roster'} <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          members.length ? (
            <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {members.map(m => {
                const p = imageUrl(m.photo_path)
                return (
                  <li key={m.id} className="flex items-center gap-2 text-sm">
                    {p ? <Img src={p} alt={m.name} className="h-7 w-7 rounded-full object-cover" /> : <ColourDot colour={team.colour} />}
                    {m.name}
                  </li>
                )
              })}
            </ul>
          ) : <p className="mt-4 text-sm text-bark-soft">No members added yet.</p>
        )}
      </div>
    </article>
  )
}

export function SportCard({ sport, bundle, teams, defaultOpen }: { sport: Sport; bundle: SportBundle; teams: Team[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen)
  const teamName = (id: string) => teams.find(t => t.id === id)
  const sTeams: SportTeam[] = bundle.sportTeams.filter(st => st.sport_id === sport.id)
  const parts: Participant[] = bundle.participants.filter(p => p.sport_id === sport.id)
  const result: SportResult | undefined = bundle.results.find(r => r.sport_id === sport.id)
  const placements: Placement[] = result ? bundle.placements.filter(p => p.result_id === result.id).sort((a, b) => a.placement - b.placement) : []
  const done = result?.status === 'completed' && placements.length > 0
  const img = imageUrl(sport.image_path)

  const initialMatches = (bundle.matches ?? [])
    .filter(m => m.sport_id === sport.id)
    .sort((a, b) => a.match_number - b.match_number)

  const [sportMatches, setSportMatches] = useState<SportMatch[]>(initialMatches)

  useEffect(() => {
    setSportMatches(
      (bundle.matches ?? [])
        .filter(m => m.sport_id === sport.id)
        .sort((a, b) => a.match_number - b.match_number)
    )
  }, [bundle.matches, sport.id])

  // Live real-time auto-updating of match cards on the public page
  useEffect(() => {
    const fetchLatestMatches = async () => {
      try {
        const { data: updated } = await supabase
          .from('sport_matches')
          .select('*')
          .eq('sport_id', sport.id)
          .order('match_number', { ascending: true })
        if (updated && updated.length > 0) {
          setSportMatches(updated as SportMatch[])
        }
      } catch {
        // ignore
      }
    }

    // Auto-poll every 2.5s for zero-click score stream
    const pollTimer = setInterval(() => {
      void fetchLatestMatches()
    }, 2500)

    // Supabase Realtime channel
    const channel = supabase
      .channel(`public_sport_matches_${sport.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sport_matches', filter: `sport_id=eq.${sport.id}` },
        payload => {
          if (payload.new) {
            setSportMatches(prev => {
              const next = [...prev]
              const idx = next.findIndex(m => m.id === (payload.new as SportMatch).id)
              if (idx >= 0) next[idx] = payload.new as SportMatch
              else next.push(payload.new as SportMatch)
              return next.sort((a, b) => a.match_number - b.match_number)
            })
          }
        }
      )
      .subscribe()

    const unsubscribeBroadcast = subscribeLiveMatchUpdates(({ sportId }) => {
      if (sportId === sport.id) void fetchLatestMatches()
    })

    return () => {
      clearInterval(pollTimer)
      unsubscribeBroadcast()
      void supabase.removeChannel(channel)
    }
  }, [sport.id])

  const liveMatches = sportMatches.filter(m => m.status === 'live')
  const [tab, setTab] = useState<'matches' | 'result'>(
    initialMatches.length > 0 && !done ? 'matches' : 'result'
  )
  const [viewingScorecardMatch, setViewingScorecardMatch] = useState<SportMatch | null>(null)
  const [statsOpen, setStatsOpen] = useState(false)
  const isCricket =
    sport.name.toLowerCase().includes('cricket') ||
    (sport as any).scoring_type === 'cricket' ||
    sportMatches.some(m =>
      m.score_data?.scoring_type === 'cricket' ||
      m.score_data?.team_a_cricket != null ||
      m.score_data?.team_b_cricket != null ||
      Boolean((m.score_data as any)?.overs || (m.score_data as any)?.striker_name)
    )

  const isMatchCricket = (m: SportMatch) =>
    isCricket ||
    m.score_data?.scoring_type === 'cricket' ||
    m.score_data?.team_a_cricket != null ||
    m.score_data?.team_b_cricket != null ||
    Boolean((m.score_data as any)?.overs || (m.score_data as any)?.striker_name || (m.score_data as any)?.toss_choice)

  const sportKind = detectSportKind(sport.name, sport.category)
  const sportConfig = getSportConfig(sportKind)
  const resultOnlyStandings = sportConfig.resultOnly
    ? calculateSportTournamentStandings(sportMatches, teams, sportConfig)
    : []

  return (
    <article className={`overflow-hidden rounded-3xl p-6 shadow-soft ring-1 transition ${done ? 'bg-gradient-to-br from-saffron-soft/50 to-white ring-saffron/50' : 'bg-white/70 ring-sand'}`}>
      <header className="flex items-start gap-4">
        {img ? <Img src={img} alt={`${sport.name} icon`} className="h-14 w-14 rounded-2xl object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-bark font-serif text-2xl font-bold text-saffron" aria-hidden>{sport.name.charAt(0)}</span>}
        <div className="min-w-0 flex-1">
          <h3 className="text-3xl font-semibold">{sport.name}</h3>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <p className="text-xs uppercase tracking-wider text-bark-soft">{sport.category || 'Sport'}</p>
            {sport.game_type === 'individual' ? (
              <span className="rounded-full bg-saffron-soft px-2.5 py-0.5 text-[10px] font-bold text-saffron-deep">
                👤 Individual Game {sport.max_participants ? `(Max ${sport.max_participants} per team)` : ''}
              </span>
            ) : (
              <span className="rounded-full bg-sand/60 px-2.5 py-0.5 text-[10px] font-bold text-bark">
                👥 Team Sport {sportMatches.length > 0 ? `· ${sportMatches.length} matches` : ''}
              </span>
            )}
          </div>
        </div>
        <Badge status={sport.status} />
      </header>

      {/* Live Match Notification Ribbon */}
      {liveMatches.length > 0 && (
        <div
          onClick={() => setViewingScorecardMatch(liveMatches[0])}
          className="mt-4 flex items-center justify-between rounded-2xl bg-red-600 px-4 py-2.5 text-white shadow-md cursor-pointer hover:bg-red-700 transition"
          title={`Click to open Live ${sport.name} Scorecard`}
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
            <span className="h-2.5 w-2.5 rounded-full bg-white animate-ping" />
            <span>Live Now: {liveMatches[0].round_name}</span>
          </div>
          <span className="text-xs font-medium">
            {teamName(liveMatches[0].team_a_id ?? '')?.name ?? 'TBD'} vs{' '}
            {teamName(liveMatches[0].team_b_id ?? '')?.name ?? 'TBD'}
            {' · View Scorecard ↗'}
          </span>
        </div>
      )}

      {sport.description && <p className="mt-3 text-sm text-bark-soft">{sport.description}</p>}

      {sport.registration_deadline && (
        <div className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${isDeadlinePassed(sport.registration_deadline)
            ? 'bg-red-50 text-red-800 ring-1 ring-red-200'
            : 'bg-sand/40 text-bark'
          }`}>
          <Clock className={`h-3.5 w-3.5 shrink-0 ${isDeadlinePassed(sport.registration_deadline) ? 'text-red-600' : 'text-terracotta'}`} />
          <span>
            {isDeadlinePassed(sport.registration_deadline) ? 'Registration Closed: ' : 'Registration Closes: '}
            <strong>{fmtDateTime(sport.registration_deadline)}</strong>
          </span>
        </div>
      )}

      {/* Segmented View Switcher & Cricket Stats */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-sand pb-2">
        {sportMatches.length > 0 && (
          <div className="flex gap-2">
            <button
              type="button"
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                tab === 'matches'
                  ? 'bg-bark text-ivory'
                  : 'bg-sand/40 text-bark hover:bg-sand/70'
              }`}
              onClick={() => setTab('matches')}
            >
              📅 Matches & Schedule ({sportMatches.length})
            </button>
            <button
              type="button"
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                tab === 'result'
                  ? 'bg-bark text-ivory'
                  : 'bg-sand/40 text-bark hover:bg-sand/70'
              }`}
              onClick={() => setTab('result')}
            >
              🏆 {done ? 'Final Placements' : 'Results & Standings'}
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 ml-auto">
          {(isCricket || sportMatches.length > 0) && (
            <button
              type="button"
              className="btn-outline btn-sm py-1 px-3 text-xs font-semibold flex items-center gap-1.5 border-amber-500 bg-amber-50 text-amber-950 hover:bg-amber-100"
              onClick={() => setStatsOpen(true)}
            >
              <TrendingUp className="h-3.5 w-3.5 text-amber-700" />
              {isCricket ? '📊 Stats & Caps (NRR)' : `${sportConfig.emoji} Standings & Stats`}
            </button>
          )}

          <button
            type="button"
            className="btn-outline btn-sm py-1 px-2.5 text-xs font-semibold flex items-center gap-1 text-bark hover:bg-sand/60"
            onClick={() => window.location.reload()}
            title="Refresh latest match fixtures and scores"
          >
            <RotateCw className="h-3 w-3" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* MATCHES VIEW */}
      {sportMatches.length > 0 && tab === 'matches' ? (
        <div className="mt-4 space-y-3">
          {sportConfig.resultOnly && resultOnlyStandings.length > 0 && (
            <div className="rounded-2xl border border-sand bg-white p-3.5 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-serif font-bold text-bark">
                  {sportConfig.emoji} {sport.name} Leaderboard
                </span>
                <span className="text-[11px] text-bark-soft">Match 1: 2 pts · Match 2: 1 pt</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-sand text-[10px] uppercase text-bark-soft">
                    <tr>
                      <th className="px-2 py-1.5 text-center">#</th>
                      <th className="px-2 py-1.5">Team</th>
                      <th className="px-2 py-1.5 text-center">W</th>
                      <th className="px-2 py-1.5 text-center">L</th>
                      <th className="px-2 py-1.5">Score Trail</th>
                      <th className="px-2 py-1.5 text-right font-bold">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand/40">
                    {resultOnlyStandings.map((row, idx) => (
                      <tr key={row.team.id}>
                        <td className="px-2 py-1.5 text-center font-bold text-bark-soft">{idx + 1}</td>
                        <td className="px-2 py-1.5 font-semibold text-bark flex items-center gap-1.5">
                          <ColourDot colour={row.team.colour} />
                          <span>{row.team.name}</span>
                        </td>
                        <td className="px-2 py-1.5 text-center font-bold text-emerald-700">{row.won}</td>
                        <td className="px-2 py-1.5 text-center text-rose-700">{row.lost}</td>
                        <td className="px-2 py-1.5 text-[11px] text-bark-soft">
                          {row.pointBreakdown?.length
                            ? row.pointBreakdown.length > 1
                              ? `${row.pointBreakdown.join(' + ')} = ${row.points}`
                              : `${row.points} pt${row.points === 1 ? '' : 's'}`
                            : '—'}
                        </td>
                        <td className="px-2 py-1.5 text-right font-serif font-black text-terracotta-deep">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {sportMatches.map(m => {
            const teamA = teamName(m.team_a_id ?? '')
            const teamB = teamName(m.team_b_id ?? '')
            const sc = formatMatchScoreDisplay(m, teamA, teamB, sport.name)

            return (
              <div
                key={m.id}
                onClick={() => setViewingScorecardMatch(m)}
                className={`rounded-2xl border p-4 transition group cursor-pointer hover:shadow-md hover:border-saffron/70 hover:bg-cream/60 ${
                  m.status === 'live'
                    ? 'border-red-400 bg-red-50/50 ring-1 ring-red-400'
                    : m.status === 'completed'
                    ? 'border-sand bg-white/80'
                    : 'border-sand/60 bg-cream/40'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-bark-soft pb-2 border-b border-sand/40">
                  <span className="font-semibold text-bark flex items-center gap-2">
                    Match #{m.match_number} · {m.round_name}
                    <span className="rounded-full bg-saffron-soft/70 px-2 py-0.5 text-[9px] font-bold text-bark group-hover:bg-saffron group-hover:text-ivory transition">
                      📊 Scorecard ↗
                    </span>
                  </span>
                  <div>
                    {m.status === 'live' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase animate-pulse">
                        🔴 Live
                      </span>
                    )}
                    {m.status === 'completed' && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 uppercase">
                        ✅ Final
                      </span>
                    )}
                    {m.status === 'scheduled' && (
                      <span className="rounded-full bg-sand px-2 py-0.5 text-[10px] font-medium text-bark uppercase">
                        ⏳ Scheduled
                      </span>
                    )}
                  </div>
                </div>

                {/* Matchup */}
                <div className="my-2 space-y-1.5 text-sm">
                  <div
                    className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                      m.winner_team_id && m.winner_team_id === teamA?.id
                        ? 'bg-gold/15 font-bold text-bark'
                        : 'text-bark'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <ColourDot colour={teamA?.colour} />
                      <span>{teamA?.name ?? (m.score_data?.notes ? m.score_data.notes.split(' vs ')[0] : 'TBD')}</span>
                      {m.winner_team_id && m.winner_team_id === teamA?.id && (
                        <Trophy className="h-3.5 w-3.5 text-gold shrink-0" />
                      )}
                    </div>
                    <span
                      className={`font-serif font-bold ${
                        sc.aScore.startsWith('WIN')
                          ? 'rounded-full bg-emerald-100 px-2.5 py-0.5 font-sans text-xs text-emerald-800'
                          : sc.aScore.startsWith('LOSE')
                          ? 'rounded-full bg-rose-50 px-2.5 py-0.5 font-sans text-xs font-semibold text-rose-700'
                          : sc.aScore.startsWith('DRAW') || sc.aScore.startsWith('SPLIT')
                          ? 'rounded-full bg-sand/70 px-2.5 py-0.5 font-sans text-xs font-semibold text-bark'
                          : 'text-terracotta-deep'
                      }`}
                    >
                      {sc.aScore || '—'}
                    </span>
                  </div>

                  <div
                    className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                      m.winner_team_id && m.winner_team_id === teamB?.id
                        ? 'bg-gold/15 font-bold text-bark'
                        : 'text-bark'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <ColourDot colour={teamB?.colour} />
                      <span>{teamB?.name ?? (m.score_data?.notes ? m.score_data.notes.split(' vs ')[1] : 'TBD')}</span>
                      {m.winner_team_id && m.winner_team_id === teamB?.id && (
                        <Trophy className="h-3.5 w-3.5 text-gold shrink-0" />
                      )}
                    </div>
                    <span
                      className={`font-serif font-bold ${
                        sc.bScore.startsWith('WIN')
                          ? 'rounded-full bg-emerald-100 px-2.5 py-0.5 font-sans text-xs text-emerald-800'
                          : sc.bScore.startsWith('LOSE')
                          ? 'rounded-full bg-rose-50 px-2.5 py-0.5 font-sans text-xs font-semibold text-rose-700'
                          : sc.bScore.startsWith('DRAW') || sc.bScore.startsWith('SPLIT')
                          ? 'rounded-full bg-sand/70 px-2.5 py-0.5 font-sans text-xs font-semibold text-bark'
                          : 'text-terracotta-deep'
                      }`}
                    >
                      {sc.bScore || '—'}
                    </span>
                  </div>
                </div>

                {/* Summary / Notes */}
                {(sc.summary || sc.tossText || sc.playerOfMatch || m.venue || m.scheduled_date || m.scheduled_time) && (
                  <div className="mt-2 pt-2 border-t border-sand/40 text-xs text-bark-soft space-y-0.5">
                    {sc.summary && (
                      <p className="font-semibold text-bark">{sc.summary}</p>
                    )}
                    {sc.tossText && <p className="text-[11px] text-bark-faint">🪙 {sc.tossText}</p>}
                    {sc.playerOfMatch && (
                      <p className="text-[11px] text-saffron-deep font-semibold">
                        ⭐ Player of the Match: {sc.playerOfMatch}
                      </p>
                    )}
                    {(m.scheduled_date || m.scheduled_time || m.venue) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-bark-faint">
                        {m.scheduled_date && (
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {m.scheduled_date}
                          </span>
                        )}
                        {m.scheduled_time && (
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {m.scheduled_time}
                          </span>
                        )}
                        {m.venue && (
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {m.venue}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Scorecard CTA */}
                <div className="mt-3 pt-2.5 border-t border-sand/40">
                  <button
                    type="button"
                    className="btn-outline btn-sm w-full py-1.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-saffron bg-saffron-soft/30 text-bark hover:bg-saffron hover:text-ivory transition shadow-xs"
                    onClick={(e) => {
                      e.stopPropagation()
                      setViewingScorecardMatch(m)
                    }}
                  >
                    <Activity className="h-3.5 w-3.5 text-saffron-deep group-hover:text-ivory" />
                    <span>
                      {isMatchCricket(m)
                        ? m.status === 'live'
                          ? '🔴 View Live Scorecard (Batters & Bowler) →'
                          : '📊 View Scorecard, Batters & Bowler Stats →'
                        : sportConfig.resultOnly || m.score_data?.scoring_type === 'custom'
                        ? `${sportConfig.emoji} View Match Result & Teams →`
                        : m.status === 'live'
                        ? `🔴 View Live ${sport.name} Scorecard →`
                        : `${sportConfig.emoji} View Scorecard & Match Stats →`}
                    </span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* RESULT & PLACEMENTS VIEW */
        <div className="mt-5 rounded-2xl bg-ivory/80 p-4 ring-1 ring-sand">
          {done ? (
            <ul className="space-y-2">
              {placements.map(p => {
                const t = teamName(p.team_id)
                return (
                  <li key={p.id} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-medium">
                      <Medal className={`h-5 w-5 ${p.placement === 1 ? 'text-gold' : p.placement === 2 ? 'text-gray-400' : 'text-[#A8683A]'}`} />
                      <span className="text-xs uppercase tracking-wide text-bark-soft">{p.placement === 1 ? 'Winner' : p.placement === 2 ? 'Runner-up' : ordinal(p.placement)}</span>
                      <ColourDot colour={t?.colour} />
                      <span>{t?.name ?? 'Unknown team'}</span>
                      {p.player_name && (
                        <span className="rounded-full bg-sand/60 px-2 py-0.5 text-xs text-bark font-semibold">
                          👤 {p.player_name}
                        </span>
                      )}
                    </span>
                    <span className="font-serif text-xl font-bold text-terracotta-deep">{p.points == null ? '—' : `${fmtPoints(p.points)} pts`}</span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm font-medium text-bark-soft">Result: <span className="rounded-full bg-sand px-3 py-1 text-xs font-semibold">Pending</span></p>
          )}
        </div>
      )}

      {/* Team squad collapsible */}
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="mt-4 flex w-full items-center justify-between text-sm font-medium text-terracotta-deep">
        <span className="flex items-center gap-2">
          <Users className="h-4 w-4" />
          {sTeams.length} participating team{sTeams.length === 1 ? '' : 's'} · {parts.length} {sport.game_type === 'individual' ? 'participant' : 'player'}{parts.length === 1 ? '' : 's'}
        </span>
        <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        sTeams.length ? (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {sTeams.map(st => {
              const t = teamName(st.team_id)
              const ps = parts.filter(p => p.team_id === st.team_id)
              return (
                <div key={st.team_id}>
                  <p className="flex items-center gap-2 font-serif text-lg font-semibold"><ColourDot colour={t?.colour} />{t?.name}</p>
                  {ps.length ? <ul className="ml-5 mt-1 list-disc text-sm text-bark-soft">{ps.map(p => <li key={p.id}>{p.player_name}</li>)}</ul> : <p className="ml-5 text-sm text-bark-faint">No players listed yet.</p>}
                </div>
              )
            })}
          </div>
        ) : <p className="mt-3 text-sm text-bark-soft">Participants have not been announced yet.</p>
      )}

      {viewingScorecardMatch && (() => {
        const freshMatch =
          sportMatches.find(m => m.id === viewingScorecardMatch.id) ?? viewingScorecardMatch
        return isMatchCricket(freshMatch) ? (
          <CricketLiveScorecard
            open={!!viewingScorecardMatch}
            onClose={() => setViewingScorecardMatch(null)}
            match={freshMatch}
            teams={teams}
          />
        ) : (
          <SportLiveScorecard
            open={!!viewingScorecardMatch}
            onClose={() => setViewingScorecardMatch(null)}
            match={freshMatch}
            sport={sport}
            teams={teams}
            participants={parts}
          />
        )
      })()}

      {statsOpen && (
        isCricket ? (
          <CricketTournamentStats
            open={statsOpen}
            onClose={() => setStatsOpen(false)}
            sport={sport}
            teams={teams}
            bundle={bundle}
          />
        ) : (
          <SportTournamentStats
            open={statsOpen}
            onClose={() => setStatsOpen(false)}
            sport={sport}
            teams={teams}
            bundle={bundle}
          />
        )
      )}
    </article>
  )
}

export function SportFilters({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const opts = [['all', 'All Sports'], ['upcoming', 'Upcoming'], ['in_progress', 'In Progress'], ['completed', 'Completed']]
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter sports">
      {opts.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={`rounded-full px-5 py-2 text-sm font-medium transition ${value === k ? 'bg-bark text-ivory' : 'bg-white/70 text-bark-soft ring-1 ring-sand hover:bg-sand/60'}`}>{l}</button>
      ))}
    </div>
  )
}

export function SportsGrid({ bundle, teams, emptyText }: { bundle: SportBundle; teams: Team[]; emptyText?: string }) {
  const [f, setF] = useState('all')
  const list = bundle.sports.filter(s => f === 'all' || s.status === f)
  if (!bundle.sports.length) return <EmptyState title="Results are on their way!" text={emptyText ?? 'Check back soon to see the latest HPL standings.'} />
  return (
    <div>
      <SportFilters value={f} onChange={setF} />
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {list.map(s => <SportCard key={s.id} sport={s} bundle={bundle} teams={teams} />)}
      </div>
      {!list.length && <div className="mt-8"><EmptyState title="Nothing here yet" text="No sports match this filter." /></div>}
    </div>
  )
}
