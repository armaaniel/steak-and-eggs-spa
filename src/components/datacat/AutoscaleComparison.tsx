import type { AutoscaleRunSummary } from '../../lib/types.ts'
import '../../stylesheets/datacat/autoscale.css'

interface Props {
  runs: AutoscaleRunSummary[]
  selectedRunId: string | null
  onSelect: (runId: string) => void
}

const MINUTE_THRESHOLD_SECONDS = 90

function formatDuration(seconds: number | null) {
  if (seconds === null) {
    return 'never'
  }

  if (seconds < MINUTE_THRESHOLD_SECONDS) {
    return `${seconds} s`
  }

  return `${(seconds / 60).toFixed(1)} min`
}

function formatCount(value: number | null) {
  if (value === null) {
    return '-'
  }

  return value.toLocaleString()
}

function peakHeading(runs: AutoscaleRunSummary[]) {
  const peak = runs.find((run) => run.peak !== null)?.peak

  if (!peak) {
    return 'Full load'
  }

  return `Full ${peak.toLocaleString()}/s`
}

const AutoscaleComparison = ({ runs, selectedRunId, onSelect }: Props) => {
  function rowClass(run: AutoscaleRunSummary) {
    if (run.runId === selectedRunId) {
      return 'as-row selected'
    }

    return 'as-row'
  }

  function failedClass(run: AutoscaleRunSummary) {
    if (run.failedRequests) {
      return 'as-cell as-number warn'
    }

    return 'as-cell as-number'
  }

  function killsClass(run: AutoscaleRunSummary) {
    if (run.kills > 0) {
      return 'as-cell as-number warn'
    }

    return 'as-cell as-number'
  }

  return (
    <table className="as-table">
      <thead>
        <tr>
          <th className="as-heading as-index">Run</th>
          <th className="as-heading">What changed</th>
          <th className="as-heading as-number">First scale-out</th>
          <th className="as-heading as-number">{peakHeading(runs)}</th>
          <th className="as-heading as-number">Kills</th>
          <th className="as-heading as-number">Max tasks</th>
          <th className="as-heading as-number">Failed</th>
        </tr>
      </thead>

      <tbody>
        {runs.map((run, index) => (
          <tr key={run.runId} className={rowClass(run)} onClick={() => onSelect(run.runId)}>
            <td className="as-cell as-index">{index + 1}</td>
            <td className="as-cell">{run.label}</td>
            <td className="as-cell as-number">{formatDuration(run.secondsToFirstScaleOut)}</td>
            <td className="as-cell as-number">{formatDuration(run.secondsToFullCapacity)}</td>
            <td className={killsClass(run)}>{run.kills}</td>
            <td className="as-cell as-number">{formatCount(run.maxTasks)}</td>
            <td className={failedClass(run)}>{formatCount(run.failedRequests)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default AutoscaleComparison
