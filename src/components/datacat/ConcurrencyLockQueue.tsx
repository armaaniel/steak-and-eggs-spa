import type { ConcurrencyBurst, ConcurrencyOrder } from '../../lib/types.ts'
import '../../stylesheets/datacat/concurrency.css'

interface Props {
  burst: ConcurrencyBurst
  selectedTraceId: string | null
  onOpen: (order: ConcurrencyOrder) => void
}

// the smallest step that keeps the axis to a handful of labels, however long the run's queue
const TICK_STEPS_MS = [10, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000]
const MAX_TICKS = 8

function tickStep(longestMs: number) {
  return TICK_STEPS_MS.find((step) => Math.ceil(longestMs / step) <= MAX_TICKS) ?? TICK_STEPS_MS[TICK_STEPS_MS.length - 1]
}

function lockReleasedMs(order: ConcurrencyOrder) {
  return (order.startedMs ?? 0) + (order.lockRequestedMs ?? 0) + (order.lockWaitMs ?? 0) + (order.lockHoldMs ?? 0)
}

function percent(ms: number, scaleMs: number) {
  return `${(ms / scaleMs) * 100}%`
}

function formatMoney(value: string | null) {
  if (value === null) {
    return '-'
  }

  return `$${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function describeSeen(side: ConcurrencyBurst['side'], order: ConcurrencyOrder) {
  if (side === 'buy') {
    return formatMoney(order.balanceSeen)
  }

  return `${order.sharesSeen ?? '-'} ${order.sharesSeen === 1 ? 'share' : 'shares'}`
}

function describeRanOut(side: ConcurrencyBurst['side'], order: ConcurrencyOrder) {
  if (side === 'buy') {
    return `balance hits ${formatMoney(order.balanceSeen)}`
  }

  return `shares hit ${order.sharesSeen ?? '-'}`
}

// one row per order on the server's clock, in the order each got the account's row lock
const ConcurrencyLockQueue = ({ burst, selectedTraceId, onOpen }: Props) => {
  const longest = Math.max(1, ...burst.orders.map(lockReleasedMs))
  const step = tickStep(longest)
  const scaleMs = Math.ceil(longest / step) * step
  const ticks = Array.from({ length: scaleMs / step + 1 }, (_, index) => index * step)

  // the first order turned away right after one that filled is where the money ran out
  const ranOutIndex = burst.orders.findIndex((order, index) => index > 0 && order.status !== 201 && burst.orders[index - 1].status === 201)

  function renderOrder(order: ConcurrencyOrder, index: number) {
    const filled = order.status === 201
    const hold = filled ? 'filled' : 'rejected'

    const selected = order.traceId !== null && order.traceId === selectedTraceId

    const row = (
      <button
        key={order.requestId}
        type="button"
        className={`cc-queue-row cc-queue-order ${selected ? 'selected' : ''}`}
        onClick={() => onOpen(order)}
        disabled={order.traceId === null}
        aria-pressed={selected}
        aria-label={`Order ${order.position}, ${filled ? 'filled' : 'rejected'}, open its trace`}
      >
        <span className="cc-queue-index">{order.position}</span>
        <span className="cc-queue-seen">{describeSeen(burst.side, order)}</span>
        <span className="cc-queue-track">
          <span className="cc-seg offset" style={{ width: percent(order.startedMs ?? 0, scaleMs) }} />
          <span className="cc-seg before" style={{ width: percent(order.lockRequestedMs ?? 0, scaleMs) }} title={`before the lock · ${order.lockRequestedMs} ms`} />
          <span className="cc-seg wait" style={{ width: percent(order.lockWaitMs ?? 0, scaleMs) }} title={`waiting for the lock · ${order.lockWaitMs} ms`} />
          <span className={`cc-seg hold ${hold}`} style={{ width: percent(order.lockHoldMs ?? 0, scaleMs) }} title={`holding the lock · ${order.lockHoldMs} ms`} />
        </span>
        <span className={`cc-queue-status ${hold}`}>{filled ? 'filled' : 'rejected'}</span>
      </button>
    )

    if (index !== ranOutIndex) {
      return row
    }

    return [
      <div key="ran-out" className="cc-queue-divider">{describeRanOut(burst.side, order)}</div>,
      row,
    ]
  }

  return (
    <div className="cc-queue">
      <div className="cc-queue-key">
        <span><span className="cc-swatch before" />before the lock</span>
        <span><span className="cc-swatch wait" />waiting for the account's lock</span>
        <span><span className="cc-swatch filled" />holding it, filled</span>
        <span><span className="cc-swatch rejected" />holding it, rejected</span>
      </div>

      {burst.orders.map(renderOrder)}

      <div className="cc-queue-row" aria-hidden="true">
        <span />
        <span />
        <span className="cc-queue-ticks">
          {ticks.map((tick) => (
            <span key={tick} style={{ left: percent(tick, scaleMs) }}>{tick.toLocaleString()} ms</span>
          ))}
        </span>
        <span />
      </div>
    </div>
  )
}

export default ConcurrencyLockQueue
