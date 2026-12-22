import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BriefcaseBusiness, CalendarDays, ChartNoAxesColumnIncreasing, Search, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import CampusSidebar from './CampusSidebar'
import './history-page.css'
import { api, formatDate, type HistoryInterview } from './api'

export default function HistoryPage() {
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('All roles')
  const [sessions, setSessions] = useState<HistoryInterview[]>([])
  const [error, setError] = useState('')
  useEffect(() => { api<{ interviews: HistoryInterview[] }>('/dashboard/interview-history').then((result) => setSessions(result.interviews)).catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load interview history')) }, [])
  const roles = [...new Set(sessions.map((session) => session.job_role))]
  const filteredSessions = useMemo(() => sessions.filter((session) => session.job_role.toLowerCase().includes(query.trim().toLowerCase()) && (roleFilter === 'All roles' || session.job_role === roleFilter)), [sessions, query, roleFilter])
  const scores = sessions.map((session) => session.overall_score).filter((score): score is number => score !== null)
  const average = scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null
  return <div className="history-page"><CampusSidebar active="history"/><main className="history-main">
    <header className="history-heading"><div className="history-heading-icon"><CalendarDays size={22}/></div><div><h1>Interview History</h1><p>Review your past practice sessions and scores.</p></div></header>
    <section className="history-summary" aria-label="Interview history summary"><article className="history-summary-card history-summary-blue"><BriefcaseBusiness size={21}/><div><strong>{sessions.length}</strong><span>Sessions completed</span></div></article><article className="history-summary-card history-summary-mint"><ChartNoAxesColumnIncreasing size={21}/><div><strong>{average === null ? '—' : `${average}%`}</strong><span>Average score</span></div></article><article className="history-summary-card history-summary-gold"><Trophy size={21}/><div><strong>{scores.length ? `${Math.max(...scores)}%` : '—'}</strong><span>Best recent score</span></div></article></section>
    <section className="history-list-card"><div className="history-list-heading"><div><h2>Past interviews</h2><p>{filteredSessions.length} {filteredSessions.length === 1 ? 'session' : 'sessions'} shown</p></div><div className="history-filters"><label className="history-search"><Search size={16}/><span className="sr-only">Search by role</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search role..."/></label><label className="sr-only" htmlFor="history-role-filter">Filter by role</label><select id="history-role-filter" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option>All roles</option>{roles.map((role) => <option key={role}>{role}</option>)}</select></div></div>
      {error && <p role="alert">{error}</p>}<div className="history-table-wrap"><table className="history-table"><thead><tr><th>Role</th><th>Date</th><th>Score</th><th>Progress</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>{filteredSessions.map((session) => <tr key={session.interview_id}><td><span className="history-role-icon"><BriefcaseBusiness size={17}/></span><strong>{session.job_role}</strong></td><td><span className="history-date-cell"><CalendarDays size={14}/>{formatDate(session.interview_date)}</span></td><td><span className="history-score">{session.overall_score === null ? '—' : `${session.overall_score}%`}</span></td><td>{session.answered_count}/{session.total_questions}</td><td><span className="history-settings">{session.display_status}</span></td><td>{session.has_report ? <Link className="history-review-link" to={`/report/${session.interview_id}`}>Report <ArrowRight size={14}/></Link> : 'No report'}</td></tr>)}</tbody></table></div>
      {!error && filteredSessions.length === 0 && <div className="history-empty"><Search size={22}/><strong>No interviews found</strong><span>Complete an interview to see it here.</span></div>}
    </section>
  </main></div>
}
