import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import RichText from './RichText'

describe('RichText', () => {
  it('renders markdown emphasis, code, and lists', () => {
    render(<RichText text={'Use **chain rule**.\n\n- First branch\n- Second branch\n\n`dz/dt`'} />)
    expect(screen.getByText('chain rule')).toBeInTheDocument()
    expect(screen.getByText('First branch')).toBeInTheDocument()
    expect(screen.getByText('dz/dt')).toBeInTheDocument()
  })
})
