import type { Deploy, DeployStatus } from './types.ts'

export const REPO_URL = 'https://github.com/armaaniel/steak-and-eggs'

export const STATUS_LABELS: Record<DeployStatus, string> = {
  held: 'Held back by CI',
  build_failed: 'Build failed',
  stuck: 'Rollout never finished',
  not_deployed: 'Not deployed',
  deployed: 'Deployed',
  live: 'Live, not checked',
  verified: 'Verified',
  broken: 'Broken',
  deploying: 'Deploying',
}

export const STATUS_SWATCHES: Record<DeployStatus, string> = {
  held: 'warn',
  build_failed: 'critical',
  stuck: 'critical',
  not_deployed: 'none',
  deployed: 'none',
  live: 'pending',
  verified: 'good',
  broken: 'critical',
  deploying: 'pending',
}

export const RESULT_LABELS: Record<string, string> = {
  success: 'Passed',
  failure: 'Failed',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
}

const SHIPPED: DeployStatus[] = ['deployed', 'live', 'verified', 'broken']

export function weekStart(time: number) {
  const date = new Date(time)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return date.getTime()
}

export function shortSha(sha: string) {
  return sha.slice(0, 7)
}

export function isShipped(deploy: Deploy) {
  return SHIPPED.includes(deploy.status)
}

export function secondsBetween(from: string | null, to: string | null) {
  if (from === null || to === null) {
    return null
  }

  return (Date.parse(to) - Date.parse(from)) / 1000
}

export function servingFrom(deploy: Deploy) {
  return deploy.bootedAt ?? deploy.liveAt ?? deploy.deployStartedAt ?? deploy.pushedAt
}

export function findShippedWith(deploys: Deploy[], deploy: Deploy) {
  if (deploy.status !== 'held' || deploy.pushedAt === null) {
    return null
  }

  const pushedAt = Date.parse(deploy.pushedAt)
  const later = deploys.filter((candidate) => isShipped(candidate) && candidate.pushedAt !== null && Date.parse(candidate.pushedAt) > pushedAt)

  return later.sort((a, b) => Date.parse(a.pushedAt as string) - Date.parse(b.pushedAt as string))[0] ?? null
}

export function findLiveAt(deploys: Deploy[], at: number) {
  let live: Deploy | null = null
  let next: Deploy | null = null

  for (const deploy of deploys) {
    const from = servingFrom(deploy)

    if (!isShipped(deploy) || from === null) {
      continue
    }

    const time = Date.parse(from)

    if (time <= at && (live === null || time > Date.parse(servingFrom(live) as string))) {
      live = deploy
    }

    if (time > at && (next === null || time < Date.parse(servingFrom(next) as string))) {
      next = deploy
    }
  }

  return { live, next }
}

export function findHeldAt(deploys: Deploy[], at: number) {
  return deploys.filter((deploy) => {
    if (deploy.status !== 'held' || deploy.pushedAt === null || Date.parse(deploy.pushedAt) > at) {
      return false
    }

    const shipped = findShippedWith(deploys, deploy)
    const shippedFrom = shipped ? servingFrom(shipped) : null

    return shippedFrom === null || Date.parse(shippedFrom) > at
  })
}
