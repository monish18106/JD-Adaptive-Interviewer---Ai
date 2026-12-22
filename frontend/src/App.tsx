import { useEffect, useState } from 'react'
import { Link, Route, Routes, useNavigate } from 'react-router-dom'
import { ArrowRight, AudioLines, BookOpenCheck, BrainCircuit, Check, ClipboardList, FileText, GraduationCap, Menu, Mic2, ScanSearch, Sparkles, Trophy, X } from 'lucide-react'
import { Button, Card } from 'pixel-retroui'
import MockInterviewPage from './MockInterviewPage'
import DashboardPage from './DashboardPage'
import CreateInterviewPage from './CreateInterviewPage'
import ProfilePage from './ProfilePage'
import HistoryPage from './HistoryPage'
import ReportPage from './ReportPage'
import { getToken, login, onAuthChange, register } from './api'

const navy = '#172554'
const mint = '#70F0A6'
const cream = '#FFF9EF'

const features = [
  { icon: ScanSearch, title: 'Job description analysis', copy: 'Drop in a role description. CampusAI pulls out the skills, tools, and signals interviewers care about.', tag: 'KNOW THE ROLE', color: '#C9B5FF' },
  { icon: BrainCircuit, title: 'AI mock interviews', copy: 'Get a focused set of 5 questions shaped around your target role and job description.', tag: '5 QUESTIONS', color: '#70F0A6' },
  { icon: AudioLines, title: 'Voice + text practice', copy: 'Hear each question, think out loud, or write your answer. Practice in the way that feels right.', tag: 'YOUR WAY', color: '#9BCBFF' },
  { icon: Trophy, title: 'Performance reports', copy: 'See what landed, where to improve, and the next steps to make your answers stronger.', tag: 'CLEAR FEEDBACK', color: '#FFC96D' },
]

function Brand({ light = false }: { light?: boolean }) {
  return <Link to="/" className={`brand ${light ? 'brand-light' : ''}`} aria-label="CampusAI home"><span className="brand-mark"><GraduationCap size={30} strokeWidth={2.4} /></span><span>Campus<span className="brand-ai">AI</span></span></Link>
}

function Header() {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return <header className="site-header shell">
    <Brand />
    <button className="menu-toggle" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
    <nav className={`main-nav ${open ? 'nav-open' : ''}`} aria-label="Main navigation">
      <a href="#top" onClick={close}>Home</a><a href="#features" onClick={close}>Features</a><a href="#how-it-works" onClick={close}>How it works</a><a href="#about" onClick={close}>About</a>
      <div className="nav-actions"><Button bg={cream} textColor={navy} borderColor={navy} shadow={navy} className="nav-button" onClick={() => { close(); window.location.href = '/login' }}>Log in</Button><Button bg={mint} textColor={navy} borderColor={navy} shadow={navy} className="nav-button" onClick={() => { close(); window.location.href = '/signup' }}>Sign up</Button></div>
    </nav>
  </header>
}

function Hero() {
  const navigate = useNavigate()
  return <section className="hero shell" id="top">
    <img className="hero-background" src="/images/pixel-campus-friends-wide.png" alt="" aria-hidden="true" />
    <div className="hero-copy">
      <h1>AI-Powered<br /><span className="title-highlight">Campus Placement</span><br />Preparation &amp;<br />Interview Simulator</h1>
      <p className="hero-subtitle">Practice. Prepare. Improve. Get placed.</p>
      <p className="hero-description">A personalised AI interview platform that creates role-based questions, conducts voice and text interviews, and gives detailed performance feedback.</p>
      <div className="hero-actions"><Button bg={mint} textColor={navy} borderColor={navy} shadow={navy} className="hero-button" onClick={() => navigate('/signup')}>Get started <ArrowRight size={19} /></Button></div>
      <p className="hero-note"><span className="note-dot" /> Your personal AI interview coach, available anytime.</p>
    </div>
    <div className="speech-bubble"><span className="bubble-stars"><Sparkles size={17} /></span><strong>Mock Interview</strong><span>+ AI Feedback</span><span>+ Placement Ready!</span></div>
  </section>
}

function Features() {
  return <section className="features-section" id="features"><div className="shell">
    <div className="section-heading"><div><p className="section-kicker">THE CAMPUSAI TOOLKIT</p><h2>Your placement<br />journey, <span>powered up.</span></h2></div><p className="section-intro">Everything you need to turn “I hope I’m ready” into “I’ve got this.”</p></div>
    <div className="feature-grid">{features.map((feature, index) => { const Icon = feature.icon; return <Card key={feature.title} bg="#FFFCF5" textColor={navy} borderColor={navy} shadowColor={navy} className="feature-card"><div className="feature-top"><span className="feature-icon" style={{ backgroundColor: feature.color }}><Icon size={22} strokeWidth={2.3} /></span><span className="feature-index">0{index + 1}</span></div><p className="feature-tag">{feature.tag}</p><h3>{feature.title}</h3><p className="feature-copy">{feature.copy}</p><span className="feature-arrow"><ArrowRight size={18} /></span></Card> })}</div>
  </div></section>
}

function Workflow() {
  const steps = [
    { icon: FileText, title: 'Share the job description', copy: 'Tell us what role you’re going for.' },
    { icon: BrainCircuit, title: 'Make it personal', copy: 'Get 5 questions built around the role.' },
    { icon: Mic2, title: 'Take the interview', copy: 'Answer by voice or type it out.' },
    { icon: BookOpenCheck, title: 'Level up your skills', copy: 'Get clear feedback and a plan.' },
  ]
  return <section className="workflow-section" id="how-it-works"><div className="shell">
    <div className="workflow-title"><p className="section-kicker">FOUR STEPS TO “I’M READY”</p><h2>From first question<br />to <span>first offer.</span></h2></div>
    <ol className="steps-list">{steps.map((step, i) => { const Icon = step.icon; return <li className="step" key={step.title}><div className="step-number">0{i + 1}<Icon size={22} /></div><h3>{step.title}</h3><p>{step.copy}</p>{i < steps.length - 1 && <ArrowRight className="step-arrow" size={23} />}</li> })}</ol>
  </div></section>
}

function Callout() {
  const navigate = useNavigate()
  return <section className="cta-section shell" id="about"><div className="cta-panel"><div className="cta-decoration cta-decoration-one">✦</div><div className="cta-decoration cta-decoration-two">✧</div><div className="cta-copy"><p className="section-kicker">YOUR FUTURE IS CALLING</p><h2>Ready to crack<br />your next interview?</h2><p>Practice with AI. Discover your strengths. Walk in placement ready.</p><Button bg={mint} textColor={navy} borderColor={navy} shadow={navy} className="cta-button" onClick={() => navigate('/signup')}>Start your first mock interview <ArrowRight size={18} /></Button></div><div className="cta-mini-card"><div className="mini-card-top"><span><Sparkles size={19} /></span><span>YOUR NEXT RUN</span></div><div className="mini-question">“Tell me about a challenge you solved.”</div><div className="mini-audio"><AudioLines size={21} /><span className="waveform">▂ ▅ ▃ ▇ ▄ ▆ ▂ ▅ ▇ ▃ ▅ ▂</span></div><div className="mini-ready"><Check size={15} /> You’re getting stronger</div></div></div></section>
}

function Footer() {
  return <footer className="site-footer shell"><div className="footer-main"><div className="footer-brand"><Brand /><p>Practice with purpose.<br />Show up ready.</p></div><div className="footer-nav"><span>EXPLORE</span><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#about">About CampusAI</a></div><div className="footer-nav"><span>GET STARTED</span><Link to="/login">Log in</Link><Link to="/signup">Create your account</Link><a href="#top">Back to top ↑</a></div><div className="footer-note"><span className="footer-sun">✳</span><p>Made for the<br />next generation<br />of big thinkers.</p></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} CampusAI. Your next chapter, practiced.</span><span>BUILT FOR THE JOURNEY <span className="pixel-heart">♥</span></span></div></footer>
}

function LandingPage() {
  return <><Header /><main><Hero /><Features /><Workflow /><Callout /></main><Footer /></>
}

function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const signup = mode === 'signup'
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('')
    const data = new FormData(event.currentTarget)
    try {
      if (signup) await register(String(data.get('name')), String(data.get('email')), String(data.get('password')))
      else await login(String(data.get('email')), String(data.get('password')))
      navigate('/', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Authentication failed') }
    finally { setBusy(false) }
  }
  return <main className="auth-page"><div className="auth-home"><Brand /></div><div className="auth-art"><img src="/images/campusai-hero.png" alt="Student practicing with an AI interview coach" /><div className="auth-art-copy"><span>YOUR NEXT CHAPTER</span><strong>starts with<br />one practice run.</strong></div></div><div className="auth-form-wrap"><Link to="/home" className="back-link">← Back to CampusAI</Link><p className="section-kicker">{signup ? 'MAKE THE NEXT MOVE' : 'WELCOME BACK, FUTURE PRO'}</p><h1>{signup ? 'Let’s get you ready.' : 'Ready when you are.'}</h1><p className="auth-description">{signup ? 'Create your free account and start practicing with purpose.' : 'Pick up where you left off and keep building your confidence.'}</p><form className="auth-form" onSubmit={submit}>{signup && <label>Your name<input name="name" required autoComplete="name" placeholder="Enter your name" /></label>}<label>Campus email<input name="email" required type="email" autoComplete="email" placeholder="Enter your email" /></label><label>Password<input name="password" required type="password" autoComplete={signup ? 'new-password' : 'current-password'} placeholder="Enter your password" minLength={8} /></label><Button type="submit" disabled={busy} bg={mint} textColor={navy} borderColor={navy} shadow={navy} className="auth-submit">{busy ? 'Connecting…' : signup ? 'Create my account' : 'Log in'} <ArrowRight size={17} /></Button>{error && <p className="form-message" role="alert">{error}</p>}</form><p className="auth-switch">{signup ? 'Already have an account?' : 'New to CampusAI?'} <Link to={signup ? '/login' : '/signup'}>{signup ? 'Log in' : 'Sign up'}</Link></p><p className="auth-footnote"><ClipboardList size={15} /> Your next interview is closer than you think.</p></div></main>
}

function App() {
  const [token, setToken] = useState(getToken)
  useEffect(() => onAuthChange(() => setToken(getToken())), [])
  return <Routes><Route path="/" element={token ? <DashboardPage /> : <AuthPage mode="login" />} /><Route path="/home" element={<LandingPage />} /><Route path="/login" element={<AuthPage mode="login" />} /><Route path="/signup" element={<AuthPage mode="signup" />} /><Route path="/create-interview" element={token ? <CreateInterviewPage /> : <AuthPage mode="login" />} /><Route path="/interview" element={token ? <MockInterviewPage /> : <AuthPage mode="login" />} /><Route path="/history" element={token ? <HistoryPage /> : <AuthPage mode="login" />} /><Route path="/report/:id" element={token ? <ReportPage /> : <AuthPage mode="login" />} /><Route path="/profile" element={token ? <ProfilePage /> : <AuthPage mode="login" />} /><Route path="*" element={<DashboardPage />} /></Routes>
}

export default App
