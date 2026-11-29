import { useOutletContext } from 'react-router-dom'
import { gql, useApolloClient, useQuery } from '@apollo/client'
import { useLayoutEffect, useMemo, useState } from 'react'
import TraceTable from '../../components/datacat/TraceTable'
import RequestsChart from '../../components/datacat/RequestsChart'
import TraceScatter from '../../components/datacat/TraceScatter'
import EndpointNav from '../../components/datacat/EndpointNav'
import SegmentedToggle from '../../components/datacat/SegmentedToggle'
import RangeSelect from '../../components/datacat/RangeSelect'
import useEndpoint from '../../hooks/useEndpoint'
import type { DatacatRange } from '../../hooks/useDatacatRange'
import useTransition from '../../hooks/useTransition.ts'
import { traceColumns, toSortVariables, type TraceSort } from '../../lib/traceColumns'
import { Y_LABEL_GAP, bucketFetchPolicy, dropEmptyBucketInProgress, type Hover } from '../../components/datacat/bucketChart'
import type { Trace, OutletContextType, ServiceBucket, ScatterPoint, TraceStats } from '../../lib/types.ts'
import '../../stylesheets/datacat/overview.css'

const GET_TRACES = gql`
  query getTraces($endpoint: String!, $range: String) {
    traceList(endpoint: $endpoint, range: $range) {
      id
      createdAt
      endpoint
      duration
      controller
      action
      status
      cacheHits
      cacheMisses
      errorClass
      errorLocation
      sentryEventId
    }
  }
`

const GET_ENDPOINT_CHARTS = gql`
  query getEndpointCharts($endpoint: String!, $range: String, $status: Int, $cache: TraceCacheFilter) {
    traceScatter(endpoint: $endpoint, range: $range, status: $status, cache: $cache) {
      id
      at
      status
      duration
      count
    }
    serviceTimeseries(range: $range, endpoint: $endpoint, includePartial: true, status: $status, cache: $cache) {
      bucket
      bucketEnd
      partial
      requests
      errors
      p50
      p95
      p99
    }
    traceStats(endpoint: $endpoint, range: $range, status: $status, cache: $cache) {
      p50
      p95
      p99
      totalRequests
      errorRate
    }
  }
`

const GET_TRACE = gql`
  query getTrace($id: ID!) {
    trace(id: $id) {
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

const GET_CAPPED_TRACES = gql`
  query getCappedTraces($endpoint: String!, $range: String, $bucket: ISO8601DateTime, $bucketEnd: ISO8601DateTime, $status: Int, $cache: TraceCacheFilter, $sort: TraceSort, $direction: SortDirection) {
    traceList(endpoint: $endpoint, range: $range, bucket: $bucket, bucketEnd: $bucketEnd, status: $status, cache: $cache, sort: $sort, direction: $direction) {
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

const TRACE_LIMIT = 1000
const NO_POINTS: ScatterPoint[] = []

interface TraceData {
  traceList: Trace[]
}

interface CappedTraceData {
  traceList: Trace[]
}

interface ChartsData {
  traceScatter: ScatterPoint[]
  serviceTimeseries: ServiceBucket[]
  traceStats: TraceStats
}

const usedCache = (trace: Trace) => (trace.cacheHits ?? 0) > 0

const usedDbOrApi = (trace: Trace) => (trace.cacheMisses ?? 0) > 0

const inBucket = (trace: Trace, bucket: ServiceBucket) => {
  const t = new Date(trace.createdAt).getTime()
  return t >= new Date(bucket.bucket).getTime() && t < new Date(bucket.bucketEnd).getTime()
}

function EndpointView() {
  const { detail, setDetail, usedRedis, usedApi, range, setRange, setEndpointStats } = useOutletContext<OutletContextType>()
  const selectedTrace = detail?.kind === 'trace' ? detail.trace : null
  const selectTrace = (trace: Trace) => setDetail({ kind: 'trace', trace })

  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [cachePick, setCachePick] = useState<{ endpoint: string; value: string } | null>(null)
  const [sort, setSort] = useState<TraceSort | null>(null)
  const [sortBucket, setSortBucket] = useState<string | null>(null)
  const [picked, setPicked] = useState<{ range: DatacatRange; bucket: ServiceBucket } | null>(null)
  const selectedBucket = picked?.range === range ? picked.bucket : null

  // a selection belongs to the range it was made in, so switching ranges drops it instead of restoring it on the way back
  if (picked !== null && picked.range !== range) {
    setPicked(null)
  }
  const bucketKey = selectedBucket?.bucket ?? null

  if (bucketKey !== sortBucket) {
    setSortBucket(bucketKey)
    setSort(null)
  }
  const selectBucket = (bucket: ServiceBucket) => setPicked(selectedBucket?.bucket === bucket.bucket ? null : { range, bucket })

  const [hover, setHover] = useState<Hover | null>(null)
  const [scatterYLabelWidth, setScatterYLabelWidth] = useState(0)
  const [requestsYLabelWidth, setRequestsYLabelWidth] = useState(0)
  const chartLeft = Math.max(scatterYLabelWidth, requestsYLabelWidth) + Y_LABEL_GAP

  const { method, path, endpoint } = useEndpoint()
  const cacheFilter = cachePick?.endpoint === endpoint ? cachePick.value : 'all'
  const setCacheFilter = (value: string) => setCachePick({ endpoint, value })
  const { loading, error, data, previousData } = useQuery<TraceData>(GET_TRACES, {
    variables: { endpoint, range },
    fetchPolicy: 'cache-and-network',
  })
  const [openedFromCache] = useState(data !== undefined)

  const status = statusFilter === 'all' ? null : Number(statusFilter)
  const cache = usedRedis && cacheFilter !== 'all' ? cacheFilter : null
  const { loading: chartsLoading, error: chartsError, data: chartsData, previousData: previousChartsData } = useQuery<ChartsData>(GET_ENDPOINT_CHARTS, {
    variables: { endpoint, range, status, cache },
    fetchPolicy: 'cache-and-network',
  })
  const [chartsOpenedFromCache] = useState(chartsData !== undefined)

  const charts = chartsData ?? previousChartsData
  const shownStats = chartsData?.traceStats ?? null

  useLayoutEffect(() => {
    setEndpointStats(shownStats)

    return () => setEndpointStats(null)
  }, [shownStats, setEndpointStats])

  if (chartsLoading && hover !== null) {
    setHover(null)
  }

  const traceList = (data ?? previousData)?.traceList || []
  const listIsComplete = traceList.length < TRACE_LIMIT
  const askServer = !listIsComplete && (selectedBucket !== null || status !== null || cache !== null || sort !== null)

  const { loading: cappedLoading, error: cappedError, data: cappedData, previousData: previousCappedData } = useQuery<CappedTraceData>(GET_CAPPED_TRACES, {
    variables: { endpoint, range, bucket: selectedBucket?.bucket, bucketEnd: selectedBucket?.bucketEnd, status, cache, ...toSortVariables(sort) },
    skip: !askServer,
    fetchPolicy: bucketFetchPolicy(selectedBucket),
  })

  const client = useApolloClient()
  const openPoint = async (point: ScatterPoint) => {
    if (selectedTrace?.id === point.id) {
      setDetail(null)
      return
    }

    const { data: traceData } = await client.query<{ trace: Trace | null }>({ query: GET_TRACE, variables: { id: point.id }, fetchPolicy: 'cache-first' })
    if (traceData?.trace) selectTrace(traceData.trace)
  }

  const recordsPerPage = 18
  const isLoaded = useTransition(loading, data || error) || openedFromCache
  const chartsLoaded = useTransition(chartsLoading, chartsData || chartsError) || chartsOpenedFromCache

  let tableTraces = traceList
  if (askServer) {
    tableTraces = (cappedData ?? previousCappedData)?.traceList ?? traceList
  } else {
    if (selectedBucket) tableTraces = tableTraces.filter((trace) => inBucket(trace, selectedBucket))
    if (status !== null) tableTraces = tableTraces.filter((trace) => trace.status === status)
    if (cache === 'CACHED') tableTraces = tableTraces.filter(usedCache)
    if (cache === 'UNCACHED') tableTraces = tableTraces.filter(usedDbOrApi)
  }

  const seenStatuses = [...traceList, ...tableTraces].map((trace) => trace.status)
  const statuses = [...new Set(status === null ? seenStatuses : [...seenStatuses, status])].sort((a, b) => a - b)
  const requestBuckets = useMemo(() => dropEmptyBucketInProgress(charts?.serviceTimeseries || []), [charts])
  const cacheOptions = [
    { value: 'all', label: 'All' },
    { value: 'CACHED', label: 'Cache' },
    { value: 'UNCACHED', label: usedApi ? 'API' : 'DB' },
  ]
  const statusOptions = [{ value: 'all', label: 'Any' }, ...statuses.map((status) => ({ value: String(status), label: String(status) }))]

  return (
    <>
      <div className="endpoint-nav-div">
        <EndpointNav method={method} path={path} endpoint={endpoint} />

        <div className="endpoint-filters">
          <SegmentedToggle label="Status" value={statusFilter} onChange={setStatusFilter} options={statusOptions} loaded={isLoaded} />
          {usedRedis && <SegmentedToggle label="Served by" value={cacheFilter} onChange={setCacheFilter} options={cacheOptions} loaded={isLoaded} />}
          <RangeSelect value={range} onChange={setRange} loaded={isLoaded} />
        </div>
      </div>

      <div className={`positions-container chart-card ${isLoaded && chartsLoaded ? 'loaded' : ''}`}>
        <div className={`lr-panels chart-fade ${chartsLoading ? 'dimmed' : ''}`}>
          <TraceScatter points={charts?.traceScatter ?? NO_POINTS} buckets={requestBuckets} seriesKey={`${range}|${status}|${cache}`} hover={hover} chartLeft={chartLeft} setYLabelWidth={setScatterYLabelWidth} selectedId={selectedTrace?.id ?? null} selectedBucket={selectedBucket} selectPoint={openPoint} loading={chartsLoading && chartsData === undefined} />
        </div>

        <div className={`lr-panels chart-fade ${chartsLoading ? 'dimmed' : ''}`}>
          <RequestsChart buckets={requestBuckets} hover={hover} setHover={setHover} chartLeft={chartLeft} setYLabelWidth={setRequestsYLabelWidth} selectedBucket={selectedBucket} selectBucket={selectBucket} />
        </div>
      </div>

      <div className={`positions-container ${isLoaded && chartsLoaded ? 'loaded' : ''}`}>
        <TraceTable key={bucketKey ?? 'all'} traceData={tableTraces} columns={traceColumns} selectedTrace={selectedTrace} setSelectedTrace={selectTrace} recordsPerPage={recordsPerPage} error={error || cappedError} dimmed={cappedLoading} sortOnServer={!listIsComplete} onSortChange={setSort} />
      </div>
    </>
  )
}

function Endpoint() {
  const { endpoint } = useEndpoint()

  return <EndpointView key={endpoint} />
}

export default Endpoint
