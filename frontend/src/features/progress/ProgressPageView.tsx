import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import RichText from '../../components/RichText'
import { apiRequest } from '../../services/api_client'
import '../planner/workspace-pages.css'

interface ConceptMastery { concept: string; score: number; attempts: number }
interface ProgressState { attempts: number; mastery: ConceptMastery[]; reviews_due: number }
interface ScheduledReview { id: number; concept: string; due_at: string; interval_days: number; repetitions: number; last_score: number | null }

const reviewRatings = [
  { score: 0, label: 'Forgot completely' },
  { score: 1, label: 'Wrong; answer felt unfamiliar' },
  { score: 2, label: 'Wrong; answer felt familiar' },
  { score: 3, label: 'Correct with difficulty' },
  { score: 4, label: 'Correct after hesitation' },
  { score: 5, label: 'Perfect recall' },
]

export default function ProgressPageView() {
  const { courseId } = useOutletContext<{ courseId: number | null }>()
  const [data, setData] = useState<ProgressState | null>(null)
  const [reviews, setReviews] = useState<ScheduledReview[]>([])
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'reviews' | 'mastery'>('reviews')
  const [reviewAttemptIds, setReviewAttemptIds] = useState<Record<string, string>>({})
  const [now] = useState(() => Date.now())
  useEffect(() => {
    let active = true
    const courseQuery = courseId ? `?course_id=${courseId}` : ''
    Promise.all([apiRequest<ProgressState>(`/progress${courseQuery}`), apiRequest<ScheduledReview[]>(`/scheduler/reviews${courseQuery}`)])
      .then(([result, scheduled]) => { if (active) { setData(result); setReviews(scheduled) } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load progress') })
    return () => { active = false }
  }, [courseId])

  const gradeReview = async (concept: string, quality: number) => {
    setError('')
    const attemptKey = `${concept}:${quality}`
    const attemptId = reviewAttemptIds[attemptKey] ?? crypto.randomUUID()
    if (!reviewAttemptIds[attemptKey]) {
      setReviewAttemptIds((current) => ({ ...current, [attemptKey]: attemptId }))
    }
    try {
      await apiRequest('/scheduler/reviews', { method: 'POST', body: JSON.stringify({
        attempt_id: attemptId,
        concept,
        quality,
        course_id: courseId,
        assistance_condition: 'unaided',
      }) })
      const courseQuery = courseId ? `?course_id=${courseId}` : ''
      const [updatedProgress, scheduled] = await Promise.all([apiRequest<ProgressState>(`/progress${courseQuery}`), apiRequest<ScheduledReview[]>(`/scheduler/reviews${courseQuery}`)])
      setData(updatedProgress)
      setReviews(scheduled)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to schedule the next review')
    }
  }

  const due = reviews.filter((review) => new Date(review.due_at).getTime() <= now)

  return (
    <main className="page workspace-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Progress</p>
          <h1>See what is sticking</h1>
          <p className="page-lead">Review due concepts first. Mastery details stay one tab away.</p>
        </div>
      </header>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {!data && !error && <p>Loading your saved progress…</p>}
      {data && (
        <>
          <section className="surface-card planner-hero">
            <p className="page-kicker">Retention</p>
            <h2>{due.length ? `${due.length} review${due.length === 1 ? '' : 's'} due now` : 'You are caught up'}</h2>
            <p>{data.attempts} graded attempts recorded. {data.reviews_due} spaced review{data.reviews_due === 1 ? '' : 's'} currently due.</p>
          </section>
          <div className="tabs" role="tablist" aria-label="Progress views">
            <button aria-selected={tab === 'reviews'} onClick={() => setTab('reviews')} role="tab" type="button">Reviews</button>
            <button aria-selected={tab === 'mastery'} onClick={() => setTab('mastery')} role="tab" type="button">Mastery</button>
          </div>
          {tab === 'reviews' && (
            <section className="surface-card">
              <h2>Spaced reviews</h2>
              {reviews.length === 0 && <p className="muted">Quiz results create scheduled review cards automatically.</p>}
              {reviews.map((review) => (
                <article className="mastery-row" key={review.id}>
                  <div>
                    <strong><RichText inline text={review.concept} /></strong>
                    <small>{review.repetitions} prior review(s) · {review.interval_days}-day interval · due {new Date(review.due_at).toLocaleDateString()}</small>
                  </div>
                  <div aria-label={`Rate recall for ${review.concept}`} className="review-quality">
                    {reviewRatings.map(({ score, label }) => (
                      <button aria-label={`${score}: ${label}`} key={score} onClick={() => void gradeReview(review.concept, score)} title={label} type="button">
                        <span>{score}</span>
                        <small>{label}</small>
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </section>
          )}
          {tab === 'mastery' && (
            <section className="surface-card">
              <h2>Concept mastery</h2>
              {data.mastery.length === 0 && <p className="muted">No graded activity yet. Complete a quiz or spaced review to build your progress record.</p>}
              {data.mastery.map((item) => (
                <article className="mastery-row" key={item.concept}>
                  <div><strong><RichText inline text={item.concept} /></strong><small>{item.attempts} graded events</small></div>
                  <b>{item.score}%</b>
                  <i><span style={{ width: `${item.score}%` }} /></i>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </main>
  )
}
