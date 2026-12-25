import { Fragment, type ReactNode } from 'react'

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\$[^$]+\$)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let index = 0
  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index))
    const token = match[0]
    const key = `${keyPrefix}-${index}`
    if (token.startsWith('**')) nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    else if (token.startsWith('`')) nodes.push(<code key={key}>{token.slice(1, -1)}</code>)
    else nodes.push(<code className="rich-math" key={key}>{token.slice(1, -1)}</code>)
    lastIndex = match.index + token.length
    index += 1
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex))
  return nodes
}

export default function RichText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/)
  return (
    <div className="rich-text">
      {blocks.map((block, blockIndex) => {
        const lines = block.split('\n')
        if (lines.every((line) => /^[-*]\s+/.test(line))) {
          return (
            <ul key={`block-${blockIndex}`}>
              {lines.map((line, lineIndex) => (
                <li key={`li-${blockIndex}-${lineIndex}`}>{renderInline(line.replace(/^[-*]\s+/, ''), `li-${blockIndex}-${lineIndex}`)}</li>
              ))}
            </ul>
          )
        }
        if (lines[0]?.startsWith('```')) {
          const code = lines.slice(1, lines[lines.length - 1]?.startsWith('```') ? -1 : undefined).join('\n')
          return <pre key={`block-${blockIndex}`}><code>{code}</code></pre>
        }
        if (/^#{1,3}\s+/.test(lines[0] ?? '')) {
          const heading = (lines[0] ?? '').replace(/^#{1,3}\s+/, '')
          return <h3 key={`block-${blockIndex}`}>{renderInline(heading, `h-${blockIndex}`)}</h3>
        }
        return (
          <p key={`block-${blockIndex}`}>
            {lines.map((line, lineIndex) => (
              <Fragment key={`line-${blockIndex}-${lineIndex}`}>
                {lineIndex > 0 && <br />}
                {renderInline(line, `p-${blockIndex}-${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}
