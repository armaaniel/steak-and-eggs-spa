import type { AutoscaleRunSummary } from '../../lib/types.ts'
import '../../stylesheets/datacat/autoscale.css'

interface Props {
  run: AutoscaleRunSummary
}

function listOf(values: number[]) {
  if (values.length === 1) {
    return `${values[0]}`
  }

  return `${values.slice(0, -1).join(', ')} and ${values[values.length - 1]}`
}

function describeSteps(tasks: number[], gaps: number[]) {
  if (tasks.length === 0) {
    return 'never scaled out'
  }

  if (tasks.length === 1) {
    return `scaled out once, to ${tasks[0]} tasks`
  }

  const path = `${tasks.join(' → ')} tasks`

  if (gaps.length === 1) {
    return `${path}, ${gaps[0]} s apart`
  }

  if (gaps.every((gap) => gap === gaps[0])) {
    return `${path}, a step every ${gaps[0]} s`
  }

  return `${path}, steps ${listOf(gaps)} s apart`
}

const AutoscaleRunTotals = ({ run }: Props) => {
  return (
    <p className="as-totals">
      {run.servedRequests !== null && run.offeredRequests !== null && (
        <span>{run.servedRequests.toLocaleString()} served of {run.offeredRequests.toLocaleString()}</span>
      )}

      {Boolean(run.failedRequests) && <span>{run.failedRequests?.toLocaleString()} failed</span>}

      {run.droppedRequests !== null && (
        <span title="k6 skips a request when every virtual user is still waiting on a response">{run.droppedRequests.toLocaleString()} never sent by k6</span>
      )}

      <span>{describeSteps(run.stepTasks, run.stepGaps)}</span>
    </p>
  )
}

export default AutoscaleRunTotals
