import { useState, type FormEvent } from 'react'
import { Bell, BriefcaseBusiness, Check, GraduationCap, Mail, Save, UserRound } from 'lucide-react'
import CampusSidebar from './CampusSidebar'
import './profile-page.css'
import { getUser } from './api'

type ProfileForm = { name: string; email: string; university: string; targetRole: string; interviewMode: string; difficulty: string; reminders: boolean }

const initialProfile: ProfileForm = { name: '', email: '', university: '', targetRole: '', interviewMode: '', difficulty: '', reminders: false }

function loadProfile(): ProfileForm {
  try {
    const saved = window.localStorage.getItem('campusai-profile')
    const account = getUser()
    return { ...initialProfile, name: account?.name || initialProfile.name, email: account?.email || '', ...(saved ? JSON.parse(saved) as Partial<ProfileForm> : {}) }
  } catch {
    return initialProfile
  }
}

export default function ProfilePage() {
  const [profile, setProfile] = useState(loadProfile)
  const [saved, setSaved] = useState(false)
  const update = <K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) => {
    setProfile((current) => ({ ...current, [key]: value }))
    setSaved(false)
  }
  const saveProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    window.localStorage.setItem('campusai-profile', JSON.stringify(profile))
    setSaved(true)
  }
  const initials = profile.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'CA'

  return <div className="profile-page">
    <CampusSidebar active="profile" />
    <main className="profile-main">
      <header className="profile-heading"><div className="profile-heading-icon"><UserRound size={22}/></div><div><h1>My Profile</h1><p>Manage your details and interview preferences.</p></div></header>
      <form className="profile-form" onSubmit={saveProfile}>
        <section className="profile-overview-card">
          <div className="profile-avatar" aria-hidden="true">{initials}</div>
          <div className="profile-overview-copy"><h2>{profile.name || 'Your name'}</h2><p>{profile.targetRole || 'Choose a target role'}</p><span><span className="profile-online-dot"/>Practice profile</span></div>
          <div className="profile-overview-decoration"><GraduationCap size={31}/><span>READY<br/>TO GROW</span></div>
        </section>
        <section className="profile-details-card">
          <div className="profile-section-heading"><span><UserRound size={18}/></span><div><h2>Personal details</h2><p>Use the details you want associated with your practice.</p></div></div>
          <div className="profile-fields-grid">
            <label className="profile-field">Full name<input value={profile.name} onChange={(event) => update('name', event.target.value)} placeholder="Enter your name" autoComplete="name"/></label>
            <label className="profile-field">Campus email<div className="profile-input-icon"><Mail size={16}/><input type="email" value={profile.email} onChange={(event) => update('email', event.target.value)} placeholder="Enter your email" autoComplete="email"/></div></label>
            <label className="profile-field">University<input value={profile.university} onChange={(event) => update('university', event.target.value)} placeholder="Enter your university" autoComplete="organization"/></label>
            <label className="profile-field">Target role<div className="profile-input-icon"><BriefcaseBusiness size={16}/><input value={profile.targetRole} onChange={(event) => update('targetRole', event.target.value)} placeholder="Enter your target role"/></div></label>
          </div>
        </section>
        <section className="profile-preferences-card">
          <div className="profile-section-heading"><span><BriefcaseBusiness size={18}/></span><div><h2>Interview preferences</h2><p>Set the defaults for your next practice session.</p></div></div>
          <div className="profile-preference-controls">
            <label className="profile-field">Preferred interview mode<select value={profile.interviewMode} onChange={(event) => update('interviewMode', event.target.value)}><option value="">Select an interview mode</option><option>Voice Only</option></select></label>
            <label className="profile-field">Default difficulty<select value={profile.difficulty} onChange={(event) => update('difficulty', event.target.value)}><option value="">Select a difficulty</option><option>Easy</option><option>Balanced</option><option>Advanced</option></select></label>
            <label className="profile-reminder"><span className="profile-reminder-icon"><Bell size={18}/></span><span><strong>Practice reminders</strong><small>Show a reminder to keep your prep moving.</small></span><input type="checkbox" checked={profile.reminders} onChange={(event) => update('reminders', event.target.checked)} aria-label="Practice reminders"/></label>
          </div>
        </section>
        <div className="profile-save-row"><span className="profile-saved-message" role="status">{saved && <><Check size={16}/>Profile saved on this device.</>}</span><button className="profile-save-button" type="submit"><Save size={17}/>Save profile</button></div>
      </form>
    </main>
  </div>
}
