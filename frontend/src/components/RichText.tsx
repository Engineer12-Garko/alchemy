import Markdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import 'katex/dist/katex.min.css'
import './katexSetup'
import './rich-text.css'
import { prepareRichText } from './richTextPrepare'

const components: Components = {
  table: ({ children }) => (
    <div className="rich-text__table-wrap">
      <table>{children}</table>
    </div>
  ),
  a: ({ href, children }) => (
    <a href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  ),
}

const inlineComponents: Components = {
  ...components,
  p: ({ children }) => <>{children}</>,
  h1: ({ children }) => <strong>{children}</strong>,
  h2: ({ children }) => <strong>{children}</strong>,
  h3: ({ children }) => <strong>{children}</strong>,
  h4: ({ children }) => <strong>{children}</strong>,
  ul: ({ children }) => <>{children}</>,
  ol: ({ children }) => <>{children}</>,
  li: ({ children }) => <span>{children}</span>,
  blockquote: ({ children }) => <span>{children}</span>,
  pre: ({ children }) => <code>{children}</code>,
  hr: () => <span aria-hidden="true"> · </span>,
  table: ({ children }) => <span>{children}</span>,
  thead: ({ children }) => <>{children}</>,
  tbody: ({ children }) => <>{children}</>,
  tr: ({ children }) => <span>{children} </span>,
  th: ({ children }) => <span>{children} </span>,
  td: ({ children }) => <span>{children} </span>,
}

export default function RichText({ text, inline = false }: { text: string; inline?: boolean }) {
  const Wrapper = inline ? 'span' : 'div'
  return (
    <Wrapper className={inline ? 'rich-text rich-text--inline' : 'rich-text'}>
      <Markdown
        components={inline ? inlineComponents : components}
        rehypePlugins={[[rehypeKatex, { strict: 'ignore', throwOnError: false }]]}
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: true }]]}
      >
        {prepareRichText(text)}
      </Markdown>
    </Wrapper>
  )
}
