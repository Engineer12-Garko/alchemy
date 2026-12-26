import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdaptiveQuiz from './AdaptiveQuiz'
import { apiRequest } from '../../services/api_client'

vi.mock('../../services/api_client', () => ({
  ApiError: class ApiError extends Error {
    status = 0
  },
  apiRequest: vi.fn(),
}))

const apiRequestMock = vi.mocked(apiRequest)

function renderQuiz(courseId: number | null) {
  return render(
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={{ courseId }} />}>
          <Route index element={<AdaptiveQuiz />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('AdaptiveQuiz', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
  })

  it('asks the learner to select a course instead of grading without one', () => {
    renderQuiz(null)
    expect(screen.getByText('Select a course to practice')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /check answer/i })).not.toBeInTheDocument()
  })

  it('typesets math in concept chips, options, hints, and feedback', async () => {
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path.startsWith('/quizzes/sample')) {
        return {
          id: 'q-math',
          concept: 'Completing the square for $x^2$',
          prompt: 'Solve $x^2 + 4x + 1 = 0$.',
          hint: 'Rewrite as $(x+2)^2 = 3$ using $\\frac{b}{2}$.',
          options: ['$x = -2 \\pm \\sqrt{3}$', '$x = 2$'],
        }
      }
      if (path === '/quizzes/grade') {
        return {
          score: 100,
          correct: true,
          value_correct: true,
          reasoning_complete: true,
          feedback: 'Yes, $x = -2 \\pm \\sqrt{3}$.',
        }
      }
      return {}
    })

    const { container } = renderQuiz(1)
    expect(await screen.findByText(/solve/i)).toBeInTheDocument()
    expect(container.querySelector('.chip .katex')).not.toBeNull()
    expect(container.querySelectorAll('.quiz-option .katex').length).toBeGreaterThanOrEqual(1)
    await userEvent.click(screen.getByRole('button', { name: /need a hint/i }))
    expect(container.querySelector('.quiz-hint .katex')).not.toBeNull()
    await userEvent.click(screen.getAllByRole('radio')[0])
    await userEvent.click(screen.getByRole('button', { name: /check answer/i }))
    expect(await screen.findByText(/yes/i)).toBeInTheDocument()
    const clone = container.cloneNode(true) as HTMLElement
    clone.querySelectorAll('.katex-mathml, annotation').forEach((node) => node.remove())
    expect(clone.textContent).not.toContain('\\frac')
    expect(clone.textContent).not.toContain('\\sqrt')
  })
})
