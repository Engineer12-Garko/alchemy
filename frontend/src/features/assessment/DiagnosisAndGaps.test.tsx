import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import DiagnosisAndGaps from './DiagnosisAndGaps'

vi.mock('../../services/api_client', () => ({
  apiRequest: vi.fn(async (path: string) => {
    if (path.startsWith('/diagnosis/placement/sessions')) {
      return {
        session_id: 'session-1',
        questions: [
          { question_id: 'q1', concept: 'chain rule', prompt: 'Differentiate x^2' },
          { question_id: 'q2', concept: 'chain rule', prompt: 'Differentiate sin(x)' },
        ],
      }
    }
    if (path.startsWith('/diagnosis')) return { attempts: 0, mastery: null, concepts: [] }
    if (path.startsWith('/resources/recommendations')) return { recommendations: [] }
    if (path.startsWith('/explainers/')) {
      return { id: 'limits', concept: 'Limits', title: 'Limits', widget: 'steps', summary: 'Summary', steps: [] }
    }
    return {}
  }),
}))

describe('DiagnosisAndGaps', () => {
  it('presents placement as a guided one-question flow', async () => {
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ courseId: 1 }} />}>
            <Route index element={<DiagnosisAndGaps />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Differentiate x^2')).toBeInTheDocument()
    expect(screen.queryByText('Differentiate sin(x)')).not.toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox'), '2x')
    await userEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(await screen.findByText('Differentiate sin(x)')).toBeInTheDocument()
  })
})
