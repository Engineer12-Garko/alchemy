const FOLLOW_UPS_SENTINEL = '<<<FOLLOW_UPS>>>'
const JSON_ESCAPE_LATEX = new Set([
  'neq', 'ne', 'nu', 'nabla', 'neg', 'not', 'notin', 'newline', 'ni', 'nabla',
  'times', 'theta', 'tan', 'tanh', 'text', 'textbf', 'textit', 'textrm', 'texttt', 'tfrac', 'tilde', 'to', 'top', 'tau',
  'begin', 'beta', 'binom', 'boxed', 'bar', 'big', 'bigl', 'bigr', 'bigg', 'bmatrix', 'bullet', 'boldsymbol',
  'frac', 'forall',
  'right', 'rho', 'rangle', 'rceil', 'rfloor', 'rightarrow', 'Rightarrow',
])

function readIdentifier(text: string, start: number): string {
  let index = start
  while (index < text.length && /[A-Za-z]/.test(text[index] ?? '')) index += 1
  return text.slice(start, index)
}

function decodeJsonStringFragment(fragment: string): string {
  let out = ''
  let index = 0
  while (index < fragment.length) {
    const char = fragment[index]
    if (char !== '\\') {
      out += char
      index += 1
      continue
    }
    if (index + 1 >= fragment.length) break
    const next = fragment[index + 1]
    if (next === 'n' || next === 't' || next === 'b' || next === 'f' || next === 'r') {
      const identifier = readIdentifier(fragment, index + 1)
      if (JSON_ESCAPE_LATEX.has(identifier)) {
        out += `\\${identifier}`
        index += 1 + identifier.length
        continue
      }
      if (next === 'n') out += '\n'
      else if (next === 't') out += '\t'
      else if (next === 'r') out += '\r'
      else if (next === 'b') out += '\b'
      else out += '\f'
      index += 2
      continue
    }
    if (next === '"' || next === '\\' || next === '/') {
      out += next
      index += 2
      continue
    }
    out += `\\${next}`
    index += 2
  }
  return repairLatexControlChars(out)
}

function scanJsonString(raw: string, openQuoteIndex: number): { value: string; nextIndex: number } {
  let index = openQuoteIndex + 1
  const start = index
  while (index < raw.length) {
    if (raw[index] === '\\') {
      index += 2
      continue
    }
    if (raw[index] === '"') {
      return { value: decodeJsonStringFragment(raw.slice(start, index)), nextIndex: index + 1 }
    }
    index += 1
  }
  return { value: decodeJsonStringFragment(raw.slice(start)), nextIndex: raw.length }
}

function replaceCommandSuffix(text: string, prefix: string, suffix: string, replacement: string): string {
  let out = ''
  let index = 0
  const needle = `${prefix}${suffix}`
  while (index < text.length) {
    const found = text.indexOf(needle, index)
    if (found === -1) {
      out += text.slice(index)
      break
    }
    const after = text[found + needle.length] ?? ''
    out += text.slice(index, found)
    if (/[A-Za-z]/.test(after)) {
      out += needle
    } else {
      out += replacement
    }
    index = found + needle.length
  }
  return out
}

export function repairLatexControlChars(text: string): string {
  const repairs: Array<[string, string, string]> = [
    ['\u000c', 'rac', '\\frac'],
    ['\u0009', 'imes', '\\times'],
    ['\u0009', 'heta', '\\theta'],
    ['\u0009', 'ext', '\\text'],
    ['\u0008', 'egin', '\\begin'],
    ['\u0008', 'eta', '\\beta'],
    ['\u000d', 'ight', '\\right'],
    ['\n', 'eq', '\\neq'],
    ['\n', 'abla', '\\nabla'],
  ]
  return repairs.reduce((current, [prefix, suffix, replacement]) => (
    replaceCommandSuffix(current, prefix, suffix, replacement)
  ), text)
}

export function looksLikeTutorJsonEnvelope(text: string): boolean {
  const trimmed = text.trim()
  return /^\{\s*"reply"\s*:/.test(trimmed) || (trimmed.startsWith('{') && trimmed.includes('"reply"'))
}

export function salvageTutorReply(source: string): string {
  let text = source.replace(/\r\n/g, '\n').trim()
  if (text.includes(FOLLOW_UPS_SENTINEL)) {
    text = text.split(FOLLOW_UPS_SENTINEL)[0]?.trim() ?? text
  }
  if (!looksLikeTutorJsonEnvelope(text) && !/"reply"\s*:/.test(text)) {
    return repairLatexControlChars(text)
  }

  const match = /"reply"\s*:\s*"/.exec(text)
  if (match) {
    const scanned = scanJsonString(text, match.index + match[0].length - 1)
    if (scanned.value.trim()) return salvageTutorReply(scanned.value)
  }

  return repairLatexControlChars(
    text
      .replace(/^\{\s*"reply"\s*:\s*"?/, '')
      .replace(/"\s*,\s*"suggestions"\s*:\s*\[[\s\S]*$/, '')
      .replace(/"\s*}\s*$/, '')
      .trim(),
  )
}
