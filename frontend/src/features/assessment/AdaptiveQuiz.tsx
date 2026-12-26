import { useEffect, useState, type FormEvent } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import RichText from '../../components/RichText'
import { ApiError, apiRequest } from '../../services/api_client'
import './AdaptiveQuiz.css'

interface PracticeQuestion {
  id: string
  concept: string
  prompt: string
  hint?: string
  options?: string[]
}

interface QuizResult {
  score: number
  correct: boolean
  value_correct: boolean
  reasoning_complete: boolean | null
  feedback: string
  grading_method?: 'deterministic' | 'ai'
  assistance_condition?: 'unaided' | 'hint-assisted' | 'ai-assisted'
}

function errorCopy(error: Error) {
  if (error instanceof ApiError && error.status === 0) {
    return {
      title: 'The Alchemy API is unreachable',
      message: 'Check your connection and try again. Your answer will stay on this page.',
    }
  }

  if (/provider rejected the configured credentials|HTTP 401|HTTP 403/i.test(error.message)) {
    return {
      title: 'AI provider credentials need attention',
      message: 'The configured AI provider rejected its key. A workspace administrator needs to update the provider credentials in Vercel. You can still answer the practice question below.',
    }
  }

  if (/configured .* provider|AI provider/i.test(error.message)) {
    return {
      title: 'The AI service could not complete this request',
      message: 'AI-generated questions are temporarily unavailable. You can continue with the practice question below.',
    }
  }

  return { title: 'We could not complete that request', message: error.message }
}

function asError(reason: unknown, fallback: string): Error {
  return reason instanceof Error ? reason : new Error(fallback)
}

export default function AdaptiveQuiz() {
  const { courseId } = useOutletContext<{ courseId: number | null }>()
  const [question, setQuestion] = useState<PracticeQuestion | null>(null)
  const [answer, setAnswer] = useState('')
  const [work, setWork] = useState('')
  const [result, setResult] = useState<QuizResult | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [errorAction, setErrorAction] = useState<'load' | 'generate' | 'grade' | null>(null)
  const [loading, setLoading] = useState(Boolean(courseId))
  const [submitting, setSubmitting] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [requestedConcept, setRequestedConcept] = useState('')
  const [sampleRetry, setSampleRetry] = useState(0)
  const [assistanceCondition, setAssistanceCondition] = useState<'unaided' | 'hint-assisted' | 'ai-assisted'>('unaided')
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID())
  const [showGenerator, setShowGenerator] = useState(false)
  const [showHint, setShowHint] = useState(false)

  useEffect(() => {
    if (!courseId) return
    let active = true
    apiRequest<PracticeQuestion>(`/quizzes/sample?course_id=${courseId}`)
      .then((data) => {
        if (!active) return
        setQuestion(data)
        setAttemptId(crypto.randomUUID())
        setError(null)
        setErrorAction(null)
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(asError(reason, 'Unable to load a practice question'))
        setErrorAction('load')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [sampleRetry, courseId])

  const generateQuestion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const concept = requestedConcept.trim()
    if (!concept || !courseId) return
    setGenerating(true)
    setError(null)
    setErrorAction(null)
    setResult(null)
    try {
      const generated = await apiRequest<PracticeQuestion>(
        `/ai/generate-question?concept=${encodeURIComponent(concept)}&course_id=${courseId}`,
        { method: 'POST' },
      )
      setQuestion(generated)
      setAnswer('')
      setWork('')
      setShowHint(false)
      setAttemptId(crypto.randomUUID())
    } catch (reason) {
      setError(asError(reason, 'Unable to generate a question'))
      setErrorAction('generate')
    } finally {
      setGenerating(false)
    }
  }

  const submitAnswer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!question || !courseId) return
    setSubmitting(true)
    setError(null)
    setErrorAction(null)
    try {
      const grade = await apiRequest<QuizResult>('/quizzes/grade', {
        method: 'POST',
        body: JSON.stringify({
          attempt_id: attemptId,
          question_id: question.id,
          answer: answer.trim(),
          work: work.trim(),
          assistance_condition: assistanceCondition,
          course_id: courseId,
        }),
      })
      setResult(grade)
    } catch (reason) {
      setError(asError(reason, 'Unable to grade your answer'))
      setErrorAction('grade')
    } finally {
      setSubmitting(false)
    }
  }

  const loadNext = () => {
    setAnswer('')
    setWork('')
    setResult(null)
    setShowHint(false)
    setLoading(true)
    setSampleRetry((count) => count + 1)
  }

  const visibleError = error ? errorCopy(error) : null

  if (!courseId) {
    return (
      <div className="page adaptive-quiz">
        <header className="page-header">
          <div>
            <p className="page-kicker">Practice</p>
            <h1>Practice</h1>
            <p className="page-lead">Select a course in the sidebar before starting a question.</p>
          </div>
        </header>
        <section className="empty-state">
          <strong>Select a course to practice</strong>
          <span>Create or choose a course so grading can be saved to the right learning history.</span>
        </section>
      </div>
    )
  }

  return (
    <div className="page adaptive-quiz">
      <div className="quiz-progress" role="progressbar" aria-label="Practice progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={result ? 100 : 42}><span style={{ width: result ? '100%' : '42%' }} /></div>
      <header className="page-header">
        <div>
          <p className="page-kicker">Practice</p>
          <h1>One question at a time</h1>
          <p className="page-lead">Answer first. Hints and extra options stay out of the way until you need them.</p>
        </div>
        <Link className="btn-secondary quiz-gaps-link" to="/diagnosis">Review gaps</Link>
      </header>

      <p>
        <button className="btn-ghost" onClick={() => setShowGenerator((open) => !open)} type="button">
          {showGenerator ? 'Hide AI question' : 'Generate a question on another topic'}
        </button>
      </p>

      {showGenerator && (
        <form className="quiz-generate-form surface-card" onSubmit={(event) => void generateQuestion(event)}>
          <label htmlFor="quiz-concept">Create an AI practice question</label>
          <input
            autoComplete="off"
            id="quiz-concept"
            maxLength={200}
            onChange={(event) => setRequestedConcept(event.target.value)}
            placeholder="Enter a topic, e.g. multivariable chain rule"
            value={requestedConcept}
          />
          <button className="btn-primary" disabled={generating || !requestedConcept.trim()} type="submit">
            {generating ? 'Creating question…' : 'Generate question'}
          </button>
        </form>
      )}

      {visibleError && <div className="error-banner" role="alert">
        <div>
          <strong>{visibleError.title}</strong>
          <p>{visibleError.message}</p>
        </div>
        {errorAction === 'load' && !question && <button className="btn-secondary" onClick={() => { setLoading(true); setSampleRetry((count) => count + 1) }} type="button">Try again</button>}
      </div>}

      {loading && <div aria-live="polite" className="loading-state" role="status"><strong>Loading a practice question…</strong><span className="skeleton" /></div>}

      {!loading && !question && !error && <section className="empty-state">
        <strong>No practice question is available yet</strong>
        <span>Try again in a moment, or create a question from a topic above.</span>
        <button className="btn-primary" onClick={() => { setLoading(true); setSampleRetry((count) => count + 1) }} type="button">Load a question</button>
      </section>}

      {question && <section aria-labelledby="quiz-question-title" className="quiz-question-card surface-card">
        <div className="quiz-question-meta">
          <span className="chip"><RichText inline text={question.concept} /></span>
        </div>
        <div className="quiz-prompt" id="quiz-question-title"><RichText text={question.prompt} /></div>

        <form className="quiz-live-form" onSubmit={(event) => void submitAnswer(event)}>
          {question.options && question.options.length > 0 ? (
            <fieldset className="quiz-options">
              <legend>Choose an answer</legend>
              {question.options.map((option) => (
                <label className="quiz-option" key={option}>
                  <input
                    checked={answer === option}
                    name="quiz-live-option"
                    onChange={() => {
                      setAnswer(option)
                      setAttemptId(crypto.randomUUID())
                    }}
                    type="radio"
                    value={option}
                  />
                  <RichText inline text={option} />
                </label>
              ))}
            </fieldset>
          ) : (
            <>
              <label htmlFor="quiz-live-answer">Final answer</label>
              <div className="quiz-live-answer">
                <input
                  autoComplete="off"
                  id="quiz-live-answer"
                  onChange={(event) => {
                    setAnswer(event.target.value)
                    setAttemptId(crypto.randomUUID())
                  }}
                  placeholder="Type your answer"
                  required
                  value={answer}
                />
                <button className="btn-primary" disabled={submitting} type="submit">
                  {submitting ? 'Checking…' : 'Check answer'}
                </button>
              </div>
            </>
          )}
          {question.options && question.options.length > 0 && (
            <button className="btn-primary" disabled={submitting || !answer.trim()} type="submit">
              {submitting ? 'Checking…' : 'Check answer'}
            </button>
          )}

          <div className="quiz-disclose">
            <button className="btn-ghost" onClick={() => { setShowHint((open) => !open); if (!showHint) setAssistanceCondition('hint-assisted') }} type="button">
              {showHint ? 'Hide hint' : 'Need a hint?'}
            </button>
            {showHint && (
              <div className="quiz-hint">
                <RichText text={question.hint?.trim() || 'Restate the question in your own words, then write the first relationship you know before substituting numbers.'} />
              </div>
            )}
          </div>

          <details className="quiz-optional-details">
            <summary>Optional working and attempt condition</summary>
            <label htmlFor="quiz-assistance">Attempt condition</label>
            <select
              id="quiz-assistance"
              onChange={(event) => {
                setAssistanceCondition(event.target.value as 'unaided' | 'hint-assisted' | 'ai-assisted')
                setAttemptId(crypto.randomUUID())
              }}
              value={assistanceCondition}
            >
              <option value="unaided">Unaided</option>
              <option value="hint-assisted">Hint-assisted</option>
              <option value="ai-assisted">AI-assisted</option>
            </select>
            <label htmlFor="quiz-live-work">Your working</label>
            <textarea
              id="quiz-live-work"
              onChange={(event) => {
                setWork(event.target.value)
                setAttemptId(crypto.randomUUID())
              }}
              placeholder="Show the steps you used to reach your answer."
              value={work}
            />
          </details>
        </form>

        {result && <section aria-live="polite" className={`quiz-live-result ${result.correct ? 'is-correct' : 'is-incomplete'}`}>
          <div className="quiz-result-heading">
            <strong>{result.correct ? 'Correct' : 'Review your answer'}</strong>
            <b>{result.score}%</b>
          </div>
          <RichText text={result.feedback} />
          <small>
            Final answer: {result.value_correct ? 'correct' : 'incorrect'}
            {result.reasoning_complete !== null ? ` · Working: ${result.reasoning_complete ? 'complete' : 'needs another step'}` : ''}
            {` · ${result.grading_method === 'ai' ? 'AI graded' : 'Deterministic grading'}`}
            {` · ${result.assistance_condition === 'unaided' ? 'Unaided attempt' : `${result.assistance_condition ?? 'assisted'} attempt`}`}
          </small>
          <button className="btn-primary" onClick={loadNext} type="button">Next question</button>
        </section>}
      </section>}
    </div>
  )
}
