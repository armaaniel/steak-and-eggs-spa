import { Fragment, type CSSProperties } from 'react'
import useNow from '../../hooks/useNow.ts'
import { RESULT_LABELS, secondsBetween } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { Deploy, DeployJob, DeployStage, DeployStatus } from '../../lib/types.ts'

interface Props {
  deploy: Deploy
  jobs: DeployJob[]
  openedStage: DeployStage | null
  openStage: (stage: DeployStage) => void
}

type StepState = 'ok' | 'fail' | 'pending' | 'unknown' | 'skip'

interface Outcome {
  state: StepState
  value: string
  detail?: string
  seconds?: number | null
  running?: boolean
  hideCommand?: boolean
}

const STEP_HEIGHT = 120
const ROW_GAP = 24
const GAP = 64
const RADIUS = 10
const PORT = 4
const ARROW = 5
const TOP = STEP_HEIGHT / 2
const BOTTOM = STEP_HEIGHT + ROW_GAP + TOP
const BRANCH_HEIGHT = BOTTOM + TOP
const MIDDLE = GAP / 2
const TIP = GAP - 1

const LINE = `M${PORT} ${TOP}H${TIP}`
const JOIN = `M${PORT} ${BOTTOM}H${MIDDLE - RADIUS}A${RADIUS} ${RADIUS} 0 0 0 ${MIDDLE} ${BOTTOM - RADIUS}V${TOP + RADIUS}A${RADIUS} ${RADIUS} 0 0 1 ${MIDDLE + RADIUS} ${TOP}`
const ARROWHEAD = `M${TIP - ARROW} ${TOP - ARROW}L${TIP} ${TOP}L${TIP - ARROW} ${TOP + ARROW}`

const STEP = 'minmax(180px, 220px)'

const GRID: CSSProperties = {
  gridTemplateColumns: `${STEP} ${GAP}px ${STEP} ${GAP}px ${STEP}`,
  gridTemplateRows: `${STEP_HEIGHT}px ${STEP_HEIGHT}px`,
  gridTemplateAreas: `
    "scan join deploy wire canary"
    "test join .      .    .     "
  `,
  rowGap: ROW_GAP,
}

const IN_FLIGHT: DeployStatus[] = ['checking', 'deploying']

function since(at: string | null, now: number) {
  return at === null ? null : Math.max(0, (now - Date.parse(at)) / 1000)
}

const RUNNING_DETAILS: Partial<Record<DeployJob['stage'], string>> = {
  scan: 'Setting up, then scanning',
  test: 'Setting up, then testing',
}

function runningOutcome(job: DeployJob | null, now: number): Outcome | null {
  if (job === null || job.status === 'completed') {
    return null
  }

  if (job.status === 'in_progress') {
    return { state: 'pending', value: 'Running', detail: RUNNING_DETAILS[job.stage], seconds: since(job.startedAt, now), running: true }
  }

  return { state: 'pending', value: 'Queued', detail: 'Waiting for a runner', seconds: since(job.queuedAt, now) }
}

function ciOutcome(result: string | null, deploy: Deploy, seconds: number | null, job: DeployJob | null, now: number): Outcome {
  if (result === 'success' || (result === null && deploy.bootedAt !== null)) {
    return { state: 'ok', value: 'Passed', seconds }
  }

  if (result === null) {
    return runningOutcome(job, now) ?? (deploy.status === 'checking' ? { state: 'pending', value: 'Waiting', detail: 'For GitHub to start the job' } : { state: 'unknown', value: 'Not recorded' })
  }

  if (result === 'skipped') {
    return { state: 'skip', value: 'Skipped' }
  }

  return { state: 'fail', value: RESULT_LABELS[result] ?? result, seconds }
}

function inFlightDeploy(deploy: Deploy, job: DeployJob | null, now: number): Outcome {
  if (job?.status === 'queued' || job?.status === 'waiting') {
    return { state: 'pending', value: 'Queued', detail: 'Waiting for an arm64 runner', seconds: since(job.queuedAt, now), hideCommand: true }
  }

  const running = job?.status === 'in_progress' ? since(job.startedAt, now) : null

  if (deploy.bootedAt !== null) {
    return { state: 'pending', value: 'Rolling out', detail: 'Replacing the old version', seconds: running, running: true, hideCommand: true }
  }

  return { state: 'pending', value: 'Deploying', detail: 'Building, then starting the new version', seconds: running, running: true, hideCommand: true }
}

function deployOutcome(deploy: Deploy, job: DeployJob | null, now: number): Outcome {
  const rollout = secondsBetween(deploy.deployStartedAt, deploy.liveAt)
  const build = deploy.buildSeconds

  switch (deploy.status) {
    case 'checking':
      return { state: 'skip', value: 'Not yet', detail: 'Waiting for the checks' }
    case 'live':
    case 'verified':
    case 'broken':
      return { state: 'ok', value: 'Live', seconds: build !== null && rollout !== null ? build + rollout : rollout }
    case 'deployed':
      return { state: 'ok', value: 'Deployed', detail: "Rollout wasn't timed" }
    case 'deploying':
      return inFlightDeploy(deploy, job, now)
    case 'stuck':
      return { state: 'fail', value: 'Never finished', detail: 'Old version kept serving' }
    case 'build_failed':
      return { state: 'fail', value: 'Build failed', detail: 'ECS was never asked', seconds: build }
    case 'not_deployed':
      return { state: 'skip', value: deploy.deployResult === null ? "Didn't run" : RESULT_LABELS[deploy.deployResult] ?? deploy.deployResult }
    case 'held':
      return { state: 'skip', value: "Didn't run", detail: 'CI held it back' }
  }
}

function canaryOutcome(deploy: Deploy): Outcome {
  if (deploy.canaryResult === 'pass') {
    return { state: 'ok', value: 'Passed', seconds: deploy.canarySeconds }
  }

  if (deploy.canaryResult === 'fail') {
    return { state: 'fail', value: 'Failed', detail: 'Live and not working', seconds: deploy.canarySeconds }
  }

  if (deploy.status === 'live' || deploy.status === 'deployed') {
    return { state: 'unknown', value: 'Not recorded' }
  }

  return { state: 'skip', value: IN_FLIGHT.includes(deploy.status) ? 'Not yet' : "Didn't run" }
}

const REACHED: StepState[] = ['ok', 'fail', 'pending']

function edgeClass(into: Outcome) {
  const reached = REACHED.includes(into.state)

  return reached ? 'dp-edge' : 'dp-edge dashed'
}

const DeployPipeline = ({ deploy, jobs, openedStage, openStage }: Props) => {
  const now = useNow(IN_FLIGHT.includes(deploy.status))
  const job = (stage: DeployJob['stage']) => jobs.find((candidate) => candidate.stage === stage) ?? null
  const scan = ciOutcome(deploy.scanResult, deploy, deploy.scanSeconds, job('scan'), now)
  const test = ciOutcome(deploy.testResult, deploy, deploy.testSeconds, job('test'), now)
  const rollout = deployOutcome(deploy, job('deploy'), now)
  const canary = canaryOutcome(deploy)

  function renderStep(area: string, name: string, command: string, outcome: Outcome, stage: DeployStage) {
    const opened = stage === openedStage

    return (
      <button type="button" className={`dp-step clickable ${opened ? 'opened' : ''} ${outcome.running ? 'running' : ''}`} style={{ gridArea: area }} onClick={() => openStage(stage)} aria-pressed={opened}>
        <span className="dp-step-head">
          <span className="dp-step-name">{name}</span>
          <span className={`dp-step-value ${outcome.state}`}>{outcome.value}</span>
        </span>
        <span className="dp-step-body">
          {!outcome.hideCommand && (
            <code className="dp-step-command">
              {command.split(' ').map((word, index) => (
                <Fragment key={index}>
                  {index > 0 && ' '}
                  <span className="dp-step-word">{word}</span>
                </Fragment>
              ))}
            </code>
          )}
          {outcome.detail && <span className={`dp-step-detail ${outcome.hideCommand ? 'alone' : ''}`}>{outcome.detail}</span>}
          {outcome.seconds != null && <span className="dp-step-time">{toDuration(outcome.seconds)}</span>}
        </span>
      </button>
    )
  }

  return (
    <div className="dp-pipeline-scroll">
      <div className="dp-pipeline" style={GRID}>
        {renderStep('scan', 'Scan', 'bundle exec brakeman', scan, 'scan')}
        {renderStep('test', 'Test', 'bundle exec rspec', test, 'test')}

        <svg className="dp-edges" style={{ gridArea: 'join' }} width={GAP} height={BRANCH_HEIGHT} aria-hidden="true">
          <path className={edgeClass(rollout)} d={LINE} />
          <path className={edgeClass(rollout)} d={JOIN} />
          <path className={`${edgeClass(rollout)} dp-arrow`} d={ARROWHEAD} />
          <circle className="dp-port" cx="0" cy={TOP} r={PORT} />
          <circle className="dp-port" cx="0" cy={BOTTOM} r={PORT} />
        </svg>

        {renderStep('deploy', 'Deploy', 'aws ecs wait services-stable', rollout, 'rollout')}

        <svg className="dp-edges" style={{ gridArea: 'wire' }} width={GAP} height={STEP_HEIGHT} aria-hidden="true">
          <path className={edgeClass(canary)} d={LINE} />
          <path className={`${edgeClass(canary)} dp-arrow`} d={ARROWHEAD} />
          <circle className="dp-port" cx="0" cy={TOP} r={PORT} />
        </svg>

        {renderStep('canary', 'Canary', 'k6 run k6/canary.js', canary, 'canary')}
      </div>
    </div>
  )
}

export default DeployPipeline
