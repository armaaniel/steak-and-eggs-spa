import DetailRows, { type DetailRow } from './DetailRows'
import { REPO_URL, STATUS_LABELS, STATUS_SWATCHES, secondsBetween, shortSha } from '../../lib/deploys.ts'
import { toDuration, toShortTime } from '../../lib/utils.ts'
import type { Deploy } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

interface Props {
  deploy: Deploy
  shippedWith: Deploy | null
}

const RESULT_LABELS: Record<string, string> = {
  success: 'Passed',
  failure: 'Failed',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
}

const STATUS_NOTES: Partial<Record<Deploy['status'], string>> = {
  held: "CI failed, so this push never deployed. Its code shipped with the next push that passed.",
  build_failed: 'CI passed, but the deploy job failed before ECS was asked.',
  stuck: "ECS was asked, but the old task was never replaced within 10 minutes. The old version kept serving.",
  not_deployed: 'CI passed, but the deploy job was cancelled or skipped.',
  deployed: 'Recorded before rollouts were timed, so only the push and CI are known.',
  live: 'The rollout finished, but no canary result was recorded.',
  broken: 'The canary failed right after the rollout, so this version was live and not working.',
  deploying: "The new task has booted. CI hasn't reported yet.",
}

function describeResult(result: string | null) {
  return result === null ? '-' : RESULT_LABELS[result] ?? result
}

function describeTime(at: string | null, after?: { label: string; from: string | null }) {
  if (at === null) {
    return '-'
  }

  const seconds = after ? secondsBetween(after.from, at) : null

  return seconds === null ? toShortTime(at) : `${toShortTime(at)}, ${toDuration(seconds)} after ${after?.label}`
}

const DeployDetailsPanel = ({ deploy, shippedWith }: Props) => {
  const rows: DetailRow[] = [
    { label: 'Commit', value: <a className="dp-link" href={`${REPO_URL}/commit/${deploy.sha}`} target="_blank" rel="noreferrer">{shortSha(deploy.sha)}</a> },
    { label: 'Committed', value: describeTime(deploy.committedAt) },
    { label: 'Pushed', value: describeTime(deploy.pushedAt, { label: 'the commit', from: deploy.committedAt }) },
    { label: 'Security scan', value: describeResult(deploy.scanResult) },
    { label: 'Tests', value: describeResult(deploy.testResult) },
    { label: 'ECS asked', value: describeTime(deploy.deployStartedAt, { label: 'the push', from: deploy.pushedAt }) },
    { label: 'First task booted', value: describeTime(deploy.bootedAt, { label: 'ECS was asked', from: deploy.deployStartedAt }) },
    { label: 'Rollout finished', value: describeTime(deploy.liveAt, { label: 'ECS was asked', from: deploy.deployStartedAt }) },
    { label: 'Canary after', value: deploy.canaryResult === null ? '-' : deploy.canaryResult === 'pass' ? 'Passed' : 'Failed' },
  ]

  if (shippedWith !== null) {
    rows.push({ label: 'Shipped with', value: `${shortSha(shippedWith.sha)}, ${toDuration(secondsBetween(deploy.pushedAt, shippedWith.pushedAt))} later` })
  }

  if (deploy.runId !== null) {
    rows.push({ label: 'CI run', value: <a className="dp-link" href={`${REPO_URL}/actions/runs/${deploy.runId}`} target="_blank" rel="noreferrer">GitHub Actions</a> })
  }

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        <p className="dc-detail-item">
          <span className="uptime-job-entry">
            <span className={`uptime-swatch ${STATUS_SWATCHES[deploy.status]}`} />
          </span>
          <span>{STATUS_LABELS[deploy.status]}</span>
        </p>
        {deploy.message && <p className="dc-detail-muted dp-detail-message">{deploy.message}</p>}
        {STATUS_NOTES[deploy.status] && <p className="dc-detail-muted">{STATUS_NOTES[deploy.status]}</p>}

        <hr className="dc-detail-divider" />

        <DetailRows rows={rows} />
      </div>
    </div>
  )
}

export default DeployDetailsPanel
