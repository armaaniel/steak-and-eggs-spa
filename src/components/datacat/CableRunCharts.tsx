import { useMemo, useState } from 'react'
import { curveStepAfter } from 'd3-shape'
import TimeSeriesChart, { type ChartLine } from './TimeSeriesChart'
import { findNearestPoint } from './timeSeries'
import { Y_LABEL_GAP } from './bucketChart'
import { PRESSURE_DRAWER_HEIGHT, RUN_STROKE_WIDTH, SERIES_ONE, SERIES_TWO, describeMajorGcs, formatMs, formatMsPerSecond, formatPercent, toPressureLines, toResourceLines, toTime } from './runCharts'
import type { CableCompareRow, RunMetricPoint } from '../../lib/types.ts'
import '../../stylesheets/datacat/loadrun.css'
import '../../stylesheets/datacat/ingester.css'

interface Props {
  rows: CableCompareRow[]
  step: number
  cpu?: RunMetricPoint[]
  memory?: RunMetricPoint[]
  cpuUsed?: RunMetricPoint[]
  memoryUsed?: RunMetricPoint[]
  pressure?: RunMetricPoint[]
  gcTime?: RunMetricPoint[]
  gcMajor?: RunMetricPoint[]
  gcMajorBy?: Record<string, RunMetricPoint[]>
  statsOpen?: boolean
  fadingOut?: boolean
}

type Panel = 'fanout' | 'lag' | 'resources'

const NO_POINTS: RunMetricPoint[] = []
const NO_REASONS: Record<string, RunMetricPoint[]> = {}

function formatRate(value: number) {
  return `${Math.round(value).toLocaleString()}/s`
}

function perSecond(count: number | null, bucketSeconds: number) {
  if (count === null) {
    return null
  }

  return count / bucketSeconds
}

function toFanoutLines(rows: CableCompareRow[], bucketSeconds: number): ChartLine[] {
  return [
    { key: 'expected', label: 'expected', color: SERIES_TWO, points: rows.map((row) => ({ time: toTime(row.at), value: perSecond(row.expected, bucketSeconds) })), formatValue: formatRate },
    { key: 'received', label: 'received', color: SERIES_ONE, points: rows.map((row) => ({ time: toTime(row.at), value: perSecond(row.received, bucketSeconds) })), formatValue: formatRate },
  ]
}

function toLagLines(rows: CableCompareRow[]): ChartLine[] {
  return [
    { key: 'p99', label: 'p99', color: SERIES_TWO, points: rows.map((row) => ({ time: toTime(row.at), value: row.p99LagMs })) },
    { key: 'p50', label: 'p50', color: SERIES_ONE, points: rows.map((row) => ({ time: toTime(row.at), value: row.p50LagMs })) },
  ]
}

function toLagTooltipLines(rows: CableCompareRow[], bucketSeconds: number, resourceLines: ChartLine[]): ChartLine[] {
  const receivedLines = toFanoutLines(rows, bucketSeconds).filter((chartLine) => chartLine.key === 'received')
  const cpuLines = resourceLines.filter((chartLine) => chartLine.key === 'cpu')

  return [...receivedLines, ...cpuLines]
}

function describeFanout(row: CableCompareRow, bucketSeconds: number) {
  const published = perSecond(row.published, bucketSeconds)

  return `${published === null ? '-' : formatRate(published)} published`
}

const CableRunCharts = ({ rows, step, cpu = NO_POINTS, memory = NO_POINTS, cpuUsed = NO_POINTS, memoryUsed = NO_POINTS, pressure = NO_POINTS, gcTime = NO_POINTS, gcMajor = NO_POINTS, gcMajorBy = NO_REASONS, statsOpen = false, fadingOut = false }: Props) => {
  const [hoveredTime, setHoveredTime] = useState<number | null>(null)
  const [pinnedTime, setPinnedTime] = useState<number | null>(null)
  const pinKey = rows.length > 0 ? `${rows[0].at}|${rows[rows.length - 1].at}` : ''
  const [pinnedKey, setPinnedKey] = useState(pinKey)

  if (pinKey !== pinnedKey) {
    setPinnedKey(pinKey)
    setPinnedTime(null)
  }
  const [fanoutYLabelWidth, setFanoutYLabelWidth] = useState(0)
  const [lagYLabelWidth, setLagYLabelWidth] = useState(0)
  const [resourcesYLabelWidth, setResourcesYLabelWidth] = useState(0)
  const [pressureYLabelWidth, setPressureYLabelWidth] = useState(0)
  const [showPressure, setShowPressure] = useState(false)

  const times = useMemo(() => rows.map((row) => toTime(row.at)), [rows])

  const fanoutLines = useMemo(() => toFanoutLines(rows, step), [rows, step])
  const lagLines = useMemo(() => toLagLines(rows), [rows])
  const resourceLines = useMemo(() => toResourceLines(cpu, memory, cpuUsed, memoryUsed), [cpu, memory, cpuUsed, memoryUsed])
  const pressureLines = useMemo(() => toPressureLines(pressure, gcTime), [pressure, gcTime])
  const lagTooltipLines = useMemo(() => toLagTooltipLines(rows, step, resourceLines), [rows, step, resourceLines])
  const rowMarks = useMemo(() => rows.map((row) => ({ time: toTime(row.at), row })), [rows])

  if (!rows.length) return <p className="lr-message">No samples for this run yet.</p>

  const chartLeft = Math.max(fanoutYLabelWidth, lagYLabelWidth, resourcesYLabelWidth, pressureYLabelWidth) + Y_LABEL_GAP
  const hasResources = resourceLines.length > 0
  const hasPressure = pressureLines.length > 0
  const hasLag = rows.some((row) => row.p50LagMs !== null || row.p99LagMs !== null)
  const from = times[0]
  const to = times[times.length - 1]

  let axisPanel: Panel = 'fanout'

  if (hasLag) {
    axisPanel = 'lag'
  }

  if (hasResources) {
    axisPanel = 'resources'
  }

  const detailTime = pinnedTime ?? hoveredTime
  let detailRow: CableCompareRow | null = null

  if (detailTime !== null) {
    detailRow = findNearestPoint(rowMarks, detailTime)?.row ?? null
  }

  const totals = rows.reduce(
    (sum, row) => {
      const comparable = row.expected !== null

      return {
        published: sum.published + (row.published ?? 0),
        expected: sum.expected + (comparable ? row.expected! : 0),
        delivered: sum.delivered + (comparable ? row.received ?? 0 : 0)
      }
    },
    { published: 0, expected: 0, delivered: 0 }
  )

  const peakClients = rows.find((row) => row.peakClients !== null)?.peakClients ?? 0

  const dropped = totals.expected - totals.delivered
  const deliveryRate = totals.expected > 0 ? (totals.delivered / totals.expected) * 100 : null

  return (
    <div className="lr-panels">
      <h3 className="lr-title">PriceChannel broadcast</h3>

      <TimeSeriesChart
        title="Fan-out (frames/s)"
        lines={fanoutLines}
        from={from}
        to={to}
        yAxis="auto"
        formatValue={formatRate}
        hoveredTime={hoveredTime}
        setHoveredTime={setHoveredTime}
        pinnedTime={pinnedTime}
        setPinnedTime={setPinnedTime}
        showTimeLabels={axisPanel === 'fanout'}
        showHoverTime
        hoverDetail={detailRow ? describeFanout(detailRow, step) : undefined}
        chartLeft={chartLeft}
        setYLabelWidth={setFanoutYLabelWidth}
        strokeWidth={RUN_STROKE_WIDTH}
        fadingOut={fadingOut}
        expandable
        tooltip
        pinTooltip
        tooltipKeys={['received']}
      />

      {hasLag && (
        <TimeSeriesChart
          title="Delivery lag (ms)"
          lines={lagLines}
          from={from}
          to={to}
          yAxis="auto"
          formatValue={formatMs}
          hoveredTime={hoveredTime}
          setHoveredTime={setHoveredTime}
          pinnedTime={pinnedTime}
          setPinnedTime={setPinnedTime}
          showTimeLabels={axisPanel === 'lag'}
          showHoverTime={false}
          chartLeft={chartLeft}
          setYLabelWidth={setLagYLabelWidth}
            strokeWidth={RUN_STROKE_WIDTH}
          fadingOut={fadingOut}
          expandable
          logToggle
          tooltip
          pinTooltip
          tooltipExtraLines={lagTooltipLines}
        />
      )}

      {hasResources && (
        <TimeSeriesChart
          title="CPU and memory (%)"
          lines={resourceLines}
          from={from}
          to={to}
          yAxis="percent"
          curve={curveStepAfter}
          formatValue={formatPercent}
          hoveredTime={hoveredTime}
          setHoveredTime={setHoveredTime}
          pinnedTime={pinnedTime}
          setPinnedTime={setPinnedTime}
          showTimeLabels={axisPanel === 'resources'}
          showHoverTime={false}
          chartLeft={chartLeft}
          setYLabelWidth={setResourcesYLabelWidth}
            strokeWidth={RUN_STROKE_WIDTH}
          fadingOut={fadingOut}
          expandable
          tooltip
          pinTooltip
          tooltipKeys={['cpu', 'memory']}
          toggleLines
          defaultHiddenKeys={['memory']}
        />
      )}

      {hasPressure && (
        <div>
          <button type="button" className="ing-panel-toggle" onClick={() => setShowPressure(!showPressure)} aria-expanded={showPressure}>
            CPU pressure and GC (ms/s)
            <svg width="12" height="12" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg" className={`stats-v ${showPressure ? 'open' : ''}`}>
              <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <div className={`ing-drawer ${showPressure ? 'open' : ''}`} style={{ maxHeight: showPressure ? PRESSURE_DRAWER_HEIGHT : 0 }} inert={!showPressure}>
            <div className="lr-panels">
              <TimeSeriesChart
                title=""
                lines={pressureLines}
                from={from}
                to={to}
                yAxis="auto"
                formatValue={formatMsPerSecond}
                hoveredTime={hoveredTime}
                setHoveredTime={setHoveredTime}
                pinnedTime={pinnedTime}
                setPinnedTime={setPinnedTime}
                showTimeLabels
                showHoverTime={false}
                hoverDetail={detailRow ? describeMajorGcs(gcMajor, gcMajorBy, toTime(detailRow.at), step) : undefined}
                chartLeft={chartLeft}
                setYLabelWidth={setPressureYLabelWidth}
                strokeWidth={RUN_STROKE_WIDTH}
                fadingOut={fadingOut}
                tooltip
                pinTooltip
                tooltipKeys={['pressure', 'gc']}
                toggleLines
                defaultHiddenKeys={['pressure']}
              />
            </div>
          </div>
        </div>
      )}

      <div className={`lr-stats ${statsOpen ? 'open' : ''}`}>
        <div className="lr-stat">
          <p className="lr-stat-label">Published</p>
          <p className="lr-stat-value">{totals.published.toLocaleString()}</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">Peak clients</p>
          <p className="lr-stat-value">{peakClients.toLocaleString()}</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">Expected</p>
          <p className="lr-stat-value">{totals.expected.toLocaleString()}</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">Received</p>
          <p className="lr-stat-value">{totals.delivered.toLocaleString()}</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">Dropped</p>
          <p className={`lr-stat-value ${dropped > 0 ? 'warn' : ''}`}>{dropped.toLocaleString()}</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">Delivery</p>
          <p className="lr-stat-value">{deliveryRate === null ? '-' : `${deliveryRate.toFixed(1)}%`}</p>
        </div>
      </div>
    </div>
  )
}

export default CableRunCharts
