import type { AutoscaleRunSummary } from '../../lib/types.ts'
import '../../stylesheets/datacat/autoscale.css'

interface Props {
  run: AutoscaleRunSummary
}

function formatCount(value: number | null) {
  if (value === null) {
    return '-'
  }

  return value.toLocaleString()
}

function valueClass(value: number | null, tone: string) {
  if (value) {
    return `lr-stat-value ${tone}`
  }

  return 'lr-stat-value'
}

const AutoscaleRunTotals = ({ run }: Props) => {
  return (
    <div className="as-totals">
      <div className="lr-stat">
        <p className="lr-stat-label">Offered</p>
        <p className="lr-stat-value">{formatCount(run.offeredRequests)}</p>
      </div>
      <div className="lr-stat">
        <p className="lr-stat-label">Served</p>
        <p className="lr-stat-value">{formatCount(run.servedRequests)}</p>
      </div>
      <div className="lr-stat" title="k6 skips a request when every virtual user is still waiting on a response">
        <p className="lr-stat-label">Never sent</p>
        <p className={valueClass(run.droppedRequests, 'warn')}>{formatCount(run.droppedRequests)}</p>
      </div>
      <div className="lr-stat">
        <p className="lr-stat-label">Failed</p>
        <p className={valueClass(run.failedRequests, 'critical')}>{formatCount(run.failedRequests)}</p>
      </div>
    </div>
  )
}

export default AutoscaleRunTotals
