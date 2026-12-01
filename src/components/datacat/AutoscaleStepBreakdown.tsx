import { useState } from 'react'
import type { AutoscaleStep } from '../../lib/types.ts'
import '../../stylesheets/datacat/autoscale.css'
import '../../stylesheets/datacat/ingester.css'

interface Props {
  steps: AutoscaleStep[]
  longestGap: number
}

interface Phase {
  key: string
  label: string
  description: string
  seconds: (step: AutoscaleStep) => number | null
}

const PHASES: Phase[] = [
  { key: 'schedule', label: 'ECS scheduling', description: 'from the scale-out decision until ECS created the new tasks', seconds: (step) => step.schedulingSeconds },
  { key: 'start', label: 'Fargate provisioning', description: 'until the slowest new task was running: Fargate provisions its VM, attaches its network interface, pulls the image and starts the container', seconds: (step) => step.startingSeconds },
  { key: 'complete', label: 'Boot + AWS bookkeeping', description: 'until AWS marked the scale-out done: Puma boots in about 5 s and passes health checks, and AWS records the step about 65 s after the decision', seconds: (step) => step.completingSeconds },
  { key: 'wait', label: 'Waiting on next decision', description: 'until the alarm decided the next scale-out', seconds: (step) => step.waitingSeconds },
]

const TICK_SECONDS = 30

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  if (sorted.length % 2) {
    return sorted[middle]
  }

  return Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

function totalSeconds(step: AutoscaleStep) {
  return PHASES.reduce((sum, phase) => sum + (phase.seconds(step) ?? 0), 0)
}

function isTimed(step: AutoscaleStep) {
  return step.startingSeconds !== null
}

const AutoscaleStepBreakdown = ({ steps, longestGap }: Props) => {
  const [open, setOpen] = useState(false)

  if (!steps.length) {
    return null
  }

  const longest = Math.max(longestGap, ...steps.map(totalSeconds))
  const scaleSeconds = Math.max(TICK_SECONDS, Math.ceil(longest / TICK_SECONDS) * TICK_SECONDS)
  const ticks = Array.from({ length: scaleSeconds / TICK_SECONDS + 1 }, (_, index) => index * TICK_SECONDS)

  function renderKeyItem(phase: Phase) {
    const values = steps.map(phase.seconds).filter((value) => value !== null)

    return (
      <span key={phase.key} className="as-steps-key-item" title={phase.description}>
        <span className={`as-step-swatch ${phase.key}`} />
        {phase.label}
        {values.length > 0 && ` ~${median(values)} s`}
      </span>
    )
  }

  function renderSegment(step: AutoscaleStep, phase: Phase) {
    const seconds = phase.seconds(step)

    if (!seconds) {
      return null
    }

    return <span key={phase.key} className={`as-step-segment ${phase.key}`} style={{ width: `${(seconds / scaleSeconds) * 100}%` }} title={`${phase.label} · ${seconds} s, ${phase.description}`} />
  }

  function renderStep(step: AutoscaleStep, index: number) {
    const from = index === 0 ? 1 : steps[index - 1].tasks

    return (
      <div key={step.at} className="as-step-row">
        <span className="as-step-label">{from} → {step.tasks}</span>
        <span className="as-step-track">{PHASES.map((phase) => renderSegment(step, phase))}</span>
        <span className="as-step-total">{isTimed(step) ? `${totalSeconds(step)} s` : '-'}</span>
      </div>
    )
  }

  function renderBody() {
    if (!steps.some(isTimed)) {
      return <p>This run's task records weren't saved before a deploy replaced them, so its steps can't be split.</p>
    }

    return (
      <>
        <div className="as-steps-key">{PHASES.map(renderKeyItem)}</div>

        {steps.map(renderStep)}

        <div className="as-step-row" aria-hidden="true">
          <span />
          <span className="as-step-ticks">
            {ticks.map((tick) => (
              <span key={tick} style={{ left: `${(tick / scaleSeconds) * 100}%` }}>{tick} s</span>
            ))}
          </span>
          <span />
        </div>
      </>
    )
  }

  return (
    <div className="as-steps">
      <button type="button" className="ing-panel-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        Where each step's time goes
        <svg width="12" height="12" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg" className={`stats-v ${open ? 'open' : ''}`}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className={`as-collapse ${open ? 'open' : ''}`} inert={!open}>
        <div className="as-collapse-inner">{renderBody()}</div>
      </div>
    </div>
  )
}

export default AutoscaleStepBreakdown
