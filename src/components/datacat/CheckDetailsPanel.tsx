import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import ShippedWith from './ShippedWith'
import { REPO_URL, readScanCounts, readTestCounts, shownSteps } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { Deploy, DeployContext, DeployJob } from '../../lib/types.ts'

interface Props {
  deploy: Deploy
  context: DeployContext
  stage: 'scan' | 'test'
  selectPush: (sha: string) => void
}

const EXPIRED_OUTPUT = 'No output was recorded for this job. GitHub deletes job logs after 90 days, so older pushes have none.'
const UNRECORDED_OUTPUT = 'What a passing job printed is kept from Dec 10 on.'

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`
}

function describeScan(result: string | null, output: string | null) {
  const { warnings, errors } = readScanCounts(output)

  if (result === 'success') {
    return null
  }

  if (result === 'failure') {
    if (warnings) {
      return `Brakeman found ${plural(warnings, 'security warning')}, so CI held this push back.`
    }

    return errors ? `Brakeman couldn't parse ${plural(errors, 'file')}, so CI held this push back.` : 'The security scan failed, so CI held this push back.'
  }

  return result === 'cancelled' ? 'The security scan was cancelled before it finished, so CI held this push back.' : 'No result was recorded for the scan.'
}

function describeProgress(stage: Props['stage'], job: DeployJob | null) {
  if (job?.status === 'in_progress') {
    return stage === 'scan' ? 'Brakeman is scanning the code now.' : 'The tests are running now, against a real Postgres and Redis.'
  }

  if (job?.status === 'queued' || job?.status === 'waiting') {
    return 'The job is waiting for a GitHub runner to pick it up.'
  }

  return 'Waiting for GitHub to start the job.'
}

function describeTests(result: string | null, output: string | null) {
  const { examples, failures, loadFailed } = readTestCounts(output)

  if (result === 'success') {
    return null
  }

  if (result === 'failure') {
    if (loadFailed) {
      return 'The app failed to load, so no test could run and CI held this push back.'
    }

    return examples !== null && failures ? `${failures} of ${examples} tests failed, so CI held this push back.` : 'The tests failed, so CI held this push back.'
  }

  return result === 'cancelled' ? 'The tests were cancelled before they finished, so CI held this push back.' : 'No result was recorded for the tests.'
}

const CheckDetailsPanel = ({ deploy, context, stage, selectPush }: Props) => {
  const result = stage === 'scan' ? deploy.scanResult : deploy.testResult
  const seconds = stage === 'scan' ? deploy.scanSeconds : deploy.testSeconds
  const { details: loaded, previousDetails, loading } = useDeployDetails(deploy.sha, 'cache-first')
  const details = loaded ?? (loading ? previousDetails : null)
  const job = details?.jobs.find((candidate) => candidate.stage === stage) ?? null
  const failure = stage === 'scan' ? deploy.scanFailure : deploy.testFailure
  const summary = stage === 'scan' ? details?.scanSummary : details?.testSummary
  const output = failure ?? summary ?? null
  const held = result === 'failure' || result === 'cancelled'
  const inFlight = result === null && deploy.status === 'checking'
  const answer = inFlight ? describeProgress(stage, job) : stage === 'scan' ? describeScan(result, output) : describeTests(result, output)

  const rows: DetailRow[] = []

  if (deploy.runId !== null && job === null) {
    rows.push({ label: 'CI run', value: <a className="dp-link" href={`${REPO_URL}/actions/runs/${deploy.runId}`} target="_blank" rel="noreferrer">GitHub Actions</a> })
  }

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        {answer !== null && <p className="dp-answer">{held ? <>{answer} <ShippedWith deploy={deploy} shippedWith={context.shippedWith} selectPush={selectPush} /></> : answer}</p>}

        {rows.length > 0 && (
          <>
            <hr className="dc-detail-divider" />
            <DetailRows rows={rows} />
          </>
        )}

        {!inFlight && (
          <>
            <hr className="dc-detail-divider" />

            {loading && output === null ? (
              <p className="dc-detail-muted">Loading the job's output</p>
            ) : (
              <DeployFailureOutput output={output} emptyMessage={result === 'success' ? UNRECORDED_OUTPUT : EXPIRED_OUTPUT} />
            )}
          </>
        )}

        {job !== null && deploy.runId !== null && job.steps.length > 0 && (
          <>
            <hr className="dc-detail-divider" />
            <DeploySteps runId={deploy.runId} job={job} steps={shownSteps(job.steps)} />
          </>
        )}

        {seconds !== null && (
          <>
            <hr className="dc-detail-divider" />
            <DetailRows rows={[{ label: 'Took', value: toDuration(seconds) }]} />
          </>
        )}
      </div>
    </div>
  )
}

export default CheckDetailsPanel
