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

  it('typesets math in explainer titles and step buttons', () => {
    const { container } = render(
      <ConceptExplainer
        explainer={{
          id: 'quartics',
          concept: 'Quartics',
          title: 'Depress with $x = y + \\frac{b}{4a}$',
          widget: 'steps',
          summary: 'Remove the cubic term first.',
          steps: [
            { id: 'sub', title: 'Use $x = y + \\frac{b}{4a}$', detail: 'Shift the variable.' },
          ],
        }}
      />,
    )
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2)
    const clone = container.cloneNode(true) as HTMLElement
    clone.querySelectorAll('.katex-mathml, annotation').forEach((node) => node.remove())
    expect(clone.textContent).not.toContain('\\frac')
    expect(clone.textContent).not.toContain('$')
    const stepButton = screen.getByRole('button', { name: /use/i })
    expect(stepButton.querySelector('p, div')).toBeNull()
  })
})
