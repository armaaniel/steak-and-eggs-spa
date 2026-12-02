import { gql, useApolloClient, useQuery } from '@apollo/client'
import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import AutoscaleSection from '../../components/datacat/AutoscaleSection'
import ConcurrencyLockQueue from '../../components/datacat/ConcurrencyLockQueue'
import LoadNav from '../../components/datacat/LoadNav'
import SegmentedToggle from '../../components/datacat/SegmentedToggle'
import useTransition from '../../hooks/useTransition.ts'
import type { ConcurrencyBurst, ConcurrencyOrder, ConcurrencyRun as ConcurrencyRunData, OutletContextType, Trace } from '../../lib/types.ts'
import '../../stylesheets/datacat/loadrun.css'
import '../../stylesheets/datacat/autoscale.css'
import '../../stylesheets/datacat/concurrency.css'

const GET_CONCURRENCY_RUNS = gql`
  query getConcurrencyRuns {
    concurrencyRuns {
      runId
      symbol
      shares
      price
      priceAfter
      deposit
      startedAt
      endedAt
      bursts {
        side
        sent
        filled
        rejected
        errors
        balance
        ledgerBalance
        ledgerMatches
        sharesAfter
        sentWithinMs
        settledMs
        orders {
          position
          requestId
          traceId
          status
          startedMs
          lockRequestedMs
          lockWaitMs
          lockHoldMs
          serverMs
          balanceSeen
          sharesSeen
        }
      }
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

interface RunsData {
  concurrencyRuns: ConcurrencyRunData[]
}

type Side = ConcurrencyBurst['side']

const SIDE_OPTIONS = [
  { value: 'buy' as Side, label: 'Buys' },
  { value: 'sell' as Side, label: 'Sells' },
]

const PROTECTIONS = [
  { name: 'Lock, then check', value: 'Each order locks the account row before it reads the balance, inside one transaction. The next order waits for it to commit, then sees the balance it left.' },
  { name: 'Lock order', value: 'Every order locks the account, then the position, always in that order, so two orders can never each hold one lock and wait on the other.' },
  { name: 'Constraints', value: 'Eight Postgres check constraints back the money rules: balance ≥ 0, shares > 0, quantity > 0 and the rest. A bug would fail the write instead of saving a bad number.' },
  { name: 'Exact math', value: 'Money is BigDecimal end to end, so 10 × $355.10 is exactly $3,551.00.' },
]

function formatMoney(value: string | null) {
  if (value === null) {
    return '-'
  }

  return `$${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function describeBurst(burst: ConcurrencyBurst) {
  if (burst.side === 'buy') {
    return `Buy 1 share, ${burst.sent} times`
  }

  return `Sell 1 share, ${burst.sent} times`
}

const ConcurrencyRun = () => {
  const [side, setSide] = useState<Side>('buy')
  const [statsOpen, setStatsOpen] = useState(false)
  const { detail, setDetail } = useOutletContext<OutletContextType>()
  const client = useApolloClient()
  const selectedTraceId = detail?.kind === 'trace' ? String(detail.trace.id) : null

  // each order opens its own trace in the panel, and clicking the open one closes it
  async function openOrder(order: ConcurrencyOrder) {
    if (order.traceId === null) {
      return
    }

    if (order.traceId === selectedTraceId) {
      setDetail(null)
      return
    }

    const { data: traceData } = await client.query<{ trace: Trace | null }>({ query: GET_TRACE, variables: { id: order.traceId }, fetchPolicy: 'cache-first' })
    if (traceData?.trace) setDetail({ kind: 'trace', trace: traceData.trace })
  }

  const { loading, error, data } = useQuery<RunsData>(GET_CONCURRENCY_RUNS, { fetchPolicy: 'cache-and-network' })
  const isLoaded = useTransition(loading, data || error)
  const runs = data?.concurrencyRuns || []
  const run = runs[runs.length - 1]

  function renderBurstRow(burst: ConcurrencyBurst) {
    return (
      <div key={burst.side} className="cc-row">
        <span>{describeBurst(burst)}</span>
        <span className="num">{burst.sent}</span>
        <span className="num">{burst.filled}</span>
        <span className="num">{burst.rejected}</span>
        <span className={`num ${burst.errors > 0 ? 'warn' : ''}`}>{burst.errors}</span>
        <span className="num">{formatMoney(burst.balance)}</span>
        <span className={`num ${burst.ledgerMatches ? '' : 'warn'}`}>{formatMoney(burst.ledgerBalance)} {burst.ledgerMatches ? '✓' : '✗'}</span>
        <span className="num">{burst.sharesAfter ?? '-'}</span>
      </div>
    )
  }

  function renderStats() {
    const buys = run.bursts.find((burst) => burst.side === 'buy')
    const shown = run.bursts.find((burst) => burst.side === side) || buys

    return (
      <div className={`lr-stats ${statsOpen ? 'open' : ''}`}>
        <div className="lr-stat">
          <p className="lr-stat-label">Price</p>
          <p className="lr-stat-value">{formatMoney(run.price)}</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">Deposit</p>
          <p className="lr-stat-value">{formatMoney(run.deposit)}</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">Sent within</p>
          <p className="lr-stat-value">{shown?.sentWithinMs ?? '-'} ms</p>
        </div>
        <div className="lr-stat">
          <p className="lr-stat-label">All answered within</p>
          <p className="lr-stat-value">{shown?.settledMs ?? '-'} ms</p>
        </div>
      </div>
    )
  }

  function renderRun() {
    if (error) {
      return <p className="lr-message">Unable to load the concurrency run, please try again</p>
    }

    if (!run) {
      return data ? <p className="lr-message">No concurrency runs recorded yet.</p> : null
    }

    const burst = run.bursts.find((candidate) => candidate.side === side)

    return (
      <>
        <p className="cc-lede">
          {run.bursts[0]?.sent ?? 0} orders at once against one account funded for exactly {run.shares} shares of {run.symbol} at {formatMoney(run.price)}.
        </p>

        <div className="cc-table">
          <div className="cc-row cc-head">
            <span>Burst</span>
            <span className="num">Orders</span>
            <span className="num">Filled</span>
            <span className="num">Rejected</span>
            <span className="num">Errors</span>
            <span className="num">Balance after</span>
            <span className="num">Ledger says</span>
            <span className="num">Shares after</span>
          </div>
          {run.bursts.map(renderBurstRow)}
        </div>

        <div className="cc-section">
          <div className="cc-section-header">
            <p className="lr-panel-label">Lock queue · every order on the server's clock, in the order it got the account's lock. Click one to open its trace</p>
            <SegmentedToggle label="Burst" value={side} onChange={setSide} options={SIDE_OPTIONS} loaded />
          </div>
          {burst && <ConcurrencyLockQueue burst={burst} selectedTraceId={selectedTraceId} onOpen={openOrder} />}
        </div>

        <AutoscaleSection title="How it's protected">
          <dl className="as-config">
            {PROTECTIONS.map((protection) => (
              <div key={protection.name} className="as-config-row">
                <dt>{protection.name}</dt>
                <dd>{protection.value}</dd>
              </div>
            ))}
          </dl>
        </AutoscaleSection>

        {renderStats()}
      </>
    )
  }

  return (
    <>
      <div className="lr-header">
        <LoadNav />

        <button type="button" className={`lr-stats-toggle ${isLoaded ? 'loaded' : ''}`} onClick={() => setStatsOpen(!statsOpen)} aria-expanded={statsOpen} aria-label="Toggle run details">
          <svg width="12" height="12" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg" className={`lr-v ${statsOpen ? 'open' : ''}`}>
            <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <div className={`positions-container cc-page ${isLoaded ? 'loaded' : ''}`}>{renderRun()}</div>
    </>
  )
}

export default ConcurrencyRun
