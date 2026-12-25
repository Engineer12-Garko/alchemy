import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import ConceptExplainer from './ConceptExplainer'

describe('ConceptExplainer', () => {
  it('lets the learner step through a visual walkthrough', async () => {
    render(
      <ConceptExplainer
        explainer={{
          id: 'limits',
          concept: 'Limits',
          title: 'Rewrite before substituting',
          widget: 'steps',
          summary: 'A hole can still have a limit.',
          steps: [
            { id: 'factor', title: 'Factor', detail: 'Factor the numerator.' },
            { id: 'limit', title: 'Take the limit', detail: 'The value approaches 2.' },
          ],
        }}
      />,
    )
    expect(screen.getByText('Factor the numerator.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /next step/i }))
    expect(screen.getByText('The value approaches 2.')).toBeInTheDocument()
  })
})
