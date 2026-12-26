import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import RichText from '../../components/RichText'
import { apiRequest } from '../../services/api_client'
import './overview-page.css'

interface ProgressState { attempts: number; mastery: { concept: string; score: number; attempts: number }[]; reviews_due: number }
interface PlannerTask { id: number; title: string; due_at: string; duration_minutes: number; completed: boolean }
interface ScheduledReview { id: number; concept: string; due_at: string }
interface Account { display_name?: string; full_name?: string }
interface OverviewData {
  account: Account
  progress: ProgressState
  tasks: PlannerTask[]
  reviews: ScheduledReview[]
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null)
  const [error, setError] = useState('')
  const [now] = useState(() => Date.now())

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest<Account>('/auth/me'),
      apiRequest<ProgressState>('/progress'),
      apiRequest<PlannerTask[]>('/planner/tasks'),
      apiRequest<ScheduledReview[]>('/scheduler/reviews'),
    ]).then(([account, progress, tasks, reviews]) => {
      if (active) setData({ account, progress, tasks, reviews })
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load your overview')
    })
    return () => { active = false }
  }, [])

  const dueReviews = data?.reviews.filter((review) => new Date(review.due_at).getTime() <= now) ?? []
  const upcomingTasks = data?.tasks.filter((task) => !task.completed).slice(0, 4) ?? []
  const weakest = [...(data?.progress.mastery ?? [])].sort((a, b) => a.score - b.score)[0]
  const nextAction = dueReviews[0]
    ? { title: `Review ${dueReviews[0].concept}`, detail: 'A spaced review is due now.', href: '/progress', cta: 'Start review' }
    : upcomingTasks[0]
      ? { title: upcomingTasks[0].title, detail: `${upcomingTasks[0].duration_minutes} minutes planned.`, href: '/study-planner', cta: 'Open planner' }
      : weakest
        ? { title: `Practice ${weakest.concept}`, detail: `Current mastery is ${weakest.score}%.`, href: '/quiz', cta: 'Start practicing' }
        : { title: 'Start with a short practice question', detail: 'One focused attempt is enough to begin tracking mastery.', href: '/quiz', cta: 'Start practicing' }

  return (
    <main className="page overview-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Home</p>
          <h1>{data ? `Welcome back, ${data.account.display_name ?? data.account.full_name ?? 'there'}` : 'Home'}</h1>
          <p className="page-lead">One next step, then the rest of your workspace.</p>
        </div>
      </header>

      {error && <p className="error-banner" role="alert">{error}</p>}
      {!data && !error && (
        <div aria-live="polite" className="overview-skeleton" role="status">
          <span className="skeleton" />
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      )}

      {data && (
        <>
          <section className="overview-hero surface-card">
            <p className="page-kicker">What to study next</p>
            <h2><RichText inline text={nextAction.title} /></h2>
            <p><RichText inline text={nextAction.detail} /></p>
            <Link className="btn-primary" to={nextAction.href}>{nextAction.cta}</Link>
          </section>

          <div className="overview-grid">
            <section className="surface-card">
              <div className="overview-card-heading">
                <h2>Due reviews</h2>
                <Link to="/progress">See all</Link>
              </div>
              {dueReviews.length ? (
                <ul className="overview-list">
                  {dueReviews.slice(0, 5).map((review) => (
                    <li key={review.id}><span><RichText inline text={review.concept} /></span><time dateTime={review.due_at}>{formatDate(review.due_at)}</time></li>
                  ))}
                </ul>
              ) : <p className="muted">You’re up to date. New cards appear after graded practice.</p>}
            </section>

            <section className="surface-card">
              <div className="overview-card-heading">
                <h2>Upcoming sessions</h2>
                <Link to="/study-planner">Planner</Link>
              </div>
              {upcomingTasks.length ? (
                <ul className="overview-list">
                  {upcomingTasks.map((task) => (
                    <li key={task.id}><span><strong><RichText inline text={task.title} /></strong><small>{task.duration_minutes} minutes</small></span><time dateTime={task.due_at}>{formatDate(task.due_at)}</time></li>
                  ))}
                </ul>
              ) : <p className="muted">No upcoming sessions yet.</p>}
            </section>
          </div>

          <nav aria-label="Continue studying" className="overview-links">
            <Link to="/ai-tutor">Ask the tutor</Link>
            <Link to="/diagnosis">Check learning gaps</Link>
            <Link to="/resources">Open materials</Link>
          </nav>
        </>
      )}
    </main>
  )
}
