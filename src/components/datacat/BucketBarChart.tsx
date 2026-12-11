import { useCallback, useLayoutEffect, useState, type MouseEvent } from 'react'
import { scaleLinear } from 'd3-scale'
import { HEIGHT, MARGIN, Y_LABEL_GAP, bucketAt, findWidestYLabel, findXLabels, formatYAxisValue, timeScale, type BarSeries, type ChartBar, type Hover, type XLabel } from './bucketChart'
import '../../stylesheets/datacat/loadrun.css'
import '../../stylesheets/datacat/charts.css'

interface Props {
  title: string
  emptyMessage: string
  bars: ChartBar[]
  series: BarSeries[]
  chartName: Hover['chart']
  hover: Hover | null
  setHover: (hover: Hover | null) => void
  chartLeft: number
  setYLabelWidth: (width: number) => void
  selectedIndex: number | null
  pinnedIndex?: number | null
  selectBar: (index: number) => void
  onBackgroundClick?: () => void
  showTimeLabels?: boolean
  tooltipKeys?: string[]
  tooltipKeysWhenAboveZero?: string[]
  pinSelected?: boolean
  isolatedKeys?: string[]
  toggleIsolated?: (key: string) => void
  totals?: Record<string, number>
}

const Y_LABEL_COUNT = 4
const TOOLTIP_TRANSFORM = 'translate(-50%, calc(-100% - 10px))'
const MARGIN_BOTTOM = 6

const FEW_BARS = 13
const MANY_BARS = 26
const FEW_BARS_PADDING = 0.77
const MANY_BARS_PADDING = 0.55

function findBarPadding(barCount: number) {
  return scaleLinear().domain([FEW_BARS, MANY_BARS]).range([FEW_BARS_PADDING, MANY_BARS_PADDING]).clamp(true)(barCount)
}

function findBarTotal(bar: ChartBar, series: BarSeries[]) {
  let total = 0

  for (const barSeries of series) {
    total += bar.segments[barSeries.key] ?? 0
  }

  return total
}

function findTallestBar(bars: ChartBar[], series: BarSeries[]) {
  let tallestBar = 0

  for (const bar of bars) {
    tallestBar = Math.max(tallestBar, findBarTotal(bar, series))
  }

  return tallestBar
}

function findActiveBar(bars: ChartBar[], hover: Hover | null) {
  if (hover === null) {
    return null
  }

  return bars[hover.index] ?? null
}

const BucketBarChart = ({ title, emptyMessage, bars, series, chartName, hover, setHover, chartLeft, setYLabelWidth, selectedIndex, pinnedIndex = null, selectBar, onBackgroundClick, showTimeLabels = false, tooltipKeys = [], tooltipKeysWhenAboveZero = [], pinSelected = false, isolatedKeys = [], toggleIsolated, totals }: Props) => {
  const [width, setWidth] = useState(0)
  const [pointerY, setPointerY] = useState<number | null>(null)

  const visibleSeries = isolatedKeys.length === 0 ? series : series.filter((barSeries) => isolatedKeys.includes(barSeries.key))

  const measureResize = useCallback((chartDiv: HTMLDivElement | null) => {
    if (chartDiv === null) {
      return
    }

    function handleResize(entries: ResizeObserverEntry[]) {
      const newWidth = Math.floor(entries[0].contentRect.width)
      setWidth(newWidth)
    }

    const observer = new ResizeObserver(handleResize)
    observer.observe(chartDiv)

    return function stopMeasuring() {
      observer.disconnect()
    }
  }, [])

  let marginBottom = MARGIN_BOTTOM

  if (showTimeLabels) {
    marginBottom = MARGIN.bottom
  }

  const chartTop = MARGIN.top
  const chartBottom = HEIGHT - marginBottom

  const tallestBar = findTallestBar(bars, visibleSeries)

  let yMax = tallestBar

  if (tallestBar === 0) {
    yMax = 1
  }

  const yScale = scaleLinear().domain([0, yMax]).nice(Y_LABEL_COUNT).range([chartBottom, chartTop])

  const yLabelValues = yScale.ticks(Y_LABEL_COUNT).filter(Number.isInteger)
  const yLabelWidth = findWidestYLabel(yLabelValues.map(formatYAxisValue))

  useLayoutEffect(() => {
    setYLabelWidth(yLabelWidth)
  }, [yLabelWidth, setYLabelWidth])

  if (bars.length === 0) {
    return <p className="lr-message">{emptyMessage}</p>
  }

  const chartRight = width - MARGIN.right
  const plotWidth = chartRight - chartLeft

  const xScale = timeScale(bars, chartLeft, chartRight)

  let xLabels: XLabel[] = []

  if (showTimeLabels) {
    xLabels = findXLabels(bars, xScale, plotWidth)
  }

  const firstBar = bars[0]
  const firstBucketWidth = xScale(firstBar.end) - xScale(firstBar.start)
  const barGap = (firstBucketWidth * findBarPadding(bars.length)) / 2
  const fullBarWidth = firstBucketWidth - 2 * barGap

  function renderGridline(count: number) {
    const gridlineY = yScale(count)

    return (
      <g key={count}>
        <line className="dc-grid" x1={chartLeft} x2={chartRight} y1={gridlineY} y2={gridlineY} />
        <text x={chartLeft - Y_LABEL_GAP} y={gridlineY} dy="0.32em" textAnchor="end">
          {formatYAxisValue(count)}
        </text>
      </g>
    )
  }

  function renderXLabel(xLabel: XLabel) {
    const halfLabelWidth = xLabel.text.length * 3.3

    if (xLabel.x - halfLabelWidth < 0 || xLabel.x + halfLabelWidth > width) {
      return null
    }

    return (
      <text key={xLabel.x} x={xLabel.x} y={chartBottom + 15} textAnchor="middle">
        {xLabel.text}
      </text>
    )
  }

  let highlightedIndex: number | null = null

  if (hover !== null) {
    highlightedIndex = hover.index
  }

  if (pinnedIndex !== null) {
    highlightedIndex = pinnedIndex
  }

  function renderBar(bar: ChartBar, index: number) {
    const barX = xScale(bar.start) - fullBarWidth / 2
    const barWidth = fullBarWidth

    let opacity = 1

    if (selectedIndex !== null && selectedIndex !== index) {
      opacity = 0.35
    }

    const segments = []
    let segmentBottomY = yScale(0)

    for (const barSeries of visibleSeries) {
      const value = bar.segments[barSeries.key] ?? 0
      let segmentHeight = yScale(0) - yScale(value)

      if (value > 0 && barSeries.minHeight !== undefined) {
        segmentHeight = Math.max(segmentHeight, barSeries.minHeight)
      }

      const topY = segmentBottomY - segmentHeight

      let color = barSeries.color

      if (barSeries.hoverColor !== undefined && highlightedIndex === index) {
        color = barSeries.hoverColor
      }

      segments.push(<rect key={barSeries.key} x={barX} y={topY} width={barWidth} height={segmentHeight} fill={color} />)
      segmentBottomY = topY
    }

    return (
      <g key={bar.start} opacity={opacity} data-bar-index={index}>
        {segments}
      </g>
    )
  }

  function handlePointerMove(event: MouseEvent<SVGSVGElement>) {
    const hoveredIndex = bucketAt(event, bars, xScale)
    const hoveringThisChart = hover !== null && hover.chart === chartName

    if (tooltipKeys.length > 0) {
      setPointerY(event.clientY - event.currentTarget.getBoundingClientRect().top)
    }

    if (hoveredIndex === null) {
      if (hoveringThisChart) {
        setHover(null)
      }

      return
    }

    if (!hoveringThisChart || hover.index !== hoveredIndex) {
      setHover({ chart: chartName, index: hoveredIndex })
    }
  }

  function handlePointerLeave() {
    setPointerY(null)

    if (hover !== null && hover.chart === chartName) {
      setHover(null)
    }
  }

  function findClickedBarIndex(event: MouseEvent<SVGSVGElement>) {
    if (!(event.target instanceof Element)) {
      return null
    }

    const barGroup = event.target.closest('[data-bar-index]')

    if (barGroup === null) {
      return null
    }

    return Number(barGroup.getAttribute('data-bar-index'))
  }

  function handleClick(event: MouseEvent<SVGSVGElement>) {
    if (selectedIndex !== null && onBackgroundClick !== undefined) {
      const clickedBarIndex = findClickedBarIndex(event)

      if (clickedBarIndex === null) {
        onBackgroundClick()
        return
      }

      selectBar(clickedBarIndex)
      return
    }

    const clickedIndex = bucketAt(event, bars, xScale)

    if (clickedIndex === null) {
      return
    }

    selectBar(clickedIndex)
  }

  const activeBar = findActiveBar(bars, hover)

  let selectedBar: ChartBar | null = null

  if (pinSelected && selectedIndex !== null) {
    selectedBar = bars[selectedIndex] ?? null
  }

  let pinnedBar: ChartBar | null = null

  if (pinnedIndex !== null) {
    pinnedBar = bars[pinnedIndex] ?? null
  }

  let legendBar = activeBar

  if (selectedBar !== null) {
    legendBar = selectedBar
  }

  if (pinnedBar !== null) {
    legendBar = pinnedBar
  }

  function findLegendValue(bar: ChartBar, barSeries: BarSeries) {
    if (bar.legendValues !== undefined) {
      return bar.legendValues[barSeries.key] ?? 0
    }

    return bar.segments[barSeries.key] ?? 0
  }

  function renderLegendEntry(barSeries: BarSeries) {
    const isolated = isolatedKeys.includes(barSeries.key)
    const off = isolatedKeys.length > 0 && !isolated
    const value = legendBar === null ? (totals?.[barSeries.key] ?? null) : findLegendValue(legendBar, barSeries)

    const contents = (
      <>
        <span className="dc-swatch" style={{ backgroundColor: barSeries.color }} />
        {barSeries.label}
        {!off && value !== null && <strong>{value.toLocaleString('en-us')}</strong>}
      </>
    )

    if (toggleIsolated === undefined) {
      return <span key={barSeries.key}>{contents}</span>
    }

    return (
      <button key={barSeries.key} type="button" className={off ? 'off' : ''} aria-pressed={isolated} onClick={() => toggleIsolated(barSeries.key)}>
        {contents}
      </button>
    )
  }

  function isLegendSeries(barSeries: BarSeries) {
    return !barSeries.hideInLegend
  }

  function isTooltipSeries(barSeries: BarSeries) {
    if (tooltipKeys.includes(barSeries.key)) {
      return true
    }

    if (activeBar === null || !tooltipKeysWhenAboveZero.includes(barSeries.key)) {
      return false
    }

    return findLegendValue(activeBar, barSeries) > 0
  }

  function renderTooltipRow(barSeries: BarSeries) {
    if (activeBar === null) {
      return null
    }

    return (
      <div key={barSeries.key}>
        <p className="dc-tooltip-name">
          <span className="dc-swatch" style={{ backgroundColor: barSeries.color }} />
          {barSeries.label}
        </p>
        <strong className="dc-tooltip-value">{findLegendValue(activeBar, barSeries).toLocaleString('en-us')}</strong>
      </div>
    )
  }

  let tooltipX: number | null = null

  if (selectedBar === null && pinnedBar === null && activeBar !== null && hover !== null && hover.chart === chartName && pointerY !== null && tooltipKeys.length > 0) {
    tooltipX = xScale(activeBar.start)
  }

  return (
    <>
      <div className="dc-chart-header" style={{ paddingRight: MARGIN.right }}>
        <p className="lr-panel-label">{title}</p>
        <div className="dc-legend">
          {legendBar !== null && legendBar.hoverText !== undefined && <span className="dc-hover-time">{legendBar.hoverText}</span>}
          {series.filter(isLegendSeries).map(renderLegendEntry)}
        </div>
      </div>
      <div ref={measureResize} className="dc-chart">
        <svg width={width} height={HEIGHT} onPointerMove={handlePointerMove} onPointerLeave={handlePointerLeave} onClick={handleClick} style={{ cursor: 'pointer' }}>
          {yLabelValues.map(renderGridline)}
          {xLabels.map(renderXLabel)}
          {bars.map(renderBar)}
        </svg>

        {tooltipX !== null && pointerY !== null && (
          <div className="dc-tooltip" style={{ left: tooltipX, top: pointerY, transform: TOOLTIP_TRANSFORM }}>
            {visibleSeries.filter(isTooltipSeries).map(renderTooltipRow)}
          </div>
        )}
      </div>
    </>
  )
}

export default BucketBarChart
