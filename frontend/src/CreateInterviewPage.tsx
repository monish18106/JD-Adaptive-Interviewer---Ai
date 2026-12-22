import { useMemo, useState } from 'react'
import { BriefcaseBusiness, Code2, Database, FileText, Layers3, Sparkles, Star, Target } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from 'pixel-retroui'
import CampusSidebar from './CampusSidebar'
import './create-interview.css'
import { api } from './api'

const knownSkills = ['Python', 'Pandas', 'NumPy', 'SQL', 'Machine Learning', 'Data Visualization', 'Statistics', 'TensorFlow', 'Communication', 'Problem Solving']

export default function CreateInterviewPage() {
  const navigate = useNavigate()
  const [description, setDescription] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const extracted = useMemo(() => {
    const role = jobTitle.trim() || description.match(/^\s*Role:\s*(.+)$/im)?.[1]?.trim() || 'Role not detected'
    const matches = knownSkills.filter((skill) => description.toLowerCase().includes(skill.toLowerCase()))
    const skills = matches.length ? matches.slice(0, 4) : ['Add skills to the job description']
    const tools = matches.filter((skill) => ['Python', 'Pandas', 'NumPy', 'SQL', 'TensorFlow'].includes(skill)).slice(0, 3)
    const focus = matches.filter((skill) => ['Machine Learning', 'Data Visualization', 'Statistics', 'Problem Solving'].includes(skill)).slice(0, 2)
    const level = /intern|internship/i.test(role) ? 'Internship' : /senior|lead/i.test(role) ? 'Senior' : 'Professional'
    return { role, skills, tools: tools.length ? tools : ['Add tools to description'], focus: focus.length ? focus : ['Role fundamentals'], level }
  }, [description, jobTitle])

  const generateInterview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (description.trim().length < 50) { setError('Add at least 50 characters so the AI can analyze the job description.'); return }
    setBusy(true); setError('')
    try {
      const result = await api<{ interview_id: number; job_role: string; question_count: number }>('/interviews/process-jd', { method: 'POST', body: JSON.stringify({ job_role: jobTitle.trim(), job_description: description.trim() }) })
      navigate('/interview', { state: { interviewId: result.interview_id, role: result.job_role } })
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create the interview') }
    finally { setBusy(false) }
  }

  return <div className="create-interview-page">
    <CampusSidebar active="interview" />
    <main className="create-interview-main">
      <header className="create-interview-heading"><FileText size={25} /><div><h1>Create a New Interview</h1><p>Submit a job description and let AI generate a personalised interview.</p></div></header>
      <form className="create-interview-form" onSubmit={generateInterview}>
        <label className="create-job-title-field"><span><BriefcaseBusiness size={30}/>Job Title</span><input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} placeholder="Enter job title" required /></label>
        <div className="create-interview-details">
          <section className="job-description-card">
            <h2><FileText size={18} />Job Description (JD)</h2>
            <label className="sr-only" htmlFor="job-description">Paste the job description</label>
            <textarea id="job-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Paste the job description here..." required />
          </section>
          <section className="extracted-details-card" aria-live="polite">
            <h2><Target size={18} />Extracted Details</h2>
            <dl>
              <div><Code2 /><dt>Role:</dt><dd>{extracted.role}</dd></div>
              <div><Layers3 /><dt>Skills:</dt><dd>{extracted.skills.join(', ')}</dd></div>
              <div><Database /><dt>Tools:</dt><dd>{extracted.tools.join(', ')}</dd></div>
              <div><Target /><dt>Focus:</dt><dd>{extracted.focus.join(', ')}</dd></div>
              <div><Star /><dt>Level:</dt><dd>{extracted.level}</dd></div>
            </dl>
          </section>
        </div>

        {error && <p role="alert">{error}</p>}<div className="generate-interview-row"><Button type="submit" disabled={busy} bg="#70F0A6" textColor="#101A50" borderColor="#101A50" shadow="#101A50" className="generate-interview-button"><Sparkles size={19} />{busy ? 'Generating…' : 'Generate Interview'}</Button></div>
      </form>
    </main>
  </div>
}
