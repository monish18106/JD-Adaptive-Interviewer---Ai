import { CalendarDays, GraduationCap, House, LogOut, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import './campus-sidebar.css'
import { logout } from './api'

type CampusSidebarProps = { active: 'dashboard' | 'interview' | 'history' | 'profile' }

export default function CampusSidebar({ active }: CampusSidebarProps) {
  return <aside className="campus-sidebar">
    <Link className="campus-sidebar-brand" to="/" aria-label="CampusAI home"><span className="campus-sidebar-brand-icon"><GraduationCap size={30} /></span><strong>CampusAI</strong></Link>
    <nav className="campus-sidebar-nav" aria-label="CampusAI navigation">
      <Link to="/" className={`campus-sidebar-item ${active === 'dashboard' ? 'is-active' : ''}`} aria-current={active === 'dashboard' ? 'page' : undefined}><House size={19} /><span>Dashboard</span></Link>
      <Link to="/create-interview" className={`campus-sidebar-item ${active === 'interview' ? 'is-active' : ''}`} aria-current={active === 'interview' ? 'page' : undefined}><span className="campus-sidebar-plus">+</span><span>New Interview</span></Link>
      <a href="/history" className={`campus-sidebar-item ${active === 'history' ? 'is-active' : ''}`} aria-current={active === 'history' ? 'page' : undefined}><CalendarDays size={19} /><span>History</span></a>
      <Link to="/profile" className={`campus-sidebar-item ${active === 'profile' ? 'is-active' : ''}`} aria-current={active === 'profile' ? 'page' : undefined}><UserRound size={19} /><span>Profile</span></Link>
    </nav>
    <Link to="/login" className="campus-sidebar-logout" onClick={() => logout()}><LogOut size={17} /><span>Logout</span></Link>
  </aside>
}
