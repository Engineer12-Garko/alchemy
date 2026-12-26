import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import Icon from '../../components/Icon'
import RichText from '../../components/RichText'
import { ApiError, apiRequest } from '../../services/api_client'
import { validateImageFile } from '../../services/uploads'
import { preferenceChipLabel } from '../settings/learningPreferences'
import './tutor-workspace.css'

type TutorMessage = { role: 'student' | 'tutor'; text: string }
type TutorHistoryMessage = { role: string; content: string; created_at: string }
type TutorConversationSummary = { id: string; preview: string; updatedAt: string }
interface TutorSource { id: number; filename: string; byte_size: number }
interface TutorProgress { attempts: number; reviews_due: number; mastery: { concept: string; score: number }[] }
interface TutorAccount { display_name?: string; full_name?: string; preferences?: Record<string, unknown> }

const symbols = ['∇', '∂', '∫', '∑', '·', '⟨ , ⟩', '||v||', '\\frac{df}{dx}']

function TutorWorkspace() {
  const navigateTo = useNavigate()
  const outlet = useOutletContext<{ courseId: number | null } | null>()
  const courseId = outlet?.courseId ?? null
  const [searchParams] = useSearchParams()
  const requestedMaterialId = Number(searchParams.get('material_id'))
  const [messages, setMessages] = useState<TutorMessage[]>([])
  const [draft, setDraft] = useState('')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [sources, setSources] = useState<TutorSource[]>([])
  const [selectedMaterialId, setSelectedMaterialId] = useState<number | null>(null)
  const [progress, setProgress] = useState<TutorProgress | null>(null)
  const [account, setAccount] = useState<TutorAccount | null>(null)
  const [chatError, setChatError] = useState('')
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [processingMedia, setProcessingMedia] = useState(false)
  const [showSessionLog, setShowSessionLog] = useState(false)
  const [conversationSummaries, setConversationSummaries] = useState<TutorConversationSummary[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [providerStatus, setProviderStatus] = useState<'unchecked' | 'available' | 'unavailable'>('unchecked')
  const [showSymbolToolbar, setShowSymbolToolbar] = useState(false)
  const [showTools, setShowTools] = useState(false)
  const [notice, setNotice] = useState('')
  const [attachment, setAttachment] = useState<{ name: string; previewUrl: string } | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const mediaInputRef = useRef<HTMLInputElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest<TutorSource[]>(`/materials${courseId ? `?course_id=${courseId}` : ''}`),
      apiRequest<TutorProgress>(`/progress${courseId ? `?course_id=${courseId}` : ''}`),
      apiRequest<TutorAccount>('/auth/me'),
    ]).then(([uploaded, summary, user]) => {
      if (!active) return
      setSources(uploaded)
      const requested = uploaded.find((source) => source.id === requestedMaterialId)
      setSelectedMaterialId(requested?.id ?? uploaded[0]?.id ?? null)
      setProgress(summary)
      setAccount(user)
    }).catch((reason: unknown) => {
      if (active) setChatError(reason instanceof Error ? reason.message : 'Unable to load tutor context')
    })
    const restoreConversation = async () => {
      try {
        const conversations = await apiRequest<string[]>('/tutor/conversations')
        if (!active || conversations.length === 0) return
        const latest = conversations[0]
        const history = await apiRequest<TutorHistoryMessage[]>(`/tutor/conversations/${encodeURIComponent(latest)}`)
        if (!active) return
        setConversationId(latest)
        setMessages(history.map((item) => ({ role: item.role === 'user' ? 'student' : 'tutor', text: item.content })))
        const followUps = await apiRequest<{ suggestions: string[] }>(`/tutor/conversations/${encodeURIComponent(latest)}/suggestions`)
        if (!active) return
        setSuggestions(followUps.suggestions ?? [])
      } catch (reason) {
        if (active) setChatError(reason instanceof Error ? reason.message : 'Unable to restore tutor history')
      }
    }
    void restoreConversation()
    return () => { active = false }
  }, [courseId, requestedMaterialId])

  useEffect(() => () => {
    if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl)
  }, [attachment])

  useEffect(() => {
    const textarea = composerRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`
  }, [draft])

  useEffect(() => {
    const thread = threadRef.current
    if (!thread) return
    if (typeof thread.scrollTo === 'function') thread.scrollTo({ top: thread.scrollHeight, behavior: 'smooth' })
    else thread.scrollTop = thread.scrollHeight
  }, [messages, sending])

  const showNotice = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3000)
  }

  const sendMessage = async (event?: FormEvent<HTMLFormElement>, messageOverride?: string) => {
    event?.preventDefault()
    const text = (messageOverride ?? draft).trim()
    if (!text) {
      showNotice('Write a reply before sending')
      composerRef.current?.focus()
      return
    }
    setSending(true)
    setChatError('')
    setSuggestions([])
    setMessages((current) => [...current, { role: 'student', text }])
    if (!messageOverride) setDraft('')
    try {
      const result = await apiRequest<{ conversation_id: string; reply: string; suggestions?: string[] }>('/tutor/chat', {
        method: 'POST',
        body: JSON.stringify({ conversation_id: conversationId, message: text, material_id: selectedMaterialId, course_id: courseId }),
      })
      setConversationId(result.conversation_id)
      setProviderStatus('available')
      setMessages((current) => [...current, { role: 'tutor', text: result.reply }])
      setSuggestions((result.suggestions ?? []).filter((item) => item.trim()).slice(0, 4))
    } catch (reason) {
      if (reason instanceof ApiError && (reason.status === 0 || reason.status === 502 || reason.status === 503)) {
        setProviderStatus('unavailable')
      }
      const message = reason instanceof Error ? reason.message : 'The tutor could not answer'
      setChatError(message)
      if (!messageOverride) setDraft(text)
    } finally {
      setSending(false)
    }
  }

  const insertSymbol = (symbol: string) => {
    const textarea = composerRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const updated = `${draft.slice(0, start)}${symbol}${draft.slice(end)}`
    setDraft(updated)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + symbol.length, start + symbol.length)
    })
  }

  const toggleVoiceRecording = async () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop()
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setChatError('Audio recording is not supported by this browser.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      const chunks: BlobPart[] = []
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop())
        setRecording(false)
        setChatError('Audio recording failed.')
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop())
        setRecording(false)
        const audio = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
        if (!audio.size) return
        setProcessingMedia(true)
        setChatError('')
        try {
          const form = new FormData()
          form.append('file', audio, 'voice-note.webm')
          const result = await apiRequest<{ transcription: string }>('/multimodal/transcribe', { method: 'POST', body: form })
          setDraft((current) => `${current}${current ? ' ' : ''}${result.transcription}`)
          composerRef.current?.focus()
        } catch (reason) {
          setChatError(reason instanceof Error ? reason.message : 'Audio transcription failed')
        } finally {
          setProcessingMedia(false)
        }
      }
      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
      setChatError('')
    } catch (reason) {
      setChatError(reason instanceof Error ? reason.message : 'Microphone permission was denied')
    }
  }

  const clearAttachment = () => {
    setAttachment((current) => {
      if (current?.previewUrl) URL.revokeObjectURL(current.previewUrl)
      return null
    })
  }

  const transcribeImage = async (file: File) => {
    const validationError = validateImageFile(file)
    if (validationError) {
      setChatError(validationError)
      return
    }
    setProcessingMedia(true)
    setChatError('')
    let previewUrl = ''
    try {
      previewUrl = URL.createObjectURL(file)
    } catch {
      previewUrl = ''
    }
    setAttachment((current) => {
      if (current?.previewUrl) URL.revokeObjectURL(current.previewUrl)
      return { name: file.name, previewUrl }
    })
    try {
      const form = new FormData()
      form.append('file', file)
      const result = await apiRequest<{ transcription: string }>('/multimodal/ocr', { method: 'POST', body: form })
      setDraft((current) => `${current}${current ? '\n' : ''}${result.transcription}`)
      composerRef.current?.focus()
    } catch (reason) {
      setChatError(reason instanceof Error ? reason.message : 'Image transcription failed')
    } finally {
      setProcessingMedia(false)
    }
  }

  const chooseTutorAction = (prompt: string) => {
    void sendMessage(undefined, prompt)
  }

  const openConversationHistory = async () => {
    setShowSessionLog(true)
    setLoadingHistory(true)
    setHistoryError('')
    try {
      const ids = await apiRequest<string[]>('/tutor/conversations')
      const summaries = await Promise.all(ids.map(async (id) => {
        const history = await apiRequest<TutorHistoryMessage[]>(`/tutor/conversations/${encodeURIComponent(id)}`)
        const firstQuestion = history.find((item) => item.role === 'user')?.content ?? 'Empty conversation'
        const lastMessage = history.at(-1)
        return {
          id,
          preview: firstQuestion.replace(/\s+/g, ' ').trim(),
          updatedAt: lastMessage?.created_at ?? '',
        }
      }))
      setConversationSummaries(summaries)
    } catch (reason) {
      setHistoryError(reason instanceof Error ? reason.message : 'Unable to load saved conversations')
    } finally {
      setLoadingHistory(false)
    }
  }

  const selectConversation = async (id: string) => {
    setLoadingHistory(true)
    setHistoryError('')
    try {
      const history = await apiRequest<TutorHistoryMessage[]>(`/tutor/conversations/${encodeURIComponent(id)}`)
      setConversationId(id)
      setMessages(history.map((item) => ({ role: item.role === 'user' ? 'student' : 'tutor', text: item.content })))
      const followUps = await apiRequest<{ suggestions: string[] }>(`/tutor/conversations/${encodeURIComponent(id)}/suggestions`)
      setSuggestions(followUps.suggestions ?? [])
      setShowSessionLog(false)
    } catch (reason) {
      setHistoryError(reason instanceof Error ? reason.message : 'Unable to open this conversation')
    } finally {
      setLoadingHistory(false)
    }
  }

  const startNewChat = () => {
    setConversationId(null)
    setMessages([])
    setSuggestions([])
    setChatError('')
  }

  const weakConcepts = [...(progress?.mastery ?? [])].sort((a, b) => a.score - b.score).slice(0, 3)
  const starterChips = [
    ...weakConcepts.map((item) => `Help me understand ${item.concept}`),
    selectedMaterialId ? `Summarize ${sources.find((source) => source.id === selectedMaterialId)?.filename ?? 'this source'}` : 'Walk me through a worked example',
    'Give me a hint without revealing the answer',
  ].slice(0, 4)

  const selectedSource = sources.find((source) => source.id === selectedMaterialId)

  return (
    <div className="tutor-workspace">
      <header className="tutor-toolbar">
        <div>
          <p className="page-kicker">Tutor</p>
          <h1>Ask anything about this course</h1>
        </div>
        <div className="tutor-toolbar__actions">
          <span aria-live="polite" className={`socratic-mode is-${providerStatus}`}>
            <i />
            {providerStatus === 'available' ? 'Socratic mode' : providerStatus === 'unavailable' ? 'Tutor unavailable' : 'Socratic tutor'}
          </span>
          <span className="chip" title="AI tutoring adapts to your saved learning style and weekly goal">
            {preferenceChipLabel(account?.preferences)}
          </span>
          <button className="btn-secondary" onClick={() => void openConversationHistory()} type="button">History</button>
          <button className="btn-ghost" onClick={startNewChat} type="button">New chat</button>
          <button className="btn-ghost tutor-tools-toggle" onClick={() => setShowTools((open) => !open)} type="button">{showTools ? 'Hide tools' : 'Study tools'}</button>
        </div>
      </header>

      <div className="tutor-stage">
        <section aria-label="Socratic tutor conversation" className="tutor-thread" ref={threadRef}>
          {messages.length === 0 && (
            <div className="tutor-empty">
              <span className="tutor-empty__mark">A</span>
              <h2>How can I help you study?</h2>
              <p>Ask a question, paste your work, or start from a prompt tied to this course.</p>
              <div className="tutor-starters">
                {starterChips.map((chip) => (
                  <button disabled={sending} key={chip} onClick={() => chooseTutorAction(chip)} type="button">
                    <RichText inline text={chip} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <article className={`chat-message chat-message--${message.role}`} key={`${message.role}-${index}`}>
              <div className="chat-message__meta">{message.role === 'student' ? (account?.display_name ?? account?.full_name ?? 'You') : 'Alchemy Tutor'}</div>
              <div className="chat-message__body">
                <RichText text={message.text} />
              </div>
            </article>
          ))}
          {sending && <p aria-live="polite" className="tutor-thinking">Tutor is thinking…</p>}
          {chatError && <p className="error-banner" role="alert">{chatError}</p>}

          {!sending && suggestions.length > 0 && messages.at(-1)?.role === 'tutor' && (
            <div className="tutor-actions">
              {suggestions.map((suggestion) => (
                <button key={suggestion} onClick={() => chooseTutorAction(suggestion)} type="button">
                  <RichText inline text={suggestion} />
                </button>
              ))}
            </div>
          )}
        </section>

        {showTools && (
          <aside className="tutor-tools surface-card">
            <h2>Study tools</h2>
            <label>
              Ground answers in a source
              <select onChange={(event) => setSelectedMaterialId(event.target.value ? Number(event.target.value) : null)} value={selectedMaterialId ?? ''}>
                <option value="">No source selected</option>
                {sources.map((source) => <option key={source.id} value={source.id}>{source.filename}</option>)}
              </select>
            </label>
            <button className="btn-secondary" onClick={() => navigateTo('/resources')} type="button">Open materials</button>
            <label>
              Working notes
              <textarea
                aria-label="Personal math scratchpad"
                defaultValue={window.sessionStorage.getItem('synapse.tutorScratchpad') ?? ''}
                onChange={(event) => window.sessionStorage.setItem('synapse.tutorScratchpad', event.target.value)}
                placeholder="Write equations or notes while studying…"
              />
            </label>
            <p className="muted">{progress ? `${progress.attempts} graded attempts · ${progress.reviews_due} reviews due` : 'Loading progress…'}</p>
          </aside>
        )}
      </div>

      <form className="tutor-composer" onSubmit={sendMessage}>
        <div className="tutor-composer__context">
          <span className="chip chip-filename" title={selectedSource?.filename}>
            <Icon name="menu_book" />
            <span className="filename-clip">{selectedSource?.filename ?? 'No source attached'}</span>
          </span>
          <span className="chip">Socratic guidance</span>
        </div>
        {attachment && (
          <div className="tutor-attachment">
            <img alt="" src={attachment.previewUrl} />
            <span className="filename-clip" title={attachment.name}>{attachment.name}</span>
            <button aria-label="Remove attachment" className="btn-ghost" onClick={clearAttachment} type="button">Remove</button>
          </div>
        )}
        {processingMedia && <p aria-live="polite" className="muted">Reading the attached file…</p>}
        {showSymbolToolbar && (
          <div className="symbol-toolbar">
            {symbols.map((symbol) => (
              <button aria-label={`Insert ${symbol}`} key={symbol} onClick={() => insertSymbol(symbol)} type="button">{symbol === '\\frac{df}{dx}' ? 'frac' : symbol}</button>
            ))}
          </div>
        )}
        <textarea
          aria-label="Reply to Alchemy tutor"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void sendMessage()
            }
          }}
          placeholder="Message the tutor…"
          ref={composerRef}
          rows={1}
          value={draft}
        />
        <div className="tutor-composer__bar">
          <div>
            <button aria-label="Toggle math symbols" aria-pressed={showSymbolToolbar} className="composer-tool" onClick={() => setShowSymbolToolbar((visible) => !visible)} type="button"><Icon name="functions" /></button>
            <button aria-label="Upload image or handwriting" className="composer-tool" onClick={() => mediaInputRef.current?.click()} type="button"><Icon name="add_photo_alternate" /></button>
            <button aria-label={recording ? 'Stop voice recording' : 'Start voice recording'} className="composer-tool" disabled={processingMedia} onClick={() => void toggleVoiceRecording()} type="button"><Icon name={recording ? 'stop' : processingMedia ? 'hourglass_top' : 'mic'} /></button>
          </div>
          <button aria-label={sending ? 'Waiting for tutor' : 'Send message'} className="send-reply" disabled={sending || processingMedia} type="submit">
            <Icon name="arrow_upward" />
          </button>
          <input accept="image/*" aria-label="Upload handwritten work or image" className="visually-hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void transcribeImage(file); event.target.value = '' }} ref={mediaInputRef} type="file" />
        </div>
      </form>

      {notice && <div aria-live="polite" className="toast">{notice}</div>}
      {showSessionLog && (
        <div className="modal-backdrop" onClick={() => setShowSessionLog(false)} role="presentation">
          <section aria-labelledby="session-log-title" aria-modal="true" className="tool-dialog" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="dialog-heading">
              <h2 id="session-log-title">Saved conversations</h2>
              <button aria-label="Close conversation history" className="icon-btn" onClick={() => setShowSessionLog(false)} type="button"><Icon name="close" /></button>
            </div>
            {historyError && <p className="error-banner" role="alert">{historyError}</p>}
            {loadingHistory && <p aria-live="polite">Loading saved conversations…</p>}
            {!loadingHistory && conversationSummaries.length === 0 && <p>No saved conversations yet. Start a chat to build your history.</p>}
            {!loadingHistory && conversationSummaries.map((conversation) => (
              <button className={`session-log-entry${conversation.id === conversationId ? ' is-current' : ''}`} disabled={loadingHistory} key={conversation.id} onClick={() => void selectConversation(conversation.id)} type="button">
                <strong><RichText inline text={conversation.preview} /></strong>
                <span>{conversation.updatedAt ? new Date(conversation.updatedAt).toLocaleString() : 'Date unavailable'}{conversation.id === conversationId ? ' · Current' : ''}</span>
              </button>
            ))}
          </section>
        </div>
      )}
    </div>
  )
}

export default TutorWorkspace
