import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import { REPO_URL, RESULT_LABELS, shownSteps } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { Deploy } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

interface Props {
  deploy: Deploy
  stage: 'scan' | 'test'
}

const CHECK_NOTES: Record<Props['stage'], Record<string, string>> = {
  scan: {
    failure: 'The security scan failed, so CI held this push back. Its code shipped with the next push that passed.',
    cancelled: 'The security scan was cancelled before it finished, so CI held this push back.',
  },
  test: {
    failure: 'The tests failed, so CI held this push back. Its code shipped with the next push that passed.',
    cancelled: 'The tests were cancelled before they finished, so CI held this push back.',
  },
}

const RESULT_SWATCHES: Record<string, string> = {
  success: 'good',
  failure: 'critical',
  cancelled: 'warn',
}

const EXPIRED_OUTPUT = 'No output was recorded for this job. GitHub deletes job logs after 90 days, so older pushes have none.'
const UNRECORDED_OUTPUT = 'What a passing job printed is kept from Dec 10 on.'

const CheckDetailsPanel = ({ deploy, stage }: Props) => {
  const result = stage === 'scan' ? deploy.scanResult : deploy.testResult
  const seconds = stage === 'scan' ? deploy.scanSeconds : deploy.testSeconds
  const note = result === null ? undefined : CHECK_NOTES[stage][result]
  const { details, loading } = useDeployDetails(deploy.sha)
  const job = details?.jobs.find((candidate) => candidate.stage === stage) ?? null
  const failure = stage === 'scan' ? deploy.scanFailure : deploy.testFailure
  const summary = stage === 'scan' ? details?.scanSummary : details?.testSummary
  const output = failure ?? summary ?? null

  const rows: DetailRow[] = []

  if (seconds !== null) {
    rows.push({ label: 'Took', value: toDuration(seconds) })
  }

  if (deploy.runId !== null && job === null) {
    rows.push({ label: 'CI run', value: <a className="dp-link" href={`${REPO_URL}/actions/runs/${deploy.runId}`} target="_blank" rel="noreferrer">GitHub Actions</a> })
  }

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        <p className="dc-detail-item">
          <span className="uptime-job-entry">
            <span className={`uptime-swatch ${RESULT_SWATCHES[result ?? ''] ?? 'none'}`} />
          </span>
          <span>{result === null ? 'Not recorded' : RESULT_LABELS[result] ?? result}</span>
        </p>
        {note && <p className="dc-detail-muted">{note}</p>}

        <hr className="dc-detail-divider" />

        <DetailRows rows={rows} />

        {job !== null && deploy.runId !== null && (
          <>
            <hr className="dc-detail-divider" />
            <DeploySteps runId={deploy.runId} job={job} steps={shownSteps(job.steps)} />
          </>
        )}

        <hr className="dc-detail-divider" />

        {loading && output === null ? (
          <p className="dc-detail-muted">Loading the job's output</p>
        ) : (
          <DeployFailureOutput output={output} emptyMessage={result === 'success' ? UNRECORDED_OUTPUT : EXPIRED_OUTPUT} />
        )}
      </div>
    </div>
  )
}

export default CheckDetailsPanel
