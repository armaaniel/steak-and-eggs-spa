import { useState, type KeyboardEvent } from 'react'
import type { AutoscaleRunSummary } from '../../lib/types.ts'
import '../../stylesheets/datacat/autoscale.css'

interface Props {
  runs: AutoscaleRunSummary[]
  selectedRunId: string | null
  onSelect: (runId: string) => void
}

interface NumberedRun {
  run: AutoscaleRunSummary
  number: number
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

function formatGap(seconds: number | null) {
  if (seconds === null) {
    return '-'
  }

  return `${seconds} s`
}

function formatShare(part: number | null, whole: number | null) {
  if (part === null || !whole) {
    return '-'
  }

  return `${Math.round((part / whole) * 100)}%`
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

function newestFirst(runs: AutoscaleRunSummary[]): NumberedRun[] {
  return runs.map((run, index) => ({ run, number: index + 1 })).reverse()
}

function warnClass(warn: boolean) {
  if (warn) {
    return 'as-cell as-number warn'
  }

  return 'as-cell as-number'
}

const AutoscaleComparison = ({ runs, selectedRunId, onSelect }: Props) => {
  const [open, setOpen] = useState(false)

  function handleRowClick(runId: string) {
    if (!open) {
      setOpen(true)
      return
    }

    if (runId === selectedRunId) {
      setOpen(false)
      return
    }

    onSelect(runId)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) {
      setOpen(false)
    }
  }

  function wrapClass(selected: boolean) {
    if (open || selected) {
      return 'as-row-wrap open'
    }

    return 'as-row-wrap'
  }

  function rowClass(selected: boolean) {
    if (selected) {
      return 'as-grid as-row selected'
    }

    return 'as-grid as-row'
  }

  function chevronClass() {
    if (open) {
      return 'as-chevron open'
    }

    return 'as-chevron'
  }

  function renderRow({ run, number }: NumberedRun) {
    const selected = run.runId === selectedRunId
    const visible = open || selected

    return (
      <div key={run.runId} className={wrapClass(selected)} inert={!visible}>
        <div className="as-row-inner">
          <button type="button" className={rowClass(selected)} onClick={() => handleRowClick(run.runId)} aria-expanded={selected ? open : undefined} aria-current={selected ? 'true' : undefined}>
            <span className="as-cell as-index">{number}</span>
            <span className="as-cell">{run.label}</span>
            <span className="as-cell as-number">{formatDuration(run.secondsToFirstScaleOut)}</span>
            <span className="as-cell as-number">{formatGap(run.secondsBetweenSteps)}</span>
            <span className="as-cell as-number">{formatDuration(run.secondsToFullCapacity)}</span>
            <span className="as-cell as-number">{formatShare(run.servedRequests, run.offeredRequests)}</span>
            <span className={warnClass(run.kills > 0)}>{run.kills}</span>
            <span className={warnClass(Boolean(run.failedRequests))}>{formatCount(run.failedRequests)}</span>
            <span className="as-cell as-chevron-cell" aria-hidden="true">
              {selected && <span className={chevronClass()}>›</span>}
            </span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="as-comparison" onKeyDown={handleKeyDown}>
      <div className="as-grid as-heading-row">
        <span className="as-heading as-index">Run</span>
        <span className="as-heading">What changed</span>
        <span className="as-heading as-number">First scale-out</span>
        <span className="as-heading as-number">Step gap</span>
        <span className="as-heading as-number">{peakHeading(runs)}</span>
        <span className="as-heading as-number">Served</span>
        <span className="as-heading as-number">Kills</span>
        <span className="as-heading as-number">Failed</span>
        <span className="as-heading" />
      </div>

      {newestFirst(runs).map(renderRow)}
    </div>
  )
}

export default AutoscaleComparison
