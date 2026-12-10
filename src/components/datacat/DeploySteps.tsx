import { jobUrl, stepLabel } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { DeployJob, DeployStep } from '../../lib/types.ts'
import '../../stylesheets/datacat/deploys.css'

interface Props {
  runId: string
  job: DeployJob
  steps: DeployStep[]
  showWait?: boolean
}

function describeStep(step: DeployStep) {
  if (step.conclusion === 'skipped') {
    return 'Skipped'
  }

  return step.conclusion === 'failure' ? `Failed after ${toDuration(step.seconds)}` : toDuration(step.seconds)
}

const DeploySteps = ({ runId, job, steps, showWait = true }: Props) => (
  <div className="dp-steps">
    <p className="dp-steps-label">What happened</p>
    <ol className="dp-step-list">
      {showWait && job.queuedSeconds !== null && (
        <li className="dp-step-row">
          <span className="dc-detail-muted">Wait for a runner</span>
          <span className="dp-step-row-time">{toDuration(job.queuedSeconds)}</span>
        </li>
      )}
      {steps.map((step) => (
        <li key={step.number} className="dp-step-row">
          <a className="dp-link" href={jobUrl(runId, job, step)} target="_blank" rel="noreferrer">
            {stepLabel(step.name)}
          </a>
          <span className={`dp-step-row-time ${step.conclusion === 'failure' ? 'fail' : ''}`}>{describeStep(step)}</span>
        </li>
      ))}
    </ol>
    <a className="dp-link" href={jobUrl(runId, job)} target="_blank" rel="noreferrer">
      Open this job on GitHub
    </a>
  </div>
)

export default DeploySteps
