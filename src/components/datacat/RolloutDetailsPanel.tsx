import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import { CANARY_STEP, REPO_URL, describeShippedWith, secondsBetween, shortSha, shownSteps } from '../../lib/deploys.ts'
import { toDuration, toShortTime } from '../../lib/utils.ts'
import type { Deploy, DeployContext } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

interface Props {
  deploy: Deploy
  context: DeployContext
}

interface Verdict {
  swatch: string
  label: string
  answer: string
}

function describeRollout(deploy: Deploy, context: DeployContext): Verdict {
  switch (deploy.status) {
    case 'live':
    case 'verified':
    case 'broken':
      return { swatch: 'good', label: 'Live', answer: 'The new version booted next to the old one and started taking traffic once it was healthy. Then the old one drained and stopped.' }
    case 'deployed':
      return { swatch: 'none', label: 'Deployed', answer: 'This deployed before rollouts were timed, so only that it shipped is known.' }
    case 'deploying':
      return { swatch: 'pending', label: 'Rolling out', answer: "The new version has booted and ECS is replacing the old one. CI hasn't reported yet." }
    case 'stuck':
      return { swatch: 'critical', label: 'Never finished', answer: 'ECS was asked, but the old task was never replaced within 10 minutes, so the old version kept serving.' }
    case 'build_failed':
      return { swatch: 'critical', label: 'Build failed', answer: 'The deploy job failed before ECS was asked, so the old version kept serving.' }
    case 'not_deployed':
      return { swatch: 'none', label: "Didn't run", answer: `A newer push queued behind this one, so its deploy was cancelled. ${describeShippedWith(deploy, context.shippedWith)}` }
    case 'held':
      return { swatch: 'none', label: "Didn't run", answer: `CI held this push back, so it never deployed. ${describeShippedWith(deploy, context.shippedWith)}` }
  }
}

function commitLink(deploy: Deploy) {
  return (
    <a className="dp-link" href={`${REPO_URL}/commit/${deploy.sha}`} target="_blank" rel="noreferrer">
      {shortSha(deploy.sha)}
    </a>
  )
}

function rolloutRows(deploy: Deploy, context: DeployContext, timedSteps: boolean): DetailRow[] {
  const rows: DetailRow[] = []

  if (deploy.liveAt !== null) {
    const afterPush = secondsBetween(deploy.pushedAt, deploy.liveAt)
    rows.push({ label: 'Live', value: afterPush === null ? toShortTime(deploy.liveAt) : `${toShortTime(deploy.liveAt)}, ${toDuration(afterPush)} after the push` })
  }

  if (deploy.bootedAt !== null && deploy.liveAt !== null) {
    rows.push({ label: 'New version booted', value: `${toDuration(secondsBetween(deploy.deployStartedAt, deploy.bootedAt))} after ECS was asked` })
    rows.push({ label: 'Both versions running', value: toDuration(secondsBetween(deploy.bootedAt, deploy.liveAt)) })
  }

  if (deploy.liveAt !== null) {
    const replacedBy = context.replacedBy

    rows.push({ label: 'Replaced', value: context.replaced === null ? '-' : commitLink(context.replaced) })
    rows.push({
      label: 'Served until',
      value: replacedBy?.liveAt ? <>{toShortTime(replacedBy.liveAt)}, when {commitLink(replacedBy)} took over</> : 'Still serving',
    })
  }

  if (!timedSteps && deploy.buildSeconds !== null) {
    rows.push({ label: 'Build and push the image', value: toDuration(deploy.buildSeconds) })
  }

  if (deploy.runId !== null && !timedSteps) {
    rows.push({ label: 'CI run', value: <a className="dp-link" href={`${REPO_URL}/actions/runs/${deploy.runId}`} target="_blank" rel="noreferrer">GitHub Actions</a> })
  }

  return rows
}

const RolloutDetailsPanel = ({ deploy, context }: Props) => {
  const verdict = describeRollout(deploy, context)
  const { details } = useDeployDetails(deploy.sha)
  const job = details?.jobs.find((candidate) => candidate.stage === 'deploy') ?? null
  const steps = job === null ? [] : shownSteps(job.steps).filter((step) => step.name !== CANARY_STEP)
  const rows = rolloutRows(deploy, context, steps.length > 0)

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        <p className="dc-detail-item">
          <span className="uptime-job-entry">
            <span className={`uptime-swatch ${verdict.swatch}`} />
          </span>
          <span>{verdict.label}</span>
        </p>
        <p className="dp-answer">{verdict.answer}</p>

        {rows.length > 0 && (
          <>
            <hr className="dc-detail-divider" />
            <DetailRows rows={rows} />
          </>
        )}

        {job !== null && deploy.runId !== null && steps.length > 0 && (
          <>
            <hr className="dc-detail-divider" />
            <DeploySteps runId={deploy.runId} job={job} steps={steps} />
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
