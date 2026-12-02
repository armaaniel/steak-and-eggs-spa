import type { ConcurrencyBurst, ConcurrencyOrder } from '../../lib/types.ts'
import '../../stylesheets/datacat/concurrency.css'

interface Props {
  burst: ConcurrencyBurst
  selectedTraceId: string | null
  onOpen: (order: ConcurrencyOrder) => void
}

const TICK_MS = 50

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
    return `saw ${formatMoney(order.balanceSeen)}`
  }

  return `saw ${order.sharesSeen ?? '-'} ${order.sharesSeen === 1 ? 'share' : 'shares'}`
}

// one row per order on the server's clock, in the order each got the account's row lock
const ConcurrencyLockQueue = ({ burst, selectedTraceId, onOpen }: Props) => {
  const longest = Math.max(TICK_MS, ...burst.orders.map(lockReleasedMs))
  const scaleMs = Math.ceil(longest / TICK_MS) * TICK_MS
  const ticks = Array.from({ length: scaleMs / TICK_MS + 1 }, (_, index) => index * TICK_MS)

  function renderOrder(order: ConcurrencyOrder) {
    const filled = order.status === 201
    const hold = filled ? 'filled' : 'rejected'

    const selected = order.traceId !== null && order.traceId === selectedTraceId

    return (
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
        <span className="cc-queue-track">
          <span className="cc-seg offset" style={{ width: percent(order.startedMs ?? 0, scaleMs) }} />
          <span className="cc-seg before" style={{ width: percent(order.lockRequestedMs ?? 0, scaleMs) }} title={`before the lock · ${order.lockRequestedMs} ms`} />
          <span className="cc-seg wait" style={{ width: percent(order.lockWaitMs ?? 0, scaleMs) }} title={`waiting for the lock · ${order.lockWaitMs} ms`} />
          <span className={`cc-seg hold ${hold}`} style={{ width: percent(order.lockHoldMs ?? 0, scaleMs) }} title={`holding the lock · ${order.lockHoldMs} ms`} />
        </span>
        <span className={`cc-queue-status ${hold}`}>{filled ? 'filled' : 'rejected'}</span>
        <span className="cc-queue-seen">{describeSeen(burst.side, order)}</span>
      </button>
    )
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
        <span className="cc-queue-ticks">
          {ticks.map((tick) => (
            <span key={tick} style={{ left: percent(tick, scaleMs) }}>{tick} ms</span>
          ))}
        </span>
        <span />
        <span />
      </div>
    </div>
  )
}

export default ConcurrencyLockQueue
