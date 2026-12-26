import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TutorWorkspace from './TutorWorkspace'
import { apiRequest } from '../../services/api_client'

vi.mock('../../services/api_client', () => ({
  ApiError: class ApiError extends Error {
    status = 0
  },
  apiRequest: vi.fn(),
}))

const apiRequestMock = vi.mocked(apiRequest)
const longName = 'letter_2026102918465590.pdf'

function renderTutor(path = '/ai-tutor') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Outlet context={{ courseId: 1 }} />}>
          <Route path="/ai-tutor" element={<TutorWorkspace />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('TutorWorkspace', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path.startsWith('/materials')) return [{ id: 4, filename: longName, byte_size: 240900 }]
      if (path.startsWith('/progress')) return { attempts: 0, reviews_due: 0, mastery: [{ concept: 'chain rule', score: 42 }] }
      if (path === '/auth/me') return { display_name: 'Ada' }
      if (path === '/tutor/conversations') return []
      return {}
    })
  })

  it('shows a conversational empty state with starter prompts', async () => {
    renderTutor()
    expect(await screen.findByRole('heading', { name: /how can i help you study/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /help me understand chain rule/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/reply to alchemy tutor/i)).toBeInTheDocument()
  })

  it('transcribes an uploaded image into the composer and can remove the attachment', async () => {
    apiRequestMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/multimodal/ocr') {
        expect(init?.body).toBeInstanceOf(FormData)
        return { transcription: 'x^2 + 1' }
      }
      if (path.startsWith('/materials')) return []
      if (path.startsWith('/progress')) return { attempts: 0, reviews_due: 0, mastery: [] }
      if (path === '/auth/me') return { display_name: 'Ada' }
      if (path === '/tutor/conversations') return []
      return {}
    })
    renderTutor()
    const input = await screen.findByLabelText('Upload handwritten work or image') as HTMLInputElement
    const file = new File(['png'], 'work.png', { type: 'image/png' })
    await userEvent.upload(input, file)
    expect(await screen.findByDisplayValue(/x\^2 \+ 1/)).toBeInTheDocument()
    expect(screen.getByText('work.png')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /remove attachment/i }))
    expect(screen.queryByText('work.png')).not.toBeInTheDocument()
    expect(input.value).toBe('')
  })

  it('shows OCR errors and resets the file input so the same image can be retried', async () => {
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === '/multimodal/ocr') throw new Error('Image OCR needs a vision-capable model. Set OPENAI_VISION_MODEL.')
      if (path.startsWith('/materials')) return []
      if (path.startsWith('/progress')) return { attempts: 0, reviews_due: 0, mastery: [] }
      if (path === '/auth/me') return { display_name: 'Ada' }
      if (path === '/tutor/conversations') return []
      return {}
    })
    renderTutor()
    const input = await screen.findByLabelText('Upload handwritten work or image') as HTMLInputElement
    await userEvent.upload(input, new File(['png'], 'work.png', { type: 'image/png' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/OPENAI_VISION_MODEL/)
    expect(input.value).toBe('')
  })

  it('truncates a long source chip and honors an attached material query', async () => {
    renderTutor('/ai-tutor?material_id=4')
    const chip = await screen.findByTitle(longName)
    expect(chip).toHaveTextContent(longName)
    expect(chip.className).toMatch(/filename-clip|chip/)
  })
})
