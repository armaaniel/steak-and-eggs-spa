import { toDuration } from './utils.ts'
import type { Deploy, DeployContext, DeployJob, DeployStatus, DeployStep } from './types.ts'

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

export const CANARY_STEP = 'Run the canary against the new version'

const STEP_LABELS: Record<string, string> = {
  'Checkout code': 'Check out the code',
  'Run actions/checkout@v4': 'Check out the code',
  'Set up Ruby': 'Install Ruby and the gems',
  'Initialize containers': 'Start Postgres and Redis',
  'Scan for security vulnerabilities': 'Run Brakeman',
  'Run tests': 'Prepare the database and run the tests',
  'Run aws-actions/configure-aws-credentials@v4': 'Sign in to AWS',
  'Run aws-actions/amazon-ecr-login@v2': 'Sign in to the image registry',
  'Run docker/setup-buildx-action@v3': 'Set up Docker',
  'Build and push': 'Build and push the image',
  'Ask ECS to deploy': 'Ask ECS to deploy',
  'Wait until the new version has replaced the old one': 'Wait for the new version to replace the old one',
  [CANARY_STEP]: 'Run the canary',
}

const HOUSEKEEPING_STEPS = ['Set up job', 'Complete job', 'Stop containers']

const ROLLOUT_STEPS = ['Run actions/checkout@v4', 'Build and push', 'Ask ECS to deploy', 'Wait until the new version has replaced the old one']

const SHIPPED: DeployStatus[] = ['deployed', 'live', 'verified', 'broken']
const FAILED_ROLLOUTS: DeployStatus[] = ['build_failed', 'stuck']
const SHIPPED_LATER: DeployStatus[] = ['held', 'not_deployed']

export function weekStart(time: number) {
  const date = new Date(time)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return date.getTime()
}

export function shortSha(sha: string) {
  return sha.slice(0, 7)
}

function isShipped(deploy: Deploy) {
  return SHIPPED.includes(deploy.status)
}

export function toSegmentKey(deploy: Deploy) {
  if (deploy.status === 'held') {
    return deploy.scanResult !== null && deploy.scanResult !== 'success' ? 'scan' : 'test'
  }

  if (deploy.status === 'broken') {
    return 'canary'
  }

  if (FAILED_ROLLOUTS.includes(deploy.status)) {
    return 'deploy'
  }

  return 'shipped'
}

export function secondsBetween(from: string | null, to: string | null) {
  if (from === null || to === null) {
    return null
  }

  return (Date.parse(to) - Date.parse(from)) / 1000
}

export function findShippedWith(deploys: Deploy[], deploy: Deploy) {
  if (!SHIPPED_LATER.includes(deploy.status) || deploy.pushedAt === null) {
    return null
  }

  const pushedAt = Date.parse(deploy.pushedAt)
  const later = deploys.filter((candidate) => isShipped(candidate) && candidate.pushedAt !== null && Date.parse(candidate.pushedAt) > pushedAt)

  return later.sort((a, b) => Date.parse(a.pushedAt as string) - Date.parse(b.pushedAt as string))[0] ?? null
}

export function shownSteps(steps: DeployStep[]) {
  return steps.filter((step) => !HOUSEKEEPING_STEPS.includes(step.name) && !step.name.startsWith('Post '))
}

export function rolloutSteps(steps: DeployStep[]) {
  return shownSteps(steps).filter((step) => step.name !== CANARY_STEP && (ROLLOUT_STEPS.includes(step.name) || step.conclusion === 'failure'))
}

export function stepLabel(name: string) {
  return STEP_LABELS[name] ?? name
}

export function jobUrl(runId: string, job: DeployJob, step?: DeployStep) {
  const url = `${REPO_URL}/actions/runs/${runId}/job/${job.id}`

  return step ? `${url}#step:${step.number}:1` : url
}

function byLiveAt(a: Deploy, b: Deploy) {
  return Date.parse(a.liveAt as string) - Date.parse(b.liveAt as string)
}

export function findContext(deploys: Deploy[], deploy: Deploy): DeployContext {
  const others = deploys.filter((candidate) => candidate.liveAt !== null && candidate.sha !== deploy.sha).sort(byLiveAt)
  const liveAt = deploy.liveAt === null ? null : Date.parse(deploy.liveAt)

  return {
    shippedWith: findShippedWith(deploys, deploy),
    replaced: liveAt === null ? null : others.filter((candidate) => Date.parse(candidate.liveAt as string) < liveAt).at(-1) ?? null,
    replacedBy: liveAt === null ? null : others.find((candidate) => Date.parse(candidate.liveAt as string) > liveAt) ?? null,
  }
}

export function describeShippedWith(deploy: Deploy, shippedWith: Deploy | null) {
  const later = shippedWith === null ? null : secondsBetween(deploy.pushedAt, shippedWith.pushedAt)

  if (shippedWith === null || later === null) {
    return 'Its code shipped with the next push that passed.'
  }

  return `Its code shipped with ${shortSha(shippedWith.sha)}, ${toDuration(later)} later.`
}

function readCount(output: string | null | undefined, pattern: RegExp) {
  const match = output?.match(pattern)

  return match ? Number(match[1]) : null
}

export function readTestCounts(output: string | null | undefined) {
  return {
    examples: readCount(output, /^(\d+) examples?, /m),
    failures: readCount(output, /^\d+ examples?, (\d+) failures?/m),
    loadFailed: /errors? occurred outside of examples/.test(output ?? ''),
  }
}

export function readScanCounts(output: string | null | undefined) {
  return {
    checks: readCount(output, /^Running (\d+) checks/m),
    warnings: readCount(output, /^Security Warnings: (\d+)/m),
    errors: readCount(output, /^Errors: (\d+)/m),
    ignored: readCount(output, /^Ignored Warnings: (\d+)/m),
  }
}
