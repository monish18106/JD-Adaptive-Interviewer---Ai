import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import CampusSidebar from './CampusSidebar'
import { api } from './api'

type Report = { job_role: string; report_type: string; answered_count: number; total_questions: number; overall_score: number; feedback: string; strengths: string[] | string; weaknesses: string[] | string; suggestions: string[] | string }
function Items({ value }: { value: string[] | string }) { const items = Array.isArray(value) ? value : value ? [value] : []; return <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul> }
export default function ReportPage() {
  const { id } = useParams()
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { if (id) api<Report>(`/interviews/${id}/report`).then(setReport).catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load report')) }, [id])
  return <div className="history-page"><CampusSidebar active="history"/><main className="history-main"><Link to="/history">← Interview history</Link>{error && <p role="alert">{error}</p>}{report && <><header className="history-heading"><div><h1>{report.job_role} report</h1><p>{report.report_type} report · {report.answered_count}/{report.total_questions} answers</p></div></header><section className="history-summary"><article className="history-summary-card history-summary-mint"><div><strong>{Math.round(report.overall_score)}%</strong><span>Overall score</span></div></article></section><section className="history-list-card"><h2>Feedback</h2><p>{report.feedback}</p><h2>Strengths</h2><Items value={report.strengths}/><h2>Areas to improve</h2><Items value={report.weaknesses}/><h2>Suggestions</h2><Items value={report.suggestions}/></section></>}</main></div>
}
