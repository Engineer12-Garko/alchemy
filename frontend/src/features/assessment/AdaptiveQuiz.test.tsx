import { render, screen } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import AdaptiveQuiz from './AdaptiveQuiz'

vi.mock('../../services/api_client', () => ({
  ApiError: class ApiError extends Error {
    status = 0
  },
  apiRequest: vi.fn(),
}))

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
  it('asks the learner to select a course instead of grading without one', () => {
    renderQuiz(null)
    expect(screen.getByText('Select a course to practice')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /check answer/i })).not.toBeInTheDocument()
  })
})
