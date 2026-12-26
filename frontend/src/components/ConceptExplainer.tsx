import { useMemo, useState } from 'react'
import RichText from './RichText'

export interface ExplainerStep {
  id: string
  title: string
  detail: string
}

export interface ExplainerGraph {
  nodes: { id: string; label: string }[]
  edges: { from: string; to: string }[]
}

export interface ExplainerData {
  id: string
  concept: string
  title: string
  widget: 'graph' | 'steps' | 'slider'
  summary: string
  steps: ExplainerStep[]
  graph?: ExplainerGraph
}

export default function ConceptExplainer({ explainer }: { explainer: ExplainerData }) {
  const [stepIndex, setStepIndex] = useState(0)
  const [slider, setSlider] = useState(1)
  const current = explainer.steps[stepIndex]
  const derived = useMemo(() => {
    if (explainer.id === 'partial-derivatives') return `∂z/∂x = ${2 * slider}`
    if (explainer.id === 'newtons-laws') return `a = ${(10 / Math.max(slider, 1)).toFixed(1)} m/s²`
    if (explainer.id === 'multivariable-chain-rule') return `s = ${slider.toFixed(1)} · both branches active`
    return current?.detail ?? ''
  }, [current?.detail, explainer.id, slider])

  return (
    <section className="concept-explainer" aria-label={`${explainer.concept} explainer`}>
      <header>
        <p className="concept-explainer__eyebrow">Interactive explainer</p>
        <h3><RichText inline text={explainer.title} /></h3>
        <RichText text={explainer.summary} />
      </header>

      {explainer.widget === 'graph' && explainer.graph && (
        <svg className="concept-explainer__graph" viewBox="0 0 320 180" role="img" aria-label="Dependency graph">
          {explainer.graph.edges.map((edge) => {
            const positions: Record<string, { x: number; y: number }> = {
              s: { x: 160, y: 32 },
              x: { x: 80, y: 90 },
              y: { x: 240, y: 90 },
              z: { x: 160, y: 148 },
            }
            const from = positions[edge.from] ?? { x: 40, y: 40 }
            const to = positions[edge.to] ?? { x: 40, y: 120 }
            return <line key={`${edge.from}-${edge.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
          })}
          {explainer.graph.nodes.map((node) => {
            const positions: Record<string, { x: number; y: number }> = {
              s: { x: 160, y: 32 },
              x: { x: 80, y: 90 },
              y: { x: 240, y: 90 },
              z: { x: 160, y: 148 },
            }
            const point = positions[node.id] ?? { x: 40, y: 40 }
            return (
              <g key={node.id}>
                <circle cx={point.x} cy={point.y} r="20" />
                <foreignObject height="28" width="56" x={point.x - 28} y={point.y - 14}>
                  <div className="concept-explainer__node-label">
                    <RichText inline text={node.label} />
                  </div>
                </foreignObject>
              </g>
            )
          })}
        </svg>
      )}

      {(explainer.widget === 'slider' || explainer.widget === 'graph') && (
        <label className="concept-explainer__slider">
          {explainer.id === 'multivariable-chain-rule' ? 'Move s' : 'Adjust the highlighted value'}
          <input
            aria-label="Explainer slider"
            max={4}
            min={1}
            onChange={(event) => setSlider(Number(event.target.value))}
            step={0.1}
            type="range"
            value={slider}
          />
          <strong>{derived}</strong>
        </label>
      )}

      <ol className="concept-explainer__steps">
        {explainer.steps.map((step, index) => (
          <li className={index === stepIndex ? 'is-active' : ''} key={step.id}>
            <button onClick={() => setStepIndex(index)} type="button"><RichText inline text={step.title} /></button>
            {index === stepIndex && <RichText text={step.detail} />}
          </li>
        ))}
      </ol>
      <div className="concept-explainer__nav">
        <button disabled={stepIndex === 0} onClick={() => setStepIndex((value) => value - 1)} type="button">Previous step</button>
        <button disabled={stepIndex >= explainer.steps.length - 1} onClick={() => setStepIndex((value) => value + 1)} type="button">Next step</button>
      </div>
    </section>
  )
}
