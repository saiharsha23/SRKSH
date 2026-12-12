import { useState, useMemo } from 'react'
import { Trophy, Award, Printer, Star } from 'lucide-react'
import type { Sport, Team } from '../types'
import type { SportBundle } from '../lib/data'
import { Modal, ColourDot } from './ui'
import {
  calculateSportTournamentStandings,
  calculateTournamentPlayerLeaders,
  detectSportKind,
  getSportConfig,
} from '../lib/sportScorecard'

interface SportTournamentStatsProps {
  open: boolean
  onClose: () => void
  sport: Sport
  teams: Team[]
  bundle: SportBundle
}

export default function SportTournamentStats({
  open,
  onClose,
  sport,
  teams,
  bundle,
}: SportTournamentStatsProps) {
  const [activeTab, setActiveTab] = useState<'table' | 'leaders'>('table')

  const sportMatches = useMemo(
    () => bundle.matches.filter(m => m.sport_id === sport.id),
    [bundle.matches, sport.id]
  )

  const kind = useMemo(
    () => detectSportKind(sport.name, sport.category),
    [sport.name, sport.category]
  )
  const config = useMemo(() => getSportConfig(kind), [kind])

  const standings = useMemo(
    () => calculateSportTournamentStandings(sportMatches, teams, config),
    [sportMatches, teams, config]
  )

  const playerLeaders = useMemo(
    () => calculateTournamentPlayerLeaders(sportMatches, teams, config),
    [sportMatches, teams, config]
  )

  const isResultOnly = Boolean(config.resultOnly)

  const spotlights = config.spotlightTitles.map((sp, idx) => {
    const sorted = [...playerLeaders].sort((a, b) => {
      const vA = sp.statKey === 'points' ? a.points : sp.statKey === 'actions' ? a.actions : a.stats[sp.statKey] ?? 0
      const vB = sp.statKey === 'points' ? b.points : sp.statKey === 'actions' ? b.actions : b.stats[sp.statKey] ?? 0
      return vB - vA || b.points - a.points
    })
    const top = sorted[0] ?? null
    const val = top
      ? sp.statKey === 'points'
        ? top.points
        : sp.statKey === 'actions'
        ? top.actions
        : top.stats[sp.statKey] ?? 0
      : 0

    const palettes = [
      'border-amber-300 bg-gradient-to-br from-amber-50 to-orange-100 text-amber-900',
      'border-sky-300 bg-gradient-to-br from-sky-50 to-indigo-100 text-sky-900',
      'border-emerald-300 bg-gradient-to-br from-emerald-50 to-teal-100 text-emerald-900',
    ]

    return {
      ...sp,
      holder: top,
      value: val,
      palette: palettes[idx % palettes.length],
    }
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${config.emoji} ${sport.name} · ${isResultOnly ? 'Leaderboard & Results' : 'Standings & Stats'}`}
      wide
    >
      <div className="space-y-5">
        {/* Top 3 Spotlight Cards */}
        {!isResultOnly && (
          <div className="grid gap-3 sm:grid-cols-3">
            {spotlights.map(sp => (
              <div key={sp.title} className={`rounded-2xl border p-4 shadow-sm ${sp.palette}`}>
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                  <span>{sp.title}</span>
                  <span className="rounded-full bg-white/60 px-2 py-0.5 text-[10px]">{sp.badge}</span>
                </div>
                <div className="mt-2.5">
                  <p className="font-serif text-lg font-bold text-bark">
                    {sp.holder ? sp.holder.name : '—'}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-bark-soft mt-0.5">
                    <ColourDot colour={sp.holder?.teamColour} />
                    <span>{sp.holder?.teamName ?? 'TBD'}</span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-serif text-2xl font-black text-bark">{sp.value}</span>
                    <span className="text-xs text-bark-soft">{sp.unit}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Subtabs + Print */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand pb-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('table')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                activeTab === 'table' ? 'bg-bark text-ivory' : 'bg-sand/40 text-bark hover:bg-sand/70'
              }`}
            >
              🏆 {isResultOnly ? 'Leaderboard' : 'Points Table'}
            </button>
            {!isResultOnly && (
              <button
                type="button"
                onClick={() => setActiveTab('leaders')}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'leaders' ? 'bg-bark text-ivory' : 'bg-sand/40 text-bark hover:bg-sand/70'
                }`}
              >
                ⭐ Player Leaders ({playerLeaders.length})
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full border border-sand bg-cream/70 px-3.5 py-1.5 text-xs font-semibold text-bark hover:bg-sand/60 transition shadow-xs"
          >
            <Printer className="h-3.5 w-3.5 text-terracotta" />
            <span>Print Report</span>
          </button>
        </div>

        {activeTab === 'table' && (
          <div className="overflow-x-auto rounded-2xl border border-sand bg-white shadow-soft">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-sand bg-bark text-[11px] uppercase tracking-wider text-ivory">
                <tr>
                  <th className="px-3 py-2.5 text-center">#</th>
                  <th className="px-4 py-2.5">Team</th>
                  <th className="px-3 py-2.5 text-center">P</th>
                  <th className="px-3 py-2.5 text-center">W</th>
                  <th className="px-3 py-2.5 text-center">L</th>
                  <th className="px-3 py-2.5 text-center">D</th>
                  {isResultOnly ? (
                    <th className="px-3 py-2.5">Match-by-Match Points</th>
                  ) : (
                    <>
                      <th className="px-3 py-2.5 text-center">
                        {config.mode === 'sets' ? 'Sets F-A' : 'For-Agst'}
                      </th>
                      <th className="px-3 py-2.5 text-center">Diff</th>
                    </>
                  )}
                  <th className="px-4 py-2.5 text-right font-bold">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand/50">
                {!standings.length ? (
                  <tr>
                    <td colSpan={isResultOnly ? 8 : 9} className="px-4 py-8 text-center text-bark-soft italic">
                      No completed matches recorded for {sport.name} yet.
                    </td>
                  </tr>
                ) : (
                  standings.map((row, idx) => (
                    <tr key={row.team.id} className="hover:bg-cream/30 transition">
                      <td className="px-3 py-3 text-center font-bold text-bark-soft">{idx + 1}</td>
                      <td className="px-4 py-3 font-bold text-bark flex items-center gap-2">
                        <ColourDot colour={row.team.colour} />
                        <span>{row.team.name}</span>
                        {idx === 0 && <Trophy className="h-3.5 w-3.5 text-gold" />}
                      </td>
                      <td className="px-3 py-3 text-center">{row.played}</td>
                      <td className="px-3 py-3 text-center font-bold text-emerald-700">{row.won}</td>
                      <td className="px-3 py-3 text-center text-red-700">{row.lost}</td>
                      <td className="px-3 py-3 text-center">{row.tied}</td>
                      {isResultOnly ? (
                        <td className="px-3 py-3 text-bark-soft">
                          {row.matchHistory?.length ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {row.matchHistory.map(h => (
                                <span
                                  key={`${h.matchNumber}-${h.opponentName}`}
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    h.pointsEarned > h.oppPointsEarned
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : h.pointsEarned === h.oppPointsEarned && h.pointsEarned > 0
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-sand/50 text-bark-soft'
                                  }`}
                                >
                                  vs {h.opponentName}: +{h.pointsEarned}
                                </span>
                              ))}
                              {(row.pointBreakdown?.length ?? 0) > 1 && (
                                <span className="text-[11px] font-bold text-bark">
                                  ({row.pointBreakdown!.join(' + ')} = {row.points})
                                </span>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      ) : (
                        <>
                          <td className="px-3 py-3 text-center text-bark-soft">
                            {row.forVal}-{row.againstVal}
                          </td>
                          <td className="px-3 py-3 text-center font-semibold">
                            {row.diff > 0 ? `+${row.diff}` : row.diff}
                          </td>
                        </>
                      )}
                      <td className="px-4 py-3 text-right font-serif text-base font-black text-terracotta-deep">
                        {row.points}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'leaders' && (
          <div className="overflow-x-auto rounded-2xl border border-sand bg-white shadow-soft">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-sand bg-bark text-[11px] uppercase tracking-wider text-ivory">
                <tr>
                  <th className="px-3 py-2.5 text-center">#</th>
                  <th className="px-4 py-2.5">Player</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-3 py-2.5 text-right font-bold">
                    {config.scoringType === 'football' ? 'Goals' : 'Pts'}
                  </th>
                  {config.statColumns.map(col => (
                    <th key={col.key} className="px-3 py-2.5 text-right" title={col.title}>
                      {col.label}
                    </th>
                  ))}
                  <th className="px-4 py-2.5 text-right">Plays</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand/50">
                {!playerLeaders.length ? (
                  <tr>
                    <td
                      colSpan={config.statColumns.length + 5}
                      className="px-4 py-8 text-center text-bark-soft italic"
                    >
                      Player stats populate automatically when live plays are scored with player names.
                    </td>
                  </tr>
                ) : (
                  playerLeaders.map((p, idx) => (
                    <tr key={`${p.teamId}:${p.name}`} className="hover:bg-cream/30 transition">
                      <td className="px-3 py-2.5 text-center font-bold text-bark-soft">{idx + 1}</td>
                      <td className="px-4 py-2.5 font-bold text-bark flex items-center gap-1.5">
                        {idx === 0 && <Star className="h-3.5 w-3.5 text-amber-500" />}
                        {p.name}
                      </td>
                      <td className="px-3 py-2.5 text-bark-soft">
                        <span className="inline-flex items-center gap-1.5">
                          <ColourDot colour={p.teamColour} />
                          {p.teamName}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-black text-terracotta-deep text-sm">
                        {p.points}
                      </td>
                      {config.statColumns.map(col => (
                        <td key={col.key} className="px-3 py-2.5 text-right">
                          {p.stats[col.key] ?? 0}
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-right text-bark-soft">{p.actions}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  )
}
