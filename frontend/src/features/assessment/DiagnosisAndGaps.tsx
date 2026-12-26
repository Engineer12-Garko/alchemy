import { useEffect, useState, type FormEvent } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import ConceptExplainer, { type ExplainerData } from '../../components/ConceptExplainer'
import RichText from '../../components/RichText'
import '../../components/concept-explainer.css'
import { apiRequest } from '../../services/api_client'
import './DiagnosisAndGaps.css'

interface DiagnosisData {
  attempts: number
  mastery: number | null
  concepts: { concept: string; mastery: number | null; attempts: number; errors: number; status: string }[]
}

interface ModuleStep { id: string; title: string; locked: boolean }
interface ActiveModule { method: string; rationale: string; sessionId: string; steps: ModuleStep[] }
interface PlacementQuestion { question_id: string; concept: string; prompt: string; options?: string[]; hint?: string }
interface PlacementResult {
  average_score: number
  mastery: Record<string, number>
  gaps: string[]
  strengths: string[]
  grading_method: string
}
interface ResourceRecommendation {
  id: string
  title: string
  kind: string
  concept: string
  reason: string
  href: string
}

type DiagnosisTab = 'placement' | 'gaps' | 'study'

export default function DiagnosisAndGaps() {
  const { courseId } = useOutletContext<{ courseId: number | null }>()
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState<DiagnosisTab>('placement')
  const [diagnosis, setDiagnosis] = useState<DiagnosisData | null>(null)
  const [diagnosisError, setDiagnosisError] = useState('')
  const [moduleError, setModuleError] = useState('')
  const [moduleBusy, setModuleBusy] = useState(false)
  const [concept, setConcept] = useState('')
  const [confidence, setConfidence] = useState(0.5)
  const [recentError, setRecentError] = useState('')
  const [module, setModule] = useState<ActiveModule | null>(null)
  const [completedSteps, setCompletedSteps] = useState<string[]>([])
  const [stepAttempt, setStepAttempt] = useState('')
  const [hasAttempt, setHasAttempt] = useState(false)
  const [moduleSolution, setModuleSolution] = useState('')
  const [placementQuestions, setPlacementQuestions] = useState<PlacementQuestion[]>([])
  const [placementAnswers, setPlacementAnswers] = useState<Record<string, string>>({})
  const [placementResult, setPlacementResult] = useState<PlacementResult | null>(null)
  const [placementBusy, setPlacementBusy] = useState(false)
  const [placementSessionId, setPlacementSessionId] = useState('')
  const [placementIndex, setPlacementIndex] = useState(0)
  const [recommendations, setRecommendations] = useState<ResourceRecommendation[]>([])
  const [explainer, setExplainer] = useState<ExplainerData | null>(null)

  const refreshDiagnosis = async () => {
    setDiagnosis(await apiRequest<DiagnosisData>(`/diagnosis${courseId ? `?course_id=${courseId}` : ''}`))
  }

  useEffect(() => {
    let active = true
    apiRequest<DiagnosisData>(`/diagnosis${courseId ? `?course_id=${courseId}` : ''}`)
      .then((data) => { if (active) setDiagnosis(data) })
      .catch((reason: unknown) => { if (active) setDiagnosisError(reason instanceof Error ? reason.message : 'Unable to load diagnosis data') })
    apiRequest<{ recommendations: ResourceRecommendation[] }>(`/resources/recommendations${courseId ? `?course_id=${courseId}` : ''}`)
      .then((data) => { if (active) setRecommendations(data.recommendations) })
      .catch(() => undefined)
    const requested = searchParams.get('explainer') || 'multivariable-chain-rule'
    apiRequest<ExplainerData>(`/explainers/${requested}`)
      .then((data) => { if (active) setExplainer(data) })
      .catch(() => { if (active) setExplainer(null) })
    return () => { active = false }
  }, [courseId, searchParams])

  useEffect(() => {
    if (!courseId) return
    let active = true
    apiRequest<{ session_id: string; questions: PlacementQuestion[] }>(
      `/diagnosis/placement/sessions?course_id=${courseId}`,
      { method: 'POST' },
    )
      .then((data) => {
        if (!active) return
        setPlacementSessionId(data.session_id)
        setPlacementQuestions(data.questions)
        setPlacementAnswers({})
        setPlacementResult(null)
        setPlacementIndex(0)
      })
      .catch((reason: unknown) => { if (active) setModuleError(reason instanceof Error ? reason.message : 'Unable to load placement questions') })
    return () => { active = false }
  }, [courseId])

  const submitPlacement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPlacementBusy(true)
    setModuleError('')
    try {
      const result = await apiRequest<PlacementResult>('/diagnosis/placement', {
        method: 'POST',
        body: JSON.stringify({
          course_id: courseId,
          session_id: placementSessionId,
          answers: placementQuestions.map((question) => ({
            question_id: question.question_id,
            answer: (placementAnswers[question.question_id] ?? '').trim(),
          })),
        }),
      })
      setPlacementResult(result)
      await refreshDiagnosis()
    } catch (reason) {
      setModuleError(reason instanceof Error ? reason.message : 'Unable to submit placement diagnosis')
    } finally {
      setPlacementBusy(false)
    }
  }

  const startNewPlacement = async () => {
    if (!courseId) return
    setPlacementBusy(true)
    setModuleError('')
    try {
      const data = await apiRequest<{ session_id: string; questions: PlacementQuestion[] }>(
        `/diagnosis/placement/sessions?course_id=${courseId}`,
        { method: 'POST' },
      )
      setPlacementSessionId(data.session_id)
      setPlacementQuestions(data.questions)
      setPlacementAnswers({})
      setPlacementResult(null)
      setPlacementIndex(0)
    } catch (reason) {
      setModuleError(reason instanceof Error ? reason.message : 'Unable to start a new placement session')
    } finally {
      setPlacementBusy(false)
    }
  }

  const startMethodModule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!concept.trim()) return
    setModuleBusy(true)
    setModuleError('')
    setModuleSolution('')
    setHasAttempt(false)
    try {
      const selected = await apiRequest<{ method: string; rationale: string }>('/method-router/select', {
        method: 'POST',
        body: JSON.stringify({ concept: concept.trim(), confidence, recent_error: recentError.trim() || null }),
      })
      const session = await apiRequest<{ session_id: string; steps: ModuleStep[] }>(`/method-modules/${selected.method}/sessions`, { method: 'POST' })
      setModule({ method: selected.method, rationale: selected.rationale, sessionId: session.session_id, steps: session.steps })
      setCompletedSteps([])
      setStepAttempt('')
    } catch (reason) {
      setModuleError(reason instanceof Error ? reason.message : 'Unable to start the recommended study method')
    } finally {
      setModuleBusy(false)
    }
  }

  const submitMethodStep = async (step: ModuleStep) => {
    if (!module || !stepAttempt.trim()) return
    setModuleBusy(true)
    setModuleError('')
    try {
      const result = await apiRequest<{ completed_steps: string[]; solution_unlocked: boolean }>(`/method-modules/sessions/${module.sessionId}/steps/${step.id}`, {
        method: 'POST',
        body: JSON.stringify({ response: stepAttempt.trim() }),
      })
      setCompletedSteps(result.completed_steps)
      setHasAttempt(result.solution_unlocked)
      setStepAttempt('')
      try {
        await refreshDiagnosis()
      } catch (reason) {
        setDiagnosisError(reason instanceof Error ? `Attempt saved, but diagnosis refresh failed: ${reason.message}` : 'Attempt saved, but diagnosis refresh failed')
      }
    } catch (reason) {
      setModuleError(reason instanceof Error ? reason.message : 'Unable to save this study step')
    } finally {
      setModuleBusy(false)
    }
  }

  const revealSolution = async () => {
    if (!module) return
    setModuleBusy(true)
    setModuleError('')
    try {
      const result = await apiRequest<{ solution: string }>(`/method-modules/sessions/${module.sessionId}/solution`)
      setModuleSolution(result.solution)
    } catch (reason) {
      setModuleError(reason instanceof Error ? reason.message : 'Unable to load the worked solution')
    } finally {
      setModuleBusy(false)
    }
  }

  const currentStep = module?.steps.find((step) => !completedSteps.includes(step.id))
  const currentPlacement = placementQuestions[placementIndex]
  const currentAnswer = currentPlacement ? (placementAnswers[currentPlacement.question_id] ?? '') : ''

  if (!courseId) {
    return (
      <div className="page diagnosis-gaps">
        <header className="page-header"><div><p className="page-kicker">Diagnosis</p><h1>Diagnosis</h1><p className="page-lead">Select a course in the sidebar to start placement.</p></div></header>
      </div>
    )
  }

  return (
    <div className="page diagnosis-gaps">
      <header className="page-header">
        <div>
          <p className="page-kicker">Diagnosis</p>
          <h1>Find the next gap</h1>
          <p className="page-lead">A short placement check, then a clear picture of strengths and gaps.</p>
        </div>
      </header>
      <div className="tabs" role="tablist" aria-label="Diagnosis views">
        <button aria-selected={tab === 'placement'} onClick={() => setTab('placement')} role="tab" type="button">Placement</button>
        <button aria-selected={tab === 'gaps'} onClick={() => setTab('gaps')} role="tab" type="button">Gaps</button>
        <button aria-selected={tab === 'study'} onClick={() => setTab('study')} role="tab" type="button">Study method</button>
      </div>

      {tab === 'placement' && (
        <section aria-label="Placement diagnosis" className="surface-card placement-flow">
          <div className="quiz-progress" aria-hidden="true"><span style={{ width: `${placementQuestions.length ? ((placementIndex + (placementResult ? 1 : 0)) / placementQuestions.length) * 100 : 8}%` }} /></div>
          <h2>Unaided placement check</h2>
          <p>Answer without hints. Results stay on this course.</p>
          {placementQuestions.length === 0 ? <p>Loading placement questions…</p> : !placementResult && currentPlacement ? (
            <form className="placement-step" onSubmit={(event) => {
              event.preventDefault()
              if (placementIndex < placementQuestions.length - 1) setPlacementIndex((index) => index + 1)
              else void submitPlacement(event)
            }}>
              <p className="chip"><RichText inline text={currentPlacement.concept} /> · Question {placementIndex + 1} of {placementQuestions.length}</p>
              <div className="placement-prompt"><RichText text={currentPlacement.prompt} /></div>
              {currentPlacement.options && currentPlacement.options.length > 0 ? (
                <fieldset className="placement-options">
                  <legend>Choose an answer</legend>
                  {currentPlacement.options.map((option) => (
                    <label className="placement-option" key={option}>
                      <input
                        checked={currentAnswer === option}
                        name={`placement-${currentPlacement.question_id}`}
                        onChange={() => setPlacementAnswers((current) => ({ ...current, [currentPlacement.question_id]: option }))}
                        type="radio"
                        value={option}
                      />
                      <RichText inline text={option} />
                    </label>
                  ))}
                </fieldset>
              ) : (
                <label>
                  Your answer
                  <input
                    onChange={(event) => setPlacementAnswers((current) => ({ ...current, [currentPlacement.question_id]: event.target.value }))}
                    required
                    value={currentAnswer}
                  />
                </label>
              )}
              {currentPlacement.hint && <div className="placement-hint"><RichText text={currentPlacement.hint} /></div>}
              <div className="placement-actions">
                <button className="btn-secondary" disabled={placementIndex === 0} onClick={() => setPlacementIndex((index) => Math.max(0, index - 1))} type="button">Back</button>
                <button className="btn-primary" disabled={placementBusy || !placementSessionId || !currentAnswer.trim()} type="submit">
                  {placementIndex < placementQuestions.length - 1 ? 'Continue' : placementBusy ? 'Checking…' : 'Submit placement check'}
                </button>
              </div>
            </form>
          ) : null}
          {placementResult && (
            <div className="placement-result">
              <h3>Placement result: {placementResult.average_score}%</h3>
              <p>Strengths: {placementResult.strengths.length ? placementResult.strengths.map((item, index) => <span key={item}>{index > 0 ? ', ' : ''}<RichText inline text={item} /></span>) : 'None identified yet'}.</p>
              <p>Gaps to review: {placementResult.gaps.length ? placementResult.gaps.map((item, index) => <span key={item}>{index > 0 ? ', ' : ''}<RichText inline text={item} /></span>) : 'None identified at this level'}.</p>
              <button className="btn-primary" disabled={placementBusy} onClick={() => void startNewPlacement()} type="button">Start new placement attempt</button>
            </div>
          )}
        </section>
      )}

      {tab === 'gaps' && (
        <section aria-label="Saved learner diagnosis" className="surface-card">
          <div className="diagnosis-summary-heading"><div><strong>Diagnostic summary</strong><p>Calculated from your saved attempts.</p></div><Link to="/quiz">Practice</Link></div>
          {diagnosisError && <p className="error-banner" role="alert">{diagnosisError}</p>}
          {!diagnosis && !diagnosisError && <p>Loading diagnostic results…</p>}
          {diagnosis && <>
            {diagnosis.concepts.length === 0 ? <p className="empty-state">No concept-level evidence yet. Complete placement or a quiz first.</p> : diagnosis.concepts.map((item) => <article className="diagnosis-concept" key={item.concept}><div><strong><RichText inline text={item.concept} /></strong><small>{item.attempts} event(s) · {item.errors} incorrect</small></div><b>{item.mastery === null ? 'Not scored' : `${item.mastery}%`}</b><span>{item.status.replaceAll('_', ' ')}</span></article>)}
          </>}
          {recommendations.length > 0 && (
            <div className="diagnosis-resources">
              <h3>Recommended resources</h3>
              {recommendations.map((item) => (
                <article className="resource-card" key={item.id}>
                  <strong><RichText inline text={item.title} /></strong>
                  <small>{item.kind} · <RichText inline text={item.concept} /></small>
                  <RichText text={item.reason} />
                  <Link to={item.href}>Open</Link>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'study' && (
        <>
          {explainer && <ConceptExplainer explainer={explainer} />}
          <section aria-label="Adaptive study method" className="surface-card">
            <h2>Choose a study method</h2>
            <form className="diagnosis-method-form" onSubmit={(event) => void startMethodModule(event)}>
              <label>Concept or topic<input onChange={(event) => setConcept(event.target.value)} placeholder="e.g. multivariable chain rule" required value={concept} /></label>
              <label>Confidence <span>{Math.round(confidence * 100)}%</span><input max="1" min="0" onChange={(event) => setConfidence(Number(event.target.value))} step="0.05" type="range" value={confidence} /></label>
              <label>Recent difficulty (optional)<input onChange={(event) => setRecentError(event.target.value)} placeholder="e.g. missed a dependency branch" value={recentError} /></label>
              <button className="btn-primary" disabled={moduleBusy || !concept.trim()} type="submit">{moduleBusy ? 'Selecting method…' : 'Start method'}</button>
            </form>
            {module && <article className="diagnosis-module-session"><h3>{module.method.replaceAll('_', ' ')}</h3><RichText text={module.rationale} /><ol>{module.steps.map((step) => <li className={completedSteps.includes(step.id) ? 'is-complete' : ''} key={step.id}><RichText text={step.title} />{completedSteps.includes(step.id) ? ' · Attempt submitted' : ''}</li>)}</ol>
              {currentStep && <div className="diagnosis-step-entry"><div className="diagnosis-step-prompt"><RichText text={currentStep.title} /></div><label htmlFor="study-step-attempt">Your attempt for this step</label><textarea id="study-step-attempt" onChange={(event) => setStepAttempt(event.target.value)} value={stepAttempt} /><button className="btn-primary" disabled={moduleBusy || !stepAttempt.trim()} onClick={() => void submitMethodStep(currentStep)} type="button">{moduleBusy ? 'Saving…' : 'Submit attempt'}</button></div>}
              {hasAttempt && <button className="btn-secondary" disabled={moduleBusy} onClick={() => void revealSolution()} type="button">{moduleBusy ? 'Loading…' : 'Reveal worked solution'}</button>}
              {moduleSolution && <div className="diagnosis-solution"><h3>Worked solution</h3><RichText text={moduleSolution} /></div>}
            </article>}
          </section>
        </>
      )}
      {moduleError && <p className="error-banner" role="alert">{moduleError}</p>}
    </div>
  )
}
