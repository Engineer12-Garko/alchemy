import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TutorWorkspace from './TutorWorkspace'
import { apiRequest } from '../../services/api_client'

vi.mock('../../services/api_client', () => ({
  ApiError: class ApiError extends Error {
    status = 0
  },
  apiRequest: vi.fn(),
}))

const mockedApiRequest = vi.mocked(apiRequest)

function renderTutor() {
  return render(
    <MemoryRouter>
      <TutorWorkspace />
    </MemoryRouter>,
  )
}

describe('TutorWorkspace', () => {
  beforeEach(() => {
    mockedApiRequest.mockReset()
    mockedApiRequest.mockImplementation(async (path: string) => {
      if (path === '/materials') return []
      if (path === '/progress') return { attempts: 0, reviews_due: 0, mastery: [{ concept: 'chain rule', score: 42 }] }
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
    mockedApiRequest.mockImplementation(async (path: string) => {
      if (path === '/materials') return []
      if (path === '/progress') return { attempts: 0, reviews_due: 0, mastery: [{ concept: 'chain rule', score: 42 }] }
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
})
