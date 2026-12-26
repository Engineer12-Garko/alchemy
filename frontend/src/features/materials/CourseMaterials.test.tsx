import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CourseMaterials from './CourseMaterials'
import { apiRequest } from '../../services/api_client'

vi.mock('../../services/api_client', () => ({
  apiRequest: vi.fn(),
}))

const apiRequestMock = vi.mocked(apiRequest)
const longName = 'letter_2026102918465590.pdf'

function renderMaterials(courseId: number | null = 1) {
  return render(
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={{ courseId }} />}>
          <Route index element={<CourseMaterials />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('CourseMaterials uploads', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path.startsWith('/materials/search')) return { results: [] }
      if (path.startsWith('/materials/')) return { id: 9, filename: longName, text: 'JOB OFFER LETTER' }
      if (path.startsWith('/materials')) return []
      return {}
    })
  })

  it('uploads a picked file with FormData and refreshes the sources list', async () => {
    apiRequestMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST' && path.startsWith('/materials')) {
        expect(path).toBe('/materials?course_id=1')
        expect(init.body).toBeInstanceOf(FormData)
        expect((init.body as FormData).get('file')).toBeInstanceOf(File)
        return { id: 9, filename: 'notes.txt', characters_extracted: 12 }
      }
      if (path === '/materials/9') return { id: 9, filename: 'notes.txt', text: 'Chain rule notes' }
      if (path.startsWith('/materials') && !init?.method) {
        return [{ id: 9, filename: 'notes.txt', content_type: 'text/plain', byte_size: 16, created_at: '2026-12-26T00:00:00Z' }]
      }
      if (path.startsWith('/materials')) return []
      return {}
    })
    renderMaterials()
    const input = await screen.findByLabelText('Upload course material')
    const file = new File(['Chain rule notes'], 'notes.txt', { type: 'text/plain' })
    await userEvent.upload(input, file)
    expect((await screen.findAllByText('notes.txt')).length).toBeGreaterThan(0)
    expect(screen.getByText(/Chain rule notes/)).toBeInTheDocument()
  })

  it('shows a visible error when upload fails and allows retrying the same file', async () => {
    apiRequestMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') throw new Error('PDF contains no extractable text; use OCR for image-only pages.')
      if (path.startsWith('/materials')) return []
      return {}
    })
    renderMaterials()
    const input = await screen.findByLabelText('Upload course material') as HTMLInputElement
    const file = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' })
    await userEvent.upload(input, file)
    expect(await screen.findByRole('alert')).toHaveTextContent(/OCR|extractable/i)
    expect(input.value).toBe('')
  })

  it('rejects unsupported dropped files before calling the API', async () => {
    renderMaterials()
    const dropzone = (await screen.findByText(/Drop a PDF, TXT, Markdown, or CSV file/i)).closest('.materials-dropzone')
    const file = new File(['PK'], 'notes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    fireEvent.drop(dropzone as Element, { dataTransfer: { files: [file], types: ['Files'] } })
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF, TXT, Markdown and CSV/)
    expect(apiRequestMock.mock.calls.some((call) => call[1]?.method === 'POST')).toBe(false)
  })

  it('rejects oversized files with a friendly size error', async () => {
    renderMaterials()
    const input = await screen.findByLabelText('Upload course material')
    const file = new File(['x'], 'huge.pdf', { type: 'application/pdf' })
    Object.defineProperty(file, 'size', { value: 21 * 1024 * 1024 })
    await userEvent.upload(input, file)
    expect(await screen.findByRole('alert')).toHaveTextContent(/upload limit/i)
    expect(apiRequestMock.mock.calls.some((call) => call[1]?.method === 'POST')).toBe(false)
  })

  it('truncates long unbroken filenames and keeps a tooltip', async () => {
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path.startsWith('/materials/search')) {
        return { results: [{ id: 9, filename: longName, snippet: 'JOB OFFER LETTER', score: 1 }] }
      }
      if (path === '/materials/9') return { id: 9, filename: longName, text: 'JOB OFFER LETTER' }
      if (path.startsWith('/materials')) {
        return [{ id: 9, filename: longName, content_type: 'application/pdf', byte_size: 240900, created_at: '2026-12-26T00:00:00Z' }]
      }
      return {}
    })
    renderMaterials()
    const source = await screen.findByRole('button', { name: new RegExp(longName) })
    expect(source.querySelector('[title]')?.getAttribute('title') ?? source.getAttribute('title')).toBe(longName)
    expect(screen.getByRole('heading', { name: longName })).toHaveAttribute('title', longName)
    await userEvent.type(screen.getByLabelText('Search uploaded materials'), 'offer')
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('button', { name: new RegExp(`${longName}.*JOB OFFER`) })).toBeInTheDocument()
    expect(screen.getAllByTitle(longName).length).toBeGreaterThan(1)
  })

  it('clears the previous course material when the newly selected course has none', async () => {
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === '/materials?course_id=1') {
        return [{ id: 9, filename: 'course-one.txt', content_type: 'text/plain', byte_size: 12, created_at: '2026-12-26T00:00:00Z' }]
      }
      if (path === '/materials/9') return { id: 9, filename: 'course-one.txt', text: 'Course one notes' }
      if (path === '/materials?course_id=2') return []
      return {}
    })
    const view = renderMaterials(1)
    expect((await screen.findAllByText('course-one.txt')).length).toBeGreaterThan(0)
    view.rerender(
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ courseId: 2 }} />}>
            <Route index element={<CourseMaterials />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => {
      expect(screen.queryByText('course-one.txt')).not.toBeInTheDocument()
    })
    expect(screen.getByText(/No materials uploaded yet/i)).toBeInTheDocument()
  })
})
