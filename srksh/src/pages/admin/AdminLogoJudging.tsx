import { useState, useEffect, useMemo } from 'react'
import {
  Award,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  Flame,
  Layers,
  Lock,
  Medal,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  X
} from 'lucide-react'
import { supabase, imageUrl } from '../../lib/supabase'
import type { Judge, LogoScore, Team } from '../../types'
import { useToast } from '../../components/ui'

export default function AdminLogoJudging() {
  const toast = useToast()

  const [judges, setJudges] = useState<Judge[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [scores, setScores] = useState<LogoScore[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'matrix' | 'leaderboard' | 'judges'>('matrix')

  // Modal for cell breakdown details
  const [selectedScore, setSelectedScore] = useState<{
    score: LogoScore
    team: Team
    judge: Judge
  } | null>(null)

  // Edit judge modal
  const [editingJudge, setEditingJudge] = useState<Judge | null>(null)
  const [judgeNameInput, setJudgeNameInput] = useState('')
  const [savingJudge, setSavingJudge] = useState(false)

  // Load all data
  async function loadData() {
    try {
      setLoading(true)

      // 1. Judges
      const { data: jData, error: jErr } = await supabase
        .from('judges')
        .select('*')
        .order('sort_order', { ascending: true })

      if (jErr) throw jErr
      setJudges((jData as Judge[]) || [])

      // 2. Teams
      const { data: tData, error: tErr } = await supabase
        .from('teams')
        .select('id, name, colour, logo_path, captain_name')
        .order('name')

      if (tErr) throw tErr
      setTeams((tData as Team[]) || [])

      // 3. Scores
      const { data: sData, error: sErr } = await supabase
        .from('logo_presentation_scores')
        .select('*')

      if (sErr) throw sErr
      setScores((sData as LogoScore[]) || [])
    } catch (err) {
      console.error('Error loading logo judging data:', err)
      toast('error', 'Failed to load logo evaluation data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()

    // Realtime subscriptions
    const channel = supabase
      .channel('admin_logo_judging_live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logo_presentation_scores' }, () => {
        void loadData()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judges' }, () => {
        void loadData()
      })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [])

  // Map scores by `team_id:judge_id`
  const scoreLookup = useMemo(() => {
    const map = new Map<string, LogoScore>()
    for (const s of scores) {
      map.set(`${s.team_id}:${s.judge_id}`, s)
    }
    return map
  }, [scores])

  // Aggregate stats per team
  const teamStats = useMemo(() => {
    return teams.map((team) => {
      const teamScores = scores.filter((s) => s.team_id === team.id)
      const count = teamScores.length

      let sumTotal = 0
      let sumTeamwork = 0
      let sumViva = 0
      let sumVideo = 0
      let sumPresentation = 0
      let sumDesign = 0

      for (const s of teamScores) {
        sumTotal += Number(s.total_score) || 0
        sumTeamwork += Number(s.teamwork_marks) || 0
        sumViva += Number(s.viva_marks) || 0
        sumVideo += Number(s.video_marks) || 0
        sumPresentation += Number(s.presentation_marks) || 0
        sumDesign += Number(s.design_marks) || 0
      }

      const avgTotal = count > 0 ? Math.round((sumTotal / count) * 10) / 10 : 0
      const avgTeamwork = count > 0 ? Math.round((sumTeamwork / count) * 10) / 10 : 0
      const avgViva = count > 0 ? Math.round((sumViva / count) * 10) / 10 : 0
      const avgVideo = count > 0 ? Math.round((sumVideo / count) * 10) / 10 : 0
      const avgPresentation = count > 0 ? Math.round((sumPresentation / count) * 10) / 10 : 0
      const avgDesign = count > 0 ? Math.round((sumDesign / count) * 10) / 10 : 0

      return {
        team,
        count,
        sumTotal: Math.round(sumTotal * 10) / 10,
        avgTotal,
        avgTeamwork,
        avgViva,
        avgVideo,
        avgPresentation,
        avgDesign,
        isComplete: count >= judges.length && judges.length > 0
      }
    }).sort((a, b) => b.avgTotal - a.avgTotal)
  }, [teams, scores, judges])

  // Category Highlights (Highest scoring teams in each criterion)
  const categoryHighlights = useMemo(() => {
    if (teamStats.length === 0) return null
    const bestDesign = [...teamStats].sort((a, b) => b.avgDesign - a.avgDesign)[0]
    const bestVideo = [...teamStats].sort((a, b) => b.avgVideo - a.avgVideo)[0]
    const bestViva = [...teamStats].sort((a, b) => b.avgViva - a.avgViva)[0]
    const bestTeamwork = [...teamStats].sort((a, b) => b.avgTeamwork - a.avgTeamwork)[0]

    return { bestDesign, bestVideo, bestViva, bestTeamwork }
  }, [teamStats])

  const totalPossible = teams.length * judges.length
  const totalSubmissions = scores.length
  const completionPercentage = totalPossible > 0 ? Math.round((totalSubmissions / totalPossible) * 100) : 0

  function copyJudgeLink() {
    const url = `${window.location.origin}/judge`
    const message = `🏆 *HPL 2026 — Logo Presentation Judging Portal*\n\n📱 Link: ${url}\n🔑 Access PIN: *1911*\n\nOpen on your phone, enter PIN 1911, and select your name to evaluate teams.`
    navigator.clipboard.writeText(message)
    toast('success', `Copied Judge URL and PIN (1911) for WhatsApp!`)
  }

  function copyWhatsAppSummary() {
    if (teamStats.length === 0) return

    let text = `🏆 *HPL 2026 — LOGO PRESENTATION RESULTS* 🎨\n`
    text += `━━━━━━━━━━━━━━━━━━━━━\n\n`

    teamStats.forEach((st, idx) => {
      const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`
      text += `${medal} *${st.team.name}* — *${st.avgTotal} / 50 Marks*\n`
      text += `   • Teamwork: ${st.avgTeamwork}/10 | Viva: ${st.avgViva}/10\n`
      text += `   • Video: ${st.avgVideo}/10 | Pres: ${st.avgPresentation}/10\n`
      text += `   • Logo Design: ${st.avgDesign}/10\n`
      text += `   • (${st.count}/${judges.length} Judges evaluated)\n\n`
    })

    if (categoryHighlights) {
      text += `🌟 *SPECIAL RECOGNITIONS*\n`
      text += `🎨 Best Logo Design: *${categoryHighlights.bestDesign?.team.name}* (${categoryHighlights.bestDesign?.avgDesign}/10)\n`
      text += `🎬 Best Video Editing: *${categoryHighlights.bestVideo?.team.name}* (${categoryHighlights.bestVideo?.avgVideo}/10)\n`
      text += `💡 Best Viva & Concept: *${categoryHighlights.bestViva?.team.name}* (${categoryHighlights.bestViva?.avgViva}/10)\n`
      text += `🤝 Best Teamwork: *${categoryHighlights.bestTeamwork?.team.name}* (${categoryHighlights.bestTeamwork?.avgTeamwork}/10)\n\n`
    }

    text += `━━━━━━━━━━━━━━━━━━━━━\nGenerated via SRKSH Live Judging Center`

    navigator.clipboard.writeText(text)
    toast('success', 'WhatsApp summary copied! Ready to paste into groups.')
  }

  function exportCSV() {
    if (teams.length === 0 || judges.length === 0) return

    const headers = [
      'Rank',
      'Team Name',
      'Average Total (/50)',
      'Sum Total',
      'Teamwork Avg (/10)',
      'Viva Avg (/10)',
      'Video Avg (/10)',
      'Presentation Avg (/10)',
      'Design Avg (/10)',
      'Judges Count',
      ...judges.map(j => `Score - ${j.name}`)
    ]

    const rows = teamStats.map((st, idx) => {
      const judgeScores = judges.map(j => {
        const s = scoreLookup.get(`${st.team.id}:${j.id}`)
        return s ? s.total_score : 'N/A'
      })

      return [
        idx + 1,
        `"${st.team.name}"`,
        st.avgTotal,
        st.sumTotal,
        st.avgTeamwork,
        st.avgViva,
        st.avgVideo,
        st.avgPresentation,
        st.avgDesign,
        `${st.count}/${judges.length}`,
        ...judgeScores
      ].join(',')
    })

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `hpl_logo_presentation_scores_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast('success', 'CSV downloaded successfully!')
  }

  async function handleSaveJudgeName(e: React.FormEvent) {
    e.preventDefault()
    if (!editingJudge || !judgeNameInput.trim()) return

    setSavingJudge(true)
    try {
      const { error } = await supabase
        .from('judges')
        .update({ name: judgeNameInput.trim() })
        .eq('id', editingJudge.id)

      if (error) throw error

      setJudges(prev =>
        prev.map(j => (j.id === editingJudge.id ? { ...j, name: judgeNameInput.trim() } : j))
      )
      toast('success', `Judge renamed to "${judgeNameInput.trim()}".`)
      setEditingJudge(null)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update judge.'
      toast('error', msg)
    } finally {
      setSavingJudge(false)
    }
  }

  async function handleAddJudge() {
    const nextOrder = judges.length + 1
    const name = `Judge ${nextOrder}`

    try {
      const { data, error } = await supabase
        .from('judges')
        .insert({ name, sort_order: nextOrder })
        .select()
        .single()

      if (error) throw error
      setJudges(prev => [...prev, data as Judge])
      toast('success', `Added ${name}!`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to add judge.'
      toast('error', msg)
    }
  }

  async function handleDeleteJudge(j: Judge) {
    const scoredCount = scores.filter(s => s.judge_id === j.id).length
    const warning = scoredCount > 0
      ? `Are you sure you want to delete "${j.name}"?\n\nWarning: This will also permanently delete ${scoredCount} team evaluation(s) submitted by this judge!`
      : `Delete judge "${j.name}"?`

    if (!confirm(warning)) return

    try {
      const { error } = await supabase
        .from('judges')
        .delete()
        .eq('id', j.id)

      if (error) throw error

      setJudges(prev => prev.filter(x => x.id !== j.id))
      setScores(prev => prev.filter(s => s.judge_id !== j.id))
      toast('success', `Deleted "${j.name}".`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete judge.'
      toast('error', msg)
    }
  }

  async function handleResetScoreAsAdmin(scoreId: string, teamName: string, judgeName: string) {
    if (!confirm(`Are you sure you want to reset and delete ${judgeName}'s score for "${teamName}"?`)) {
      return
    }

    try {
      const { error } = await supabase
        .from('logo_presentation_scores')
        .delete()
        .eq('id', scoreId)

      if (error) throw error

      setScores(prev => prev.filter(s => s.id !== scoreId))
      setSelectedScore(null)
      toast('success', `Reset score for ${teamName} by ${judgeName}.`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reset score.'
      toast('error', msg)
    }
  }

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <RefreshCw className="h-8 w-8 animate-spin text-saffron" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-saffron/20 p-2 text-bark">
              <Award className="h-6 w-6 text-saffron-dark" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-bark">Logo Presentation Judging</h1>
          </div>
          <p className="mt-1 text-sm text-bark-soft">
            Live scoring control room: {judges.length} Judges × 5 Criteria (50 Marks Total)
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs font-bold text-amber-900 shadow-2xs">
            <Lock className="h-3.5 w-3.5 text-amber-700" />
            <span>Judge PIN: <span className="font-mono text-sm tracking-wider font-black text-amber-950">1911</span></span>
          </div>

          <button
            onClick={copyJudgeLink}
            className="flex items-center gap-2 rounded-xl border border-sand bg-white px-3.5 py-2 text-xs font-bold text-bark shadow-xs hover:border-saffron hover:bg-saffron/5 transition active:scale-95"
            title="Share with judges on WhatsApp"
          >
            <Share2 className="h-4 w-4 text-saffron-dark" />
            Copy Phone Link (/judge)
          </button>

          <button
            onClick={copyWhatsAppSummary}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition active:scale-95"
          >
            <Copy className="h-4 w-4" />
            WhatsApp Results
          </button>

          <button
            onClick={exportCSV}
            className="flex items-center gap-2 rounded-xl border border-sand bg-white px-3.5 py-2 text-xs font-bold text-bark shadow-xs hover:bg-sand-soft transition active:scale-95"
          >
            <Download className="h-4 w-4 text-bark-soft" />
            CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-sand bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-bark-soft">Submissions</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-bark">
            {totalSubmissions}
            <span className="text-xs font-semibold text-bark-soft"> / {totalPossible}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sand-soft">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${completionPercentage}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-sand bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-bark-soft">Active Judges</span>
            <UserCheck className="h-4 w-4 text-saffron-dark" />
          </div>
          <div className="mt-2 text-2xl font-black text-bark">{judges.length}</div>
          <p className="mt-1 text-[11px] text-bark-soft">Separate Mobile Portals</p>
        </div>

        <div className="rounded-2xl border border-sand bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-bark-soft">Participating Teams</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-bark">{teams.length}</div>
          <p className="mt-1 text-[11px] text-bark-soft">Competing for 50 Marks</p>
        </div>

        <div className="rounded-2xl border border-sand bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-bark-soft">Leading Team</span>
            <Trophy className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 truncate text-base font-bold text-bark">
            {teamStats[0]?.avgTotal > 0 ? teamStats[0].team.name : 'Awaiting scores'}
          </div>
          <p className="mt-1 text-[11px] text-bark-soft">
            {teamStats[0]?.avgTotal > 0 ? `${teamStats[0].avgTotal}/50 Avg` : '0 submissions'}
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-sand">
        <button
          onClick={() => setActiveTab('matrix')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition ${
            activeTab === 'matrix'
              ? 'border-saffron text-bark'
              : 'border-transparent text-bark-soft hover:text-bark'
          }`}
        >
          <Layers className="h-4 w-4" />
          Live Scoring Matrix ({judges.length} Judges)
        </button>

        <button
          onClick={() => setActiveTab('leaderboard')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition ${
            activeTab === 'leaderboard'
              ? 'border-saffron text-bark'
              : 'border-transparent text-bark-soft hover:text-bark'
          }`}
        >
          <Medal className="h-4 w-4" />
          Consolidated Leaderboard & Awards
        </button>

        <button
          onClick={() => setActiveTab('judges')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition ${
            activeTab === 'judges'
              ? 'border-saffron text-bark'
              : 'border-transparent text-bark-soft hover:text-bark'
          }`}
        >
          <Users className="h-4 w-4" />
          Judges Roster ({judges.length})
        </button>
      </div>

      {/* TAB 1: LIVE MATRIX */}
      {activeTab === 'matrix' && (
        <div className="overflow-hidden rounded-2xl border border-sand bg-white shadow-xs">
          <div className="border-b border-sand bg-sand-soft/30 px-4 py-3 flex items-center justify-between">
            <div className="text-xs font-bold uppercase tracking-wider text-bark">
              Real-Time Judge Submissions
            </div>
            <div className="text-xs text-bark-soft">
              Click any scored cell to inspect the 5-criteria breakdown
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-sand bg-sand-soft/50 font-bold uppercase tracking-wider text-bark/70">
                <tr>
                  <th className="px-4 py-3 min-w-[160px]">Team</th>
                  {judges.map((j) => (
                    <th key={j.id} className="px-3 py-3 text-center min-w-[90px]">
                      {j.name}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-center font-black text-bark">Avg (/50)</th>
                  <th className="px-3 py-3 text-center">Done</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand/60">
                {teamStats.map((st) => (
                  <tr key={st.team.id} className="hover:bg-sand-soft/20 transition">
                    {/* Team Info */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {st.team.logo_path && imageUrl(st.team.logo_path) ? (
                          <img
                            src={imageUrl(st.team.logo_path) || undefined}
                            alt={st.team.name}
                            className="h-8 w-8 rounded-lg object-contain border border-sand bg-white p-0.5"
                          />
                        ) : (
                          <div
                            className="flex h-8 w-8 items-center justify-center rounded-lg font-bold text-white text-xs"
                            style={{ backgroundColor: st.team.colour || '#8B263E' }}
                          >
                            {st.team.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-bark">{st.team.name}</div>
                          <div className="text-[10px] text-bark-soft">{st.team.captain_name}</div>
                        </div>
                      </div>
                    </td>

                    {/* Judge Score Cells */}
                    {judges.map((j) => {
                      const s = scoreLookup.get(`${st.team.id}:${j.id}`)
                      const hasScore = Boolean(s)

                      return (
                        <td key={j.id} className="px-2 py-3 text-center">
                          {hasScore && s ? (
                            <button
                              onClick={() => setSelectedScore({ score: s, team: st.team, judge: j })}
                              className="group inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-bold text-emerald-800 shadow-2xs hover:bg-emerald-100 hover:scale-105 active:scale-95 transition"
                              title="Click to view details"
                            >
                              <span>{s.total_score}</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-bark-soft/60">
                              <Clock className="h-3 w-3" />
                            </span>
                          )}
                        </td>
                      )
                    })}

                    {/* Average Total */}
                    <td className="px-4 py-3 text-center">
                      <span className="inline-block rounded-lg bg-saffron/20 px-2.5 py-1 text-sm font-black text-bark">
                        {st.avgTotal}
                      </span>
                    </td>

                    {/* Progress Indicator */}
                    <td className="px-3 py-3 text-center">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          st.count >= judges.length
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-sand-soft text-bark-soft'
                        }`}
                      >
                        {st.count}/{judges.length}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CONSOLIDATED LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <div className="space-y-6">
          {/* Category Awards */}
          {categoryHighlights && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50/50 p-4 shadow-xs">
                <span className="text-xl">🎨</span>
                <div className="mt-1 text-xs font-bold text-amber-900">Best Logo Design</div>
                <div className="mt-1 font-black text-bark truncate">
                  {categoryHighlights.bestDesign?.team.name}
                </div>
                <div className="text-xs font-bold text-amber-700">
                  {categoryHighlights.bestDesign?.avgDesign} / 10 Avg
                </div>
              </div>

              <div className="rounded-2xl border border-purple-200 bg-gradient-to-br from-purple-50 to-pink-50/50 p-4 shadow-xs">
                <span className="text-xl">🎬</span>
                <div className="mt-1 text-xs font-bold text-purple-900">Best Video Editing</div>
                <div className="mt-1 font-black text-bark truncate">
                  {categoryHighlights.bestVideo?.team.name}
                </div>
                <div className="text-xs font-bold text-purple-700">
                  {categoryHighlights.bestVideo?.avgVideo} / 10 Avg
                </div>
              </div>

              <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50/50 p-4 shadow-xs">
                <span className="text-xl">💡</span>
                <div className="mt-1 text-xs font-bold text-blue-900">Best Viva & Concept</div>
                <div className="mt-1 font-black text-bark truncate">
                  {categoryHighlights.bestViva?.team.name}
                </div>
                <div className="text-xs font-bold text-blue-700">
                  {categoryHighlights.bestViva?.avgViva} / 10 Avg
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/50 p-4 shadow-xs">
                <span className="text-xl">🤝</span>
                <div className="mt-1 text-xs font-bold text-emerald-900">Best Teamwork</div>
                <div className="mt-1 font-black text-bark truncate">
                  {categoryHighlights.bestTeamwork?.team.name}
                </div>
                <div className="text-xs font-bold text-emerald-700">
                  {categoryHighlights.bestTeamwork?.avgTeamwork} / 10 Avg
                </div>
              </div>
            </div>
          )}

          {/* Ranked Table */}
          <div className="overflow-hidden rounded-2xl border border-sand bg-white shadow-xs">
            <div className="border-b border-sand bg-sand-soft/30 px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-bark">
                Official Ranked Leaderboard (Based on 50 Marks Total)
              </span>
              <button
                onClick={copyWhatsAppSummary}
                className="text-xs font-bold text-saffron-dark hover:underline flex items-center gap-1"
              >
                <Share2 className="h-3.5 w-3.5" /> Share in WhatsApp
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-sand bg-sand-soft/50 font-bold uppercase tracking-wider text-bark/70">
                  <tr>
                    <th className="px-4 py-3 w-16 text-center">Rank</th>
                    <th className="px-4 py-3 min-w-[160px]">Team</th>
                    <th className="px-4 py-3 text-center font-black text-bark">Score (/50)</th>
                    <th className="px-3 py-3 text-center">Teamwork (10)</th>
                    <th className="px-3 py-3 text-center">Viva (10)</th>
                    <th className="px-3 py-3 text-center">Video (10)</th>
                    <th className="px-3 py-3 text-center">Pres. (10)</th>
                    <th className="px-3 py-3 text-center">Design (10)</th>
                    <th className="px-4 py-3 text-center">Total (/{judges.length * 50})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand/60">
                  {teamStats.map((st, idx) => {
                    const isGold = idx === 0 && st.avgTotal > 0
                    const isSilver = idx === 1 && st.avgTotal > 0
                    const isBronze = idx === 2 && st.avgTotal > 0

                    return (
                      <tr
                        key={st.team.id}
                        className={`transition ${
                          isGold
                            ? 'bg-amber-50/50 hover:bg-amber-50'
                            : isSilver
                            ? 'bg-slate-50/50 hover:bg-slate-50'
                            : isBronze
                            ? 'bg-orange-50/30 hover:bg-orange-50/50'
                            : 'hover:bg-sand-soft/20'
                        }`}
                      >
                        {/* Rank */}
                        <td className="px-4 py-3 text-center font-black text-sm">
                          {isGold ? (
                            <span className="text-xl" title="Champion">🥇</span>
                          ) : isSilver ? (
                            <span className="text-xl" title="Runner-up">🥈</span>
                          ) : isBronze ? (
                            <span className="text-xl" title="3rd Place">🥉</span>
                          ) : (
                            <span className="text-bark-soft">#{idx + 1}</span>
                          )}
                        </td>

                        {/* Team Name */}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            {st.team.logo_path && imageUrl(st.team.logo_path) ? (
                              <img
                                src={imageUrl(st.team.logo_path) || undefined}
                                alt={st.team.name}
                                className="h-8 w-8 rounded-lg object-contain border border-sand bg-white p-0.5"
                              />
                            ) : (
                              <div
                                className="flex h-8 w-8 items-center justify-center rounded-lg font-bold text-white text-xs"
                                style={{ backgroundColor: st.team.colour || '#8B263E' }}
                              >
                                {st.team.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="font-bold text-bark text-sm">{st.team.name}</div>
                              <div className="text-[10px] text-bark-soft">
                                {st.count}/{judges.length} Judges submitted
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Avg Total */}
                        <td className="px-4 py-3 text-center">
                          <span className="inline-block rounded-xl border border-saffron bg-saffron/15 px-3 py-1 text-base font-black text-bark">
                            {st.avgTotal}
                          </span>
                        </td>

                        {/* 5 Criteria Averages */}
                        <td className="px-3 py-3 text-center font-semibold text-bark">{st.avgTeamwork}</td>
                        <td className="px-3 py-3 text-center font-semibold text-bark">{st.avgViva}</td>
                        <td className="px-3 py-3 text-center font-semibold text-bark">{st.avgVideo}</td>
                        <td className="px-3 py-3 text-center font-semibold text-bark">{st.avgPresentation}</td>
                        <td className="px-3 py-3 text-center font-semibold text-bark">{st.avgDesign}</td>

                        {/* Sum Total */}
                        <td className="px-4 py-3 text-center font-bold text-bark-soft">
                          {st.sumTotal}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MANAGE JUDGES */}
      {activeTab === 'judges' && (
        <div className="overflow-hidden rounded-2xl border border-sand bg-white shadow-xs">
          <div className="border-b border-sand bg-sand-soft/30 px-4 py-3 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-bark">
                Configured Judges ({judges.length})
              </div>
              <div className="text-xs text-bark-soft">
                Rename judges to their real names so judges see their name on their phone.
              </div>
            </div>

            <button
              onClick={handleAddJudge}
              className="flex items-center gap-1.5 rounded-xl bg-saffron px-3 py-1.5 text-xs font-bold text-bark shadow-xs hover:brightness-105 active:scale-95 transition"
            >
              <Plus className="h-4 w-4" /> Add Judge
            </button>
          </div>

          <div className="divide-y divide-sand/60">
            {judges.map((j) => {
              const judgedCount = scores.filter(s => s.judge_id === j.id).length

              return (
                <div key={j.id} className="flex items-center justify-between p-4 hover:bg-sand-soft/20 transition">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sand-soft text-bark font-bold text-sm">
                      <UserCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-bark">{j.name}</div>
                      <div className="text-xs text-bark-soft">
                        {judgedCount}/{teams.length} teams evaluated
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setEditingJudge(j)
                        setJudgeNameInput(j.name)
                      }}
                      className="flex items-center gap-1.5 rounded-lg border border-sand px-3 py-1.5 text-xs font-semibold text-bark hover:bg-sand-soft transition"
                    >
                      <Edit2 className="h-3.5 w-3.5" /> Rename
                    </button>

                    <button
                      onClick={() => handleDeleteJudge(j)}
                      className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition active:scale-95"
                      title={`Delete ${j.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* MODAL 1: VIEW CELL SCORE BREAKDOWN */}
      {selectedScore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-bark/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between border-b border-sand pb-3">
              <div>
                <h3 className="text-base font-bold text-bark">{selectedScore.team.name}</h3>
                <p className="text-xs text-bark-soft">
                  Evaluated by <span className="font-semibold text-bark">{selectedScore.judge.name}</span>
                </p>
              </div>
              <button
                onClick={() => setSelectedScore(null)}
                className="rounded-lg p-1 text-bark-soft hover:bg-sand-soft hover:text-bark"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="my-4 flex items-center justify-between rounded-xl border border-saffron bg-saffron/10 p-3 text-center">
              <span className="text-xs font-bold text-saffron-dark uppercase tracking-wider">Total Marks</span>
              <span className="text-2xl font-black text-bark">
                {selectedScore.score.total_score} <span className="text-xs text-bark-soft">/ 50</span>
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between border-b border-sand/40 py-1.5">
                <span className="text-bark-soft">1. Participation & Teamwork</span>
                <span className="font-bold text-bark">{selectedScore.score.teamwork_marks} / 10</span>
              </div>
              <div className="flex justify-between border-b border-sand/40 py-1.5">
                <span className="text-bark-soft">2. Viva – Logo Theme & Concept</span>
                <span className="font-bold text-bark">{selectedScore.score.viva_marks} / 10</span>
              </div>
              <div className="flex justify-between border-b border-sand/40 py-1.5">
                <span className="text-bark-soft">3. Video Editing & Creativity</span>
                <span className="font-bold text-bark">{selectedScore.score.video_marks} / 10</span>
              </div>
              <div className="flex justify-between border-b border-sand/40 py-1.5">
                <span className="text-bark-soft">4. Presentation Skills</span>
                <span className="font-bold text-bark">{selectedScore.score.presentation_marks} / 10</span>
              </div>
              <div className="flex justify-between border-b border-sand/40 py-1.5">
                <span className="text-bark-soft">5. Logo Design & Visual Appeal</span>
                <span className="font-bold text-bark">{selectedScore.score.design_marks} / 10</span>
              </div>
            </div>

            {selectedScore.score.notes && (
              <div className="mt-4 rounded-xl bg-sand-soft/50 p-3 text-xs">
                <div className="font-bold text-bark mb-1">Judge Comments:</div>
                <p className="text-bark-soft italic">"{selectedScore.score.notes}"</p>
              </div>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => handleResetScoreAsAdmin(selectedScore.score.id, selectedScore.team.name, selectedScore.judge.name)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 py-2.5 px-3 text-xs font-bold text-red-700 hover:bg-red-100 transition active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Score
              </button>
              <button
                onClick={() => setSelectedScore(null)}
                className="flex-1 rounded-xl bg-sand-soft py-2.5 text-xs font-bold text-bark hover:bg-sand transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: RENAME JUDGE */}
      {editingJudge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-bark/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveJudgeName}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl animate-in fade-in zoom-in-95"
          >
            <h3 className="text-base font-bold text-bark">Rename Judge</h3>
            <p className="mt-1 text-xs text-bark-soft">
              This will update on the judge's phone immediately.
            </p>

            <input
              type="text"
              required
              value={judgeNameInput}
              onChange={(e) => setJudgeNameInput(e.target.value)}
              placeholder="e.g. Dr. Harsha, Prof. Adina"
              className="mt-4 w-full rounded-xl border border-sand p-2.5 text-sm text-bark focus:border-saffron focus:outline-none"
              autoFocus
            />

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setEditingJudge(null)}
                className="flex-1 rounded-xl border border-sand py-2 text-xs font-bold text-bark-soft hover:bg-sand-soft"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingJudge}
                className="flex-1 rounded-xl bg-saffron py-2 text-xs font-bold text-bark hover:brightness-105"
              >
                {savingJudge ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
