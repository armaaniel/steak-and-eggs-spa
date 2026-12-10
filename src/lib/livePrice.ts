import type { LivePriceCheck, SyntheticRun, Trace } from './types.ts'

export interface LivePriceVerdict {
  swatch: 'good' | 'critical' | 'warn'
  label: string
  took: string
}

export const LIVE_PRICE_ENDPOINT = 'Live price over WebSocket'

export function describeLivePrice(check: LivePriceCheck, result: SyntheticRun['result']): LivePriceVerdict {
  if (check.roundTripMs !== null) {
    return { swatch: 'good', label: 'Arrived', took: `${check.roundTripMs} ms` }
  }

  if (result === 'pass') {
    return { swatch: 'good', label: 'Arrived', took: 'not timed' }
  }

  if (result === 'fail') {
    return { swatch: 'critical', label: 'Never arrived', took: 'never arrived' }
  }

  return { swatch: 'warn', label: 'Not reported', took: 'not reported' }
}

export function livePriceChannel(runId: string) {
  return `price_channel:CANARY-${runId}`
}

export function splitAtLivePrice(traces: Trace[], check: LivePriceCheck | null) {
  if (check === null) {
    return [traces, []]
  }

  const publishedAt = Date.parse(check.publishedAt)
  const after = traces.findIndex((trace) => Date.parse(trace.createdAt) > publishedAt)

  return after === -1 ? [traces, []] : [traces.slice(0, after), traces.slice(after)]
}
