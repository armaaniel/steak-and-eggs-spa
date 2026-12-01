import type { AutoscaleStep } from '../../lib/types.ts'
import '../../stylesheets/datacat/autoscale.css'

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
  { key: 'schedule', label: 'Scheduling', description: 'from the scale-out decision until ECS created the new tasks', seconds: (step) => step.schedulingSeconds },
  { key: 'start', label: 'Task start', description: 'until the slowest new task was running: Fargate provisioning, the image pull and container start', seconds: (step) => step.startingSeconds },
  { key: 'complete', label: 'Completing', description: 'until AWS marked the scale-out complete', seconds: (step) => step.completingSeconds },
  { key: 'wait', label: 'Waiting on the trigger', description: 'until the alarm decided the next scale-out', seconds: (step) => step.waitingSeconds },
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

  if (!steps.some(isTimed)) {
    return (
      <div className="as-steps">
        <p className="as-steps-title">Where each step's time goes</p>
        <p>This run's task records weren't saved before a deploy replaced them, so its steps can't be split.</p>
      </div>
    )
  }

  return (
    <div className="as-steps">
      <p className="as-steps-title">Where each step's time goes</p>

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

      {steps.some((step) => step.runningFromLogs) && (
        <p className="as-steps-note">This run's ECS task records were overwritten, so task start ends at each new task's first log line, within a few seconds of when ECS saw it running.</p>
      )}
    </div>
  )
}

export default AutoscaleStepBreakdown
