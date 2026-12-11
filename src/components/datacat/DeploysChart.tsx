import BucketBarChart from './BucketBarChart'
import type { BarSeries, ChartBar, Hover } from './bucketChart'
import { toSegmentKey, weekStart } from '../../lib/deploys.ts'
import type { Deploy } from '../../lib/types.ts'

interface Props {
  deploys: Deploy[]
  hover: Hover | null
  setHover: (hover: Hover | null) => void
  chartLeft: number
  setYLabelWidth: (width: number) => void
  selectedWeek: number | null
  selectWeek: (start: number) => void
  clearWeek: () => void
  isolatedKeys: string[]
  isolate: (keys: string[]) => void
}

const DEPLOY_SERIES: BarSeries[] = [
  { key: 'shipped', label: 'deployed', color: 'var(--dc-healthy)', hoverColor: '#95BA78' },
  { key: 'scan', label: 'scan failed', color: 'var(--dc-status-warn)', minHeight: 2.5 },
  { key: 'test', label: 'test failed', color: '#d9691a', minHeight: 2.5 },
  { key: 'deploy', label: 'deploy failed', color: '#a64ca6', minHeight: 2.5 },
  { key: 'canary', label: 'canary failed', color: '#dc3c3d', minHeight: 2.5 },
]

function emptySegments(): Record<string, number> {
  return Object.fromEntries(DEPLOY_SERIES.map((series) => [series.key, 0]))
}

function toTotals(deploys: Deploy[]) {
  const totals = emptySegments()

  for (const deploy of deploys) {
    if (deploy.pushedAt !== null) {
      totals[toSegmentKey(deploy)] += 1
    }
  }

  return totals
}

function toWeekBars(deploys: Deploy[]): ChartBar[] {
  const counts = new Map<number, Record<string, number>>()

  for (const deploy of deploys) {
    if (deploy.pushedAt === null) {
      continue
    }

    const start = weekStart(Date.parse(deploy.pushedAt))
    const segments = counts.get(start) ?? emptySegments()
    segments[toSegmentKey(deploy)] += 1
    counts.set(start, segments)
  }

  if (counts.size === 0) {
    return []
  }

  const bars: ChartBar[] = []
  const week = new Date(Math.min(...counts.keys()))
  const lastWeek = weekStart(Date.now())

  while (week.getTime() <= lastWeek) {
    const start = week.getTime()
    week.setDate(week.getDate() + 7)
    const segments = counts.get(start) ?? emptySegments()
    const hoverText = `Week of ${new Date(start).toLocaleDateString('en-us', { month: 'short', day: 'numeric' })}`

    bars.push({ start, end: week.getTime(), segments, hoverText, legendValues: segments })
  }

  return bars
}

const DeploysChart = ({ deploys, hover, setHover, chartLeft, setYLabelWidth, selectedWeek, selectWeek, clearWeek, isolatedKeys, isolate }: Props) => {
  const bars = toWeekBars(deploys)
  const totals = toTotals(deploys)
  const series = DEPLOY_SERIES.map((barSeries) => (totals[barSeries.key] === 0 ? { ...barSeries, hideInLegend: true } : barSeries))
  const selectedIndex = selectedWeek === null ? null : bars.findIndex((bar) => bar.start === selectedWeek)
  const legendKeys = series.filter((barSeries) => !barSeries.hideInLegend).map((barSeries) => barSeries.key)

  function toggleIsolated(key: string) {
    const keys = isolatedKeys.includes(key) ? isolatedKeys.filter((isolated) => isolated !== key) : [...isolatedKeys, key]
    const everyKind = legendKeys.every((legendKey) => keys.includes(legendKey))

    isolate(everyKind ? [] : keys)
  }

  function selectBar(index: number) {
    const bar = bars[index]
    const pushes = Object.values(bar.segments).reduce((sum, count) => sum + count, 0)

    if (pushes === 0 || bar.start === selectedWeek) {
      clearWeek()
      return
    }

    selectWeek(bar.start)
  }

  return (
    <BucketBarChart
      title="Pushes to main, by week"
      emptyMessage="No pushes recorded yet."
      bars={bars}
      series={series}
      chartName="deploys"
      hover={hover}
      setHover={setHover}
      chartLeft={chartLeft}
      setYLabelWidth={setYLabelWidth}
      selectedIndex={selectedIndex === -1 ? null : selectedIndex}
      selectBar={selectBar}
      onBackgroundClick={clearWeek}
      showTimeLabels
      tooltipKeys={['shipped']}
      tooltipKeysWhenAboveZero={['scan', 'test', 'deploy', 'canary']}
      pinSelected
      isolatedKeys={isolatedKeys}
      toggleIsolated={toggleIsolated}
      totals={totals}
    />
  )
}

export default DeploysChart
