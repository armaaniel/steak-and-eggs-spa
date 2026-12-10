import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import { CANARY_STEP, REPO_URL, secondsBetween, shownSteps } from '../../lib/deploys.ts'
import { toDuration, toShortTime } from '../../lib/utils.ts'
import type { Deploy } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

interface Props {
  deploy: Deploy
}

interface Verdict {
  swatch: string
  label: string
  note?: string
}

function describeRollout(deploy: Deploy): Verdict {
  switch (deploy.status) {
    case 'live':
    case 'verified':
    case 'broken':
      return { swatch: 'good', label: 'Live' }
    case 'deployed':
      return { swatch: 'none', label: 'Deployed', note: 'Recorded before rollouts were timed.' }
    case 'deploying':
      return { swatch: 'pending', label: 'Rolling out', note: "The new task has booted. CI hasn't reported yet." }
    case 'stuck':
      return { swatch: 'critical', label: 'Never finished', note: 'ECS was asked, but the old task was never replaced within 10 minutes. The old version kept serving.' }
    case 'build_failed':
      return { swatch: 'critical', label: 'Build failed', note: 'The deploy job failed before ECS was asked.' }
    case 'not_deployed':
    case 'held':
      return { swatch: 'none', label: "Didn't run" }
  }
}

function describeTime(at: string | null) {
  return at === null ? '-' : toShortTime(at)
}

function phaseRows(deploy: Deploy): DetailRow[] {
  const rows: DetailRow[] = [{ label: 'Build and push the image', value: toDuration(deploy.buildSeconds) }]

  if (deploy.bootedAt === null) {
    rows.push({ label: 'Roll out', value: toDuration(secondsBetween(deploy.deployStartedAt, deploy.liveAt)) })
    return rows
  }

  rows.push({ label: 'Boot the new task', value: toDuration(secondsBetween(deploy.deployStartedAt, deploy.bootedAt)) })
  rows.push({ label: 'Replace the old task', value: toDuration(secondsBetween(deploy.bootedAt, deploy.liveAt)) })

  return rows
}

const RolloutDetailsPanel = ({ deploy }: Props) => {
  const verdict = describeRollout(deploy)
  const { details } = useDeployDetails(deploy.sha)
  const job = details?.jobs.find((candidate) => candidate.stage === 'deploy') ?? null

  const times: DetailRow[] = [
    { label: 'ECS asked', value: describeTime(deploy.deployStartedAt) },
    { label: 'First task booted', value: describeTime(deploy.bootedAt) },
    { label: 'Rollout finished', value: describeTime(deploy.liveAt) },
  ]

  if (deploy.runId !== null && job === null) {
    times.push({ label: 'CI run', value: <a className="dp-link" href={`${REPO_URL}/actions/runs/${deploy.runId}`} target="_blank" rel="noreferrer">GitHub Actions</a> })
  }

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        <p className="dc-detail-item">
          <span className="uptime-job-entry">
            <span className={`uptime-swatch ${verdict.swatch}`} />
          </span>
          <span>{verdict.label}</span>
        </p>
        {verdict.note && <p className="dc-detail-muted">{verdict.note}</p>}

        <hr className="dc-detail-divider" />

        <DetailRows rows={phaseRows(deploy)} />

        <hr className="dc-detail-divider" />

        <DetailRows rows={times} />

        {job !== null && deploy.runId !== null && (
          <>
            <hr className="dc-detail-divider" />
            <DeploySteps runId={deploy.runId} job={job} steps={shownSteps(job.steps).filter((step) => step.name !== CANARY_STEP)} />
          </>
        )}

        {deploy.deployFailure !== null && (
          <>
            <hr className="dc-detail-divider" />
            <DeployFailureOutput output={deploy.deployFailure} />
          </>
        )}
      </div>
    </div>
  )
}

export default RolloutDetailsPanel
