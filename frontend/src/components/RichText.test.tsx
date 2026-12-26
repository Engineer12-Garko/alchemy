import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import RichText from './RichText'
import {
  CHEMISTRY_MARKDOWN,
  DERIVATION_TABLE_MARKDOWN,
  INLINE_LATEX_TOOLKIT,
  POWER_AND_SUBSCRIPT_MATH,
  QUADRATIC_DISPLAY_MATH,
  STUDY_PROMPT_MARKDOWN,
} from './richTextFixtures'
import { escapeCurrencyDollars, prepareRichText, rewriteLatexBracketDelimiters, wrapBareMhchemCommands } from './richTextPrepare'

function visibleText(container: HTMLElement): string {
  const clone = container.cloneNode(true) as HTMLElement
  clone.querySelectorAll('.katex-mathml, annotation').forEach((node) => node.remove())
  return clone.textContent ?? ''
}

function expectNoRawMarkup(container: HTMLElement) {
  const visible = visibleText(container)
  expect(visible).not.toMatch(/\\\(|\\\)|\\\[|\\\]/)
  expect(visible).not.toContain('\\frac')
  expect(visible).not.toContain('\\boxed')
  expect(visible).not.toContain('\\begin{pmatrix}')
  expect(visible).not.toMatch(/\|\s*Topic\s*\|/)
  expect(visible).not.toContain('|---|')
  expect(visible).not.toContain('| --- |')
}

describe('prepareRichText', () => {
  it('rewrites both paren and bracket LaTeX delimiters', () => {
    expect(rewriteLatexBracketDelimiters('Solve \\(x^2\\) now')).toBe('Solve $x^2$ now')
    expect(rewriteLatexBracketDelimiters('\\[\nx+1\n\\]')).toBe('$$\nx+1\n$$')
  })

  it('escapes currency dollars without eating math that starts with a digit', () => {
    expect(escapeCurrencyDollars('The book costs $50 and $60.')).toBe('The book costs \\$50 and \\$60.')
    expect(escapeCurrencyDollars('Evaluate $2x+1$ at $x=3$.')).toBe('Evaluate $2x+1$ at $x=3$.')
    expect(escapeCurrencyDollars('Display $$50$$ stays math.')).toBe('Display $$50$$ stays math.')
  })

  it('leaves LaTeX delimiters inside fenced code unchanged', () => {
    const source = '```\n\\(x^2\\)\n```'
    expect(prepareRichText(source)).toBe(source)
  })

  it('wraps bare mhchem commands without double-wrapping delimited chemistry', () => {
    expect(wrapBareMhchemCommands('Water is \\ce{H2O}.')).toBe('Water is $\\ce{H2O}$.')
    expect(wrapBareMhchemCommands('Water is $\\ce{H2O}$.')).toBe('Water is $\\ce{H2O}$.')
    expect(wrapBareMhchemCommands('Sulfate is \\ce{SO4^{2-}}.')).toBe('Sulfate is $\\ce{SO4^{2-}}$.')
  })
})

describe('RichText', () => {
  it('renders markdown emphasis, code, lists, and fenced blocks', () => {
    const { container } = render(
      <RichText text={'Use **chain rule** and *care*.\n\n- First branch\n- Second branch\n\n1. Alpha\n2. Beta\n\n`dz/dt`\n\n```\nprint(1)\n```'} />,
    )
    expect(container.querySelector('strong')?.textContent).toBe('chain rule')
    expect(container.querySelector('em')?.textContent).toBe('care')
    expect(container.querySelectorAll('ul li')).toHaveLength(2)
    expect(container.querySelectorAll('ol li')).toHaveLength(2)
    expect(container.querySelector('code')?.textContent).toBe('dz/dt')
    expect(container.querySelector('pre code')?.textContent).toContain('print(1)')
  })

  it('renders the live tutor derivation table with inline math and matrices', () => {
    const { container } = render(<RichText text={DERIVATION_TABLE_MARKDOWN} />)
    const table = container.querySelector('table')
    expect(table).not.toBeNull()
    expect(table?.querySelectorAll('th')).toHaveLength(2)
    expect(table?.querySelectorAll('tbody tr')).toHaveLength(5)
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(6)
    expect(container.querySelector('.rich-text__table-wrap')).not.toBeNull()
    expect(visibleText(container)).toContain('Linear algebra')
    expect(visibleText(container)).toContain('Calculus')
    expectNoRawMarkup(container)
  })

  it('renders inline and display math in both paren/bracket and dollar formats', () => {
    const { container } = render(
      <RichText
        text={'Inline \\(x^2\\) and $y^2$.\n\n$$\na+b\n$$\n\n\\[\nc+d\n\\]'}
      />,
    )
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(4)
    expect(container.querySelectorAll('.katex-display').length).toBeGreaterThanOrEqual(2)
    expectNoRawMarkup(container)
  })

  it('renders the live quadratic display block with boxed fractions', () => {
    const { container } = render(<RichText text={QUADRATIC_DISPLAY_MATH} />)
    expect(container.querySelector('.katex-display')).not.toBeNull()
    expect(container.querySelector('.katex')).not.toBeNull()
    expect(container.querySelector('em')?.textContent).toMatch(/Write your answer below/)
    expectNoRawMarkup(container)
  })

  it('renders displaystyle, sizing delimiters, frac12, implies, spacing, and narrow no-break spaces', () => {
    const { container } = render(<RichText text={INLINE_LATEX_TOOLKIT} />)
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(6)
    expectNoRawMarkup(container)
    expect(visibleText(container)).not.toContain('\\displaystyle')
    expect(visibleText(container)).not.toContain('\\bigl')
    expect(visibleText(container)).not.toContain('\\left')
    expect(visibleText(container)).not.toContain('\\quad')
  })

  it('keeps currency amounts as plain text', () => {
    const { container } = render(<RichText text="The workbook costs $50 and the kit costs $19.99." />)
    expect(container.querySelector('.katex')).toBeNull()
    expect(visibleText(container)).toContain('$50')
    expect(visibleText(container)).toContain('$19.99')
  })

  it('renders horizontal rules, italic prompts, bold labels, and numbered lists', () => {
    const { container } = render(<RichText text={STUDY_PROMPT_MARKDOWN} />)
    expect(container.querySelector('hr')).not.toBeNull()
    expect(container.querySelector('strong')?.textContent).toBe('Step 1.')
    expect(container.querySelector('em')?.textContent).toMatch(/Write your answer below/)
    expect(container.querySelectorAll('ol li')).toHaveLength(3)
    expect(visibleText(container)).not.toContain('---')
    expect(visibleText(container)).not.toContain('**Step 1.**')
  })

  it('renders powers, exponents, and math subscripts', () => {
    const { container } = render(<RichText text={POWER_AND_SUBSCRIPT_MATH} />)
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(6)
    expect(visibleText(container)).not.toContain('x^2')
    expect(visibleText(container)).not.toContain('2^{n+1}')
    expect(visibleText(container)).not.toContain('e^{-x}')
    expect(visibleText(container)).not.toContain('v_0')
    expect(visibleText(container)).not.toContain('a_{n-1}')
    expectNoRawMarkup(container)
  })

  it('renders chemistry formulas, reactions, ionic charges, and unicode subscripts', () => {
    const { container } = render(<RichText text={CHEMISTRY_MARKDOWN} />)
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(5)
    const visible = visibleText(container)
    expect(visible).not.toContain('\\ce')
    expect(visible).not.toContain('\\text')
    expect(visible).not.toContain('H_2')
    expect(visible).toContain('H₂O')
    expect(visible).toContain('CO₂')
    expect(visible).toContain('C₆H₁₂O₆')
    expect(visible).toContain('SO₄²⁻')
    expectNoRawMarkup(container)
  })

  it('does not leak raw encoded syntax from mixed tutor markdown', () => {
    const { container } = render(
      <RichText text={`${DERIVATION_TABLE_MARKDOWN}\n\n${QUADRATIC_DISPLAY_MATH}\n\n${INLINE_LATEX_TOOLKIT}\n\n${STUDY_PROMPT_MARKDOWN}`} />,
    )
    expect(container.querySelector('table')).not.toBeNull()
    expect(container.querySelector('.katex-display')).not.toBeNull()
    expectNoRawMarkup(container)
  })

  it('renders inline math and chemistry without block wrappers', () => {
    const { container } = render(
      <button type="button">
        <RichText inline text={'Explain why the substitution $x = y + \\frac{b}{4a}$ removes the cubic term. Water is \\ce{H2O}.'} />
      </button>,
    )
    const button = container.querySelector('button')
    expect(button).not.toBeNull()
    expect(button?.querySelector('.katex')).not.toBeNull()
    expect(button?.querySelector('p, div')).toBeNull()
    expect(button?.querySelector('.rich-text--inline')).not.toBeNull()
    const visible = visibleText(button as HTMLElement)
    expect(visible).not.toContain('\\frac')
    expect(visible).not.toContain('\\ce')
    expect(visible).not.toContain('$')
    expect(visible).toContain('Explain why the substitution')
  })
})
