const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
const TOKEN_KEY = 'campusai-token'
const USER_KEY = 'campusai-user'
const AUTH_CHANGE_EVENT = 'campusai-auth-changed'

export type User = { user_id: number; name: string; email: string }
export type Question = { question_id: number; question_number: number; question_text: string; category: string; difficulty: string }
export type InterviewTurn = { interview_id: number; status: string; answered_count: number; total_questions: number; progress: number; interviewer_message: string; current_question: Question | null; report_generation?: { status: string } }
export type HistoryInterview = { interview_id: number; job_role: string; status: string; display_status: string; interview_date: string; answered_count: number; total_questions: number; progress: number; has_report: boolean; overall_score: number | null }

export function getToken() { return localStorage.getItem(TOKEN_KEY) }
export function getUser(): User | null { try { const value = localStorage.getItem(USER_KEY); return value ? JSON.parse(value) as User : null } catch { return null } }
export function logout() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT))
}

export function onAuthChange(listener: () => void) {
  window.addEventListener(AUTH_CHANGE_EVENT, listener)
  return () => window.removeEventListener(AUTH_CHANGE_EVENT, listener)
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let response: Response
  try { response = await fetch(`${API_URL}${path}`, { ...init, headers }) }
  catch { throw new Error(`Cannot reach the CampusAI API at ${API_URL}. Start the backend and check VITE_API_URL.`) }
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { detail?: string | { message?: string } } | null
    const detail = typeof payload?.detail === 'string' ? payload.detail : payload?.detail?.message
    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/register' && getToken()) logout()
    throw new Error(detail || `Request failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

export async function login(email: string, password: string) {
  const result = await api<{ access_token: string; user: User }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
  localStorage.setItem(TOKEN_KEY, result.access_token)
  localStorage.setItem(USER_KEY, JSON.stringify(result.user))
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT))
  return result.user
}
export async function register(name: string, email: string, password: string) {
  await api<User>('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) })
  return login(email, password)
}
export function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)) }
