import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from '../../services/api_client'
import { getStoredTheme, persistTheme, type Theme } from '../../theme'
import { preferenceChipLabel } from './learningPreferences'
import '../planner/workspace-pages.css'

interface Account { display_name?: string; full_name?: string; email: string; preferences?: Record<string, unknown> }

export default function SettingsPageView() {
  const [account, setAccount] = useState<Account | null>(null)
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('8')
  const [modality, setModality] = useState('visual')
  const [reminders, setReminders] = useState(true)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme())
  useEffect(() => {
    let active = true
    apiRequest<Account>('/auth/me')
      .then((data) => {
        if (!active) return
        setAccount(data)
        setName(data.display_name ?? data.full_name ?? '')
        setGoal(String(data.preferences?.weekly_goal_hours ?? 8))
        setModality(String(data.preferences?.preferred_modality ?? 'visual'))
        setReminders(data.preferences?.reminders_enabled !== false)
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load account preferences') })
    return () => { active = false }
  }, [])

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      const updated = await apiRequest<Account>('/auth/preferences', { method: 'PATCH', body: JSON.stringify({ display_name: name.trim(), weekly_goal_hours: Number(goal), preferred_modality: modality, reminders_enabled: reminders }) })
      persistTheme(theme)
      setAccount(updated)
      setSaved(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save preferences')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page workspace-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Settings</p>
          <h1>Account and preferences</h1>
          <p className="page-lead">Update profile information, study preferences, and appearance.</p>
        </div>
      </header>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {!account && !error && <p>Loading account settings…</p>}
      {account && (
        <form className="surface-card settings-form" onSubmit={(event) => void save(event)}>
          <h2>Profile and learning preferences</h2>
          <p className="settings-adapt-note">
            <span className="chip" title="AI tutoring adapts to your saved learning style and weekly goal">
              {preferenceChipLabel(account.preferences)}
            </span>
            AI tutoring adapts to this saved learning style and weekly goal.
          </p>
          <label>Email address<input disabled value={account.email} /></label>
          <label>Display name<input onChange={(event) => setName(event.target.value)} required value={name} /></label>
          <label>Weekly study goal (hours)<input max="168" min="1" onChange={(event) => setGoal(event.target.value)} required type="number" value={goal} /></label>
          <label>Preferred learning method<select onChange={(event) => setModality(event.target.value)} value={modality}><option value="visual">Visual</option><option value="worked-example">Worked examples</option><option value="audio">Audio</option><option value="retrieval-practice">Retrieval practice</option></select></label>
          <label className="settings-reminders"><input checked={reminders} onChange={(event) => setReminders(event.target.checked)} type="checkbox" />Study reminders enabled</label>
          <label>Appearance
            <select onChange={(event) => { const next = event.target.value as Theme; setTheme(next); persistTheme(next) }} value={theme}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <button className="btn-primary" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save preferences'}</button>
          {saved && <p className="success-banner" role="status">Preferences saved to your account.</p>}
        </form>
      )}
    </main>
  )
}
