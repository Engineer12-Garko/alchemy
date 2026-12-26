import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import Icon from '../../components/Icon'
import RichText from '../../components/RichText'
import { apiRequest } from '../../services/api_client'
import { validateMaterialFile } from '../../services/uploads'
import './course-materials.css'

interface MaterialRecord { id: number; filename: string; content_type: string; byte_size: number; created_at: string }
interface SearchHit { id: number; filename: string; snippet: string; score: number }

const suggestedPrompts = [
  'Summarize the main ideas in this source.',
  'Explain one derivation from the document step by step.',
  'What should I review first to understand this material?',
]

function snippetHasMath(snippet: string) {
  return /\$|\\\(|\\\[|\\frac|\\ce\{|\\pu\{|\\[a-zA-Z]/.test(snippet)
}

function highlightSnippet(snippet: string, query: string) {
  if (snippetHasMath(snippet)) return <RichText inline text={snippet} />
  if (!query.trim()) return snippet
  const parts = snippet.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'))
  return parts.map((part, index) => part.toLowerCase() === query.toLowerCase() ? <mark key={`${index}-${part}`}>{part}</mark> : part)
}

function CourseMaterials() {
  const navigateTo = useNavigate()
  const { courseId } = useOutletContext<{ courseId: number | null }>()
  const [zoom, setZoom] = useState(100)
  const [documentSearch, setDocumentSearch] = useState('')
  const [libraryQuery, setLibraryQuery] = useState('')
  const [searchHits, setSearchHits] = useState<SearchHit[]>([])
  const [searchError, setSearchError] = useState('')
  const [searched, setSearched] = useState(false)
  const [query, setQuery] = useState('')
  const [submittedQuestion, setSubmittedQuestion] = useState('')
  const [materials, setMaterials] = useState<MaterialRecord[]>([])
  const [selectedMaterialId, setSelectedMaterialId] = useState<number | null>(null)
  const [selectedMaterialText, setSelectedMaterialText] = useState('')
  const [materialError, setMaterialError] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')
  const [uploadedFile, setUploadedFile] = useState('')
  const [dragging, setDragging] = useState(false)
  const [studioOpen, setStudioOpen] = useState(false)
  const uploadRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    apiRequest<MaterialRecord[]>(`/materials${courseId ? `?course_id=${courseId}` : ''}`)
      .then(async (data) => {
        if (!active) return
        setMaterials(data)
        setSearchHits([])
        setSearched(false)
        setMaterialError('')
        if (!data.length) {
          setSelectedMaterialId(null)
          setSelectedMaterialText('')
          setUploadedFile('')
          return
        }
        const current = data[0]
        const detail = await apiRequest<{ id: number; filename: string; text: string }>(`/materials/${current.id}`)
        if (active) {
          setSelectedMaterialId(current.id)
          setSelectedMaterialText(detail.text)
          setUploadedFile(current.filename)
        }
      })
      .catch((reason: unknown) => { if (active) setMaterialError(reason instanceof Error ? reason.message : 'Unable to load uploaded materials') })
    return () => { active = false }
  }, [courseId])

  const showToast = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 3200)
  }

  const copyExtractedText = async () => {
    try {
      await navigator.clipboard.writeText(selectedMaterialText)
      showToast('Extracted document text copied')
    } catch {
      showToast('Clipboard access is unavailable in this browser')
    }
  }

  const downloadNotes = () => {
    if (!selectedMaterialText) return
    const url = URL.createObjectURL(new Blob([selectedMaterialText], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${uploadedFile.replace(/\.[^.]+$/, '') || 'course-material'}-extracted.txt`
    link.click()
    URL.revokeObjectURL(url)
    showToast('Extracted text downloaded')
  }

  const submitQuestion = async () => {
    const trimmedQuery = query.trim()
    if (!trimmedQuery) {
      showToast('Enter a question about this lecture first')
      return
    }
    setBusy(true)
    setMaterialError('')
    try {
      const result = await apiRequest<{ reply: string }>('/tutor/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmedQuery, material_id: selectedMaterialId, course_id: courseId }),
      })
      setSubmittedQuestion(result.reply)
      setQuery('')
    } catch (reason) {
      setMaterialError(reason instanceof Error ? reason.message : 'Unable to query your materials')
    } finally {
      setBusy(false)
    }
  }

  const uploadMaterial = async (file: File) => {
    const validationError = validateMaterialFile(file)
    if (validationError) {
      setMaterialError(validationError)
      return
    }
    setBusy(true)
    setMaterialError('')
    const form = new FormData()
    form.append('file', file)
    try {
      const uploaded = await apiRequest<{ id: number; filename: string; characters_extracted: number }>(
        `/materials${courseId ? `?course_id=${courseId}` : ''}`,
        { method: 'POST', body: form },
      )
      const listing = await apiRequest<MaterialRecord[]>(`/materials${courseId ? `?course_id=${courseId}` : ''}`)
      const detail = await apiRequest<{ id: number; filename: string; text: string }>(`/materials/${uploaded.id}`)
      setMaterials(listing)
      setSelectedMaterialId(uploaded.id)
      setSelectedMaterialText(detail.text)
      setUploadedFile(uploaded.filename)
      if (libraryQuery.trim()) {
        const result = await apiRequest<{ results: SearchHit[] }>(
          `/materials/search?q=${encodeURIComponent(libraryQuery.trim())}${courseId ? `&course_id=${courseId}` : ''}`,
        )
        setSearchHits(result.results)
        setSearched(true)
      }
      showToast(`${uploaded.filename} uploaded · ${uploaded.characters_extracted.toLocaleString()} characters extracted`)
    } catch (reason) {
      setMaterialError(reason instanceof Error ? reason.message : 'Unable to upload the material')
    } finally {
      setBusy(false)
    }
  }

  const searchLibrary = async () => {
    const nextQuery = libraryQuery.trim()
    if (!nextQuery) {
      setSearchHits([])
      setSearched(false)
      return
    }
    setSearchError('')
    try {
      const result = await apiRequest<{ results: SearchHit[] }>(
        `/materials/search?q=${encodeURIComponent(nextQuery)}${courseId ? `&course_id=${courseId}` : ''}`,
      )
      setSearchHits(result.results)
      setSearched(true)
    } catch (reason) {
      setSearchError(reason instanceof Error ? reason.message : 'Unable to search materials')
    }
  }

  const selectMaterial = async (id: number | null) => {
    setSelectedMaterialId(id)
    setSelectedMaterialText('')
    setMaterialError('')
    if (id === null) return
    try {
      const detail = await apiRequest<{ id: number; filename: string; text: string }>(`/materials/${id}`)
      setSelectedMaterialText(detail.text)
      setUploadedFile(detail.filename)
    } catch (reason) {
      setMaterialError(reason instanceof Error ? reason.message : 'Unable to open uploaded material')
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) void uploadMaterial(file)
  }

  return (
    <div className="page materials-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Materials</p>
          <h1>Study studio</h1>
          <p className="page-lead">Upload sources, search your library, and ask questions grounded in the selected document.</p>
        </div>
        <button className="btn-primary" disabled={busy} onClick={() => uploadRef.current?.click()} type="button">{busy ? 'Uploading…' : 'Upload material'}</button>
        <input
          accept=".pdf,.txt,.md,.csv"
          aria-label="Upload course material"
          className="visually-hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void uploadMaterial(file)
            event.target.value = ''
          }}
          ref={uploadRef}
          type="file"
        />
      </header>

      <div
        className={`materials-dropzone${dragging ? ' is-dragging' : ''}`}
        onClick={() => { if (!busy) uploadRef.current?.click() }}
        onDragLeave={() => setDragging(false)}
        onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
        onDrop={onDrop}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); uploadRef.current?.click() } }}
        role="button"
        tabIndex={0}
      >
        <Icon name="upload_file" />
        <div>
          <strong>Drop a PDF, TXT, Markdown, or CSV file</strong>
          <p>{busy ? 'Uploading and extracting text…' : 'Or use Upload material. Extracted text becomes available to search and the tutor.'}</p>
        </div>
      </div>

      <form className="materials-search" onSubmit={(event) => { event.preventDefault(); void searchLibrary() }}>
        <label htmlFor="library-search">Search uploaded materials</label>
        <div>
          <input id="library-search" onChange={(event) => setLibraryQuery(event.target.value)} placeholder="Search keywords across your files" value={libraryQuery} />
          <button className="btn-secondary" type="submit">Search</button>
        </div>
      </form>
      {searchError && <p className="error-banner" role="alert">{searchError}</p>}
      {searched && searchHits.length === 0 && <p className="muted">No uploaded materials matched that search.</p>}
      {searchHits.length > 0 && (
        <ul className="materials-search-hits">
          {searchHits.map((hit) => (
            <li key={hit.id}>
              <button onClick={() => void selectMaterial(hit.id)} type="button">
                <strong className="filename-clip" title={hit.filename}>{hit.filename}</strong>
                <span>{highlightSnippet(hit.snippet, libraryQuery)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {materialError && <p className="error-banner" role="alert">{materialError}</p>}

      <div className="materials-studio">
        <aside className="surface-card materials-sources">
          <div className="materials-sources__heading">
            <h2>Sources</h2>
            <span>{materials.length}</span>
          </div>
          {materials.length === 0 && <p className="muted">Uploaded files will appear here.</p>}
          {materials.map((item) => (
            <button aria-pressed={selectedMaterialId === item.id} className={`source-row${selectedMaterialId === item.id ? ' is-active' : ''}`} key={item.id} onClick={() => void selectMaterial(item.id)} title={item.filename} type="button">
              <Icon name="description" />
              <span>
                <strong className="filename-clip" title={item.filename}>{item.filename}</strong>
                <small>{(item.byte_size / 1024).toFixed(1)} KB · {new Date(item.created_at).toLocaleDateString()}</small>
              </span>
            </button>
          ))}
        </aside>

        <section className="surface-card materials-viewer">
          <div className="materials-viewer__heading">
            <div>
              <h2 className="filename-clip" title={uploadedFile || undefined}>{uploadedFile || 'No material selected'}</h2>
              <p>{selectedMaterialText ? `${selectedMaterialText.length.toLocaleString()} characters extracted` : 'Upload a document to view its text'}</p>
            </div>
            <div className="viewer-controls">
              <button aria-label="Decrease text size" className="icon-btn" disabled={zoom <= 70} onClick={() => setZoom((current) => Math.max(70, current - 10))} type="button"><Icon name="zoom_out" /></button>
              <span>{zoom}%</span>
              <button aria-label="Increase text size" className="icon-btn" disabled={zoom >= 140} onClick={() => setZoom((current) => Math.min(140, current + 10))} type="button"><Icon name="zoom_in" /></button>
            </div>
          </div>
          <label className="viewer-search">
            Search within this document
            <input aria-label="Search extracted document text" onChange={(event) => setDocumentSearch(event.target.value)} placeholder="Find a passage" value={documentSearch} />
          </label>
          {selectedMaterialText ? (
            <article className="extracted-text" style={{ fontSize: `${zoom}%` }}>
              {snippetHasMath(selectedMaterialText) ? (
                <RichText text={selectedMaterialText} />
              ) : documentSearch ? (
                <pre>{selectedMaterialText.split(new RegExp(`(${documentSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig')).map((part, index) => part.toLowerCase() === documentSearch.toLowerCase() ? <mark key={`${index}-${part}`}>{part}</mark> : part)}</pre>
              ) : (
                <pre>{selectedMaterialText}</pre>
              )}
            </article>
          ) : (
            <div className="empty-state">
              <strong>{materials.length ? 'Select a source to read its extracted text' : 'No materials uploaded yet'}</strong>
              <span>Upload a PDF, TXT, Markdown, or CSV file to make its text available here and to the tutor.</span>
            </div>
          )}
          <div className="materials-viewer__actions">
            <button className="btn-secondary" onClick={() => void copyExtractedText()} type="button">Copy text</button>
            <button className="btn-secondary" onClick={downloadNotes} type="button">Export text</button>
            <button className="btn-primary" onClick={() => setStudioOpen(true)} type="button">Ask about this source</button>
            <button className="btn-ghost" onClick={() => navigateTo(selectedMaterialId ? `/ai-tutor?material_id=${selectedMaterialId}` : '/ai-tutor')} type="button">Open tutor</button>
          </div>
        </section>
      </div>

      {studioOpen && (
        <div className="modal-backdrop" onClick={() => setStudioOpen(false)} role="presentation">
          <section aria-labelledby="studio-title" aria-modal="true" className="tool-dialog" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="dialog-heading">
              <h2 id="studio-title">Ask about this source</h2>
              <button aria-label="Close study studio" className="icon-btn" onClick={() => setStudioOpen(false)} type="button"><Icon name="close" /></button>
            </div>
            <div className="suggested-prompts">
              {suggestedPrompts.map((prompt) => (
                <button key={prompt} onClick={() => setQuery(prompt)} type="button"><RichText inline text={prompt} /></button>
              ))}
            </div>
            {submittedQuestion && <div className="grounded-answer"><RichText text={submittedQuestion} /></div>}
            <label>
              Question
              <textarea aria-label="Ask a question about your uploaded material" onChange={(event) => setQuery(event.target.value)} placeholder="Ask a question about the selected document..." rows={3} value={query} />
            </label>
            <button className="btn-primary" disabled={busy} onClick={() => void submitQuestion()} type="button">{busy ? 'Working…' : 'Ask tutor'}</button>
          </section>
        </div>
      )}
      {toast && <div aria-live="polite" className="toast">{toast}</div>}
    </div>
  )
}

export default CourseMaterials
