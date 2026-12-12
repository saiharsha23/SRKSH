import { useState, useEffect, useCallback } from 'react'
import type { Team, SportMatch, ScoringType, MatchStatus, MatchScoreData, SetDetail, CustomSubMatchResult } from '../types'
import { Modal, ColourDot, useToast } from './ui'
import { Field } from '../pages/admin/common'
import { detectScoringType } from '../lib/tournament'
import {
  detectSportKind,
  getCustomSubMatchPoints,
  getSportConfig,
  normalizeLiveState,
  notifyLiveMatchUpdate,
  parseSetScorePair,
  summarizeCustomSubMatches,
} from '../lib/sportScorecard'

interface MatchScorerModalProps {
  open: boolean
  onClose: () => void
  match: SportMatch
  teams: Team[]
  sportName: string
  onSave: (updated: Partial<SportMatch>) => Promise<void>
}

export default function MatchScorerModal({
  open,
  onClose,
  match,
  teams,
  sportName,
  onSave,
}: MatchScorerModalProps) {
  const toast = useToast()
  const detectedType = detectScoringType(sportName)
  const hasSavedPoints =
    (match.score_data?.team_a_points !== undefined && match.score_data?.team_a_points !== '') ||
    (match.score_data?.team_b_points !== undefined && match.score_data?.team_b_points !== '')
  const initialType: ScoringType =
    (detectedType === 'sets' || detectedType === 'custom') &&
    match.score_data?.scoring_type === 'points' &&
    !hasSavedPoints
      ? detectedType
      : match.score_data?.scoring_type || detectedType

  const [scoringType, setScoringType] = useState<ScoringType>(initialType)
  const [teamAId, setTeamAId] = useState(match.team_a_id ?? '')
  const [teamBId, setTeamBId] = useState(match.team_b_id ?? '')
  const [roundName, setRoundName] = useState(match.round_name)
  const [status, setStatus] = useState<MatchStatus>(match.status)
  const [winnerTeamId, setWinnerTeamId] = useState(match.winner_team_id ?? '')
  const [scheduledDate, setScheduledDate] = useState(match.scheduled_date ?? '')
  const [scheduledTime, setScheduledTime] = useState(match.scheduled_time ?? '')
  const [venue, setVenue] = useState(match.venue ?? '')

  // Cricket state
  const [tossWinner, setTossWinner] = useState(match.score_data?.toss_winner_team_id ?? '')
  const [tossDecision, setTossDecision] = useState<'bat' | 'field' | ''>(
    match.score_data?.toss_decision ?? ''
  )
  const [aRuns, setARuns] = useState(match.score_data?.team_a_cricket?.runs ?? '')
  const [aWkts, setAWkts] = useState(match.score_data?.team_a_cricket?.wickets ?? '')
  const [aOvers, setAOvers] = useState(match.score_data?.team_a_cricket?.overs ?? '')
  const [bRuns, setBRuns] = useState(match.score_data?.team_b_cricket?.runs ?? '')
  const [bWkts, setBWkts] = useState(match.score_data?.team_b_cricket?.wickets ?? '')
  const [bOvers, setBOvers] = useState(match.score_data?.team_b_cricket?.overs ?? '')

  // Football state
  const [aGoals, setAGoals] = useState(match.score_data?.team_a_goals ?? '')
  const [bGoals, setBGoals] = useState(match.score_data?.team_b_goals ?? '')
  const [aPens, setAPens] = useState(match.score_data?.penalty_shootout?.team_a ?? '')
  const [bPens, setBPens] = useState(match.score_data?.penalty_shootout?.team_b ?? '')

  // Sets state (Volleyball, Badminton)
  const [aSets, setASets] = useState(match.score_data?.team_a_sets ?? '')
  const [bSets, setBSets] = useState(match.score_data?.team_b_sets ?? '')
  const [setScores, setSetScores] = useState<string[]>(
    match.score_data?.set_scores?.length ? match.score_data.set_scores : ['', '', '']
  )

  // Points state (Kabaddi, Basketball)
  const [aPoints, setAPoints] = useState(match.score_data?.team_a_points ?? '')
  const [bPoints, setBPoints] = useState(match.score_data?.team_b_points ?? '')

  // Result-only sub-matches (e.g. Carrom: Match 1 = 2 pts, Match 2 = 1 pt)
  const [customSubResults, setCustomSubResults] = useState<CustomSubMatchResult[]>(() =>
    match.score_data?.custom_sub_results?.length
      ? match.score_data.custom_sub_results.map(sub => ({
          ...sub,
          points: getCustomSubMatchPoints(sub),
        }))
      : [
          { match_number: 1, label: 'Match 1', points: 2, winner_side: null },
          { match_number: 2, label: 'Match 2', points: 1, winner_side: null },
        ]
  )

  // Common metadata
  const [summary, setSummary] = useState(match.score_data?.result_summary ?? '')
  const [playerOfMatch, setPlayerOfMatch] = useState(match.score_data?.player_of_match ?? '')
  const [notes, setNotes] = useState(match.score_data?.notes ?? '')
  const [manualWinnerOverride, setManualWinnerOverride] = useState(false)
  const [manualSummaryOverride, setManualSummaryOverride] = useState(false)
  const [busy, setBusy] = useState(false)

  const teamA = teams.find(t => t.id === teamAId)
  const teamB = teams.find(t => t.id === teamBId)

  const computeWinnerAndSummary = useCallback(
    (forceApply = false) => {
      if (!teamA || !teamB) return

      let nextWinner: string | null = null
      let nextSummary: string | null = null

      if (scoringType === 'cricket') {
        const rA = Number(aRuns)
        const rB = Number(bRuns)
        if (aRuns !== '' && bRuns !== '') {
          if (rA > rB) {
            nextWinner = teamA.id
            nextSummary = `${teamA.name} won by ${rA - rB} runs`
          } else if (rB > rA) {
            nextWinner = teamB.id
            const wicketsLeft = bWkts !== '' ? 10 - Number(bWkts) : null
            nextSummary =
              wicketsLeft != null
                ? `${teamB.name} won by ${wicketsLeft} wickets`
                : `${teamB.name} won`
          } else {
            nextWinner = ''
            nextSummary = 'Match tied'
          }
        }
      } else if (scoringType === 'football') {
        const gA = Number(aGoals)
        const gB = Number(bGoals)
        if (aGoals !== '' && bGoals !== '') {
          if (gA > gB) {
            nextWinner = teamA.id
            nextSummary = `${teamA.name} won ${gA} - ${gB}`
          } else if (gB > gA) {
            nextWinner = teamB.id
            nextSummary = `${teamB.name} won ${gB} - ${gA}`
          } else {
            const pA = Number(aPens)
            const pB = Number(bPens)
            if (aPens !== '' && bPens !== '') {
              if (pA > pB) {
                nextWinner = teamA.id
                nextSummary = `${teamA.name} won ${gA}-${gB} (${pA}-${pB} on pens)`
              } else if (pB > pA) {
                nextWinner = teamB.id
                nextSummary = `${teamB.name} won ${gB}-${gA} (${pB}-${pA} on pens)`
              }
            } else {
              nextWinner = ''
              nextSummary = `Match drawn ${gA} - ${gB}`
            }
          }
        }
      } else if (scoringType === 'sets') {
        if (aSets !== '' || bSets !== '') {
          const sA = Number(aSets || 0)
          const sB = Number(bSets || 0)
          const validSets = setScores.map(s => s.trim()).filter(Boolean).join(', ')
          if (sA > sB) {
            nextWinner = teamA.id
            nextSummary = `${teamA.name} won ${sA}-${sB}${validSets ? ` (${validSets})` : ''}`
          } else if (sB > sA) {
            nextWinner = teamB.id
            nextSummary = `${teamB.name} won ${sB}-${sA}${validSets ? ` (${validSets})` : ''}`
          } else if (sA === sB && sA > 0) {
            nextWinner = ''
            nextSummary = validSets ? `Tied ${sA}-${sB} (${validSets})` : `Tied ${sA}-${sB}`
          }
        }
      } else if (scoringType === 'custom') {
        const decided = customSubResults.filter(r => r.winner_side != null)
        if (decided.length > 0) {
          const { ptsA, ptsB } = summarizeCustomSubMatches(decided)
          nextWinner = ptsA > ptsB ? teamA.id : ptsB > ptsA ? teamB.id : ''
          nextSummary = decided
            .map(r => {
              const pts = getCustomSubMatchPoints(r)
              const wName =
                r.winner_side === 'a'
                  ? teamA.name
                  : r.winner_side === 'b'
                  ? teamB.name
                  : null
              return wName ? `${r.label}: ${wName} Won (+${pts})` : `${r.label}: Draw (+${pts / 2})`
            })
            .join(' · ')
        } else if (winnerTeamId && winnerTeamId === teamA.id) {
          nextSummary = `${teamA.name} won`
        } else if (winnerTeamId && winnerTeamId === teamB.id) {
          nextSummary = `${teamB.name} won`
        } else if (status === 'completed') {
          nextSummary = 'Match drawn'
        }
      } else {
        const pA = Number(aPoints)
        const pB = Number(bPoints)
        if (aPoints !== '' && bPoints !== '') {
          if (pA > pB) {
            nextWinner = teamA.id
            nextSummary = `${teamA.name} won by ${pA - pB} pts (${pA} - ${pB})`
          } else if (pB > pA) {
            nextWinner = teamB.id
            nextSummary = `${teamB.name} won by ${pB - pA} pts (${pB} - ${pA})`
          } else {
            nextWinner = ''
            nextSummary = `Tie (${pA} - ${pB})`
          }
        }
      }

      if (nextWinner !== null && (forceApply || !manualWinnerOverride)) {
        setWinnerTeamId(nextWinner)
      }
      if (nextSummary !== null && (forceApply || !manualSummaryOverride)) {
        setSummary(nextSummary)
      }
    },
    [
      teamA,
      teamB,
      scoringType,
      status,
      winnerTeamId,
      aRuns,
      bRuns,
      bWkts,
      aGoals,
      bGoals,
      aPens,
      bPens,
      aSets,
      bSets,
      setScores,
      aPoints,
      bPoints,
      customSubResults,
      manualWinnerOverride,
      manualSummaryOverride,
    ]
  )

  // Automatically calculate Sets Won whenever Set-by-Set scores (e.g. "25-21") change
  useEffect(() => {
    if (scoringType !== 'sets') return
    const pairs = setScores.map(parseSetScorePair).filter((p): p is [number, number] => p !== null)
    if (pairs.length === 0) return
    let winsA = 0
    let winsB = 0
    for (const [pa, pb] of pairs) {
      if (pa > pb) winsA++
      else if (pb > pa) winsB++
    }
    setASets(String(winsA))
    setBSets(String(winsB))
  }, [scoringType, setScores])

  // Automatically update Winner & Result Summary whenever scores change
  useEffect(() => {
    computeWinnerAndSummary(false)
  }, [computeWinnerAndSummary])

  function autoComputeWinnerAndSummary() {
    setManualWinnerOverride(false)
    setManualSummaryOverride(false)
    computeWinnerAndSummary(true)
  }

  async function handleSave() {
    setBusy(true)
    try {
      const scoreData: MatchScoreData = {
        ...match.score_data,
        scoring_type: scoringType,
        result_summary: summary.trim() || null,
        player_of_match: playerOfMatch.trim() || null,
        notes: notes.trim() || null,
      }

      if (scoringType === 'cricket') {
        scoreData.toss_winner_team_id = tossWinner || null
        scoreData.toss_decision = tossDecision ? (tossDecision as 'bat' | 'field') : null
        scoreData.team_a_cricket = {
          runs: aRuns,
          wickets: aWkts,
          overs: aOvers,
        }
        scoreData.team_b_cricket = {
          runs: bRuns,
          wickets: bWkts,
          overs: bOvers,
        }
      } else if (scoringType === 'football') {
        scoreData.team_a_goals = aGoals
        scoreData.team_b_goals = bGoals
        if (aPens !== '' || bPens !== '') {
          scoreData.penalty_shootout = { team_a: aPens, team_b: bPens }
        } else {
          scoreData.penalty_shootout = null
        }

        const kind = detectSportKind(sportName, null, { scoring_type: 'football' })
        const cfg = getSportConfig(kind)
        const prevState = normalizeLiveState(match, kind)
        const gA = Number(aGoals) || 0
        const gB = Number(bGoals) || 0
        const existingPeriods = prevState.period_scores ?? []
        const sumPrevA = existingPeriods.slice(1).reduce((s, p) => s + p.team_a, 0)
        const sumPrevB = existingPeriods.slice(1).reduce((s, p) => s + p.team_b, 0)
        const updatedPeriods =
          existingPeriods.length > 0
            ? existingPeriods.map((p, idx) =>
                idx === 0
                  ? { ...p, team_a: Math.max(0, gA - sumPrevA), team_b: Math.max(0, gB - sumPrevB) }
                  : p
              )
            : [
                { period: 1, label: cfg.defaultPeriodNames[0] ?? '1st Half', team_a: gA, team_b: gB },
                { period: 2, label: cfg.defaultPeriodNames[1] ?? '2nd Half', team_a: 0, team_b: 0 },
              ]
        scoreData.live_state = {
          ...prevState,
          period_scores: updatedPeriods,
          phase_text: status === 'completed' ? 'Full Time' : prevState.phase_text,
        }
      } else if (scoringType === 'sets') {
        const cleanedSets = setScores.map(s => s.trim()).filter(Boolean)
        scoreData.team_a_sets = aSets
        scoreData.team_b_sets = bSets
        scoreData.set_scores = cleanedSets

        const kind = detectSportKind(sportName, null, { scoring_type: 'sets' })
        const cfg = getSportConfig(kind)
        const prevState = normalizeLiveState(match, kind)
        const parsedPairs = cleanedSets.map(parseSetScorePair)
        const totalSets = Math.max(prevState.best_of ?? cfg.defaultBestOf, cleanedSets.length || cfg.defaultBestOf)
        const nextSets: SetDetail[] = Array.from({ length: totalSets }, (_, idx) => {
          const pair = parsedPairs[idx]
          const prev = prevState.sets?.[idx]
          const target =
            prev?.target_points ??
            (totalSets > 1 && idx === totalSets - 1
              ? cfg.defaultDecidingSetPoints
              : cfg.defaultPointsPerSet)
          if (pair) {
            const w: 'a' | 'b' | null = pair[0] > pair[1] ? 'a' : pair[1] > pair[0] ? 'b' : null
            return {
              set_number: idx + 1,
              team_a_points: pair[0],
              team_b_points: pair[1],
              winner_side: w,
              target_points: target,
              status: status === 'completed' || w ? 'completed' : 'live',
            }
          }
          return {
            set_number: idx + 1,
            team_a_points: 0,
            team_b_points: 0,
            winner_side: null,
            target_points: target,
            status: idx === 0 && status === 'live' ? 'live' : 'upcoming',
          }
        })
        const activeIdx = nextSets.findIndex(s => s.status === 'live')
        scoreData.live_state = {
          ...prevState,
          best_of: totalSets,
          total_periods: totalSets,
          current_period: activeIdx >= 0 ? activeIdx + 1 : Math.max(1, cleanedSets.length),
          sets: nextSets,
          phase_text:
            status === 'completed'
              ? 'Full Time'
              : `${cfg.periodLabel} ${activeIdx >= 0 ? activeIdx + 1 : Math.max(1, cleanedSets.length)}`,
        }
      } else if (scoringType === 'custom') {
        delete scoreData.team_a_points
        delete scoreData.team_b_points
        delete scoreData.live_state
        scoreData.custom_sub_results = customSubResults
      } else {
        scoreData.team_a_points = aPoints
        scoreData.team_b_points = bPoints

        const kind = detectSportKind(sportName, null, { scoring_type: 'points' })
        const cfg = getSportConfig(kind)
        const prevState = normalizeLiveState(match, kind)
        const pA = Number(aPoints) || 0
        const pB = Number(bPoints) || 0
        const existingPeriods = prevState.period_scores ?? []
        const sumPrevA = existingPeriods.slice(1).reduce((s, p) => s + p.team_a, 0)
        const sumPrevB = existingPeriods.slice(1).reduce((s, p) => s + p.team_b, 0)
        const updatedPeriods =
          existingPeriods.length > 0
            ? existingPeriods.map((p, idx) =>
                idx === 0
                  ? { ...p, team_a: Math.max(0, pA - sumPrevA), team_b: Math.max(0, pB - sumPrevB) }
                  : p
              )
            : [
                { period: 1, label: cfg.defaultPeriodNames[0] ?? 'Period 1', team_a: pA, team_b: pB },
                { period: 2, label: cfg.defaultPeriodNames[1] ?? 'Period 2', team_a: 0, team_b: 0 },
              ]
        scoreData.live_state = {
          ...prevState,
          period_scores: updatedPeriods,
          phase_text: status === 'completed' ? 'Full Time' : prevState.phase_text,
        }
      }

      await onSave({
        team_a_id: teamAId || null,
        team_b_id: teamBId || null,
        round_name: roundName.trim() || 'Match',
        status,
        winner_team_id: winnerTeamId || null,
        scheduled_date: scheduledDate || null,
        scheduled_time: scheduledTime.trim() || null,
        venue: venue.trim() || null,
        score_data: scoreData,
      })

      notifyLiveMatchUpdate(match.id, match.sport_id)
      toast('success', 'Match updated successfully!')
      onClose()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not save match score')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Match ${match.match_number} · ${roundName}`}
      wide
    >
      <div className="space-y-6">
        {/* Match Header Config */}
        <div className="grid gap-3 rounded-2xl bg-cream/70 p-4 sm:grid-cols-3">
          <Field label="Round / Stage Name">
            <input
              className="input"
              value={roundName}
              onChange={e => setRoundName(e.target.value)}
              placeholder="e.g. Semi-Final 1, Round 1"
            />
          </Field>
          <Field label="Match Date">
            <input
              type="date"
              className="input"
              value={scheduledDate}
              onChange={e => setScheduledDate(e.target.value)}
            />
          </Field>
          <Field label="Match Time">
            <input
              className="input"
              value={scheduledTime}
              onChange={e => setScheduledTime(e.target.value)}
              placeholder="e.g. 04:30 PM"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Venue / Ground">
              <input
                className="input"
                value={venue}
                onChange={e => setVenue(e.target.value)}
                placeholder="e.g. Main Ground, Basketball Court 1"
              />
            </Field>
          </div>
          <Field label="Match Status">
            <select
              className="input font-semibold"
              value={status}
              onChange={e => setStatus(e.target.value as MatchStatus)}
            >
              <option value="scheduled">⏳ Scheduled</option>
              <option value="live">🔴 LIVE</option>
              <option value="completed">✅ Completed</option>
              <option value="cancelled">❌ Cancelled</option>
            </select>
          </Field>
        </div>

        {/* Teams Matchup */}
        <div className="rounded-2xl border border-sand bg-white p-4 shadow-soft">
          <h4 className="mb-3 font-serif text-base font-semibold">Teams</h4>
          <div className="grid items-center gap-4 sm:grid-cols-2">
            <div>
              <Field label="Team A">
                <select
                  className="input"
                  value={teamAId}
                  onChange={e => setTeamAId(e.target.value)}
                >
                  <option value="">— Select Team A (or TBD) —</option>
                  {teams.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              {teamA && (
                <div className="mt-1 flex items-center gap-1.5 text-xs text-bark-soft">
                  <ColourDot colour={teamA.colour} />
                  <span>Captain: {teamA.captain_name}</span>
                </div>
              )}
            </div>

            <div>
              <Field label="Team B">
                <select
                  className="input"
                  value={teamBId}
                  onChange={e => setTeamBId(e.target.value)}
                >
                  <option value="">— Select Team B (or TBD) —</option>
                  {teams.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              {teamB && (
                <div className="mt-1 flex items-center gap-1.5 text-xs text-bark-soft">
                  <ColourDot colour={teamB.colour} />
                  <span>Captain: {teamB.captain_name}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scoring Engine Picker */}
        <div className="rounded-2xl border border-sand bg-sand/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h4 className="font-serif text-base font-semibold">Sport Scoring Engine</h4>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['cricket', '🏏 Cricket'],
                  ['football', '⚽ Football'],
                  ['sets', '🏐 Sets / Rackets'],
                  ['points', '🤼 Points / Generic'],
                  ['custom', '🎯 Win / Lose'],
                ] as const
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    scoringType === t
                      ? 'bg-bark text-ivory'
                      : 'bg-white text-bark hover:bg-sand/60'
                  }`}
                  onClick={() => setScoringType(t)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* CRICKET SCORING */}
          {scoringType === 'cricket' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Toss Winner">
                  <select
                    className="input"
                    value={tossWinner}
                    onChange={e => setTossWinner(e.target.value)}
                  >
                    <option value="">— None / Not decided —</option>
                    {teamA && <option value={teamA.id}>{teamA.name}</option>}
                    {teamB && <option value={teamB.id}>{teamB.name}</option>}
                  </select>
                </Field>
                <Field label="Toss Decision">
                  <select
                    className="input"
                    value={tossDecision}
                    onChange={e => setTossDecision(e.target.value as 'bat' | 'field' | '')}
                  >
                    <option value="">— Not decided —</option>
                    <option value="bat">Elected to Bat First</option>
                    <option value="field">Elected to Field / Bowl First</option>
                  </select>
                </Field>
              </div>

              {/* Innings 1 / Team A */}
              <div className="rounded-xl border border-sand bg-white p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-bark">
                  {teamA?.name ?? 'Team A'} · Innings
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Runs">
                    <input
                      type="number"
                      className="input"
                      placeholder="e.g. 142"
                      value={aRuns}
                      onChange={e => setARuns(e.target.value)}
                    />
                  </Field>
                  <Field label="Wickets">
                    <input
                      type="number"
                      min="0"
                      max="10"
                      className="input"
                      placeholder="e.g. 6"
                      value={aWkts}
                      onChange={e => setAWkts(e.target.value)}
                    />
                  </Field>
                  <Field label="Overs">
                    <input
                      className="input"
                      placeholder="e.g. 15.0"
                      value={aOvers}
                      onChange={e => setAOvers(e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              {/* Innings 2 / Team B */}
              <div className="rounded-xl border border-sand bg-white p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-bark">
                  {teamB?.name ?? 'Team B'} · Innings
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Runs">
                    <input
                      type="number"
                      className="input"
                      placeholder="e.g. 138"
                      value={bRuns}
                      onChange={e => setBRuns(e.target.value)}
                    />
                  </Field>
                  <Field label="Wickets">
                    <input
                      type="number"
                      min="0"
                      max="10"
                      className="input"
                      placeholder="e.g. 9"
                      value={bWkts}
                      onChange={e => setBWkts(e.target.value)}
                    />
                  </Field>
                  <Field label="Overs">
                    <input
                      className="input"
                      placeholder="e.g. 15.0"
                      value={bOvers}
                      onChange={e => setBOvers(e.target.value)}
                    />
                  </Field>
                </div>
              </div>
            </div>
          )}

          {/* FOOTBALL / HOCKEY SCORING */}
          {scoringType === 'football' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <Field label={`${teamA?.name ?? 'Team A'} · Goals`}>
                  <input
                    type="number"
                    min="0"
                    className="input text-center text-lg font-bold"
                    placeholder="0"
                    value={aGoals}
                    onChange={e => setAGoals(e.target.value)}
                  />
                </Field>
                <Field label={`${teamB?.name ?? 'Team B'} · Goals`}>
                  <input
                    type="number"
                    min="0"
                    className="input text-center text-lg font-bold"
                    placeholder="0"
                    value={bGoals}
                    onChange={e => setBGoals(e.target.value)}
                  />
                </Field>
              </div>

              <div className="rounded-xl bg-white p-3 border border-sand">
                <p className="text-xs font-semibold text-bark-soft mb-2">
                  Penalty Shootout (if match tied):
                </p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label={`${teamA?.name ?? 'Team A'} Penalties`}>
                    <input
                      type="number"
                      min="0"
                      className="input"
                      placeholder="e.g. 4"
                      value={aPens}
                      onChange={e => setAPens(e.target.value)}
                    />
                  </Field>
                  <Field label={`${teamB?.name ?? 'Team B'} Penalties`}>
                    <input
                      type="number"
                      min="0"
                      className="input"
                      placeholder="e.g. 3"
                      value={bPens}
                      onChange={e => setBPens(e.target.value)}
                    />
                  </Field>
                </div>
              </div>
            </div>
          )}

          {/* SETS SCORING (Volleyball, Badminton, TT) */}
          {scoringType === 'sets' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <Field label={`${teamA?.name ?? 'Team A'} · Sets Won`}>
                  <input
                    type="number"
                    min="0"
                    className="input text-center text-lg font-bold"
                    placeholder="2"
                    value={aSets}
                    onChange={e => setASets(e.target.value)}
                  />
                </Field>
                <Field label={`${teamB?.name ?? 'Team B'} · Sets Won`}>
                  <input
                    type="number"
                    min="0"
                    className="input text-center text-lg font-bold"
                    placeholder="1"
                    value={bSets}
                    onChange={e => setBSets(e.target.value)}
                  />
                </Field>
              </div>

              <div className="rounded-xl bg-white p-3 border border-sand">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-bark-soft">
                    Set-by-Set Breakdown (e.g. "25-21" — auto-calculates sets & winner):
                  </p>
                  {setScores.length < 5 && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-terracotta-deep hover:underline"
                      onClick={() => setSetScores(s => [...s, ''])}
                    >
                      + Add Set {setScores.length + 1}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {setScores.map((sc, idx) => (
                    <Field key={idx} label={`Set ${idx + 1}`}>
                      <input
                        className="input"
                        placeholder="e.g. 25-21"
                        value={sc}
                        onChange={e => {
                          const next = [...setScores]
                          next[idx] = e.target.value
                          setSetScores(next)
                        }}
                      />
                    </Field>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* RESULT-ONLY (WIN / LOSE) SCORING (E.G. CARROM WITH 2 INNER MATCHES) */}
          {scoringType === 'custom' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-bark-soft">
                  Pick who <strong>Won</strong> each inner match (Match 1: <strong>2 pts</strong>, Match 2: <strong>1 pt</strong>).
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setCustomSubResults(prev => [
                      ...prev,
                      {
                        match_number: prev.length + 1,
                        label: `Match ${prev.length + 1}`,
                        points: 1,
                        winner_side: null,
                      },
                    ])
                  }
                  className="text-xs font-semibold text-terracotta-deep hover:underline"
                >
                  + Add Match {customSubResults.length + 1}
                </button>
              </div>

              <div className="space-y-2.5">
                {customSubResults.map((sub, idx) => {
                  const subPts = getCustomSubMatchPoints(sub)
                  return (
                  <div
                    key={sub.match_number}
                    className="rounded-2xl border border-sand bg-white p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-bark">
                          {sub.label}
                        </span>
                        <select
                          aria-label={`${sub.label} points`}
                          className="rounded-lg border border-sand bg-cream/60 px-2 py-0.5 text-[11px] font-bold text-bark"
                          value={subPts}
                          onChange={e => {
                            const val = Math.max(1, Number(e.target.value) || 1)
                            setManualWinnerOverride(false)
                            setManualSummaryOverride(false)
                            setCustomSubResults(prev =>
                              prev.map((item, i) => (i === idx ? { ...item, points: val } : item))
                            )
                          }}
                        >
                          <option value={2}>2 pts</option>
                          <option value={1}>1 pt</option>
                          <option value={3}>3 pts</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-bark-soft">
                          {sub.winner_side === 'a'
                            ? `${teamA?.name ?? 'Team A'} Won (+${subPts} pt${subPts === 1 ? '' : 's'})`
                            : sub.winner_side === 'b'
                            ? `${teamB?.name ?? 'Team B'} Won (+${subPts} pt${subPts === 1 ? '' : 's'})`
                            : sub.winner_side === 'draw'
                            ? `Draw (+${subPts / 2} pt each)`
                            : 'Pending'}
                        </span>
                        {customSubResults.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCustomSubResults(prev =>
                                prev
                                  .filter((_, i) => i !== idx)
                                  .map((item, i) => ({
                                    ...item,
                                    match_number: i + 1,
                                    label: `Match ${i + 1}`,
                                  }))
                              )
                            }
                            className="text-[11px] text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => {
                          const next = customSubResults.map((item, i) =>
                            i === idx
                              ? { ...item, winner_side: item.winner_side === 'a' ? null : ('a' as const) }
                              : item
                          )
                          setManualWinnerOverride(false)
                          setManualSummaryOverride(false)
                          setCustomSubResults(next)
                          if (next.every(r => r.winner_side !== null)) setStatus('completed')
                          else if (next.some(r => r.winner_side !== null)) setStatus('live')
                        }}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition text-left ${
                          sub.winner_side === 'a'
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/30'
                            : 'border-sand bg-cream/40 text-bark hover:bg-cream'
                        }`}
                      >
                        🏆 {teamA?.name ?? 'Team A'} Won
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = customSubResults.map((item, i) =>
                            i === idx
                              ? { ...item, winner_side: item.winner_side === 'b' ? null : ('b' as const) }
                              : item
                          )
                          setManualWinnerOverride(false)
                          setManualSummaryOverride(false)
                          setCustomSubResults(next)
                          if (next.every(r => r.winner_side !== null)) setStatus('completed')
                          else if (next.some(r => r.winner_side !== null)) setStatus('live')
                        }}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition text-left ${
                          sub.winner_side === 'b'
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/30'
                            : 'border-sand bg-cream/40 text-bark hover:bg-cream'
                        }`}
                      >
                        🏆 {teamB?.name ?? 'Team B'} Won
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = customSubResults.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  winner_side: item.winner_side === 'draw' ? null : ('draw' as const),
                                }
                              : item
                          )
                          setManualWinnerOverride(false)
                          setManualSummaryOverride(false)
                          setCustomSubResults(next)
                          if (next.every(r => r.winner_side !== null)) setStatus('completed')
                          else if (next.some(r => r.winner_side !== null)) setStatus('live')
                        }}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition text-left ${
                          sub.winner_side === 'draw'
                            ? 'border-amber-500 bg-amber-50 text-bark ring-2 ring-amber-500/30'
                            : 'border-sand bg-cream/40 text-bark-soft hover:bg-cream'
                        }`}
                      >
                        🤝 Draw
                      </button>
                    </div>
                  </div>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bark px-3.5 py-2 text-xs text-ivory">
                <span className="font-semibold">Points in this fixture:</span>
                <span className="font-bold text-saffron">
                  {(() => {
                    const { ptsA: pA, ptsB: pB } = summarizeCustomSubMatches(customSubResults)
                    return `${teamA?.name ?? 'Team A'}: ${pA} pt${pA === 1 ? '' : 's'} · ${teamB?.name ?? 'Team B'}: ${pB} pt${pB === 1 ? '' : 's'}`
                  })()}
                </span>
              </div>
            </div>
          )}

          {/* POINTS / KABADDI / BASKETBALL SCORING */}
          {scoringType === 'points' && (
            <div className="grid grid-cols-2 gap-4">
              <Field label={`${teamA?.name ?? 'Team A'} · Points`}>
                <input
                  type="number"
                  min="0"
                  className="input text-center text-lg font-bold"
                  placeholder="e.g. 38"
                  value={aPoints}
                  onChange={e => setAPoints(e.target.value)}
                />
              </Field>
              <Field label={`${teamB?.name ?? 'Team B'} · Points`}>
                <input
                  type="number"
                  min="0"
                  className="input text-center text-lg font-bold"
                  placeholder="e.g. 32"
                  value={bPoints}
                  onChange={e => setBPoints(e.target.value)}
                />
              </Field>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-[11px] text-bark-soft">
              ✨ Winner &amp; Result Summary auto-update as you enter scores
            </span>
            <button
              type="button"
              className="btn-outline btn-sm text-xs"
              onClick={autoComputeWinnerAndSummary}
            >
              ⚡ Recalculate Winner &amp; Summary
            </button>
          </div>
        </div>

        {/* Winner & Result Summary */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Official Match Winner">
            <select
              className="input font-semibold"
              value={winnerTeamId}
              onChange={e => {
                setManualWinnerOverride(true)
                setWinnerTeamId(e.target.value)
              }}
            >
              <option value="">— No Winner / Tie / In Progress —</option>
              {teamA && <option value={teamA.id}>🏆 {teamA.name}</option>}
              {teamB && <option value={teamB.id}>🏆 {teamB.name}</option>}
            </select>
          </Field>

          <Field label="Player of the Match (optional)">
            <input
              className="input"
              value={playerOfMatch}
              onChange={e => setPlayerOfMatch(e.target.value)}
              placeholder="e.g. Rahul (42 runs, 2 wkts)"
            />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Result Summary Note">
              <input
                className="input"
                value={summary}
                onChange={e => {
                  setManualSummaryOverride(true)
                  setSummary(e.target.value)
                }}
                placeholder="e.g. Spartans won by 14 runs"
              />
            </Field>
          </div>
        </div>

        {/* Modal Buttons */}
        <div className="flex justify-end gap-3 pt-4 border-t border-sand">
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            {busy ? 'Saving...' : 'Save Match & Scores'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
