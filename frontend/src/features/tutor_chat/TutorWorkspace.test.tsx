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
      if (path === '/auth/me') return { display_name: 'Ada', preferences: { preferred_modality: 'visual', weekly_goal_hours: 8 } }
      if (path === '/tutor/conversations') return []
      return {}
    })
  })

  it('shows a conversational empty state with starter prompts', async () => {
    renderTutor()
    expect(await screen.findByRole('heading', { name: /how can i help you study/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /help me understand chain rule/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/reply to alchemy tutor/i)).toBeInTheDocument()
    expect(screen.getByText('Visual · 8h/wk')).toBeInTheDocument()
  })

  it('hides follow-up suggestions while the tutor is thinking and shows reactive ones after the reply', async () => {
    let resolveChat: ((value: unknown) => void) | undefined
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path.startsWith('/materials')) return []
      if (path.startsWith('/progress')) return { attempts: 0, reviews_due: 0, mastery: [{ concept: 'chain rule', score: 42 }] }
      if (path === '/auth/me') return { display_name: 'Ada', preferences: { preferred_modality: 'visual', weekly_goal_hours: 8 } }
      if (path === '/tutor/conversations') return []
      if (path === '/tutor/chat') {
        return await new Promise((resolve) => {
          resolveChat = resolve
        })
      }
      return {}
    })

    renderTutor()
    expect(await screen.findByRole('heading', { name: /how can i help you study/i })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/reply to alchemy tutor/i), 'How do I invert a 2x2 matrix?')
    await userEvent.click(screen.getByRole('button', { name: /send message/i }))

    expect(await screen.findByText(/tutor is thinking/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /explain more simply/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /show a worked example/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /give me a hint/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try another method/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /test my understanding/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /walk me through a 2x2 matrix inverse with numbers/i })).not.toBeInTheDocument()

    resolveChat?.({
      conversation_id: 'conv-1',
      reply: 'Swap the diagonal entries and divide by the determinant.',
      suggestions: [
        'Walk me through a 2x2 matrix inverse with numbers',
        'Check my determinant step',
        'Sketch this inverse visually',
      ],
    })

    expect(await screen.findByText(/swap the diagonal entries/i)).toBeInTheDocument()
    expect(screen.queryByText(/tutor is thinking/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /walk me through a 2x2 matrix inverse with numbers/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /check my determinant step/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sketch this inverse visually/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /explain more simply/i })).not.toBeInTheDocument()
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

  it('typesets math and chemistry in follow-up pills and student bubbles', async () => {
    const mathSuggestion = 'Explain why the substitution $x = y + \\frac{b}{4a}$ removes the cubic term.'
    const chemistrySuggestion = 'Balance the reaction that produces \\ce{H2O}.'
    const chatMessages: string[] = []
    apiRequestMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.startsWith('/materials')) return []
      if (path.startsWith('/progress')) return { attempts: 0, reviews_due: 0, mastery: [{ concept: 'completing the square', score: 42 }] }
      if (path === '/auth/me') return { display_name: 'Ada' }
      if (path === '/tutor/conversations') return []
      if (path === '/tutor/chat') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { message?: string }
        chatMessages.push(body.message ?? '')
        if (chatMessages.length === 1) {
          return {
            conversation_id: 'conv-math',
            reply: 'Depress the quartic, then solve the resolvent cubic.',
            suggestions: [mathSuggestion, chemistrySuggestion],
          }
        }
        return {
          conversation_id: 'conv-math',
          reply: 'The substitution recenters the polynomial.',
          suggestions: [],
        }
      }
      return {}
    })

    const visibleText = (element: HTMLElement) => {
      const clone = element.cloneNode(true) as HTMLElement
      clone.querySelectorAll('.katex-mathml, annotation').forEach((node) => node.remove())
      return clone.textContent ?? ''
    }

    renderTutor()
    expect(await screen.findByRole('heading', { name: /how can i help you study/i })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/reply to alchemy tutor/i), 'How does Ferrari solve a quartic?')
    await userEvent.click(screen.getByRole('button', { name: /send message/i }))

    const mathPill = await screen.findByRole('button', { name: /explain why the substitution/i })
    const chemistryPill = screen.getByRole('button', { name: /balance the reaction/i })
    expect(mathPill.querySelector('.katex')).not.toBeNull()
    expect(chemistryPill.querySelector('.katex')).not.toBeNull()
    expect(mathPill.querySelector('p, div')).toBeNull()
    expect(chemistryPill.querySelector('p, div')).toBeNull()
    expect(visibleText(mathPill)).not.toContain('\\frac')
    expect(visibleText(mathPill)).not.toContain('$')
    expect(visibleText(chemistryPill)).not.toContain('\\ce')
    expect(visibleText(chemistryPill)).not.toContain('$')

    await userEvent.click(mathPill)
    expect(chatMessages.at(-1)).toBe(mathSuggestion)
    expect(await screen.findByText(/the substitution recenters the polynomial/i)).toBeInTheDocument()
    const studentMessages = document.querySelectorAll('.chat-message--student')
    const studentMessage = studentMessages[studentMessages.length - 1] as HTMLElement
    expect(studentMessage.querySelector('.katex')).not.toBeNull()
    expect(visibleText(studentMessage)).not.toContain('\\frac')
    expect(visibleText(studentMessage)).not.toContain('$')
  })

  it('truncates a long source chip and honors an attached material query', async () => {
    renderTutor('/ai-tutor?material_id=4')
    const chip = await screen.findByTitle(longName)
    expect(chip).toHaveTextContent(longName)
    expect(chip.className).toMatch(/filename-clip|chip/)
  })
})
