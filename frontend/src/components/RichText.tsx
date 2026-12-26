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

export default function RichText({ text }: { text: string }) {
  return (
    <div className="rich-text">
      <Markdown
        components={components}
        rehypePlugins={[[rehypeKatex, { strict: 'ignore', throwOnError: false }]]}
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: true }]]}
      >
        {prepareRichText(text)}
      </Markdown>
    </div>
  )
}
