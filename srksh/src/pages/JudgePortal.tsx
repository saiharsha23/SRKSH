import { useState, useEffect, useMemo, useTransition } from 'react'
import { Link } from 'react-router-dom'
import { Award, CheckCircle2, ChevronRight, KeyRound, Lock, RefreshCw, RotateCcw, UserCheck, Users, ShieldAlert, Sparkles, MessageSquare, ArrowLeft } from 'lucide-react'
import { supabase, imageUrl } from '../lib/supabase'
import type { Judge, LogoScore, Team } from '../types'
import { useToast } from '../components/ui'

interface CriteriaConfig {
  id: 'teamwork' | 'viva' | 'video' | 'presentation' | 'design'
  title: string
  subtitle: string
  max: number
  icon: string
}

const CRITERIA: CriteriaConfig[] = [
  {
    id: 'teamwork',
    title: '1. Participation & Teamwork',
    subtitle: 'Coordination, stage discipline, team spirit, and all-member involvement',
    max: 10,
    icon: '🤝'
  },
  {
    id: 'viva',
    title: '2. Viva – Logo Theme & Concept',
    subtitle: 'Symbolism, rationale, color palette, tagline, and responses to judge questions',
    max: 10,
    icon: '💡'
  },
  {
    id: 'video',
    title: '3. Video Editing & Creativity',
    subtitle: 'Cinematography, audio sync, transitions, narrative pacing, and visual storytelling',
    max: 10,
    icon: '🎬'
  },
  {
    id: 'presentation',
    title: '4. Presentation Skills',
    subtitle: 'Confidence, vocal clarity, body language, audience engagement, and timekeeping',
    max: 10,
    icon: '🎤'
  },
  {
    id: 'design',
    title: '5. Logo Design & Visual Appeal',
    subtitle: 'Aesthetic beauty, originality, balance, typography, and brand memorability',
    max: 10,
    icon: '🎨'
  }
]

const QUICK_PRESETS = [0, 4, 6, 7, 8, 8.5, 9, 9.5, 10]
const STORAGE_JUDGE_KEY = 'srksh_active_logo_judge_id'
const STORAGE_PIN_KEY = 'srksh_judge_pin_auth'
const JUDGE_ACCESS_PIN = '1911'

export default function JudgePortal() {
  const toast = useToast()
  const [, startTransition] = useTransition()

  // PIN Access Protection (Required PIN: 1911)
  const [isPinVerified, setIsPinVerified] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_PIN_KEY) === JUDGE_ACCESS_PIN
  })
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState(false)

  const [judges, setJudges] = useState<Judge[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [scores, setScores] = useState<Record<string, LogoScore>>({})
  const [activeJudgeId, setActiveJudgeId] = useState<string | null>(() => localStorage.getItem(STORAGE_JUDGE_KEY))
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Current marks draft for selected team
  const [teamworkMarks, setTeamworkMarks] = useState<number>(8)
  const [vivaMarks, setVivaMarks] = useState<number>(8)
  const [videoMarks, setVideoMarks] = useState<number>(8)
  const [presentationMarks, setPresentationMarks] = useState<number>(8)
  const [designMarks, setDesignMarks] = useState<number>(8)
  const [notes, setNotes] = useState<string>('')

  // Load judges, teams, and scores
  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true)
        // 1. Fetch judges
        const { data: judgeData, error: judgeErr } = await supabase
          .from('judges')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })

        if (judgeErr) throw judgeErr
        const jList = (judgeData as Judge[]) || []
        setJudges(jList)

        // If previously saved judge is invalid, clear it
        if (activeJudgeId && !jList.some(j => j.id === activeJudgeId)) {
          setActiveJudgeId(null)
          localStorage.removeItem(STORAGE_JUDGE_KEY)
        }

        // 2. Fetch teams
        const { data: teamData, error: teamErr } = await supabase
          .from('teams')
          .select('id, name, colour, logo_path, captain_name')
          .order('name')

        if (teamErr) throw teamErr
        const tList = (teamData as Team[]) || []
        setTeams(tList)

        if (tList.length > 0 && !selectedTeamId) {
          setSelectedTeamId(tList[0].id)
        }
      } catch (err: unknown) {
        console.error('Error loading judging data:', err)
        toast('error', 'Could not load judges or teams. Please refresh.')
      } finally {
        setLoading(false)
      }
    }

    void loadData()
  }, [])

  // Load scores for the active judge
  useEffect(() => {
    if (!activeJudgeId) return

    async function loadJudgeScores() {
      try {
        const { data, error } = await supabase
          .from('logo_presentation_scores')
          .select('*')
          .eq('judge_id', activeJudgeId)

        if (error) throw error

        const map: Record<string, LogoScore> = {}
        for (const item of (data as LogoScore[]) || []) {
          map[item.team_id] = item
        }
        setScores(map)
      } catch (err) {
        console.error('Error fetching scores:', err)
      }
    }

    void loadJudgeScores()

    // Realtime subscription for scores
    const channel = supabase
      .channel(`judge_scores_${activeJudgeId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logo_presentation_scores', filter: `judge_id=eq.${activeJudgeId}` }, () => {
        void loadJudgeScores()
      })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [activeJudgeId])

  // When selected team changes or scores load, populate form
  useEffect(() => {
    if (!selectedTeamId) return

    const existing = scores[selectedTeamId]
    if (existing) {
      setTeamworkMarks(Number(existing.teamwork_marks) || 0)
      setVivaMarks(Number(existing.viva_marks) || 0)
      setVideoMarks(Number(existing.video_marks) || 0)
      setPresentationMarks(Number(existing.presentation_marks) || 0)
      setDesignMarks(Number(existing.design_marks) || 0)
      setNotes(existing.notes || '')
    } else {
      // Default initial starter marks (e.g. 7.5 or 8 for ease of evaluation)
      setTeamworkMarks(8)
      setVivaMarks(8)
      setVideoMarks(8)
      setPresentationMarks(8)
      setDesignMarks(8)
      setNotes('')
    }
  }, [selectedTeamId, scores])

  const activeJudge = useMemo(() => judges.find(j => j.id === activeJudgeId), [judges, activeJudgeId])
  const selectedTeam = useMemo(() => teams.find(t => t.id === selectedTeamId), [teams, selectedTeamId])

  const totalScore = useMemo(() => {
    const sum = teamworkMarks + vivaMarks + videoMarks + presentationMarks + designMarks
    return Math.round(sum * 10) / 10
  }, [teamworkMarks, vivaMarks, videoMarks, presentationMarks, designMarks])

  const evaluatedCount = useMemo(() => {
    return Object.keys(scores).length
  }, [scores])

  function selectJudge(j: Judge) {
    setActiveJudgeId(j.id)
    localStorage.setItem(STORAGE_JUDGE_KEY, j.id)
    toast('success', `Welcome, ${j.name}!`)
  }

  function switchJudge() {
    if (confirm('Switch judge name? Your submitted scores remain safely saved.')) {
      setActiveJudgeId(null)
      localStorage.removeItem(STORAGE_JUDGE_KEY)
    }
  }

  function handleVerifyPin(e: React.FormEvent) {
    e.preventDefault()
    if (pinInput.trim() === JUDGE_ACCESS_PIN) {
      localStorage.setItem(STORAGE_PIN_KEY, JUDGE_ACCESS_PIN)
      setIsPinVerified(true)
      setPinError(false)
      toast('success', 'PIN verified. Welcome to the Judge Portal!')
    } else {
      setPinError(true)
      toast('error', 'Incorrect PIN. Access denied.')
    }
  }

  function lockPortal() {
    if (confirm('Lock this portal? You will need the access PIN (1911) to re-enter.')) {
      localStorage.removeItem(STORAGE_PIN_KEY)
      setIsPinVerified(false)
      setPinInput('')
      setPinError(false)
    }
  }

  async function handleSaveScore(advanceToNext = false) {
    if (!activeJudgeId || !selectedTeamId) return
    setSaving(true)

    try {
      const payload = {
        team_id: selectedTeamId,
        judge_id: activeJudgeId,
        teamwork_marks: teamworkMarks,
        viva_marks: vivaMarks,
        video_marks: videoMarks,
        presentation_marks: presentationMarks,
        design_marks: designMarks,
        notes: notes.trim() || null,
        updated_at: new Date().toISOString()
      }

      const { data, error } = await supabase
        .from('logo_presentation_scores')
        .upsert(payload, { onConflict: 'team_id,judge_id' })
        .select()
        .single()

      if (error) throw error

      setScores(prev => ({
        ...prev,
        [selectedTeamId]: data as LogoScore
      }))

      toast('success', `Saved ${totalScore}/50 for ${selectedTeam?.name}!`)

      if (advanceToNext && teams.length > 0) {
        const currIndex = teams.findIndex(t => t.id === selectedTeamId)
        if (currIndex !== -1 && currIndex + 1 < teams.length) {
          startTransition(() => {
            setSelectedTeamId(teams[currIndex + 1].id)
          })
          window.scrollTo({ top: 0, behavior: 'smooth' })
        } else {
          toast('success', 'All teams evaluated!')
        }
      }
    } catch (err: unknown) {
      console.error('Error saving score:', err)
      const msg = err instanceof Error ? err.message : 'Failed to save score.'
      toast('error', msg)
    } finally {
      setSaving(false)
    }
  }

  async function handleResetScore() {
    if (!activeJudgeId || !selectedTeamId) return
    const teamName = selectedTeam?.name || 'this team'

    if (!confirm(`Are you sure you want to reset and clear your score for ${teamName}? This team will return to "Not Scored".`)) {
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase
        .from('logo_presentation_scores')
        .delete()
        .eq('team_id', selectedTeamId)
        .eq('judge_id', activeJudgeId)

      if (error) throw error

      setScores(prev => {
        const copy = { ...prev }
        delete copy[selectedTeamId]
        return copy
      })

      // Reset marks to starter defaults
      setTeamworkMarks(0)
      setVivaMarks(0)
      setVideoMarks(0)
      setPresentationMarks(0)
      setDesignMarks(0)
      setNotes('')

      toast('success', `Score reset for ${teamName}.`)
    } catch (err: unknown) {
      console.error('Error resetting score:', err)
      const msg = err instanceof Error ? err.message : 'Failed to reset score.'
      toast('error', msg)
    } finally {
      setSaving(false)
    }
  }

  function setCriterionScore(id: CriteriaConfig['id'], val: number) {
    const clamped = Math.max(0, Math.min(10, Math.round(val * 10) / 10))
    switch (id) {
      case 'teamwork': setTeamworkMarks(clamped); break
      case 'viva': setVivaMarks(clamped); break
      case 'video': setVideoMarks(clamped); break
      case 'presentation': setPresentationMarks(clamped); break
      case 'design': setDesignMarks(clamped); break
    }
  }

  function getCriterionScore(id: CriteriaConfig['id']): number {
    switch (id) {
      case 'teamwork': return teamworkMarks
      case 'viva': return vivaMarks
      case 'video': return videoMarks
      case 'presentation': return presentationMarks
      case 'design': return designMarks
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-sand-soft/30 p-6 text-center">
        <RefreshCw className="h-10 w-10 animate-spin text-saffron" />
        <p className="mt-4 text-base font-semibold text-bark">Loading Logo Judging Console...</p>
      </div>
    )
  }

  // SCREEN 0: PIN GATEWAY (Access code 1911 required)
  if (!isPinVerified) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-sand-soft/20 px-4 py-8">
        <div className="w-full max-w-sm rounded-3xl border border-sand bg-white p-6 sm:p-8 shadow-lg">
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-saffron text-bark shadow-md">
              <Lock className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-xl font-bold tracking-tight text-bark">Logo Presentation 2026</h1>
            <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-saffron-dark">Confidential Judge Portal</p>
            <p className="mt-3 text-xs text-bark-soft">
              Enter the access PIN to open the judging console.
            </p>
          </div>

          <form onSubmit={handleVerifyPin} className="mt-6 space-y-4">
            <div>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={8}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value)
                  if (pinError) setPinError(false)
                }}
                placeholder="PIN"
                autoFocus
                className={`w-full rounded-2xl border text-center text-3xl font-mono tracking-[0.4em] p-3 text-bark placeholder:tracking-normal placeholder:font-sans placeholder:text-sm focus:outline-none transition ${
                  pinError
                    ? 'border-red-500 bg-red-50/50 focus:border-red-500'
                    : 'border-sand bg-sand-soft/30 focus:border-saffron focus:bg-white'
                }`}
              />
              {pinError && (
                <p className="mt-2 text-center text-xs font-semibold text-red-600">
                  Incorrect PIN. Please enter 1911.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-saffron py-3 text-sm font-bold text-bark shadow-sm hover:brightness-105 active:scale-[0.98] transition"
            >
              <KeyRound className="h-4 w-4" />
              <span>Unlock Portal</span>
            </button>
          </form>

          <div className="mt-6 rounded-2xl bg-sand-soft/50 p-3 text-center text-[11px] text-bark-soft">
            <p>Access is restricted strictly to appointed judges.</p>
          </div>
        </div>
      </div>
    )
  }

  // SCREEN 1: JUDGE NAME SELECTION
  if (!activeJudge) {
    return (
      <div className="min-h-screen bg-sand-soft/20 px-4 py-8">
        <div className="mx-auto max-w-md">
          {/* Top Branding */}
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-saffron text-bark shadow-md">
              <Award className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-bark">Logo Presentation 2026</h1>
            <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-saffron-dark">Official Judging Portal</p>
            <p className="mt-2 text-sm text-bark-soft">
              Please select your name below to begin scoring each team.
            </p>
          </div>

          {/* Judges List */}
          <div className="mt-8 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-bark/60">Choose Judge Profile</span>
              <span className="text-xs text-bark-soft">{judges.length} Judges</span>
            </div>

            {judges.map((j) => (
              <button
                key={j.id}
                onClick={() => selectJudge(j)}
                className="group flex w-full items-center justify-between rounded-2xl border border-sand bg-white p-4 shadow-sm transition-all hover:border-saffron hover:bg-saffron/5 hover:shadow-md active:scale-[0.98]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sand-soft text-bark group-hover:bg-saffron group-hover:text-white transition-colors">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-base font-semibold text-bark">{j.name}</div>
                    <div className="text-xs text-bark-soft">Tap to score on this device</div>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-sand-dark group-hover:translate-x-1 group-hover:text-saffron transition-all" />
              </button>
            ))}
          </div>

          <div className="mt-10 rounded-2xl bg-amber-50/80 p-4 border border-amber-200/60 text-xs text-amber-900 leading-relaxed">
            <p className="font-semibold flex items-center gap-1.5 text-amber-800">
              <ShieldAlert className="h-4 w-4" /> Confidential Access
            </p>
            <p className="mt-1">
              Marks added here are private and immediately synced to the organizer console in real time.
            </p>
          </div>
        </div>
      </div>
    )
  }

  // SCREEN 2: ACTIVE JUDGE SCORING CONSOLE
  const currentTeamHasScore = selectedTeamId ? Boolean(scores[selectedTeamId]) : false

  return (
    <div className="min-h-screen bg-sand-soft/20 pb-32">
      {/* Sticky Header with Judge Identity */}
      <header className="sticky top-0 z-30 border-b border-sand/80 bg-white/95 px-4 py-3 shadow-xs backdrop-blur-md">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-saffron text-bark font-bold text-sm shadow-xs">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-bark">{activeJudge.name}</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                  {evaluatedCount}/{teams.length} Scored
                </span>
              </div>
              <p className="text-[11px] text-bark-soft">Logo Presentation (50 Marks)</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={switchJudge}
              className="rounded-lg border border-sand px-2.5 py-1 text-xs font-semibold text-bark-soft hover:bg-sand-soft hover:text-bark transition"
            >
              Switch
            </button>
            <button
              onClick={lockPortal}
              className="rounded-lg border border-sand p-1.5 text-bark-soft hover:bg-sand-soft hover:text-bark transition"
              title="Lock portal"
            >
              <Lock className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mx-auto mt-2 max-w-xl">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-sand-soft">
            <div
              className="h-full bg-saffron transition-all duration-300"
              style={{ width: `${teams.length > 0 ? (evaluatedCount / teams.length) * 100 : 0}%` }}
            />
          </div>
        </div>
      </header>

      {/* Team Selection Strip */}
      <div className="border-b border-sand bg-white py-2.5 shadow-2xs">
        <div className="mx-auto max-w-xl px-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-bark/60">Select Team to Score</span>
            <span className="text-[11px] text-bark-soft">Swipe 👉</span>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {teams.map((t) => {
              const isSelected = t.id === selectedTeamId
              const teamScore = scores[t.id]
              const isScored = Boolean(teamScore)

              return (
                <button
                  key={t.id}
                  onClick={() => {
                    startTransition(() => {
                      setSelectedTeamId(t.id)
                    })
                  }}
                  className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left transition-all ${isSelected
                      ? 'border-2 border-saffron bg-saffron/10 shadow-sm ring-2 ring-saffron/20'
                      : 'border border-sand bg-sand-soft/30 hover:bg-sand-soft'
                    }`}
                >
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-bold text-xs text-white shadow-2xs"
                    style={{ backgroundColor: t.colour || '#8B263E' }}
                  >
                    {t.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="truncate text-xs font-semibold text-bark max-w-[110px]">{t.name}</div>
                    <div className="flex items-center gap-1">
                      {isScored ? (
                        <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-0.5">
                          <CheckCircle2 className="h-3 w-3" /> {teamScore.total_score}m
                        </span>
                      ) : (
                        <span className="text-[10px] text-bark-soft">Not scored</span>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Main Scoring Console for Selected Team */}
      {selectedTeam ? (
        <main className="mx-auto max-w-xl px-4 pt-4 space-y-4">
          {/* Team Info & Live Total Card */}
          <div className="overflow-hidden rounded-2xl border border-sand bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {selectedTeam.logo_path && imageUrl(selectedTeam.logo_path) ? (
                  <img
                    src={imageUrl(selectedTeam.logo_path) || undefined}
                    alt={selectedTeam.name}
                    className="h-12 w-12 rounded-xl object-contain border border-sand p-1 bg-white"
                  />
                ) : (
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-xl text-lg font-bold text-white shadow-xs"
                    style={{ backgroundColor: selectedTeam.colour || '#8B263E' }}
                  >
                    {selectedTeam.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-bold text-bark">{selectedTeam.name}</h2>
                  <p className="text-xs text-bark-soft flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-bark/50" />
                    Captain: <span className="font-semibold text-bark">{selectedTeam.captain_name || 'Team Captain'}</span>
                  </p>
                </div>
              </div>

              {/* Total Score Badge */}
              <div className="rounded-2xl border-2 border-saffron bg-gradient-to-br from-saffron/15 to-saffron/5 px-4 py-2 text-center shadow-xs">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-saffron-dark">Total Score</span>
                <span className="text-2xl font-black text-bark tracking-tight">
                  {totalScore}
                  <span className="text-xs font-semibold text-bark-soft">/50</span>
                </span>
              </div>
            </div>

            {currentTeamHasScore && selectedTeamId && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 border border-emerald-200/60">
                <div className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Score recorded ({scores[selectedTeamId]?.total_score}/50)</span>
                </div>
                <button
                  type="button"
                  onClick={handleResetScore}
                  disabled={saving}
                  className="flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-bold text-red-600 hover:bg-red-50 hover:text-red-700 active:scale-95 transition"
                >
                  <RotateCcw className="h-3 w-3" /> Reset Score
                </button>
              </div>
            )}
          </div>

          {/* 5 Criteria Scoring Modules */}
          <div className="space-y-3.5">
            {CRITERIA.map((crit) => {
              const currentScore = getCriterionScore(crit.id)

              return (
                <div
                  key={crit.id}
                  className="rounded-2xl border border-sand bg-white p-4 shadow-sm transition hover:border-sand-dark"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg">{crit.icon}</span>
                        <h3 className="text-sm font-bold text-bark">{crit.title}</h3>
                      </div>
                      <p className="mt-1 text-xs text-bark-soft leading-snug">{crit.subtitle}</p>
                    </div>

                    <div className="flex h-10 w-12 shrink-0 items-center justify-center rounded-xl bg-sand-soft text-bark font-bold text-base shadow-2xs border border-sand">
                      {currentScore}
                    </div>
                  </div>

                  {/* 1-Tap Quick Preset Buttons */}
                  <div className="mt-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-bark/50 mb-1.5">
                      Quick Select Marks (Max {crit.max})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_PRESETS.map((p) => {
                        const isSelected = currentScore === p
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setCriterionScore(crit.id, p)}
                            className={`min-w-[34px] rounded-lg py-1.5 px-2 text-xs font-bold transition active:scale-95 ${
                              isSelected
                                ? 'bg-saffron text-bark shadow-xs ring-2 ring-saffron/40'
                                : 'bg-sand-soft/50 text-bark hover:bg-sand border border-sand/60'
                            }`}
                          >
                            {p}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Fine Tuning Slider & Stepper */}
                  <div className="mt-3 flex items-center gap-3 pt-2 border-t border-sand/40">
                    <button
                      type="button"
                      onClick={() => setCriterionScore(crit.id, currentScore - 0.5)}
                      disabled={currentScore <= 0}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sand bg-sand-soft text-base font-bold text-bark active:scale-90 disabled:opacity-30"
                    >
                      -
                    </button>

                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={currentScore}
                      onChange={(e) => setCriterionScore(crit.id, parseFloat(e.target.value))}
                      className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-sand-soft accent-saffron"
                    />

                    <button
                      type="button"
                      onClick={() => setCriterionScore(crit.id, currentScore + 0.5)}
                      disabled={currentScore >= 10}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sand bg-sand-soft text-base font-bold text-bark active:scale-90 disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Optional Notes / Feedback Box */}
          <div className="rounded-2xl border border-sand bg-white p-4 shadow-sm">
            <label className="flex items-center gap-1.5 text-xs font-bold text-bark mb-1.5">
              <MessageSquare className="h-3.5 w-3.5 text-bark/60" />
              Judge Comments / Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Excellent video presentation, unique logo color synergy..."
              className="w-full rounded-xl border border-sand p-2.5 text-xs text-bark focus:border-saffron focus:outline-none"
            />
          </div>
        </main>
      ) : (
        <div className="p-8 text-center text-bark-soft">
          <p>No teams available for evaluation.</p>
        </div>
      )}

      {/* Floating Bottom Action Bar */}
      {selectedTeam && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-sand bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md">
          <div className="mx-auto flex max-w-xl items-center gap-2">
            {currentTeamHasScore && (
              <button
                type="button"
                onClick={handleResetScore}
                disabled={saving}
                className="flex items-center justify-center gap-1 rounded-xl border border-red-200 bg-red-50/70 px-3 py-3 text-xs font-bold text-red-700 hover:bg-red-100 active:scale-[0.98] disabled:opacity-60 transition shrink-0"
                title="Reset this score"
              >
                <RotateCcw className="h-4 w-4" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSaveScore(false)}
              disabled={saving}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-saffron px-4 py-3 text-sm font-bold text-bark shadow-sm hover:brightness-105 active:scale-[0.98] disabled:opacity-60 transition"
            >
              {saving ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {currentTeamHasScore ? 'Update Score' : 'Submit Score'} ({totalScore}/50)
            </button>

            <button
              type="button"
              onClick={() => handleSaveScore(true)}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-xl border border-sand bg-sand-soft px-4 py-3 text-sm font-bold text-bark hover:bg-sand active:scale-[0.98] disabled:opacity-60 transition shrink-0"
            >
              <span>Save & Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
