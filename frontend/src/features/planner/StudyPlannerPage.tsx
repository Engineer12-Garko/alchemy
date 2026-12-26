import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import RichText from '../../components/RichText'
import { apiRequest } from '../../services/api_client'
import './workspace-pages.css'

interface PlannerTask {
  id: number
  title: string
  description: string
  due_at: string
  duration_minutes: number
  completed: boolean
  kind?: string
}

interface PlannerRecommendation {
  source: string
  title: string
  reason: string
  duration_minutes: number
  href: string
}

export default function StudyPlannerPage() {
  const { courseId } = useOutletContext<{ courseId: number | null }>()
  const [tasks, setTasks] = useState<PlannerTask[]>([])
  const [title, setTitle] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [duration, setDuration] = useState(30)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<PlannerTask | null>(null)
  const [recommendations, setRecommendations] = useState<PlannerRecommendation[]>([])
  const [weeklyGoalHours, setWeeklyGoalHours] = useState<number | null>(null)
  const [suggestedDailyMinutes, setSuggestedDailyMinutes] = useState<number | null>(null)
  const [kind, setKind] = useState<'study' | 'exam' | 'deadline'>('study')
  const [showForm, setShowForm] = useState(false)
  const [tab, setTab] = useState<'schedule' | 'exams'>('schedule')
  const pendingDeleteRef = useRef<{ task: PlannerTask; timer: number } | null>(null)

  const refresh = async () => {
    try {
      setTasks(await apiRequest<PlannerTask[]>(`/planner/tasks${courseId ? `?course_id=${courseId}` : ''}`))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to refresh planner tasks')
    }
  }
  useEffect(() => {
    let active = true
    apiRequest<PlannerTask[]>(`/planner/tasks${courseId ? `?course_id=${courseId}` : ''}`)
      .then((data) => { if (active) setTasks(data) })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load planner tasks') })
      .finally(() => { if (active) setLoading(false) })
    apiRequest<{ recommendations: PlannerRecommendation[]; weekly_goal_hours?: number; suggested_daily_minutes?: number }>(`/planner/recommendations${courseId ? `?course_id=${courseId}` : ''}`)
      .then((data) => {
        if (!active) return
        setRecommendations(data.recommendations)
        setWeeklyGoalHours(data.weekly_goal_hours ?? null)
        setSuggestedDailyMinutes(data.suggested_daily_minutes ?? null)
      })
      .catch(() => undefined)
    return () => { active = false }
  }, [courseId])

  useEffect(() => () => {
    const pending = pendingDeleteRef.current
    if (!pending) return
    window.clearTimeout(pending.timer)
    void apiRequest(`/planner/tasks/${pending.task.id}`, { method: 'DELETE' }).catch(() => undefined)
    pendingDeleteRef.current = null
  }, [])

  const createTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      await apiRequest('/planner/tasks', { method: 'POST', body: JSON.stringify({ title, due_at: new Date(dueAt).toISOString(), duration_minutes: duration, course_id: courseId, kind }) })
      setTitle('')
      setDueAt('')
      setShowForm(false)
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create planner task')
    } finally {
      setSaving(false)
    }
  }

  const toggle = async (task: PlannerTask, completed: boolean) => {
    setError('')
    try {
      await apiRequest(`/planner/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify({ completed }) })
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update planner task')
    }
  }

  const persistDelete = async (task: PlannerTask) => {
    setError('')
    try {
      await apiRequest(`/planner/tasks/${task.id}`, { method: 'DELETE' })
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete planner task')
      setTasks((current) => current.some((item) => item.id === task.id) ? current : [...current, task].sort((a, b) => a.due_at.localeCompare(b.due_at)))
    }
  }

  const remove = (task: PlannerTask) => {
    const previous = pendingDeleteRef.current
    if (previous) {
      window.clearTimeout(previous.timer)
      pendingDeleteRef.current = null
      setPendingDelete(null)
      void persistDelete(previous.task)
    }
    setError('')
    setTasks((current) => current.filter((item) => item.id !== task.id))
    const timer = window.setTimeout(() => {
      if (pendingDeleteRef.current?.task.id !== task.id) return
      pendingDeleteRef.current = null
      setPendingDelete(null)
      void persistDelete(task)
    }, 5000)
    pendingDeleteRef.current = { task, timer }
    setPendingDelete(task)
  }

  const undoDelete = () => {
    const pending = pendingDeleteRef.current
    if (!pending) return
    window.clearTimeout(pending.timer)
    pendingDeleteRef.current = null
    setPendingDelete(null)
    setTasks((current) => [...current, pending.task].sort((a, b) => a.due_at.localeCompare(b.due_at)))
  }

  const next = recommendations[0]
  const visibleTasks = tasks.filter((task) => tab === 'exams' ? task.kind === 'exam' || task.kind === 'deadline' : true)

  return (
    <main className="page workspace-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Planner</p>
          <h1>Plan the next session</h1>
          <p className="page-lead">Start with the recommended next step, then manage your schedule.</p>
        </div>
        <button className="btn-primary" onClick={() => setShowForm((open) => !open)} type="button">{showForm ? 'Close form' : 'Add a task'}</button>
      </header>

      <section className="surface-card planner-hero">
        <p className="page-kicker">What to study next</p>
        {weeklyGoalHours !== null && suggestedDailyMinutes !== null && (
          <p className="muted">Paced for your {weeklyGoalHours}h weekly goal · about {suggestedDailyMinutes} min/day</p>
        )}
        {next ? (
          <>
            <h2><RichText inline text={next.title} /></h2>
            <RichText text={next.reason} />
            <small>{next.source} · {next.duration_minutes} minutes</small>
            <Link className="btn-primary" to={next.href}>Start this session</Link>
          </>
        ) : <p className="muted">Recommendations appear after placement, reviews, or upcoming exams.</p>}
      </section>

      {showForm && (
        <section className="surface-card">
          <h2>Add a task</h2>
          <form className="settings-form" onSubmit={(event) => void createTask(event)}>
            <label>Task title<input onChange={(event) => setTitle(event.target.value)} required value={title} /></label>
            <label>Due date and time<input onChange={(event) => setDueAt(event.target.value)} required type="datetime-local" value={dueAt} /></label>
            <label>Estimated minutes<input max={1440} min={5} onChange={(event) => setDuration(Number(event.target.value))} required type="number" value={duration} /></label>
            <label>Type<select onChange={(event) => setKind(event.target.value as 'study' | 'exam' | 'deadline')} value={kind}><option value="study">Study session</option><option value="exam">Exam</option><option value="deadline">Deadline</option></select></label>
            <button className="btn-primary" disabled={saving} type="submit">{saving ? 'Adding task…' : 'Add study task'}</button>
          </form>
        </section>
      )}

      <div className="tabs" role="tablist" aria-label="Planner views">
        <button aria-selected={tab === 'schedule'} onClick={() => setTab('schedule')} role="tab" type="button">Schedule</button>
        <button aria-selected={tab === 'exams'} onClick={() => setTab('exams')} role="tab" type="button">Exams and deadlines</button>
      </div>

      <section className="surface-card">
        <h2>{tab === 'exams' ? 'Exams and deadlines' : 'Your planned sessions'}</h2>
        {loading && <p>Loading saved tasks…</p>}
        {!loading && visibleTasks.length === 0 && <p className="muted">No tasks yet. Add a study session to build your plan.</p>}
        {visibleTasks.map((task) => (
          <article className={`task-row${task.completed ? ' is-complete' : ''}`} key={task.id}>
            <label>
              <input checked={task.completed} onChange={(event) => void toggle(task, event.target.checked)} type="checkbox" />
              <span>
                <strong><RichText inline text={task.title} /></strong>
                <small>{new Date(task.due_at).toLocaleString()} · {task.duration_minutes} minutes{task.kind ? ` · ${task.kind}` : ''}</small>
                {task.description && <small><RichText inline text={task.description} /></small>}
              </span>
            </label>
            <button className="btn-danger" onClick={() => remove(task)} type="button">Delete</button>
          </article>
        ))}
      </section>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {pendingDelete && <div aria-live="polite" className="planner-undo-toast" role="status"><span>Task removed. You can undo for 5 seconds.</span><button onClick={undoDelete} type="button">Undo</button></div>}
    </main>
  )
}
