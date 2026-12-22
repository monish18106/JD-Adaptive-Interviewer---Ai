import { useEffect, useState } from 'react'
import { ArrowRight, BarChart3, CalendarDays, ClipboardList, TrendingUp, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import CampusSidebar from './CampusSidebar'
import './dashboard.css'
import { api, formatDate, getUser, type HistoryInterview } from './api'

function TrendChart({ scores }: { scores: number[] }) {
  const values = scores.slice(0, 12).reverse()
  const points = values.map((score, index) => `${44 + (values.length < 2 ? 0 : index * 352 / (values.length - 1))} ${140 - score * 1.2}`)
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${point}`).join(' ')
  const area = values.length ? `${line} L${44 + (values.length < 2 ? 0 : (values.length - 1) * 352 / (values.length - 1))} 140 L44 140 Z` : ''
  return <svg className="dashboard-chart" viewBox="0 0 410 160" role="img" aria-label={`Scores across ${values.length} interviews`}>
    <defs><linearGradient id="scoreFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#70f0a6" stopOpacity=".68"/><stop offset="1" stopColor="#70f0a6" stopOpacity=".12"/></linearGradient></defs>
    {[20, 50, 80, 110, 140].map((y) => <g key={y}><line x1="42" x2="398" y1={y} y2={y} className="chart-grid"/><text x="4" y={y + 4} className="chart-axis">{100 - Math.round((y - 20) / 120 * 100)}%</text></g>)}
    {values.map((_, i) => <text key={i} x={44 + (values.length < 2 ? 0 : i * 352 / (values.length - 1))} y="157" className="chart-axis chart-x">{i + 1}</text>)}
    <path d={area} className="chart-area" />
    <path d={line} className="chart-line" />
    {values.map((score, i) => <rect key={i} x={44 + (values.length < 2 ? 0 : i * 352 / (values.length - 1)) - 4} y={140 - score * 1.2 - 4} width="8" height="8" className="chart-point" />)}
  </svg>
}

function DashboardPage() {
  const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date())
  const user = getUser()
  const [stats, setStats] = useState<{ total_interviews: number; average_score: number | null; completed_interviews: number } | null>(null)
  const [interviews, setInterviews] = useState<HistoryInterview[]>([])
  const [error, setError] = useState('')
  useEffect(() => { Promise.all([api<typeof stats>('/dashboard/stats'), api<{ interviews: HistoryInterview[] }>('/dashboard/interview-history')]).then(([summary, history]) => { setStats(summary); setInterviews(history.interviews) }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load dashboard')) }, [])
  const scores = interviews.map((item) => item.overall_score).filter((value): value is number => value !== null)

  return <div className="dashboard-page">
    <CampusSidebar active="dashboard" />

    <main className="dashboard-content">
      <header className="dashboard-welcome">
        <img src="/images/dashboard-welcome.png" alt="" className="dashboard-avatar" />
        <div className="dashboard-greeting"><h1>Welcome back, {user?.name || 'there'}! <span aria-hidden="true">👋</span></h1><p>Track your preparation and interview progress.</p></div>
        <div className="dashboard-date"><CalendarDays size={15}/><span>{date}</span></div>
      </header>

      <section className="dashboard-stats" aria-label="Your interview statistics">
        <article className="dashboard-stat stat-interviews"><span className="stat-icon"><ClipboardList size={22}/></span><div><strong>{stats?.total_interviews ?? '—'}</strong><span>Interviews</span></div></article>
        <article className="dashboard-stat stat-average"><span className="stat-icon"><BarChart3 size={22}/></span><div><strong>{stats?.average_score == null ? '—' : `${Math.round(stats.average_score)}%`}</strong><span>Avg. Score</span></div></article>
        <article className="dashboard-stat stat-best"><span className="stat-icon"><Trophy size={22}/></span><div><strong>{scores.length ? `${Math.max(...scores)}%` : '—'}</strong><span>Best Score</span></div></article>
        <article className="dashboard-stat stat-growth"><span className="stat-icon"><TrendingUp size={22}/></span><div><strong>{stats?.completed_interviews ?? '—'}</strong><span>Completed</span></div></article>
      </section>

      <section className="dashboard-panels">
        <article className="dashboard-panel trend-panel"><h2>Performance Trend</h2>{scores.length ? <TrendChart scores={scores} /> : <p>Complete an interview to see your score trend.</p>}</article>
        <article className="dashboard-panel skills-panel" id="skill-breakdown"><h2>Skill Breakdown</h2><p>Detailed skill scores are available in each interview report.</p><Link to="/history">Review your reports <ArrowRight size={15}/></Link></article>
      </section>

      {error && <p role="alert">{error}</p>}<section className="dashboard-panel recent-panel" id="recent-interviews"><div className="recent-heading"><h2><ClipboardList size={17}/>Recent Interviews</h2><Link to="/history">View All <ArrowRight size={15}/></Link></div><div className="recent-list">{interviews.slice(0, 5).map((interview) => <Link to="/history" className="recent-interview" key={interview.interview_id}><span className="recent-role-icon"><ClipboardList size={16}/></span><strong>{interview.job_role}</strong><time>{formatDate(interview.interview_date)}</time><span className="recent-score">{interview.overall_score == null ? '—' : `${interview.overall_score}%`}</span></Link>)}</div>{!interviews.length && !error && <p>No completed interviews yet. <Link to="/create-interview">Create your first interview.</Link></p>}</section>
    </main>
  </div>
}

export default DashboardPage
