import { gql, useQuery } from '@apollo/client'
import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import { CANARY_STEP, secondsBetween } from '../../lib/deploys.ts'
import { SENTRY_EVENT_SEARCH_URL, toDuration, toShortTime } from '../../lib/utils.ts'
import type { Deploy, Trace } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

const GET_CANARY_TRACES = gql`
  query getCanaryTraces($runId: ID!) {
    syntheticRunTraces(runId: $runId) {
      id
      createdAt
      endpoint
      duration
      controller
      action
      status
      errorClass
      errorLocation
      sentryEventId
    }
  }
`

interface TracesData {
  syntheticRunTraces: Trace[]
}

interface Props {
  deploy: Deploy
}

interface Verdict {
  swatch: string
  label: string
  note?: string
}

function describeCanary(deploy: Deploy): Verdict {
  if (deploy.canaryResult === 'pass') {
    return { swatch: 'good', label: 'Passed', note: 'Walked through the app as a new user against the new version, right after the rollout.' }
  }

  if (deploy.canaryResult === 'fail') {
    return { swatch: 'critical', label: 'Failed', note: 'The canary failed right after the rollout, so this version was live and not working.' }
  }

  return { swatch: 'none', label: 'Not recorded' }
}

function describeStart(startedAt: string | null, liveAt: string | null) {
  if (startedAt === null) {
    return '-'
  }

  const afterRollout = secondsBetween(liveAt, startedAt)

  return afterRollout === null ? toShortTime(startedAt) : `${toShortTime(startedAt)}, ${toDuration(afterRollout)} after the rollout finished`
}

function renderTrace(trace: Trace) {
  const serverError = trace.status >= 500

  return (
    <div key={trace.id} className="dp-request">
      <span className="dp-request-line">
        <span className={`uptime-swatch ${serverError ? 'critical' : 'good'}`} />
        <span className="uptime-request-status">{trace.status}</span>
        <span className="uptime-request-endpoint">{trace.endpoint}</span>
        <span className="dc-detail-muted">{trace.duration.toFixed(0)} ms</span>
      </span>
      {serverError && trace.errorClass && (
        <span className="dc-detail-muted dp-request-error">
          {trace.errorClass}
          {trace.errorLocation && ` at ${trace.errorLocation}`}
        </span>
      )}
      {serverError && trace.sentryEventId && (
        <a className="dp-link dp-request-error" href={`${SENTRY_EVENT_SEARCH_URL}${trace.sentryEventId}`} target="_blank" rel="noreferrer">
          Open in Sentry
        </a>
      )}
    </div>
  )
}

const CanaryDetailsPanel = ({ deploy }: Props) => {
  const { loading, error, data } = useQuery<TracesData>(GET_CANARY_TRACES, {
    variables: { runId: deploy.canaryRunId },
    skip: deploy.canaryRunId === null,
    fetchPolicy: 'cache-first',
  })

  const verdict = describeCanary(deploy)
  const { details } = useDeployDetails(deploy.sha)
  const job = details?.jobs.find((candidate) => candidate.stage === 'deploy') ?? null
  const canarySteps = job?.steps.filter((step) => step.name === CANARY_STEP) ?? []
  const traces = data?.syntheticRunTraces || []
  const serverErrors = traces.filter((trace) => trace.status >= 500).length
  const startedAt = traces[0]?.createdAt ?? null

  const rows: DetailRow[] = [
    { label: 'Took', value: toDuration(deploy.canarySeconds) },
    { label: 'Started', value: describeStart(startedAt, deploy.liveAt) },
    { label: 'Requests', value: traces.length === 0 ? '-' : `${traces.length}, ${serverErrors} with a server error` },
  ]

  function renderRequests() {
    if (error) {
      return <p className="dc-detail-muted">Unable to load the canary's requests, please try again</p>
    }

    if (loading) {
      return <p className="dc-detail-muted">Loading the canary's requests</p>
    }

    if (traces.length === 0) {
      return <p className="dc-detail-muted">No requests were recorded for this run</p>
    }

    return <div className="dp-requests">{traces.map(renderTrace)}</div>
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

        <DetailRows rows={rows} />

        {job !== null && deploy.runId !== null && canarySteps.length > 0 && (
          <>
            <hr className="dc-detail-divider" />
            <DeploySteps runId={deploy.runId} job={job} steps={canarySteps} showWait={false} />
          </>
        )}

        {deploy.canaryFailure !== null && (
          <>
            <hr className="dc-detail-divider" />
            <DeployFailureOutput output={deploy.canaryFailure} />
          </>
        )}

        <hr className="dc-detail-divider" />

        {renderRequests()}
      </div>
    </div>
  )
}

export default CanaryDetailsPanel
