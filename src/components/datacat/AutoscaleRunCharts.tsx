import { useMemo, useState } from 'react'
import { curveStepAfter } from 'd3-shape'
import TimeSeriesChart, { type ChartLine, type ChartMarker } from './TimeSeriesChart'
import { findNearestPoint } from './timeSeries'
import { Y_LABEL_GAP } from './bucketChart'
import { RUN_STROKE_WIDTH, SERIES_ONE, SERIES_TWO, formatMs, formatPercent, formatWhole, toTime } from './runCharts'
import type { AutoscaleMinute, AutoscaleRunDetail } from '../../lib/types.ts'
import '../../stylesheets/datacat/loadrun.css'

interface Props {
  run: AutoscaleRunDetail
}

const LEAD_MS = 60 * 1000
const TAIL_MS = 5 * 60 * 1000
const MINUTE_MS = 60 * 1000

function formatRate(value: number) {
  return `${Math.round(value).toLocaleString()}/s`
}

function inWindow(at: string, from: number, to: number) {
  const time = toTime(at)

  return time >= from && time <= to
}

function toRequestLines(minutes: AutoscaleMinute[]): ChartLine[] {
  return [
    { key: 'offered', label: 'offered', color: SERIES_TWO, points: minutes.map((minute) => ({ time: toTime(minute.at), value: minute.offered })) },
    { key: 'served', label: 'served', color: SERIES_ONE, points: minutes.map((minute) => ({ time: toTime(minute.at), value: minute.served })) },
  ]
}

function toTaskLines(minutes: AutoscaleMinute[]): ChartLine[] {
  return [{ key: 'healthy', label: 'healthy tasks', color: 'var(--dc-healthy)', points: minutes.map((minute) => ({ time: toTime(minute.at), value: minute.healthy })) }]
}

function toLatencyLines(minutes: AutoscaleMinute[]): ChartLine[] {
  return [
    { key: 'p99', label: 'p99', color: 'var(--dc-latency-p99)', points: minutes.map((minute) => ({ time: toTime(minute.at), value: minute.p99Ms })) },
    { key: 'p50', label: 'p50', color: 'var(--dc-latency-p50)', points: minutes.map((minute) => ({ time: toTime(minute.at), value: minute.p50Ms })) },
  ]
}

function toCpuLines(run: AutoscaleRunDetail, minutes: AutoscaleMinute[], from: number, to: number): ChartLine[] {
  const points = run.cpuPoints.filter((point) => inWindow(point.at, from, to))

  if (points.length > 0) {
    return [{ key: 'cpu', label: 'hottest task, every 10 s', color: 'var(--dc-cpu)', points: points.map((point) => ({ time: toTime(point.at), value: point.max })) }]
  }

  return [{ key: 'cpu', label: 'hottest task, every minute', color: 'var(--dc-cpu)', points: minutes.map((minute) => ({ time: toTime(minute.at), value: minute.cpuMax })) }]
}

function kills(run: AutoscaleRunDetail) {
  return run.events.filter((event) => event.kind === 'kill')
}

function toKillMarkers(run: AutoscaleRunDetail): ChartMarker[] {
  return kills(run).map((event) => ({ key: `kill-${event.at}`, time: toTime(event.at), tone: 'kill' }))
}

function toScaleMarkers(run: AutoscaleRunDetail): ChartMarker[] {
  return run.events.filter((event) => event.kind === 'scale').map((event) => ({ key: `scale-${event.at}`, time: toTime(event.at), tone: 'scale' }))
}

function describeMinute(run: AutoscaleRunDetail, minuteStart: number) {
  const replaced = kills(run).filter((event) => toTime(event.at) >= minuteStart && toTime(event.at) < minuteStart + MINUTE_MS)

  if (!replaced.length) {
    return ''
  }

  return replaced.length === 1 ? 'task replaced' : `${replaced.length} tasks replaced`
}

const AutoscaleRunCharts = ({ run }: Props) => {
  const [hoveredTime, setHoveredTime] = useState<number | null>(null)
  const [pinnedTime, setPinnedTime] = useState<number | null>(null)
  const [pinnedRunId, setPinnedRunId] = useState(run.runId)
  const [requestsYLabelWidth, setRequestsYLabelWidth] = useState(0)
  const [tasksYLabelWidth, setTasksYLabelWidth] = useState(0)
  const [latencyYLabelWidth, setLatencyYLabelWidth] = useState(0)
  const [cpuYLabelWidth, setCpuYLabelWidth] = useState(0)

  if (run.runId !== pinnedRunId) {
    setPinnedRunId(run.runId)
    setPinnedTime(null)
  }

  const from = toTime(run.startedAt) - LEAD_MS
  const to = toTime(run.endedAt) + TAIL_MS

  const minutes = useMemo(() => run.minutes.filter((minute) => inWindow(minute.at, from, to)), [run.minutes, from, to])
  const requestLines = useMemo(() => toRequestLines(minutes), [minutes])
  const taskLines = useMemo(() => toTaskLines(minutes), [minutes])
  const latencyLines = useMemo(() => toLatencyLines(minutes), [minutes])
  const cpuLines = useMemo(() => toCpuLines(run, minutes, from, to), [run, minutes, from, to])
  const killMarkers = useMemo(() => toKillMarkers(run), [run])
  const scaleMarkers = useMemo(() => toScaleMarkers(run), [run])
  const decisionMarkers = useMemo(() => [...scaleMarkers, ...killMarkers], [scaleMarkers, killMarkers])
  const minuteMarks = useMemo(() => minutes.map((minute) => ({ time: toTime(minute.at) })), [minutes])

  if (!minutes.length) {
    return <p className="lr-message">No minutes recorded for this run.</p>
  }

  const chartLeft = Math.max(requestsYLabelWidth, tasksYLabelWidth, latencyYLabelWidth, cpuYLabelWidth) + Y_LABEL_GAP
  const detailTime = pinnedTime ?? hoveredTime
  let hoverDetail: string | undefined

  if (detailTime !== null) {
    const nearest = findNearestPoint(minuteMarks, detailTime)

    if (nearest) {
      hoverDetail = describeMinute(run, nearest.time) || undefined
    }
  }

  return (
    <div className="lr-panels">
      {decisionMarkers.length > 0 && (
        <div className="as-marker-key">
          {scaleMarkers.length > 0 && (
            <>
              <span className="as-marker-glyph scale">┆</span>
              <span>scaling decision</span>
            </>
          )}
          {killMarkers.length > 0 && (
            <>
              <span className="as-marker-glyph kill">│</span>
              <span>task replaced</span>
            </>
          )}
        </div>
      )}

      <TimeSeriesChart
        title="Requests (req/s)"
        lines={requestLines}
        from={from}
        to={to}
        yAxis="auto"
        formatValue={formatRate}
        hoveredTime={hoveredTime}
        setHoveredTime={setHoveredTime}
        pinnedTime={pinnedTime}
        setPinnedTime={setPinnedTime}
        showTimeLabels={false}
        showHoverTime
        hoverDetail={hoverDetail}
        chartLeft={chartLeft}
        setYLabelWidth={setRequestsYLabelWidth}
        strokeWidth={RUN_STROKE_WIDTH}
        markers={killMarkers}
        expandable
        tooltip
        pinTooltip
      />

      <TimeSeriesChart
        title="Healthy tasks"
        lines={taskLines}
        from={from}
        to={to}
        yAxis="auto"
        curve={curveStepAfter}
        formatValue={formatWhole}
        hoveredTime={hoveredTime}
        setHoveredTime={setHoveredTime}
        pinnedTime={pinnedTime}
        setPinnedTime={setPinnedTime}
        showTimeLabels={false}
        showHoverTime={false}
        chartLeft={chartLeft}
        setYLabelWidth={setTasksYLabelWidth}
        strokeWidth={RUN_STROKE_WIDTH}
        markers={decisionMarkers}
        integerTicks
        tooltip
        pinTooltip
      />

      <TimeSeriesChart
        title="Latency (ms)"
        lines={latencyLines}
        from={from}
        to={to}
        yAxis="auto"
        formatValue={formatMs}
        hoveredTime={hoveredTime}
        setHoveredTime={setHoveredTime}
        pinnedTime={pinnedTime}
        setPinnedTime={setPinnedTime}
        showTimeLabels={false}
        showHoverTime={false}
        chartLeft={chartLeft}
        setYLabelWidth={setLatencyYLabelWidth}
        strokeWidth={RUN_STROKE_WIDTH}
        markers={decisionMarkers}
        expandable
        tooltip
        pinTooltip
      />

      <TimeSeriesChart
        title="CPU (%)"
        lines={cpuLines}
        from={from}
        to={to}
        yAxis="percent"
        formatValue={formatPercent}
        hoveredTime={hoveredTime}
        setHoveredTime={setHoveredTime}
        pinnedTime={pinnedTime}
        setPinnedTime={setPinnedTime}
        showTimeLabels
        showHoverTime={false}
        chartLeft={chartLeft}
        setYLabelWidth={setCpuYLabelWidth}
        strokeWidth={RUN_STROKE_WIDTH}
        markers={killMarkers}
        tooltip
        pinTooltip
      />
    </div>
  )
}

export default AutoscaleRunCharts
