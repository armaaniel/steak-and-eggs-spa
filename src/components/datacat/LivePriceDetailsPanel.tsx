import DetailRows, { type DetailRow } from './DetailRows'
import { describeLivePrice, livePriceChannel } from '../../lib/livePrice.ts'
import { toShortTime } from '../../lib/utils.ts'
import type { LivePriceCheck, SyntheticRun } from '../../lib/types.ts'
import '../../stylesheets/datacat/uptime.css'
import '../../stylesheets/datacat/deploys.css'

interface Props {
  runId: string
  result: SyntheticRun['result']
  check: LivePriceCheck
}

function explain(check: LivePriceCheck, result: SyntheticRun['result']) {
  if (check.roundTripMs !== null) {
    return `The canary subscribed to a price channel of its own, asked Rails to publish a test price on it, and the price arrived over the WebSocket ${check.roundTripMs} ms after it asked. Rails published it through Redis and ActionCable pushed it down the socket, the same way a live price reaches the Stocks page, minus the ingester.`
  }

  if (result === 'pass') {
    return 'The run passed, so the test price arrived over the WebSocket, but this run is from before the canary reported how long that took.'
  }

  if (result === 'fail') {
    return "Rails recorded the publish, so the canary's request reached it, but the canary never reported the price arriving. It was lost somewhere after that: Redis, ActionCable, the socket, or the canary's report back."
  }

  return "Rails recorded the publish, but the run hasn't reported a verdict, so whether the price arrived isn't known."
}

const LivePriceDetailsPanel = ({ runId, result, check }: Props) => {
  const verdict = describeLivePrice(check, result)

  const rows: DetailRow[] = [
    { label: 'Channel', value: livePriceChannel(runId) },
    { label: 'Published', value: toShortTime(check.publishedAt) },
    { label: 'Round trip', value: check.roundTripMs === null ? '-' : `${check.roundTripMs} ms, timed by the canary` },
    { label: 'Run', value: runId },
  ]

  return (
    <div className="sidebar-button-container two">
      <div className="trace-details">
        <p className="dc-detail-item">
          <span className="uptime-job-entry">
            <span className={`uptime-swatch ${verdict.swatch}`} />
          </span>
          <span>{verdict.label}</span>
        </p>
        <p className="dp-answer">{explain(check, result)}</p>

        <hr className="dc-detail-divider" />

        <DetailRows rows={rows} />
      </div>
    </div>
  )
}

export default LivePriceDetailsPanel
