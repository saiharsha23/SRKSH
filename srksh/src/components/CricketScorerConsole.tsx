import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  RotateCcw,
  Swords,
  Trophy,
  UserCheck,
  CheckCircle,
  AlertTriangle,
  Sparkles,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Team, SportMatch, CricketMatch, CricketDelivery, CricketWicketType, CricketExtraType } from '../types'
import { Modal, ColourDot, useToast, Spinner } from './ui'
import { Field } from '../pages/admin/common'
import {
  calculateCricketScorecard,
  formatBallBadge,
  generateAutoCommentary,
  ballsToOvers,
} from '../lib/cricket'

interface CricketScorerConsoleProps {
  open: boolean
  onClose: () => void
  match: SportMatch
  teams: Team[]
  onChanged: () => void
}

export default function CricketScorerConsole({
  open,
  onClose,
  match,
  teams,
  onChanged,
}: CricketScorerConsoleProps) {
  const toast = useToast()
  const teamA = teams.find(t => t.id === match.team_a_id)
  const teamB = teams.find(t => t.id === match.team_b_id)

  const [loading, setLoading] = useState(true)
  const [cricketMatch, setCricketMatch] = useState<CricketMatch | null>(null)
  const [deliveries, setDeliveries] = useState<CricketDelivery[]>([])

  // Setup state (for new cricket match)
  const [oversLimit, setOversLimit] = useState(15)
  const [tossWinner, setTossWinner] = useState(match.team_a_id ?? '')
  const [tossDecision, setTossDecision] = useState<'bat' | 'field'>('bat')
  const [striker, setStriker] = useState('')
  const [bowler, setBowler] = useState('')

  // Modals inside scorer
  const [wicketModalOpen, setWicketModalOpen] = useState(false)
  const [wicketType, setWicketType] = useState<CricketWicketType>('caught')
  const [wicketFielder, setWicketFielder] = useState('')
  const [nextBatter, setNextBatter] = useState('')

  const [noBallModalOpen, setNoBallModalOpen] = useState(false)
  const [wideModalOpen, setWideModalOpen] = useState(false)

  const [newBatterModalOpen, setNewBatterModalOpen] = useState(false)
  const [newBatterName, setNewBatterName] = useState('')

  const [newBowlerModalOpen, setNewBowlerModalOpen] = useState(false)
  const [newBowlerName, setNewBowlerName] = useState('')

  const [endInningsConfirm, setEndInningsConfirm] = useState(false)
  const [finishMatchConfirm, setFinishMatchConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  // Load or initialize cricket_match
  const loadCricketData = useCallback(async () => {
    setLoading(true)
    try {
      const { data: existing, error } = await supabase
        .from('cricket_matches')
        .select('*')
        .eq('match_id', match.id)
        .maybeSingle()

      if (error) throw error

      if (existing) {
        setCricketMatch(existing as CricketMatch)
        setStriker(existing.striker_name ?? '')
        setBowler(existing.bowler_name ?? '')
        setOversLimit(existing.overs_limit ?? 15)

        // Load deliveries
        const { data: delData, error: delError } = await supabase
          .from('cricket_deliveries')
          .select('*')
          .eq('cricket_match_id', existing.id)
          .order('created_at', { ascending: true })

        if (delError) throw delError
        setDeliveries((delData ?? []) as CricketDelivery[])
      } else {
        setCricketMatch(null)
      }
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Error loading cricket match')
    } finally {
      setLoading(false)
    }
  }, [match.id, toast])

  useEffect(() => {
    if (open) void loadCricketData()
  }, [open, loadCricketData])

  // Setup & Start Match
  async function handleStartMatch() {
    if (!striker.trim() || !bowler.trim()) {
      toast('error', 'Please enter Opening Batter and Opening Bowler.')
      return
    }

    setBusy(true)
    try {
      const battingFirst =
        tossDecision === 'bat'
          ? tossWinner
          : tossWinner === match.team_a_id
          ? match.team_b_id
          : match.team_a_id

      const { data, error } = await supabase
        .from('cricket_matches')
        .insert([
          {
            match_id: match.id,
            overs_limit: oversLimit,
            toss_winner_team_id: tossWinner,
            toss_decision: tossDecision,
            current_innings: 1,
            batting_first_team_id: battingFirst,
            striker_name: striker.trim(),
            non_striker_name: '',
            bowler_name: bowler.trim(),
            status: 'innings1',
          },
        ])
        .select()
        .single()

      if (error) throw error

      // Update sport_match status to 'live'
      await supabase
        .from('sport_matches')
        .update({ status: 'live', updated_at: new Date().toISOString() })
        .eq('id', match.id)

      setCricketMatch(data as CricketMatch)
      setDeliveries([])
      toast('success', 'Match started! Live scoring is active.')
      onChanged()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not initialize match')
    } finally {
      setBusy(false)
    }
  }

  // Current innings calculation
  const currentInningsNum = cricketMatch?.current_innings ?? 1
  const scorecard = useMemo(() => {
    return calculateCricketScorecard(deliveries, currentInningsNum)
  }, [deliveries, currentInningsNum])

  // Current over balls
  const currentOverNumber = Math.floor(scorecard.legalBalls / 6)
  const currentOverBalls = useMemo(() => {
    return deliveries.filter(
      d => d.innings === currentInningsNum && d.over_number === currentOverNumber
    )
  }, [deliveries, currentInningsNum, currentOverNumber])

  // Determine Batting Team & Bowling Team
  const battingTeam = useMemo(() => {
    if (!cricketMatch) return null
    if (cricketMatch.current_innings === 1) {
      return cricketMatch.batting_first_team_id === teamA?.id ? teamA : teamB
    } else {
      return cricketMatch.batting_first_team_id === teamA?.id ? teamB : teamA
    }
  }, [cricketMatch, teamA, teamB])

  const bowlingTeam = useMemo(() => {
    return battingTeam?.id === teamA?.id ? teamB : teamA
  }, [battingTeam, teamA, teamB])

  // Available player lists for dropdown suggestions
  const battingSquad = useMemo(() => {
    return battingTeam?.team_members?.map(m => m.name) ?? []
  }, [battingTeam])

  const bowlingSquad = useMemo(() => {
    return bowlingTeam?.team_members?.map(m => m.name) ?? []
  }, [bowlingTeam])

  // Ball Delivery Record
  async function recordDelivery(params: {
    runsBatter: number
    isExtra: boolean
    extraType?: CricketExtraType | null
    extraRuns?: number
    isWicket: boolean
    wicketType?: CricketWicketType | null
    playerDismissed?: string | null
    fielderName?: string | null
    nextBatterName?: string | null
  }) {
    if (!cricketMatch) return
    setBusy(true)

    try {
      const isLegal = !params.isExtra || (params.extraType !== 'wide' && params.extraType !== 'no_ball')
      const nextLegalBall = isLegal ? (scorecard.legalBalls % 6) + 1 : scorecard.legalBalls % 6

      // Commentary
      const commentary = generateAutoCommentary({
        striker: striker.trim(),
        bowler: bowler.trim(),
        runs: params.runsBatter,
        isExtra: params.isExtra,
        extraType: params.extraType,
        extraRuns: params.extraRuns,
        isWicket: params.isWicket,
        wicketType: params.wicketType,
        playerDismissed: params.playerDismissed,
        fielder: params.fielderName,
      })

      const deliveryPayload = {
        cricket_match_id: cricketMatch.id,
        innings: currentInningsNum,
        over_number: currentOverNumber,
        ball_in_over: nextLegalBall,
        striker_name: striker.trim(),
        non_striker_name: '',
        bowler_name: bowler.trim(),
        runs_batter: params.runsBatter,
        is_extra: params.isExtra,
        extra_type: params.extraType || null,
        extra_runs: params.extraRuns || (params.isExtra ? 1 : 0),
        is_wicket: params.isWicket,
        wicket_type: params.wicketType || null,
        player_dismissed: params.playerDismissed || (params.isWicket ? striker.trim() : null),
        fielder_name: params.fielderName || null,
        commentary,
      }

      const { data: newDel, error: delErr } = await supabase
        .from('cricket_deliveries')
        .insert([deliveryPayload])
        .select()
        .single()

      if (delErr) throw delErr

      const updatedDeliveries = [...deliveries, newDel as CricketDelivery]
      setDeliveries(updatedDeliveries)

      // Calculate new score after this ball
      const newScore = calculateCricketScorecard(updatedDeliveries, currentInningsNum)

      // Update active batter if wicket fell
      let newStriker = striker
      if (params.isWicket && params.nextBatterName) {
        newStriker = params.nextBatterName.trim()
      }

      const overJustCompleted = isLegal && nextLegalBall === 6

      setStriker(newStriker)

      // Sync summary to cricket_matches and sport_matches
      const matchPatch: Partial<CricketMatch> = {
        striker_name: newStriker,
        non_striker_name: '',
        updated_at: new Date().toISOString(),
      }

      if (currentInningsNum === 1) {
        matchPatch.innings1_runs = newScore.totalRuns
        matchPatch.innings1_wickets = newScore.totalWickets
        matchPatch.innings1_legal_balls = newScore.legalBalls
      } else {
        matchPatch.innings2_runs = newScore.totalRuns
        matchPatch.innings2_wickets = newScore.totalWickets
        matchPatch.innings2_legal_balls = newScore.legalBalls
      }

      await supabase
        .from('cricket_matches')
        .update(matchPatch)
        .eq('id', cricketMatch.id)

      // Also update sport_matches score_data for instant visibility on cards
      const isTeamABatting = battingTeam?.id === teamA?.id
      const currentScoreObj = {
        runs: String(newScore.totalRuns),
        wickets: String(newScore.totalWickets),
        overs: newScore.oversFormatted,
      }

      const teamAScore = isTeamABatting
        ? currentScoreObj
        : match.score_data?.team_a_cricket || {
            runs: String(cricketMatch.innings1_runs || 0),
            wickets: String(cricketMatch.innings1_wickets || 0),
            overs: ballsToOvers(cricketMatch.innings1_legal_balls || 0),
          }

      const teamBScore = !isTeamABatting
        ? currentScoreObj
        : match.score_data?.team_b_cricket || {
            runs: String(cricketMatch.innings1_runs || 0),
            wickets: String(cricketMatch.innings1_wickets || 0),
            overs: ballsToOvers(cricketMatch.innings1_legal_balls || 0),
          }

      await supabase
        .from('sport_matches')
        .update({
          score_data: {
            ...match.score_data,
            scoring_type: 'cricket',
            team_a_cricket: teamAScore,
            team_b_cricket: teamBScore,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', match.id)

      // Prompt for next bowler if over completed
      if (overJustCompleted) {
        setNewBowlerModalOpen(true)
      }

      // Check if 2nd innings target reached
      if (currentInningsNum === 2 && cricketMatch.target_runs && newScore.totalRuns >= cricketMatch.target_runs) {
        toast('success', `TARGET REACHED! ${battingTeam?.name} wins the match! 🎉`)
        setFinishMatchConfirm(true)
      }

      // Check if 10 wickets down or overs completed
      if (newScore.totalWickets >= 10 || newScore.legalBalls >= (cricketMatch.overs_limit * 6)) {
        if (currentInningsNum === 1) {
          toast('success', `Innings 1 Completed! ${newScore.totalRuns} runs scored.`)
          setEndInningsConfirm(true)
        } else {
          toast('success', `Innings 2 Completed!`)
          setFinishMatchConfirm(true)
        }
      }
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Failed to record ball')
    } finally {
      setBusy(false)
    }
  }

  // Change Active Batter
  async function handleChangeBatter() {
    if (!newBatterName.trim() || !cricketMatch) return
    const bName = newBatterName.trim()
    setStriker(bName)
    setNewBatterName('')
    setNewBatterModalOpen(false)

    try {
      await supabase
        .from('cricket_matches')
        .update({ striker_name: bName, updated_at: new Date().toISOString() })
        .eq('id', cricketMatch.id)
      toast('success', `Active batter set to ${bName}`)
    } catch {
      // ignore
    }
  }

  // Undo Last Ball
  async function handleUndo() {
    if (!deliveries.length) return
    setBusy(true)
    try {
      const last = deliveries[deliveries.length - 1]
      await supabase.from('cricket_deliveries').delete().eq('id', last.id)

      const remaining = deliveries.slice(0, -1)
      setDeliveries(remaining)

      toast('success', 'Last ball undone.')
      void loadCricketData()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Undo failed')
    } finally {
      setBusy(false)
    }
  }

  // End 1st Innings & Switch
  async function handleSwitchToInnings2() {
    if (!cricketMatch) return
    setBusy(true)
    try {
      const target = scorecard.totalRuns + 1
      await supabase
        .from('cricket_matches')
        .update({
          current_innings: 2,
          target_runs: target,
          status: 'innings2',
          striker_name: '',
          non_striker_name: '',
          bowler_name: '',
          updated_at: new Date().toISOString(),
        })
        .eq('id', cricketMatch.id)

      setStriker('')
      setBowler('')
      setEndInningsConfirm(false)
      toast('success', `Innings 2 Started! Target: ${target} runs.`)
      void loadCricketData()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Failed to switch innings')
    } finally {
      setBusy(false)
    }
  }

  // Complete Match & Declare Winner
  async function handleFinishMatch(winnerId: string, summaryText: string) {
    if (!cricketMatch) return
    setBusy(true)
    try {
      await supabase
        .from('cricket_matches')
        .update({
          status: 'completed',
          winner_team_id: winnerId || null,
          result_summary: summaryText,
          updated_at: new Date().toISOString(),
        })
        .eq('id', cricketMatch.id)

      await supabase
        .from('sport_matches')
        .update({
          status: 'completed',
          winner_team_id: winnerId || null,
          score_data: {
            ...match.score_data,
            result_summary: summaryText,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', match.id)

      toast('success', 'Match completed and saved successfully!')
      setFinishMatchConfirm(false)
      onClose()
      onChanged()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Failed to finish match')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Live Cricket Scorer · Match #${match.match_number}`}
      wide
    >
      {loading ? (
        <div className="py-12 text-center">
          <Spinner />
          <p className="mt-2 text-sm text-bark-soft">Loading cricket scoring engine...</p>
        </div>
      ) : !cricketMatch ? (
        /* SETUP SCREEN */
        <div className="space-y-6">
          <div className="rounded-2xl bg-cream/70 p-4 border border-sand">
            <h3 className="font-serif text-lg font-bold text-bark flex items-center gap-2">
              <Swords className="h-5 w-5 text-terracotta" />
              Cricket Match Setup
            </h3>
            <p className="text-xs text-bark-soft mt-1">
              Configure overs, toss result, and opening players to start live ball-by-ball scoring.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Overs per Innings">
              <input
                type="number"
                min="1"
                max="50"
                className="input font-bold"
                value={oversLimit}
                onChange={e => setOversLimit(Number(e.target.value))}
              />
            </Field>

            <Field label="Toss Winner">
              <select
                className="input"
                value={tossWinner}
                onChange={e => setTossWinner(e.target.value)}
              >
                {teamA && <option value={teamA.id}>{teamA.name}</option>}
                {teamB && <option value={teamB.id}>{teamB.name}</option>}
              </select>
            </Field>

            <Field label="Toss Decision">
              <select
                className="input"
                value={tossDecision}
                onChange={e => setTossDecision(e.target.value as 'bat' | 'field')}
              >
                <option value="bat">Elected to Bat First</option>
                <option value="field">Elected to Bowl / Field First</option>
              </select>
            </Field>
          </div>

          <div className="rounded-2xl border border-sand bg-white p-4 space-y-4">
            <h4 className="font-serif text-base font-semibold text-bark">Opening Lineup</h4>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Opening Batter">
                <input
                  list="striker-squad"
                  className="input"
                  placeholder="Select or type batter name"
                  value={striker}
                  onChange={e => setStriker(e.target.value)}
                />
                <datalist id="striker-squad">
                  {(tossDecision === 'bat' ? (tossWinner === teamA?.id ? teamA : teamB) : (tossWinner === teamA?.id ? teamB : teamA))
                    ?.team_members?.map(m => (
                      <option key={m.id} value={m.name} />
                    ))}
                </datalist>
              </Field>

              <Field label="Opening Bowler">
                <input
                  list="bowler-squad"
                  className="input"
                  placeholder="Select or type bowler name"
                  value={bowler}
                  onChange={e => setBowler(e.target.value)}
                />
                <datalist id="bowler-squad">
                  {(tossDecision === 'field' ? (tossWinner === teamA?.id ? teamA : teamB) : (tossWinner === teamA?.id ? teamB : teamA))
                    ?.team_members?.map(m => (
                      <option key={m.id} value={m.name} />
                    ))}
                </datalist>
              </Field>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-sand">
            <button type="button" className="btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleStartMatch()}
              disabled={busy}
            >
              {busy ? 'Starting...' : '⚡ Start Live Match'}
            </button>
          </div>
        </div>
      ) : (
        /* LIVE SCORER CONSOLE */
        <div className="space-y-5">
          {/* Main Scoreboard Header */}
          <div className="rounded-3xl bg-bark p-5 text-ivory shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bark-soft/40 pb-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-white animate-pulse">
                  🔴 LIVE INNINGS {currentInningsNum}
                </span>
                <span className="text-xs text-sand/80">
                  Max {cricketMatch.overs_limit} overs
                </span>
              </div>
              <div className="text-xs text-sand">
                Bowling: <strong>{bowlingTeam?.name}</strong>
              </div>
            </div>

            <div className="my-4 flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-sand">Batting: {battingTeam?.name}</p>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="font-serif text-5xl font-black text-white">
                    {scorecard.totalRuns} / {scorecard.totalWickets}
                  </span>
                  <span className="text-xl text-sand">
                    ({scorecard.oversFormatted} ov)
                  </span>
                </div>
              </div>

              <div className="flex gap-4 text-right">
                <div>
                  <p className="text-[11px] text-sand/70 uppercase">CRR</p>
                  <p className="text-xl font-bold text-saffron">{scorecard.runRate}</p>
                </div>
                {currentInningsNum === 2 && cricketMatch.target_runs && (
                  <div>
                    <p className="text-[11px] text-sand/70 uppercase">Target / RRR</p>
                    <p className="text-xl font-bold text-emerald-400">
                      {cricketMatch.target_runs}
                      <span className="text-xs text-sand ml-1">
                        (need {Math.max(0, cricketMatch.target_runs - scorecard.totalRuns)} off{' '}
                        {Math.max(0, cricketMatch.overs_limit * 6 - scorecard.legalBalls)} b)
                      </span>
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Over balls timeline */}
            <div className="flex items-center gap-2 pt-2 border-t border-bark-soft/40 overflow-x-auto">
              <span className="text-xs text-sand/70 whitespace-nowrap">This Over:</span>
              <div className="flex items-center gap-1.5">
                {currentOverBalls.length === 0 ? (
                  <span className="text-xs text-sand/50 italic">New over starting...</span>
                ) : (
                  currentOverBalls.map(b => {
                    const badge = formatBallBadge(b)
                    return (
                      <span
                        key={b.id}
                        className={`inline-flex h-7 min-w-[1.75rem] items-center justify-center rounded-full px-2 text-xs ${badge.bgClass}`}
                      >
                        {badge.text}
                      </span>
                    )
                  })
                )}
              </div>
            </div>
          </div>

          {/* On-Field Players (Batters & Bowler) */}
          <div className="grid gap-3 sm:grid-cols-2">
            {/* Batter Card */}
            <div className="rounded-2xl border border-sand bg-white p-4">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-sand/40">
                <span className="text-xs font-bold uppercase tracking-wider text-bark">Active Batter</span>
                <button
                  type="button"
                  className="btn-outline btn-sm py-0.5 px-2 text-xs flex items-center gap-1"
                  onClick={() => setNewBatterModalOpen(true)}
                  title="Change Active Batter"
                >
                  Change Batter
                </button>
              </div>

              <div className="flex items-center justify-between font-bold text-bark bg-saffron-soft/30 p-2.5 rounded-xl border border-saffron/40">
                <span className="text-sm">🏏 {striker || 'Batter'}</span>
                {(() => {
                  const bt = scorecard.batting.find(b => b.name === striker)
                  return (
                    <span className="font-serif text-terracotta-deep text-sm">
                      {bt ? `${bt.runs} runs (${bt.balls}b · ${bt.fours}x4 · ${bt.sixes}x6 · SR: ${bt.strikeRate})` : '0 (0b)'}
                    </span>
                  )
                })()}
              </div>
            </div>

            {/* Bowler Card */}
            <div className="rounded-2xl border border-sand bg-white p-4">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-sand/40">
                <span className="text-xs font-bold uppercase tracking-wider text-bark">Current Bowler</span>
                <button
                  type="button"
                  className="btn-outline btn-sm py-0.5 px-2 text-xs"
                  onClick={() => setNewBowlerModalOpen(true)}
                >
                  Change Bowler
                </button>
              </div>

              <div className="flex items-center justify-between p-2.5 font-bold text-bark">
                <span className="text-sm">🎯 {bowler || 'Bowler'}</span>
                {(() => {
                  const bw = scorecard.bowling.find(b => b.name === bowler)
                  return (
                    <span className="font-serif text-terracotta-deep text-sm">
                      {bw ? `${bw.overs} ov · ${bw.maidens}m · ${bw.runs}r · ${bw.wickets}w` : '0.0 ov'}
                    </span>
                  )
                })()}
              </div>
            </div>
          </div>

          {/* MAIN SCORING PAD BUTTONS */}
          <div className="rounded-3xl border border-sand bg-sand/20 p-5 space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-bark text-center">
              Tap to Record Ball
            </h4>

            {/* Run Buttons (0, 1, 2, 3, 4, 6) */}
            <div className="grid grid-cols-6 gap-2">
              {[0, 1, 2, 3, 4, 6].map(runs => (
                <button
                  key={runs}
                  type="button"
                  disabled={busy}
                  className={`h-14 rounded-2xl font-serif text-2xl font-black shadow transition active:scale-95 ${
                    runs === 6
                      ? 'bg-purple-600 text-white hover:bg-purple-700'
                      : runs === 4
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : runs === 0
                      ? 'bg-white text-bark hover:bg-sand/60'
                      : 'bg-white text-bark hover:bg-sand/60'
                  }`}
                  onClick={() =>
                    void recordDelivery({
                      runsBatter: runs,
                      isExtra: false,
                      isWicket: false,
                    })
                  }
                >
                  {runs}
                </button>
              ))}
            </div>

            {/* Extras Buttons */}
            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                disabled={busy}
                className="btn-outline py-2.5 text-xs font-bold border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
                onClick={() => setWideModalOpen(true)}
                title="Record Wide with optional additional runs"
              >
                Wide (Wd)...
              </button>

              <button
                type="button"
                disabled={busy}
                className="btn-outline py-2.5 text-xs font-bold border-amber-600 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
                onClick={() => setNoBallModalOpen(true)}
                title="Record No Ball with optional runs off bat (1, 2, 4, 6)"
              >
                No Ball (Nb)...
              </button>

              <button
                type="button"
                disabled={busy}
                className="btn-outline py-2.5 text-xs font-medium bg-white"
                onClick={() =>
                  void recordDelivery({
                    runsBatter: 0,
                    isExtra: true,
                    extraType: 'leg_bye',
                    extraRuns: 1,
                    isWicket: false,
                  })
                }
              >
                Leg Bye (1)
              </button>

              <button
                type="button"
                disabled={busy}
                className="btn-outline py-2.5 text-xs font-medium bg-white"
                onClick={() =>
                  void recordDelivery({
                    runsBatter: 0,
                    isExtra: true,
                    extraType: 'bye',
                    extraRuns: 1,
                    isWicket: false,
                  })
                }
              >
                Bye (1)
              </button>
            </div>

            {/* Quick 1-Tap No Ball Shortcuts: 1, 2, 4, 6 */}
            <div className="rounded-2xl border border-amber-300/80 bg-amber-50/70 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-950 mb-1.5">
                <span>⚡ Quick No Ball + Runs:</span>
                <span className="text-[10px] font-normal text-amber-800">1-tap scoring</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { runs: 0, label: 'Nb (1)', tip: 'No Ball only (1 run total)' },
                  { runs: 1, label: 'Nb+1 (2)', tip: 'No Ball + 1 run off bat (2 runs total)' },
                  { runs: 2, label: 'Nb+2 (3)', tip: 'No Ball + 2 runs off bat (3 runs total)' },
                  { runs: 4, label: 'Nb+4 (5) 🏏', tip: 'No Ball + FOUR off bat (5 runs total, 4 to batter)', isFour: true },
                  { runs: 6, label: 'Nb+6 (7) 🚀', tip: 'No Ball + SIX off bat (7 runs total, 6 to batter)', isSix: true },
                ].map(item => (
                  <button
                    key={item.runs}
                    type="button"
                    disabled={busy}
                    title={item.tip}
                    onClick={() =>
                      void recordDelivery({
                        runsBatter: item.runs,
                        isExtra: true,
                        extraType: 'no_ball',
                        extraRuns: 1,
                        isWicket: false,
                      })
                    }
                    className={`rounded-xl py-2 px-1 text-center font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer ${
                      item.isSix
                        ? 'bg-purple-600 text-white hover:bg-purple-700'
                        : item.isFour
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : 'bg-white text-amber-950 border border-amber-300 hover:bg-amber-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* WICKET & UNDO BUTTONS */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                className="rounded-2xl bg-red-600 py-3.5 text-base font-bold text-white shadow hover:bg-red-700 active:scale-95 transition"
                onClick={() => {
                  setNextBatter('')
                  setWicketFielder('')
                  setWicketModalOpen(true)
                }}
              >
                🚨 WICKET!
              </button>

              <button
                type="button"
                disabled={busy || !deliveries.length}
                className="btn-outline py-3.5 text-sm font-semibold flex items-center justify-center gap-1.5"
                onClick={() => void handleUndo()}
              >
                <RotateCcw className="h-4 w-4" />
                Undo Last Ball
              </button>
            </div>
          </div>

          {/* Innings & Match Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-sand">
            {currentInningsNum === 1 ? (
              <button
                type="button"
                className="btn-outline btn-sm border-saffron bg-saffron-soft/40 text-bark font-semibold"
                onClick={() => setEndInningsConfirm(true)}
              >
                Declare / End 1st Innings
              </button>
            ) : (
              <button
                type="button"
                className="btn-outline btn-sm border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold"
                onClick={() => setFinishMatchConfirm(true)}
              >
                🏆 Complete Match & Declare Winner
              </button>
            )}

            <button type="button" className="btn-outline btn-sm" onClick={onClose}>
              Close Console
            </button>
          </div>
        </div>
      )}

      {/* WICKET POPUP MODAL */}
      <Modal
        open={wicketModalOpen}
        onClose={() => setWicketModalOpen(false)}
        title="Record Wicket Fall"
      >
        <div className="space-y-4">
          <Field label="Dismissal Type">
            <select
              className="input font-semibold"
              value={wicketType}
              onChange={e => setWicketType(e.target.value as CricketWicketType)}
            >
              <option value="bowled">Bowled</option>
              <option value="caught">Caught</option>
              <option value="lbw">LBW</option>
              <option value="run_out">Run Out</option>
              <option value="stumped">Stumped</option>
              <option value="hit_wicket">Hit Wicket</option>
            </select>
          </Field>

          {(wicketType === 'caught' || wicketType === 'run_out' || wicketType === 'stumped') && (
            <Field label="Fielder / Wicketkeeper (optional)">
              <input
                list="fielder-list"
                className="input"
                placeholder="Name of fielder"
                value={wicketFielder}
                onChange={e => setWicketFielder(e.target.value)}
              />
              <datalist id="fielder-list">
                {bowlingSquad.map(name => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </Field>
          )}

          <Field label="Next Batter Coming In">
            <input
              list="next-batter-list"
              className="input"
              placeholder="Name of incoming batter"
              value={nextBatter}
              onChange={e => setNextBatter(e.target.value)}
            />
            <datalist id="next-batter-list">
              {battingSquad.map(name => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>

          <div className="flex justify-end gap-3 pt-3 border-t border-sand">
            <button type="button" className="btn-outline" onClick={() => setWicketModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary bg-red-600 hover:bg-red-700"
              onClick={() => {
                setWicketModalOpen(false)
                void recordDelivery({
                  runsBatter: 0,
                  isExtra: false,
                  isWicket: true,
                  wicketType,
                  playerDismissed: striker,
                  fielderName: wicketFielder,
                  nextBatterName: nextBatter,
                })
              }}
            >
              Confirm Wicket
            </button>
          </div>
        </div>
      </Modal>

      {/* CHANGE ACTIVE BATTER MODAL */}
      <Modal
        open={newBatterModalOpen}
        onClose={() => setNewBatterModalOpen(false)}
        title="Select Active Batter"
      >
        <div className="space-y-4">
          <Field label="Batter Name">
            <input
              list="change-batter-list"
              className="input"
              placeholder="Select or enter batter name"
              value={newBatterName}
              onChange={e => setNewBatterName(e.target.value)}
              autoFocus
            />
            <datalist id="change-batter-list">
              {battingSquad.map(name => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
          <div className="flex justify-end gap-3 pt-3 border-t border-sand">
            <button type="button" className="btn-outline" onClick={() => setNewBatterModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleChangeBatter()}
              disabled={!newBatterName.trim()}
            >
              Set Batter
            </button>
          </div>
        </div>
      </Modal>

      {/* NEW BOWLER MODAL */}
      <Modal
        open={newBowlerModalOpen}
        onClose={() => setNewBowlerModalOpen(false)}
        title="Select Next Bowler"
      >
        <div className="space-y-4">
          <Field label="Next Bowler Name">
            <input
              list="new-bowler-list"
              className="input"
              placeholder="Select or enter bowler name"
              value={newBowlerName}
              onChange={e => setNewBowlerName(e.target.value)}
            />
            <datalist id="new-bowler-list">
              {bowlingSquad
                .filter(name => name.toLowerCase() !== bowler.toLowerCase())
                .map(name => (
                  <option key={name} value={name} />
                ))}
            </datalist>
          </Field>

          <div className="flex justify-end gap-3 pt-3 border-t border-sand">
            <button
              type="button"
              className="btn-primary"
              disabled={!newBowlerName.trim()}
              onClick={async () => {
                const bName = newBowlerName.trim()
                setBowler(bName)
                if (cricketMatch) {
                  await supabase
                    .from('cricket_matches')
                    .update({ bowler_name: bName })
                    .eq('id', cricketMatch.id)
                }
                setNewBowlerModalOpen(false)
                setNewBowlerName('')
                toast('success', `${bName} is now bowling.`)
              }}
            >
              Set Bowler
            </button>
          </div>
        </div>
      </Modal>

      {/* END 1ST INNINGS CONFIRM */}
      <Modal
        open={endInningsConfirm}
        onClose={() => setEndInningsConfirm(false)}
        title="End 1st Innings?"
      >
        <div className="space-y-4">
          <p className="text-sm text-bark">
            1st Innings total: <strong>{scorecard.totalRuns} / {scorecard.totalWickets}</strong> ({scorecard.oversFormatted} ov).
          </p>
          <p className="text-sm font-semibold text-terracotta">
            Target for {bowlingTeam?.name}: {scorecard.totalRuns + 1} runs.
          </p>
          <div className="flex justify-end gap-3 pt-3 border-t border-sand">
            <button type="button" className="btn-outline" onClick={() => setEndInningsConfirm(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleSwitchToInnings2()}
            >
              Start 2nd Innings
            </button>
          </div>
        </div>
      </Modal>

      {/* COMPLETE MATCH CONFIRM */}
      <Modal
        open={finishMatchConfirm}
        onClose={() => setFinishMatchConfirm(false)}
        title="Complete Match & Declare Winner"
      >
        <div className="space-y-4">
          <Field label="Match Winner">
            <select
              className="input font-bold"
              id="winner-select"
              defaultValue={
                scorecard.totalRuns >= (cricketMatch?.target_runs ?? 999)
                  ? battingTeam?.id
                  : bowlingTeam?.id
              }
            >
              {teamA && <option value={teamA.id}>🏆 {teamA.name}</option>}
              {teamB && <option value={teamB.id}>🏆 {teamB.name}</option>}
            </select>
          </Field>

          <Field label="Result Summary">
            <input
              className="input"
              id="summary-input"
              defaultValue={
                currentInningsNum === 2 && cricketMatch?.target_runs
                  ? scorecard.totalRuns >= cricketMatch.target_runs
                    ? `${battingTeam?.name} won by ${10 - scorecard.totalWickets} wickets`
                    : `${bowlingTeam?.name} won by ${cricketMatch.target_runs - 1 - scorecard.totalRuns} runs`
                  : 'Match completed'
              }
            />
          </Field>

          <div className="flex justify-end gap-3 pt-3 border-t border-sand">
            <button type="button" className="btn-outline" onClick={() => setFinishMatchConfirm(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                const wId = (document.getElementById('winner-select') as HTMLSelectElement)?.value
                const sum = (document.getElementById('summary-input') as HTMLInputElement)?.value
                void handleFinishMatch(wId, sum)
              }}
            >
              Confirm & Save Result
            </button>
          </div>
        </div>
      </Modal>

      {/* NO BALL CUSTOM RUNS MODAL */}
      <Modal
        open={noBallModalOpen}
        onClose={() => setNoBallModalOpen(false)}
        title="No Ball (Nb) — Runs off Bat / Additional Runs"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
            <p className="font-bold">⚠️ No Ball called (+1 penalty run awarded to team)</p>
            <p className="mt-0.5 text-amber-800">
              Did <strong>{striker || 'the batter'}</strong> score runs off the bat or run? Select below:
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {[
              { runs: 0, label: '0 Runs (Dot)', sub: '1 Run Total (1nb)', bg: 'bg-cream text-bark hover:bg-sand/40 border-sand' },
              { runs: 1, label: '+1 Single', sub: '2 Runs Total (1nb+1)', bg: 'bg-white text-bark hover:bg-sand/40 border-sand' },
              { runs: 2, label: '+2 Double', sub: '3 Runs Total (1nb+2)', bg: 'bg-white text-bark hover:bg-sand/40 border-sand' },
              { runs: 3, label: '+3 Runs', sub: '4 Runs Total (1nb+3)', bg: 'bg-white text-bark hover:bg-sand/40 border-sand' },
              { runs: 4, label: '+4 FOUR! 🏏', sub: '5 Runs Total (1nb+4)', bg: 'bg-blue-600 text-white hover:bg-blue-700 border-blue-700 font-bold' },
              { runs: 6, label: '+6 SIX! 🚀', sub: '7 Runs Total (1nb+6)', bg: 'bg-purple-600 text-white hover:bg-purple-700 border-purple-700 font-bold' },
            ].map(opt => (
              <button
                key={opt.runs}
                type="button"
                disabled={busy}
                onClick={async () => {
                  setNoBallModalOpen(false)
                  await recordDelivery({
                    runsBatter: opt.runs,
                    isExtra: true,
                    extraType: 'no_ball',
                    extraRuns: 1,
                    isWicket: false,
                  })
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border p-3.5 text-center shadow-xs transition active:scale-95 cursor-pointer ${opt.bg}`}
              >
                <span className="text-base font-bold">{opt.label}</span>
                <span className="text-[11px] opacity-85 mt-0.5">{opt.sub}</span>
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-sand flex justify-between items-center text-xs text-bark-soft">
            <span>Free hit follows on next delivery</span>
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() => setNoBallModalOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      {/* WIDE CUSTOM RUNS MODAL */}
      <Modal
        open={wideModalOpen}
        onClose={() => setWideModalOpen(false)}
        title="Wide Ball (Wd) — Additional Runs"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
            <p className="font-bold">⚠️ Wide Ball called (+1 penalty run)</p>
            <p className="mt-0.5 text-amber-800">
              Did the ball go for additional byes or overthrows?
            </p>
          </div>

          <div className="grid grid-cols-4 gap-2.5">
            {[
              { total: 1, extraRuns: 1, label: 'Wd (1)', sub: '1 Run (Standard Wide)' },
              { total: 2, extraRuns: 2, label: 'Wd+1 (2)', sub: '2 Runs (+1 Bye)' },
              { total: 3, extraRuns: 3, label: 'Wd+2 (3)', sub: '3 Runs (+2 Byes)' },
              { total: 5, extraRuns: 5, label: 'Wd+4 (5) 🏏', sub: '5 Runs (+4 Boundary)' },
            ].map(opt => (
              <button
                key={opt.total}
                type="button"
                disabled={busy}
                onClick={async () => {
                  setWideModalOpen(false)
                  await recordDelivery({
                    runsBatter: 0,
                    isExtra: true,
                    extraType: 'wide',
                    extraRuns: opt.extraRuns,
                    isWicket: false,
                  })
                }}
                className="flex flex-col items-center justify-center rounded-2xl border border-sand bg-white p-3 text-center shadow-xs transition hover:bg-amber-50 active:scale-95 cursor-pointer text-bark"
              >
                <span className="text-base font-bold text-amber-900">{opt.label}</span>
                <span className="text-[10px] text-bark-soft mt-0.5">{opt.sub}</span>
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-sand flex justify-end">
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() => setWideModalOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>
    </Modal>
  )
}

