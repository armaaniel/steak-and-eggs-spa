import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import { REPO_URL, RESULT_LABELS, describeShippedWith, readScanCounts, readTestCounts, shownSteps } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { Deploy, DeployContext } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

interface Props {
  deploy: Deploy
  context: DeployContext
  stage: 'scan' | 'test'
}

const RESULT_SWATCHES: Record<string, string> = {
  success: 'good',
  failure: 'critical',
  cancelled: 'warn',
}

const EXPIRED_OUTPUT = 'No output was recorded for this job. GitHub deletes job logs after 90 days, so older pushes have none.'
const UNRECORDED_OUTPUT = 'What a passing job printed is kept from Dec 10 on.'

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`
}

function describeScan(result: string | null, output: string | null) {
  const { checks, warnings, errors, ignored } = readScanCounts(output)

  if (result === 'success') {
    const found = checks === null ? 'Brakeman found no security problems in the code.' : `Brakeman ran ${checks} checks for security problems like SQL injection and cross-site scripting, and found none.`
    return ignored ? `${found} ${plural(ignored, 'warning')} ${ignored === 1 ? 'is' : 'are'} ignored on purpose, shown below.` : found
  }

  if (result === 'failure') {
    if (warnings) {
      return `Brakeman found ${plural(warnings, 'security warning')}, so CI held this push back.`
    }

    return errors ? `Brakeman couldn't parse ${plural(errors, 'file')}, so CI held this push back.` : 'The security scan failed, so CI held this push back.'
  }

  return result === 'cancelled' ? 'The security scan was cancelled before it finished, so CI held this push back.' : 'No result was recorded for the scan.'
}

function describeTests(result: string | null, output: string | null) {
  const { examples, failures, loadFailed } = readTestCounts(output)

  if (result === 'success') {
    return examples === null ? 'The tests passed.' : `All ${examples} tests passed, run against a real Postgres and Redis rather than mocks.`
  }

  if (result === 'failure') {
    if (loadFailed) {
      return 'The app failed to load, so no test could run and CI held this push back.'
    }

    return examples !== null && failures ? `${failures} of ${examples} tests failed, so CI held this push back.` : 'The tests failed, so CI held this push back.'
  }

  return result === 'cancelled' ? 'The tests were cancelled before they finished, so CI held this push back.' : 'No result was recorded for the tests.'
}

const CheckDetailsPanel = ({ deploy, context, stage }: Props) => {
  const result = stage === 'scan' ? deploy.scanResult : deploy.testResult
  const seconds = stage === 'scan' ? deploy.scanSeconds : deploy.testSeconds
  const { details, loading } = useDeployDetails(deploy.sha)
  const job = details?.jobs.find((candidate) => candidate.stage === stage) ?? null
  const failure = stage === 'scan' ? deploy.scanFailure : deploy.testFailure
  const summary = stage === 'scan' ? details?.scanSummary : details?.testSummary
  const output = failure ?? summary ?? null
  const held = result === 'failure' || result === 'cancelled'
  const answer = stage === 'scan' ? describeScan(result, output) : describeTests(result, output)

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
        <p className="dp-answer">{held ? `${answer} ${describeShippedWith(deploy, context.shippedWith)}` : answer}</p>

        <hr className="dc-detail-divider" />

        <DetailRows rows={rows} />

        {job !== null && deploy.runId !== null && job.steps.length > 0 && (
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
