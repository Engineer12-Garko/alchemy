export const DERIVATION_TABLE_MARKDOWN = `I'm happy to walk through a derivation with you, but I need a little more information about which one you'd like to explore.

Here are a few common examples that students often ask about:

| Topic | Typical derivation you might want to see |
| --- | --- |
| **Calculus** | Derivative of \\(x^2\\) (using the limit definition) |
| **Algebra** | Solving a quadratic equation by completing the square |
| **Physics** | Obtaining the kinematic equation \\(v^2 = v_0^2 + 2a(x-x_0)\\) |
| **Statistics** | Deriving the formula for the sample variance \\(s^2\\) |
| **Linear algebra** | Showing that the inverse of a \\(2\\times2\\) matrix \\(\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}\\) is \\(\\frac{1}{ad-bc}\\begin{pmatrix}d&-b\\\\-c&a\\end{pmatrix}\\) (when \\(ad-bc\\neq0\\)) |

If any of these (or something else) matches the derivation you have in mind, let me know which one, and we can break it down step-by-step together.

**If you already have a specific passage or equation from your document**, just copy it into the chat.`

export const QUADRATIC_DISPLAY_MATH = `The quadratic formula is:

\\[
\\boxed{\\,x = \\frac{-b \\pm \\sqrt{\\,b^{2}-4ac\\,}}{2a}\\,}.
\\]

*(Write your answer below before scrolling on)*`

export const INLINE_LATEX_TOOLKIT = `Use \\(\\displaystyle\\frac12\\) with \\(\\bigl(x+1\\bigr)\\) and \\(\\left(a+b\\right)\\). Then \\(x=1\\quad\\Longrightarrow\\quad y=2\\), with thin spaces \\(a\\,b\\) and \\(c\\;d\\). Narrow no-break spaces can appear as \\(1\u202f234\\).`

export const POWER_AND_SUBSCRIPT_MATH = `The derivative of $x^2$ is $2x$. Then $2^{n+1}$ grows quickly, while $e^{-x}$ decays. Initial speed is $v_0$ and the previous term is $a_{n-1}$. Also \\(x^2\\) and \\(v_0\\).`

export const CHEMISTRY_MARKDOWN = `Water is \\ce{H2O} or $\\text{H}_2\\text{O}$. Carbon dioxide is $\\ce{CO2}$. Glucose is $\\text{C}_6\\text{H}_{12}\\text{O}_6$. The sulfate ion is $\\ce{SO4^{2-}}$. Combustion: $\\ce{2H2 + O2 -> 2H2O}$. Unicode formulas stay readable as H₂O, CO₂, C₆H₁₂O₆, and SO₄²⁻.`

export const STUDY_PROMPT_MARKDOWN = `**Step 1.** Read the identity.

---

1. Expand the square.
2. Isolate the linear term.
3. Complete the square.

*(Write your answer below before scrolling on)*`
