import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import AuthPage from './AuthPage'

const apiRequest = vi.fn()

vi.mock('../../services/api_client', () => ({
  apiRequest: (...args: unknown[]) => apiRequest(...args),
  saveAccessToken: vi.fn(),
}))

describe('AuthPage', () => {
  it('shows a visible error when sign-in fails', async () => {
    apiRequest.mockRejectedValueOnce(new Error('Email or password is incorrect'))
    render(
      <MemoryRouter>
        <AuthPage />
      </MemoryRouter>,
    )
    await userEvent.type(screen.getByLabelText(/email address/i), 'ada@example.com')
    await userEvent.type(screen.getByLabelText(/^password$/i), 'correct-horse')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect')
  })
})
