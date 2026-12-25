import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppLayout from './AppLayout'
import { THEME_STORAGE_KEY } from '../theme'

vi.mock('../services/api_client', () => ({
  AUTH_ENABLED: true,
  ApiError: class ApiError extends Error {
    status = 0
  },
  clearAccessToken: vi.fn(),
  apiRequest: vi.fn(async (path: string) => {
    if (path === '/auth/me') return { display_name: 'Ada', email: 'ada@example.com' }
    if (path === '/courses') return [{ id: 1, code: 'MATH 241', name: 'Calculus III', subject: 'math' }]
    return {}
  }),
}))

function renderLayout() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Outlet />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('AppLayout', () => {
  afterEach(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY)
    document.documentElement.dataset.theme = 'light'
    document.documentElement.classList.remove('dark')
  })

  it('shows grouped navigation and persists the theme toggle', async () => {
    renderLayout()
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tutor' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByLabelText('Select course')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: /dark theme/i })[0])
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
