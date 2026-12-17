import { useEffect, useState } from 'react'
import { apiRequest } from '../../services/api_client'
import { useOutletContext } from 'react-router-dom'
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
  const [reviewAttemptIds, setReviewAttemptIds] = useState<Record<string, string>>({})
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

  return <main className="workspace-page"><header><span>LEARNER MODEL</span><h1>Progress &amp; Insights</h1><p>Mastery and review indicators calculated from your saved learning history.</p></header>
    {error && <p className="workspace-error" role="alert">{error}</p>}
    {!data && !error && <p>Loading your saved progress…</p>}
    {data && <><section className="workspace-metrics"><article><small>Learning events</small><strong>{data.attempts}</strong></article><article><small>Concepts assessed</small><strong>{data.mastery.length}</strong></article><article><small>Reviews due</small><strong>{data.reviews_due}</strong></article></section>
      <section className="workspace-panel"><h2>Concept mastery</h2>{data.mastery.length === 0 && <p className="workspace-empty">No graded activity yet. Complete a quiz or spaced review to build your progress record.</p>}{data.mastery.map((item) => <article className="mastery-row" key={item.concept}><div><strong>{item.concept}</strong><small>{item.attempts} graded events</small></div><b>{item.score}%</b><i><span style={{ width: `${item.score}%` }} /></i></article>)}</section>
      <section className="workspace-panel"><h2>Spaced reviews</h2>{reviews.length === 0 && <p className="workspace-empty">Quiz results create scheduled review cards automatically.</p>}{reviews.map((review) => <article className="mastery-row" key={review.id}><div><strong>{review.concept}</strong><small>{review.repetitions} prior review(s) · {review.interval_days}-day interval · due {new Date(review.due_at).toLocaleDateString()}</small></div><div aria-label={`Rate recall for ${review.concept}`} className="review-quality">{reviewRatings.map(({ score, label }) => <button aria-label={`${score}: ${label}`} key={score} onClick={() => void gradeReview(review.concept, score)} title={label} type="button"><span>{score}</span><small>{label}</small></button>)}</div></article>)}</section>
    </>}
  </main>
}
