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

// the buys are capped by the account's money, and the sells by the shares the buys left in it
function describeResult(run: ConcurrencyRunData, burst: ConcurrencyBurst) {
  const held = run.bursts.find((candidate) => candidate.side === 'buy')?.sharesAfter ?? run.shares
  const cap = burst.side === 'buy' ? run.shares : held
  const account = burst.side === 'buy' ? `an account that could afford ${cap} shares` : `an account holding ${cap} shares`
  const exactly = burst.filled === cap ? 'Exactly ' : ''

  return `${burst.sent} ${burst.side === 'buy' ? 'buys' : 'sells'} sent within ${burst.sentWithinMs ?? '-'} ms to ${account}. ${exactly}${burst.filled} filled and ${burst.rejected} were turned away.`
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

  // the buys start from the deposit, and the sells start where the buys left the balance
  function balanceBefore(burst: ConcurrencyBurst) {
    if (burst.side === 'buy') {
      return run.deposit
    }

    return run.bursts.find((candidate) => candidate.side === 'buy')?.balance ?? null
  }

  function renderBurstRow(burst: ConcurrencyBurst) {
    return (
      <div key={burst.side} className="cc-row">
        <span className="num">{formatMoney(balanceBefore(burst))}</span>
        <span className="num">{formatMoney(run.price)}</span>
        <span className="num">{burst.filled}</span>
        <span className="num">{burst.rejected}</span>
        <span className="num">{formatMoney(burst.balance)}</span>
        <span className="num">{burst.sharesAfter ?? '-'}</span>
        <span className={`num ${burst.errors > 0 ? 'warn' : ''}`}>{burst.errors}</span>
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
        <div className="cc-section-header">
          {burst && <p className="cc-lede">{describeResult(run, burst)}</p>}
          <SegmentedToggle label="Burst" value={side} onChange={setSide} options={SIDE_OPTIONS} loaded />
        </div>

        <div className="cc-table">
          <div className="cc-row cc-head">
            <span className="num">Starting balance</span>
            <span className="num">Share price</span>
            <span className="num">Filled</span>
            <span className="num">Rejected</span>
            <span className="num">Balance after</span>
            <span className="num">Shares after</span>
            <span className="num">Errors</span>
          </div>
          {burst && renderBurstRow(burst)}
        </div>

        {burst && <ConcurrencyLockQueue burst={burst} selectedTraceId={selectedTraceId} onOpen={openOrder} />}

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
