import { gql, useQuery } from '@apollo/client'
import { useState } from 'react'
import AutoscaleComparison from '../../components/datacat/AutoscaleComparison'
import AutoscaleRunCharts from '../../components/datacat/AutoscaleRunCharts'
import LoadNav from '../../components/datacat/LoadNav'
import Select from '../../components/datacat/Select'
import useTransition from '../../hooks/useTransition.ts'
import type { AutoscaleRunDetail, AutoscaleRunSummary } from '../../lib/types.ts'
import '../../stylesheets/datacat/loadrun.css'
import '../../stylesheets/datacat/autoscale.css'

const GET_AUTOSCALE_RUNS = gql`
  query getAutoscaleRuns {
    autoscaleRuns {
      runId
      label
      startedAt
      endedAt
      peak
      saturatedAt
      secondsToFirstScaleOut
      secondsToFullCapacity
      kills
      maxTasks
      totalRequests
      failedRequests
    }
  }
`

const GET_AUTOSCALE_RUN = gql`
  query getAutoscaleRun($runId: ID!) {
    autoscaleRun(runId: $runId) {
      runId
      startedAt
      endedAt
      saturatedAt
      minutes {
        at
        offered
        served
        healthy
        p50Ms
        p99Ms
        elb5xx
        cpuMax
      }
      events {
        at
        kind
        desired
        policy
        task
      }
      cpuPoints {
        at
        max
      }
    }
  }
`

interface RunsData {
  autoscaleRuns: AutoscaleRunSummary[]
}

interface RunData {
  autoscaleRun: AutoscaleRunDetail | null
}

function runOptionLabel(run: AutoscaleRunSummary, index: number) {
  return `${index + 1} · ${run.label}`
}

const AutoscaleRun = () => {
  const [selected, setSelected] = useState<string | null>(null)

  const { error: runsError, data: runsData } = useQuery<RunsData>(GET_AUTOSCALE_RUNS, { fetchPolicy: 'cache-and-network' })

  const runs = runsData?.autoscaleRuns || []
  const current = runs.find((run) => run.runId === selected) || runs[runs.length - 1] || null

  const { loading, error, data } = useQuery<RunData>(GET_AUTOSCALE_RUN, {
    variables: { runId: current?.runId },
    skip: !current,
    fetchPolicy: 'cache-first',
  })

  const [openedFromCache] = useState(data !== undefined)
  const isLoaded = useTransition(loading, data || error) || openedFromCache
  const runOptions = runs.map((run, index) => ({ value: run.runId, label: runOptionLabel(run, index) }))

  function renderCharts() {
    if (error) {
      return <p className="lr-message">Unable to load this run, please try again</p>
    }

    if (!data?.autoscaleRun) {
      return null
    }

    return <AutoscaleRunCharts run={data.autoscaleRun} />
  }

  if (runsError) {
    return (
      <div className="positions-container loaded">
        <p className="lr-message">Unable to load runs, please try again</p>
      </div>
    )
  }

  if (runsData && !runs.length) {
    return (
      <div className="positions-container loaded">
        <p className="lr-message">No autoscaling runs recorded yet.</p>
      </div>
    )
  }

  return (
    <>
      <div className="lr-header">
        <Select label="Run" value={current?.runId || ''} onChange={setSelected} options={runOptions} loaded={isLoaded} />

        <LoadNav />
      </div>

      <div className={`positions-container ${isLoaded && !loading ? 'loaded' : ''}`}>
        <div className="as-table-wrap">
          <AutoscaleComparison runs={runs} selectedRunId={current?.runId || null} onSelect={setSelected} />
        </div>

        {renderCharts()}
      </div>
    </>
  )
}

export default AutoscaleRun
