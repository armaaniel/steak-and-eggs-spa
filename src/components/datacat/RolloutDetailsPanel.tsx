import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import ShippedWith from './ShippedWith'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import { REPO_URL, SHIPPED_LATER, rolloutSteps, secondsBetween, shortSha } from '../../lib/deploys.ts'
import { toDuration, toShortTime } from '../../lib/utils.ts'
import type { Deploy, DeployContext } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

interface Props {
  deploy: Deploy
  context: DeployContext
  selectPush: (sha: string) => void
}

interface Verdict {
  swatch: string
  label: string
  answer: string | null
}

function describeRollout(deploy: Deploy): Verdict {
  switch (deploy.status) {
    case 'live':
    case 'verified':
    case 'broken':
      return { swatch: 'good', label: 'Live', answer: null }
    case 'deployed':
      return { swatch: 'none', label: 'Deployed', answer: 'This deployed before rollouts were timed, so only that it shipped is known.' }
    case 'checking':
      return { swatch: 'none', label: 'Not yet', answer: 'The scan and the tests are still running. The deploy starts once both pass.' }
    case 'deploying':
      return deploy.bootedAt === null
        ? { swatch: 'pending', label: 'Deploying', answer: 'Both checks passed. The deploy job builds the image, pushes it, and asks ECS to start the new version next to the old one.' }
        : { swatch: 'pending', label: 'Rolling out', answer: 'The new version has booted next to the old one. Once it passes its health checks, ECS drains the old one and stops it.' }
    case 'stuck':
      return { swatch: 'critical', label: 'Never finished', answer: 'ECS was asked, but the old task was never replaced within 10 minutes, so the old version kept serving.' }
    case 'build_failed':
      return { swatch: 'critical', label: 'Build failed', answer: 'The deploy job failed before ECS was asked, so the old version kept serving.' }
    case 'not_deployed':
      return { swatch: 'none', label: "Didn't run", answer: 'A newer push queued behind this one, so its deploy was cancelled.' }
    case 'held':
      return { swatch: 'none', label: "Didn't run", answer: 'CI held this push back, so it never deployed.' }
  }
}

function commitLink(deploy: Deploy) {
  return (
    <a className="dp-link" href={`${REPO_URL}/commit/${deploy.sha}`} target="_blank" rel="noreferrer">
      {shortSha(deploy.sha)}
    </a>
  )
}

function pushLink(deploy: Deploy, selectPush: (sha: string) => void) {
  return (
    <button type="button" className="dp-link dp-link-button" onClick={() => selectPush(deploy.sha)}>
      {shortSha(deploy.sha)}
    </button>
  )
}

function rolloutRows(deploy: Deploy, context: DeployContext, timedSteps: boolean, selectPush: (sha: string) => void): DetailRow[] {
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

    rows.push({ label: 'Replaced', value: context.replaced === null ? '-' : pushLink(context.replaced, selectPush) })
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

const RolloutDetailsPanel = ({ deploy, context, selectPush }: Props) => {
  const verdict = describeRollout(deploy)
  const { details: loaded, previousDetails, loading } = useDeployDetails(deploy.sha, 'cache-first')
  const details = loaded ?? (loading ? previousDetails : null)
  const job = details?.jobs.find((candidate) => candidate.stage === 'deploy') ?? null
  const steps = job === null ? [] : rolloutSteps(job.steps)
  const rows = rolloutRows(deploy, context, steps.length > 0, selectPush)

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        <p className="dc-detail-item">
          <span className="uptime-job-entry">
            <span className={`uptime-swatch ${verdict.swatch}`} />
          </span>
          <span>{verdict.label}</span>
        </p>
        {verdict.answer !== null && (
          <p className="dp-answer">
            {verdict.answer}
            {SHIPPED_LATER.includes(deploy.status) && <> <ShippedWith deploy={deploy} shippedWith={context.shippedWith} selectPush={selectPush} /></>}
          </p>
        )}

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
