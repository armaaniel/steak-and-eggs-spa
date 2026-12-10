import { useOutletContext } from 'react-router-dom'
import { gql, useQuery } from '@apollo/client'
import { useEffect, useRef, useState } from 'react'
import UptimeChart from '../../components/datacat/UptimeChart'
import SyntheticRunRow from '../../components/datacat/SyntheticRunRow'
import JobBoxes from '../../components/datacat/JobBoxes'
import useTransition from '../../hooks/useTransition.ts'
import type { DatacatRange } from '../../hooks/useDatacatRange'
import { toBucketLabel } from '../../lib/utils.ts'
import { Y_LABEL_GAP, type Hover } from '../../components/datacat/bucketChart'
import '../../stylesheets/datacat/uptime.css'
import type { SyntheticBucket, SyntheticRun, OutletContextType, Trace, CanarySlo, JobSummary, LivePriceCheck } from '../../lib/types.ts'

const GET_BUCKETS = gql`
  query getSyntheticBuckets($range: String!) {
    syntheticBuckets(range: $range) {
      bucket
      bucketEnd
      started
      completed
      failures
      expected
    }
    canarySlo(range: $range) {
      target
      good
      expected
      periodGood
      periodExpected
      budgetAllowed
      budgetUsed
    }
  }
`

const GET_RUNS = gql`
  query getSyntheticRuns($bucket: ISO8601DateTime!, $bucketEnd: ISO8601DateTime!) {
    syntheticRuns(bucket: $bucket, bucketEnd: $bucketEnd) {
      runId
      startedAt
      requestCount
      failures
      result
    }
  }
`

interface BucketsData {
  syntheticBuckets: SyntheticBucket[]
  canarySlo: CanarySlo
}

interface RunsData {
  syntheticRuns: SyntheticRun[]
}

const RUN_GROUPS: { label: string; result: SyntheticRun['result'] }[] = [
  { label: 'Failed', result: 'fail' },
  { label: 'Passed', result: 'pass' },
  { label: 'No verdict', result: null },
]

function renderPlaceholderRun(_: unknown, index: number) {
  return (
    <div key={index} className="uptime-run">
      <div className="uptime-run-trigger">&nbsp;</div>
    </div>
  )
}

function Uptime() {
  const { detail, setDetail, range } = useOutletContext<OutletContextType>()
  const selectedTrace = detail?.kind === 'trace' ? detail.trace : null
  const selectTrace = (trace: Trace) => setDetail({ kind: 'trace', trace })
  const selectedJob = detail?.kind === 'job' ? detail.name : null
  const selectJob = (job: JobSummary) => setDetail(selectedJob === job.name ? null : { kind: 'job', name: job.name, label: job.label })
  const selectedLivePrice = detail?.kind === 'livePrice' ? detail.runId : null
  const selectLivePrice = (run: SyntheticRun, check: LivePriceCheck) => setDetail({ kind: 'livePrice', runId: run.runId, result: run.result, check })

  const [picked, setPicked] = useState<{ range: DatacatRange; bucket: SyntheticBucket } | null>(null)
  const selectedBucket = picked?.range === range ? picked.bucket : null

  if (picked !== null && picked.range !== range) {
    setPicked(null)
  }
  const selectBucket = (bucket: SyntheticBucket) => setPicked(selectedBucket?.bucket === bucket.bucket ? null : { range, bucket })
  const [drawerBucket, setDrawerBucket] = useState<SyntheticBucket | null>(null)
  const [openRunIds, setOpenRunIds] = useState<SyntheticRun['runId'][]>([])
  const drawerRef = useRef<HTMLDivElement>(null)

  if (selectedBucket !== null && selectedBucket !== drawerBucket) {
    setDrawerBucket(selectedBucket)
    setOpenRunIds([])
  }

  function toggleRun(runId: SyntheticRun['runId']) {
    if (openRunIds.includes(runId)) {
      setOpenRunIds(openRunIds.filter(function (openRunId) {
        return openRunId !== runId
      }))
      return
    }

    setOpenRunIds([...openRunIds, runId])
  }

  const bucketOpen = selectedBucket !== null

  useEffect(() => {
    if (!bucketOpen) {
      return
    }

    function releaseDrawerFocus() {
      const focused = document.activeElement
      const drawer = drawerRef.current

      if (drawer !== null && focused instanceof HTMLElement && drawer.contains(focused)) {
        focused.blur()
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') {
        return
      }

      releaseDrawerFocus()

      if (openRunIds.length > 0) {
        setOpenRunIds(openRunIds.slice(0, -1))
        return
      }

      setPicked(null)
    }

    window.addEventListener('keydown', closeOnEscape)

    return function stopListening() {
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [bucketOpen, openRunIds])

  const [hover, setHover] = useState<Hover | null>(null)
  const [yLabelWidth, setYLabelWidth] = useState(0)
  const chartLeft = yLabelWidth + Y_LABEL_GAP

  const { loading, error, data, previousData } = useQuery<BucketsData>(GET_BUCKETS, {
    variables: { range },
    fetchPolicy: 'cache-and-network',
  })
  const [openedFromCache] = useState(data !== undefined)

  const {
    loading: runsLoading,
    error: runsError,
    data: runsData,
  } = useQuery<RunsData>(GET_RUNS, {
    variables: { bucket: drawerBucket?.bucket, bucketEnd: drawerBucket?.bucketEnd },
    skip: !drawerBucket,
  })

  const isLoaded = useTransition(loading, data || error) || openedFromCache
  const runsLoaded = useTransition(runsLoading, runsData || runsError)

  const shownData = data ?? previousData
  const buckets = shownData?.syntheticBuckets || []
  const runs = runsData?.syntheticRuns || []
  const hasFailedRun = runs.some((run) => run.result === 'fail')

  function renderRun(run: SyntheticRun) {
    return (
      <SyntheticRunRow
        key={run.runId}
        run={run}
        isOpen={openRunIds.includes(run.runId)}
        toggleOpen={() => toggleRun(run.runId)}
        selectedTrace={selectedTrace}
        setSelectedTrace={selectTrace}
        livePriceSelected={selectedLivePrice === run.runId}
        selectLivePrice={(check) => selectLivePrice(run, check)}
      />
    )
  }

  function renderRunGroup(group: (typeof RUN_GROUPS)[number]) {
    const groupRuns = runs.filter((run) => run.result === group.result)

    if (groupRuns.length === 0) {
      return null
    }

    return (
      <div key={group.label} className="uptime-runs">
        <p className="uptime-run-group-label">{group.label} ({groupRuns.length})</p>
        {groupRuns.map(renderRun)}
      </div>
    )
  }

  const slo = shownData?.canarySlo
  const sli = slo && slo.expected > 0 ? (slo.good / slo.expected) * 100 : null
  const belowTarget = slo !== undefined && sli !== null && sli < slo.target * 100
  const periodSli = slo && slo.periodExpected > 0 ? (slo.periodGood / slo.periodExpected) * 100 : null
  const periodBelowTarget = slo !== undefined && periodSli !== null && periodSli < slo.target * 100
  const budgetLeft = slo && slo.budgetAllowed > 0 ? Math.max(0, 1 - slo.budgetUsed / slo.budgetAllowed) * 100 : null
  const budgetSpent = slo !== undefined && slo.budgetUsed > slo.budgetAllowed

  return (
    <>
      {slo && (
        <div className={`positions-container ${isLoaded ? 'loaded' : ''}`} data-ready={isLoaded}>
          <div className={`uptime-slo chart-fade ${loading ? 'dimmed' : ''}`}>
            <div>
              <p className="uptime-slo-label">Last {range}</p>
              <p className={`uptime-slo-value ${belowTarget ? 'critical' : ''}`}>{sli === null ? '-' : `${sli.toFixed(2)}%`}</p>
              <p className="uptime-slo-detail">{slo.good.toLocaleString()} / {slo.expected.toLocaleString()} runs passed</p>
            </div>

            <div>
              <p className="uptime-slo-label">SLO: {(slo.target * 100).toFixed(1)}% over 30 days</p>
              <p className={`uptime-slo-value ${periodBelowTarget ? 'critical' : ''}`}>{periodSli === null ? '-' : `${periodSli.toFixed(2)}%`}</p>
              <p className="uptime-slo-detail">{slo.periodGood.toLocaleString()} / {slo.periodExpected.toLocaleString()} runs passed</p>
            </div>

            <div className="uptime-slo-budget">
              <p className="uptime-slo-label">Error budget</p>
              <p className={`uptime-slo-value ${budgetSpent ? 'critical' : ''}`}>{budgetLeft === null ? '-' : `${budgetLeft.toFixed(0)}% left`}</p>
              <p className="uptime-slo-detail">{slo.budgetUsed.toLocaleString()} of {slo.budgetAllowed.toLocaleString()} bad runs used, last 30 days</p>
            </div>

            <JobBoxes selectedName={selectedJob} selectJob={selectJob} />
          </div>
        </div>
      )}

      <div className={`positions-container ${isLoaded ? 'loaded' : ''}`} data-ready={isLoaded}>
        {error ? 
					<p className="uptime-message">Unable to load uptime data, please try again</p> 
					: 
				<div className={`lr-panels chart-fade ${loading ? 'dimmed' : ''}`}>
					<UptimeChart buckets={buckets} hover={hover} setHover={setHover} chartLeft={chartLeft} setYLabelWidth={setYLabelWidth} selectedBucket={selectedBucket} selectBucket={selectBucket} />
				</div>}
      </div>

      {drawerBucket && (
        <div ref={drawerRef} className={`uptime-drawer ${selectedBucket ? '' : 'closed'}`}>
          <div className={`positions-container ${runsLoaded && !runsLoading ? 'loaded' : ''}`}>
            <p className="uptime-runs-title">Runs from {toBucketLabel(drawerBucket.bucket)}</p>

            {runsError ? (
              <p className="uptime-message">Unable to load runs, please try again</p>
            ) : runsLoading ? (
              <div className="uptime-runs" aria-hidden="true">
                {Array.from({ length: drawerBucket.started }, renderPlaceholderRun)}
              </div>
            ) : runs.length === 0 ? (
              <p className="uptime-message">No runs in this bucket</p>
            ) : hasFailedRun ? (
              RUN_GROUPS.map(renderRunGroup)
            ) : (
              <div className="uptime-runs">
                {runs.map(renderRun)}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

export default Uptime
