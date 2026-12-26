import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import TutorWorkspace from './TutorWorkspace'

vi.mock('../../services/api_client', () => ({
  ApiError: class ApiError extends Error {
    status = 0
  },
  apiRequest: vi.fn(async (path: string) => {
    if (path === '/materials') return []
    if (path === '/progress') return { attempts: 0, reviews_due: 0, mastery: [{ concept: 'chain rule', score: 42 }] }
    if (path === '/auth/me') return { display_name: 'Ada', preferences: { preferred_modality: 'visual', weekly_goal_hours: 8 } }
    if (path === '/tutor/conversations') return []
    return {}
  }),
}))

describe('TutorWorkspace', () => {
  it('shows a conversational empty state with starter prompts', async () => {
    render(
      <MemoryRouter>
        <TutorWorkspace />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: /how can i help you study/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /help me understand chain rule/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/reply to alchemy tutor/i)).toBeInTheDocument()
    expect(screen.getByText('Visual · 8h/wk')).toBeInTheDocument()
  })
})
