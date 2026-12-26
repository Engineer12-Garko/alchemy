import { salvageTutorReply } from './tutorReplySalvage'

const LATEX_INLINE_DELIMITER = /\\{1,2}\(([^\n]+?)\\{1,2}\)/g
const LATEX_DISPLAY_DELIMITER = /\\{1,2}\[([\s\S]+?)\\{1,2}\]/g
const LATEX_SYNTAX = /\\[a-zA-Z]|[_^{}]/
const BLANK_LINE = /\n[ \t]*\n/
const ADJACENT_WORDS = /[A-Za-z]{2,}\s+[A-Za-z]{2,}/
const TRAILING_OPERATOR = /[-+*/=<>,;:([\u2013\u2014\u2212]$/
const CODE_PLACEHOLDER = /@@ALCHEMY_CODE_SLOT_(\d+)@@/g
const MATH_LIKE = /[0-9=+\-*/^_<>]|\\[A-Za-z]|[α-ωΑ-Ω]/

function protectCode(text: string): { text: string; slots: string[] } {
  const slots: string[] = []
  const protectedText = text.replace(/```[\s\S]*?```|`[^`\n]+`/g, (block) => {
    slots.push(block)
    return `@@ALCHEMY_CODE_SLOT_${slots.length - 1}@@`
  })
  return { text: protectedText, slots }
}

function restoreCode(text: string, slots: string[]): string {
  return text.replace(CODE_PLACEHOLDER, (_, index: string) => slots[Number(index)] ?? '')
}

export function rewriteLatexBracketDelimiters(text: string): string {
  return text
    .replace(LATEX_DISPLAY_DELIMITER, (_, body: string) => `$$\n${body.trim()}\n$$`)
    .replace(LATEX_INLINE_DELIMITER, (_, body: string) => `$${body.trim()}$`)
}

function matchingBraceEnd(text: string, openIndex: number): number {
  let depth = 0
  for (let index = openIndex; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (char === '{') depth += 1
    if (char === '}') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

export function wrapBareMhchemCommands(text: string): string {
  let out = ''
  let index = 0
  let inInlineMath = false
  let inDisplayMath = false

  while (index < text.length) {
    if (text[index] === '\\' && text[index + 1] === '$') {
      out += '\\$'
      index += 2
      continue
    }
    if (text.startsWith('$$', index)) {
      inDisplayMath = !inDisplayMath
      out += '$$'
      index += 2
      continue
    }
    if (text[index] === '$' && !inDisplayMath) {
      inInlineMath = !inInlineMath
      out += '$'
      index += 1
      continue
    }

    const command = text.startsWith('\\ce{', index)
      ? '\\ce'
      : text.startsWith('\\pu{', index)
        ? '\\pu'
        : null
    if (command && !inInlineMath && !inDisplayMath) {
      const openIndex = index + command.length
      const closeIndex = matchingBraceEnd(text, openIndex)
      if (closeIndex !== -1) {
        out += `$${text.slice(index, closeIndex + 1)}$`
        index = closeIndex + 1
        continue
      }
    }

    out += text[index]
    index += 1
  }

  return out
}

function runLength(text: string, start: number, char: string): number {
  let length = 0
  while (text[start + length] === char) length += 1
  return length
}

function codeSpanEnd(text: string, start: number): number {
  const fence = '`'.repeat(runLength(text, start, '`'))
  const closed = text.indexOf(fence, start + fence.length)
  return closed === -1 ? -1 : closed + fence.length
}

function findClosingDollar(text: string, openIndex: number): number {
  let index = openIndex + 1
  while (index < text.length) {
    const char = text[index]
    if (char === '$') return index
    if (char === '\\') index += 2
    else if (char === '`') {
      const end = codeSpanEnd(text, index)
      index = end === -1 ? index + runLength(text, index, '`') : end
    } else index += 1
  }
  return -1
}

function endsMidSentence(body: string): boolean {
  return /\s$/.test(body) && !/^\s/.test(body)
}

function endsOnOperator(body: string): boolean {
  return TRAILING_OPERATOR.test(body)
}

function looksLikeProse(body: string): boolean {
  const trimmed = body.trim()
  if (!trimmed || MATH_LIKE.test(trimmed) || LATEX_SYNTAX.test(trimmed)) return false
  return ADJACENT_WORDS.test(trimmed)
}

function isMathBody(body: string): boolean {
  if (body.length === 0) return false
  if (BLANK_LINE.test(body)) return false
  if (endsMidSentence(body) || endsOnOperator(body)) return false
  if (looksLikeProse(body)) return false
  if (LATEX_SYNTAX.test(body)) return true
  return !ADJACENT_WORDS.test(body)
}

export function normalizeSpacedDollarMath(text: string): string {
  return text
    .replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (_, body: string) => `$$\n${body.trim()}\n$$`)
    .replace(/(^|[^$])\$\s+([^$\n]+?)\s+\$(?!\$)/g, (_, prefix: string, body: string) => `${prefix}$${body.trim()}$`)
    .replace(/(^|[^$])\$\s+([^$\n]+?)\$(?!\$)/g, (_, prefix: string, body: string) => `${prefix}$${body.trim()}$`)
    .replace(/(^|[^$])\$([^$\n]+?)\s+\$(?!\$)/g, (_, prefix: string, body: string) => `${prefix}$${body.trim()}$`)
}

export function isolateDisplayMath(text: string): string {
  return text.replace(/([^\n])\$\$/g, '$1\n$$').replace(/\$\$([^\n])/g, '$$\n$1')
}

function opensCurrencyAmount(text: string, index: number): boolean {
  return /\d/.test(text[index + 1] ?? '')
}

function endOfVerbatimRun(text: string, index: number): number {
  const char = text[index]
  if (char === '\\') return Math.min(index + 2, text.length)
  if (char === '`') {
    const end = codeSpanEnd(text, index)
    return end === -1 ? index + runLength(text, index, '`') : end
  }
  if (char !== '$') return index + 1

  const dollars = runLength(text, index, '$')
  if (dollars >= 2) return index + dollars

  const close = findClosingDollar(text, index)
  const opensMath =
    close !== -1 &&
    !opensCurrencyAmount(text, close) &&
    isMathBody(text.slice(index + 1, close))
  return opensMath ? close + 1 : index
}

export function escapeCurrencyDollars(text: string): string {
  let out = ''
  let index = 0

  while (index < text.length) {
    const verbatimEnd = endOfVerbatimRun(text, index)
    if (verbatimEnd > index) {
      out += text.slice(index, verbatimEnd)
      index = verbatimEnd
      continue
    }
    if (opensCurrencyAmount(text, index)) {
      out += '\\$'
    } else {
      const close = findClosingDollar(text, index)
      const body = close === -1 ? text.slice(index + 1) : text.slice(index + 1, close)
      out += looksLikeProse(body) || close === -1 ? '\\$' : '$'
    }
    index += 1
  }

  return out
}

function escapeMathPipes(segment: string): string {
  return segment.replace(/\|/g, '\\|')
}

export function escapeTableMathPipes(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (!line.includes('|') || !line.includes('$')) return line
      return line.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, (math) => escapeMathPipes(math))
    })
    .join('\n')
}

export function prepareRichText(source: string): string {
  const salvaged = salvageTutorReply(source)
  const normalized = salvaged.replace(/\r\n/g, '\n')
  const { text, slots } = protectCode(normalized)
  const prepared = escapeTableMathPipes(
    wrapBareMhchemCommands(
      escapeCurrencyDollars(
        isolateDisplayMath(normalizeSpacedDollarMath(rewriteLatexBracketDelimiters(text))),
      ),
    ),
  )
  return restoreCode(prepared, slots)
}
