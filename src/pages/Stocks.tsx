import '../stylesheets/stocks.css'
import Chart from '../components/Chart'
import LiveChart from '../components/LiveChart'
import ChartRanges from '../components/ChartRanges'
import useStoredRange from '../hooks/useStoredRange'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import PositionTable from '../components/PositionTable'
import BuySell from '../components/BuySell'
import NotFoundTwo from '../components/NotFoundTwo'
import { useDemo } from '../layouts/Public'
import { toReadable, toCurrency, toChange } from '../lib/utils.ts'
import apiFetch from '../lib/apiFetch'
import { cachedResponses } from '../lib/apiCache'
import useApi from '../hooks/useApi'
import type { ScreenPoint } from '../hooks/useMorphingPoints'
import type { LiveSnapshot } from '../components/LiveChart'
import usePriceSubscriptions from '../hooks/usePriceSubscriptions'
import { useAuth } from '../lib/auth'
import TickerLogo from '../components/TickerLogo'
import type { TickerData, UserData, ChartData, Price, Open, Position } from '../lib/types.ts'

interface MarketData {
  high: number | string
  open: number | string
  low: number | string
  volume: number | string
}

interface CompanyData {
  description: string | null
  market_cap: number | string | null
}

interface Quote {
  price: Price
  open: Open
}

const DEFAULT_SYMBOL = 'AAPL'

const CHART_RANGES = ['Live', '1D', '1W', '1M', '3M', 'YTD', '1Y', '5Y'] as const
type ChartRange = (typeof CHART_RANGES)[number]
const DEFAULT_RANGE: ChartRange = '1D'

const RANGE_PHRASES: Record<ChartRange, string> = {
  'Live': 'Today',
  '1D': 'Today',
  '1W': 'Past week',
  '1M': 'Past month',
  '3M': 'Past 3 months',
  'YTD': 'Year to date',
  '1Y': 'Past year',
  '5Y': 'Past 5 years'
}

interface StockHeader {
  price: Price
  changeLabel: string | null
  isPositive: boolean
  decimals: number
  range: ChartRange
}

const EMPTY_HEADER: StockHeader = { price: null, changeLabel: null, isPositive: false, decimals: 2, range: DEFAULT_RANGE }

interface Holding {
  position: Position | undefined
  price: Price
}

function toPriceNumber(value: Price | Open | undefined) {
  const number = Number(value)

  if (value === null || value === undefined || !Number.isFinite(number) || number <= 0) {
    return null
  }

  return number
}

function chartDataPath(symbol: string, range: ChartRange) {
  return `/stocks/${symbol}/chartdata?range=${range}`
}

function Stocks() {
  const { symbol: rawSymbol } = useParams()
  const symbol = (rawSymbol ?? DEFAULT_SYMBOL).toUpperCase()
  const navigate = useNavigate()
  const { token } = useAuth()
  const isAuthenticated = token !== null
  const demo = useDemo()
  const { tryDemo, isSubmitting: isDemoSubmitting, error: demoError } = demo

  const exchangeNames: { [key: string]: string } = { XNAS: 'NASDAQ', BATS: 'BATS', XASE: 'NYSE American', XNYS: 'NYSE', ARCX: 'NYSE Arca' }
	
  const [hoveredPoint, setHoveredPoint] = useState<ChartData | null>(null)
  const [chartRange, setChartRange] = useStoredRange('stocks.range', CHART_RANGES, DEFAULT_RANGE)
  const tickerPath = `/stocks/${symbol}/tickerdata`
  const [tickerData, setTickerData] = useState<TickerData | null>(() => (cachedResponses.get(tickerPath) as TickerData | undefined) ?? null)
  const [tickerNotFound, setTickerNotFound] = useState(false)

  const quotePath = `/stocks/${symbol}/stockprice`
  const { data: quote, loadedPath: loadedQuotePath } = useApi<Quote>(
    quotePath,
    { price: 'N/A', open: 'N/A' }
  )
  const prices = usePriceSubscriptions([symbol])
  const price = prices[symbol] ?? quote?.price ?? null

  let livePrice: Price = prices[symbol] ?? null

  if (livePrice === null && loadedQuotePath === quotePath) {
    livePrice = quote?.price ?? null
  }

  useEffect(() => {
    if (rawSymbol && rawSymbol !== symbol) {
      navigate(`/stocks/${symbol}`, { replace: true })
    }
  }, [rawSymbol, symbol, navigate])
	
	const userDataPath = isAuthenticated ? `/stocks/${symbol}/userdata` : null
	const { data: userData, loadedPath: loadedUserDataPath, getData: getUserData } = useApi<UserData>(userDataPath,
	{balance:'N/A'}, { cache: true })
	
	useLayoutEffect(() => {
		const cached = cachedResponses.get(tickerPath) as TickerData | undefined
		if (cached) setTickerData(cached)
	}, [tickerPath])

	useEffect(() => {
		async function getTickerData() {
			setTickerNotFound(false)
			try {
				const response = await apiFetch(tickerPath)
				if (!response) return
				if (response.ok) {
					const data = await response.json()
					cachedResponses.set(tickerPath, data)
					setTickerData(data)
				} else {
					setTickerNotFound(true)
				}
			} catch {
        setTickerData({exchange: 'N/A', name: 'N/A', ticker_type: 'N/A'})
			}
		}
		getTickerData()
	}, [tickerPath])
	
	const isLive = chartRange === 'Live'

	const { data: chartData, loadedPath: loadedChartPath } = useApi<ChartData[]>(isLive ? null : chartDataPath(symbol, chartRange), [
	{ date: new Date().toLocaleDateString(), value: 0 },
	{ date: new Date().toLocaleDateString(), value: 0 }
	], { cache: true })
	const [chartWasCached] = useState(chartData !== null)

	const shownChartLine = useRef<ScreenPoint[]>([])
	const shownLiveSnapshot = useRef<LiveSnapshot | null>(null)
	const shownHeader = useRef<StockHeader>(EMPTY_HEADER)
	const shownHolding = useRef<Holding | null>(null)
	const shownDetails = useRef(false)
	const [liveStartingLine, setLiveStartingLine] = useState<ScreenPoint[] | null>(null)
	const [leftLiveSnapshot, setLeftLiveSnapshot] = useState<LiveSnapshot | null>(null)

	const selectRange = (range: ChartRange) => {
		if (range === 'Live' && chartRange !== 'Live') {
			setLiveStartingLine(shownChartLine.current)
		}

		if (range !== 'Live' && chartRange === 'Live') {
			setLeftLiveSnapshot(shownLiveSnapshot.current)
		}

		setChartRange(range)
		setHoveredPoint(null)
	}

	const holdsLiveLine = leftLiveSnapshot !== null && leftLiveSnapshot.line.length > 0

	const loadedChartRange = CHART_RANGES.find((range) => loadedChartPath === chartDataPath(symbol, range)) ?? null
	const holdsLiveHeader = !isLive && loadedChartRange === null && leftLiveSnapshot !== null

	let headerRange: ChartRange = loadedChartRange ?? chartRange
	let baseline: number | null = null
	let baselineMatches = false

	if (loadedChartRange !== null) {
		baseline = chartData?.[0]?.value ?? null
		baselineMatches = true
	}

	if (isLive || holdsLiveHeader) {
		headerRange = 'Live'
		baseline = toPriceNumber(quote?.open)
		baselineMatches = loadedQuotePath === quotePath
	}
	const current = hoveredPoint?.value ?? price
	const { label: changeLabel, isPositive, decimals } = toChange(current, baseline)

	if (baselineMatches && (hoveredPoint !== null || livePrice !== null)) {
		shownHeader.current = { price: current, changeLabel, isPositive, decimals, range: headerRange }
	}

	const header = shownHeader.current

	const position = userData?.position
	const holdingMatches = userDataPath === null || (loadedUserDataPath === userDataPath && (position === undefined || livePrice !== null))

	if (holdingMatches) {
		shownHolding.current = { position, price: livePrice }
	}

	const holding = shownHolding.current ?? { position, price: livePrice }

	if (!isAuthenticated || userData !== null) {
		shownDetails.current = true
	}
	
	const { data: companyData } = useApi<CompanyData>(`/stocks/${symbol}/companydata`,
	{ market_cap: 'N/A', description: 'N/A'}, { cache: true })
	
	const { data: marketData } = useApi<MarketData>(`/stocks/${symbol}/marketdata`, 
	{ open: 'N/A', high: 'N/A', low: 'N/A', volume: 'N/A' }, { cache: true })
	
  if (tickerNotFound) {
    return (
			<main className="home loaded">
				<NotFoundTwo />
      </main>
    )
  }

  return (
    <>
      <main className="home loaded">
        <div className='stocks-left'>
          <div className="stock-plus-chart">
            <div className="stock-heading-price">
              <div className="stock-heading-container">
                <TickerLogo symbol={symbol} size={40} />
                <div className="stock-text">
                  <p className="stock-symbol">{symbol}</p>
                  <p className={`stock-name-two ${tickerData ? 'loaded' : ''}`}>{tickerData?.name ?? '\u00A0'}</p>
                </div>
              </div>

              <div className="chart-header-row">
                <div className={`stock-price-container ${header.price ? 'loaded' : ''}`}>
                  <h2 className="stock-price-header">${toCurrency(header.price, header.decimals)}</h2>
                  <div><span className={`stock-price-currency ${header.isPositive ? 'positive' : 'negative'}`}>{header.changeLabel}</span></div>
                  {header.changeLabel && <span className="stock-price-phrase">{RANGE_PHRASES[header.range]}</span>}
                </div>

                <ChartRanges ranges={CHART_RANGES} selected={chartRange} onSelect={selectRange} />
              </div>
            </div>

            <div className="chart">
              {isLive && <LiveChart seriesKey={symbol} seedPath={`/stocks/${symbol}/livedata`} price={toPriceNumber(livePrice)} onHover={setHoveredPoint} startingLine={liveStartingLine} shownSnapshotRef={shownLiveSnapshot} />}
              {!isLive && (chartData || holdsLiveLine) && <Chart chartData={chartData} onHover={setHoveredPoint} shownLineRef={shownChartLine} liveSnapshot={leftLiveSnapshot} drawIn={!chartWasCached} />}
            </div>
          </div>

          {!isAuthenticated && (
            <div className="stock-pitch">
              <h3 className="stock-pitch-heading">Practice trading {symbol} on Steak &amp; Eggs</h3>

              <p className="stock-pitch-body">
                Steak &amp; Eggs gives you a platform to learn the market without risking a dollar.
                Streaming prices, performance tracking, and live profit and loss, all for free.
              </p>

              <div className="stock-pitch-actions">
                <Link to="/login" className="btn btn-ghost">
                  Log In
                </Link>

                <Link to="/signup" className="btn btn-primary">
                  Sign Up
                </Link>

                <button className="btn btn-ghost" onClick={() => tryDemo(`/stocks/${symbol}`)} disabled={isDemoSubmitting}>
                  Try Demo
                </button>

                <div className={`stock-pitch-error ${demoError ? 'visible' : ''}`}>
                  <p>{demoError ?? '\u00A0'}</p>
                </div>
              </div>
            </div>
          )}

          <div className={`stock-details fades-in ${shownDetails.current ? 'loaded' : ''}`}>
            {holding.position && (
              <div className="position-two">
                <div className="holdings"><h2>Holdings</h2></div>
                <div className="positions-table">
                  <PositionTable position={holding.position} price={holding.price} />
                </div>
              </div>
            )}
  
            <div className="holdings"><h2>Market Details</h2></div>
  
            <div className="market-data">
              <div className="market-data-container">
                <div>
                  <p className="data-name">Open</p>
                  <p className={`data-value ${marketData ? 'loaded' : ''}`}>{toCurrency(marketData?.open)}</p>
                </div>
                <div>
                  <p className="data-name">High</p>
                  <p className={`data-value ${marketData ? 'loaded' : ''}`}>{toCurrency(marketData?.high)}</p>
                </div>
                <div>
                  <p className="data-name">Low</p>
                  <p className={`data-value ${marketData ? 'loaded' : ''}`}>{toCurrency(marketData?.low)}</p>
                </div>
              </div>
  
              <div className="market-data-container">
                <div>
                  <p className="data-name">Volume</p>
                  <p className={`data-value ${marketData ? 'loaded' : ''}`}>{toReadable(marketData?.volume)}</p>
                </div>
                <div>
                  <p className="data-name">Currency</p>
                  <p className={`data-value ${marketData ? 'loaded' : ''}`}>USD</p>
                </div>
                <div>
                  <p className="data-name">Exchange</p>
                  <p className={`data-value ${marketData ? 'loaded' : ''}`}>{exchangeNames[tickerData?.exchange ?? '']}</p>
                </div>
              </div>
  
              <div className="company-data">
                {tickerData?.ticker_type === 'CS' && (
                  <>
                    <div className="company-data-container">
                      <div>
                        <p className="data-name">Market cap</p>
                        <p className={`data-value ${companyData ? 'loaded' : ''}`}>{toReadable(companyData?.market_cap)}</p>
                      </div>
                    </div>
                    <div className="stock-description">
                      <h2 className="holdings">Description</h2>
                      <p className={`data-value ${companyData ? 'loaded' : ''}`}>{companyData?.description}</p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className='stocks-right'>
          <BuySell demo={demo} isAuthenticated={isAuthenticated} onComplete={getUserData} balance={userData?.balance} price={livePrice} position={userData?.position} symbol={symbol} />
        </div>
      </main>
    </>
  )
}

export default Stocks