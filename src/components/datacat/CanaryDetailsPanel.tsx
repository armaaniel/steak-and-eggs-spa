import { useQuery } from '@apollo/client'
import { useState } from 'react'
import DeployFailureOutput from './DeployFailureOutput'
import DeploySteps from './DeploySteps'
import DetailRows, { type DetailRow } from './DetailRows'
import ShippedWith from './ShippedWith'
import TraceWaterfall from './TraceWaterfall'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import { GET_CANARY_TRACES } from '../../lib/deployQueries.ts'
import { CANARY_STEP, SHIPPED_LATER, secondsBetween } from '../../lib/deploys.ts'
import { LIVE_PRICE_ENDPOINT, describeLivePrice, splitAtLivePrice } from '../../lib/livePrice.ts'
import { GET_TRACE_WATERFALL } from '../../lib/traceQueries.ts'
import { SENTRY_EVENT_SEARCH_URL, toDuration, toShortTime } from '../../lib/utils.ts'
import type { Deploy, DeployContext, LivePriceCheck, Trace } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'

interface TracesData {
  syntheticRunTraces: Trace[]
  livePriceCheck: LivePriceCheck | null
}

interface Props {
  deploy: Deploy
  context: DeployContext
  selectPush: (sha: string) => void
}

function describeCanary(deploy: Deploy) {
  if (deploy.canaryResult === 'pass') {
    return null
  }

  if (deploy.canaryResult === 'fail') {
    return 'The canary failed right after the rollout, so this version was live and not working.'
  }

  switch (deploy.status) {
    case 'held':
    case 'not_deployed':
      return 'The canary runs once a rollout finishes, and this push never rolled out.'
    case 'build_failed':
    case 'stuck':
      return 'The canary runs once a rollout finishes, and this rollout never did.'
    case 'checking':
    case 'deploying':
      return 'The canary runs once the rollout finishes.'
    default:
      return 'This rolled out before the canary ran after every deploy.'
  }
}

function describeStart(startedAt: string | null, liveAt: string | null) {
  if (startedAt === null) {
    return '-'
  }

  const afterRollout = secondsBetween(liveAt, startedAt)

  return afterRollout === null ? toShortTime(startedAt) : `${toShortTime(startedAt)}, ${toDuration(afterRollout)} after the rollout finished`
}

const RequestWaterfall = ({ trace: listed }: { trace: Trace }) => {
  const { error, data } = useQuery<{ trace: Trace | null }>(GET_TRACE_WATERFALL, { variables: { id: listed.id }, fetchPolicy: 'cache-first' })
  const [fetched] = useState(data === undefined)
  const trace = data?.trace ?? null

  if (error) {
    return <p className="dc-detail-muted dp-request-note">Unable to load the timeline, please try again</p>
  }

  if (trace === null || (trace.spans?.length ?? 0) === 0) {
    return null
  }

  return (
    <div className={`dp-request-waterfall ${fetched ? 'waterfall-fade' : ''}`}>
      <TraceWaterfall trace={{ ...listed, ...trace }} />
    </div>
  )
}

function renderTrace(trace: Trace, open: boolean, toggle: (id: string) => void) {
  const serverError = trace.status >= 500

  return (
    <div key={trace.id} className="dp-request">
      <button type="button" className={`uptime-request dp-request-line ${open ? 'selected' : ''}`} onClick={() => toggle(trace.id)} aria-expanded={open}>
        <span className={`uptime-swatch ${serverError ? 'critical' : 'good'}`} />
        <span className="uptime-request-status">{trace.status}</span>
        <span className="uptime-request-endpoint">{trace.endpoint}</span>
        <span className="dc-detail-muted">{trace.duration.toFixed(0)} ms</span>
      </button>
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
      {open && <RequestWaterfall trace={trace} />}
    </div>
  )
}

function describeLivePriceNote(check: LivePriceCheck, result: Deploy['canaryResult']) {
  if (check.roundTripMs !== null || result === 'pass') {
    return null
  }

  return result === 'fail' ? 'Rails published it, and the canary never reported it arriving' : 'Rails published it, and the run never reported a verdict'
}

function renderLivePrice(check: LivePriceCheck, result: Deploy['canaryResult']) {
  const verdict = describeLivePrice(check, result)
  const note = describeLivePriceNote(check, result)

  return (
    <div key="live-price" className="dp-request">
      <span className="dp-request-line">
        <span className={`uptime-swatch ${verdict.swatch}`} />
        <span className="uptime-request-status">WS</span>
        <span className="uptime-request-endpoint">{LIVE_PRICE_ENDPOINT}</span>
        <span className="dc-detail-muted">{verdict.took}</span>
      </span>
      {note !== null && <span className="dc-detail-muted dp-request-note">{note}</span>}
    </div>
  )
}

const CanaryDetailsPanel = ({ deploy: nextDeploy, context: nextContext, selectPush }: Props) => {
  const { loading: loadingTraces, error, data: nextData } = useQuery<TracesData>(GET_CANARY_TRACES, {
    variables: { runId: nextDeploy.canaryRunId },
    skip: nextDeploy.canaryRunId === null,
    fetchPolicy: 'cache-first',
  })

  const { details: nextDetails, loading: loadingDetails } = useDeployDetails(nextDeploy.sha, 'cache-first')
  const ready = !loadingTraces && !loadingDetails
  const [shown, setShown] = useState({ deploy: nextDeploy, context: nextContext, data: nextData, details: nextDetails })
  const [openTraceId, setOpenTraceId] = useState<string | null>(null)

  if (ready && (shown.deploy !== nextDeploy || shown.context !== nextContext || shown.data !== nextData || shown.details !== nextDetails)) {
    setShown({ deploy: nextDeploy, context: nextContext, data: nextData, details: nextDetails })
  }

  const { deploy, context, data, details } = shown

  const answer = describeCanary(deploy)
  const job = details?.jobs.find((candidate) => candidate.stage === 'deploy') ?? null
  const canarySteps = job?.steps.filter((step) => step.name === CANARY_STEP) ?? []
  const traces = data?.syntheticRunTraces || []
  const check = data?.livePriceCheck ?? null
  const [before, after] = splitAtLivePrice(traces, check)
  const serverErrors = traces.filter((trace) => trace.status >= 500).length
  const startedAt = traces[0]?.createdAt ?? null
  const canaryRan = deploy.canaryRunId !== null || deploy.canaryResult !== null

  const rows: DetailRow[] = [
    { label: 'Took', value: toDuration(deploy.canarySeconds) },
    { label: 'Started', value: describeStart(startedAt, deploy.liveAt) },
    { label: 'Errors', value: traces.length === 0 ? '-' : String(serverErrors) },
  ]

  function toggleTrace(id: string) {
    setOpenTraceId(openTraceId === id ? null : id)
  }

  function renderRequests() {
    if (error) {
      return <p className="dc-detail-muted">Unable to load the canary's requests, please try again</p>
    }

    if (data === undefined) {
      return <p className="dc-detail-muted">Loading the canary's requests</p>
    }

    if (traces.length === 0) {
      return <p className="dc-detail-muted">No requests were recorded for this run</p>
    }

    return (
      <div className="dp-requests">
        {before.map((trace) => renderTrace(trace, trace.id === openTraceId, toggleTrace))}
        {check !== null && renderLivePrice(check, deploy.canaryResult)}
        {after.map((trace) => renderTrace(trace, trace.id === openTraceId, toggleTrace))}
      </div>
    )
  }

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        {answer !== null && (
          <p className="dp-answer">
            {answer}
            {SHIPPED_LATER.includes(deploy.status) && <> <ShippedWith deploy={deploy} shippedWith={context.shippedWith} selectPush={selectPush} /></>}
          </p>
        )}

        {deploy.canaryRunId !== null && (
          <>
            <hr className="dc-detail-divider" />
            <DetailRows rows={rows} />
          </>
        )}

        {job !== null && deploy.runId !== null && canarySteps.length > 0 && (
          <>
            <hr className="dc-detail-divider" />
            <DeploySteps runId={deploy.runId} job={job} steps={canarySteps} />
          </>
        )}

        {deploy.canaryFailure !== null && (
          <>
            <hr className="dc-detail-divider" />
            <DeployFailureOutput output={deploy.canaryFailure} />
          </>
        )}

        {canaryRan && (
          <>
            <hr className="dc-detail-divider" />
            {renderRequests()}
          </>
        )}
      </div>
    </div>
  )
}

export default CanaryDetailsPanel
