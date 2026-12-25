import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiRequest, saveAccessToken } from '../../services/api_client'
import { getStoredTheme, persistTheme, type Theme } from '../../theme'
import Icon from '../../components/Icon'
import './auth-page.css'

interface AuthResponse {
  access_token: string
  user: { display_name: string; email: string }
}

export default function AuthPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme())

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await apiRequest<AuthResponse>(
        mode === 'login' ? '/auth/login' : '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(
            mode === 'login'
              ? { email, password }
              : { email, password, display_name: displayName },
          ),
        },
      )
      saveAccessToken(response.access_token)
      navigate('/', { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not authenticate')
    } finally {
      setBusy(false)
    }
  }

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    persistTheme(next)
    setTheme(next)
  }

  return (
    <main className="auth-page">
      <section className="auth-hero">
        <div className="auth-hero__brand">
          <span>A</span>
          <div>
            <strong>Alchemy</strong>
            <small>Academic Studio</small>
          </div>
        </div>
        <h1>Study with a tutor that stays with the course.</h1>
        <p>Organize materials, practice with feedback, and ask questions in one calm workspace.</p>
        <ul>
          <li>Course-grounded AI tutoring</li>
          <li>Placement, practice, and spaced review</li>
          <li>Planner that surfaces what to study next</li>
        </ul>
      </section>

      <section className="auth-card">
        <button aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} className="auth-theme" onClick={toggleTheme} type="button">
          <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} />
        </button>
        <p className="auth-eyebrow">Welcome</p>
        <h2>{mode === 'login' ? 'Sign in to continue' : 'Create your account'}</h2>
        <p className="auth-intro">{mode === 'login' ? 'Use your Alchemy account to open courses, learning history, and study plans.' : 'Create an account to save courses, materials, and progress.'}</p>
        <form onSubmit={submit}>
          {mode === 'register' && <label>Your name<input autoComplete="name" onChange={(event) => setDisplayName(event.target.value)} required value={displayName} /></label>}
          <label>Email address<input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>
          <label>Password<input autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="btn-primary" disabled={busy} type="submit">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="auth-switch">
          {mode === 'login' ? 'New to Alchemy?' : 'Already have an account?'}
          <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }} type="button">
            {mode === 'login' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
        <p className="auth-server-note">Passwords must be at least 8 characters.</p>
      </section>
    </main>
  )
}
