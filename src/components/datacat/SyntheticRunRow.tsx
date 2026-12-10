import { gql, useQuery } from '@apollo/client'
import { useState } from 'react'
import { toShortTime } from '../../lib/utils.ts'
import { LIVE_PRICE_ENDPOINT, describeLivePrice, splitAtLivePrice } from '../../lib/livePrice.ts'
import type { LivePriceCheck, SyntheticRun, Trace } from '../../lib/types.ts'

const GET_RUN_TRACES = gql`
  query getSyntheticRunTraces($runId: ID!) {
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
    livePriceCheck(runId: $runId) {
      publishedAt
      roundTripMs
    }
  }
`

interface TracesData {
  syntheticRunTraces: Trace[]
  livePriceCheck: LivePriceCheck | null
}

interface Props {
  run: SyntheticRun
  isOpen: boolean
  toggleOpen: () => void
  selectedTrace: Trace | null
  setSelectedTrace: (trace: Trace) => void
  livePriceSelected: boolean
  selectLivePrice: (check: LivePriceCheck) => void
}

function renderPlaceholderRequest(_: unknown, index: number) {
  return <div key={index} className="uptime-request" aria-hidden="true">&nbsp;</div>
}

const SyntheticRunRow = ({ run, isOpen, toggleOpen, selectedTrace, setSelectedTrace, livePriceSelected, selectLivePrice }: Props) => {
  const [hasOpened, setHasOpened] = useState(isOpen)

  if (isOpen && !hasOpened) {
    setHasOpened(true)
  }

	const status = run.result === 'pass' ? 'good' : run.result === 'fail' ? 'critical' : 'warn'
	const label  = run.result === 'pass' ? 'Passed' : run.result === 'fail' ? 'Failed' : 'No verdict'

  const { loading, error, data } = useQuery<TracesData>(GET_RUN_TRACES, {
    variables: { runId: run.runId },
    skip: !hasOpened,
    fetchPolicy: run.result ? 'cache-first' : 'network-only',
  })

  const traces = data?.syntheticRunTraces || []
  const check = data?.livePriceCheck ?? null
  const [before, after] = splitAtLivePrice(traces, check)

  function renderTrace(trace: Trace) {
    return (
      <button key={trace.id} type="button" className={`uptime-request ${selectedTrace?.id === trace.id ? 'selected' : ''}`} onClick={() => setSelectedTrace(trace)}>
        <span className={`uptime-swatch ${trace.status >= 500 ? 'critical' : 'good'}`} />
        <span className="uptime-request-status">{trace.status}</span>
        <span className="uptime-request-endpoint">{trace.endpoint}</span>
        <span className="uptime-run-time">{new Date(trace.createdAt).toLocaleTimeString()}</span>
        <span>{trace.duration?.toFixed(0)} ms</span>
      </button>
    )
  }

  function renderLivePrice(check: LivePriceCheck) {
    const verdict = describeLivePrice(check, run.result)

    return (
      <button key="live-price" type="button" className={`uptime-request ${livePriceSelected ? 'selected' : ''}`} onClick={() => selectLivePrice(check)}>
        <span className={`uptime-swatch ${verdict.swatch}`} />
        <span className="uptime-request-status">WS</span>
        <span className="uptime-request-endpoint">{LIVE_PRICE_ENDPOINT}</span>
        <span className="uptime-run-time">{new Date(check.publishedAt).toLocaleTimeString()}</span>
        <span>{verdict.took}</span>
      </button>
    )
  }

  return (
    <div className="uptime-run">
      <button type="button" className="uptime-run-trigger" onClick={toggleOpen} aria-expanded={isOpen}>
        <span className={`uptime-swatch ${status}`} />
        <span className="uptime-run-status">{label}</span>
        <span className="uptime-run-time">{new Date(run.startedAt).toLocaleTimeString()}</span>
        <span>{run.requestCount} requests</span>
        <span>{run.failures} failed</span>

        <svg width="12" height="12" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg" className={`stats-v uptime-run-chevron ${isOpen ? 'open' : ''}`}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className={`uptime-run-details ${isOpen ? 'open' : ''}`} inert={!isOpen}>
        <div className="uptime-run-details-inner">
          <p>Run: {run.runId}</p>
          <p>Started: {toShortTime(run.startedAt)}</p>

          <div className="uptime-requests">
            {error ? (
              <p>Unable to load requests, please try again</p>
            ) : loading ? (
              Array.from({ length: run.requestCount }, renderPlaceholderRequest)
            ) : (
              <>
                {before.map(renderTrace)}
                {check !== null && renderLivePrice(check)}
                {after.map(renderTrace)}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default SyntheticRunRow
