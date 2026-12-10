import { Fragment, type CSSProperties } from 'react'
import { RESULT_LABELS, secondsBetween } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { Deploy, DeployStage } from '../../lib/types.ts'

interface Props {
  deploy: Deploy
  openedStage: DeployStage | null
  openStage: (stage: DeployStage) => void
}

type StepState = 'ok' | 'fail' | 'pending' | 'unknown' | 'skip'

interface Outcome {
  state: StepState
  value: string
  detail?: string
  seconds?: number | null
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

function ciOutcome(result: string | null, deploy: Deploy, seconds: number | null): Outcome {
  if (result === 'success' || (result === null && deploy.bootedAt !== null)) {
    return { state: 'ok', value: 'Passed', seconds }
  }

  if (result === null) {
    return { state: 'unknown', value: 'Not recorded' }
  }

  if (result === 'skipped') {
    return { state: 'skip', value: 'Skipped' }
  }

  return { state: 'fail', value: RESULT_LABELS[result] ?? result, seconds }
}

function deployOutcome(deploy: Deploy): Outcome {
  const rollout = secondsBetween(deploy.deployStartedAt, deploy.liveAt)
  const build = deploy.buildSeconds

  switch (deploy.status) {
    case 'live':
    case 'verified':
    case 'broken':
      return { state: 'ok', value: 'Live', seconds: build !== null && rollout !== null ? build + rollout : rollout }
    case 'deployed':
      return { state: 'ok', value: 'Deployed', detail: "Rollout wasn't timed" }
    case 'deploying':
      return { state: 'pending', value: 'Rolling out', detail: 'New task has booted' }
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

  return { state: 'skip', value: deploy.status === 'deploying' ? 'Not yet' : "Didn't run" }
}

const REACHED: StepState[] = ['ok', 'fail', 'pending']
const FAILED_RESULTS = ['failure', 'cancelled']

function failed(result: string | null) {
  return result !== null && FAILED_RESULTS.includes(result)
}

function edgeClass(into: Outcome) {
  const reached = REACHED.includes(into.state)

  return reached ? 'dp-edge' : 'dp-edge dashed'
}

const DeployPipeline = ({ deploy, openedStage, openStage }: Props) => {
  const scan = ciOutcome(deploy.scanResult, deploy, deploy.scanSeconds)
  const test = ciOutcome(deploy.testResult, deploy, deploy.testSeconds)
  const rollout = deployOutcome(deploy)
  const canary = canaryOutcome(deploy)
  const scanStage: DeployStage | null = failed(deploy.scanResult) ? 'scan' : null
  const testStage: DeployStage | null = failed(deploy.testResult) ? 'test' : null
  const rolloutStage: DeployStage | null = deploy.deployStartedAt !== null || deploy.buildSeconds !== null ? 'rollout' : null
  const canaryStage: DeployStage | null = deploy.canaryRunId !== null ? 'canary' : null

  function renderStep(area: string, name: string, command: string, outcome: Outcome, stage: DeployStage | null = null) {
    const content = (
      <>
        <span className="dp-step-head">
          <span className="dp-step-name">{name}</span>
          <span className={`dp-step-value ${outcome.state}`}>{outcome.value}</span>
        </span>
        <span className="dp-step-body">
          <code className="dp-step-command">
            {command.split(' ').map((word, index) => (
              <Fragment key={index}>
                {index > 0 && ' '}
                <span className="dp-step-word">{word}</span>
              </Fragment>
            ))}
          </code>
          {outcome.detail && <span className="dp-step-detail">{outcome.detail}</span>}
          {outcome.seconds != null && <span className="dp-step-time">{toDuration(outcome.seconds)}</span>}
        </span>
      </>
    )

    if (stage === null) {
      return (
        <div className="dp-step" style={{ gridArea: area }}>
          {content}
        </div>
      )
    }

    const opened = stage === openedStage

    return (
      <button type="button" className={`dp-step clickable ${opened ? 'opened' : ''}`} style={{ gridArea: area }} onClick={() => openStage(stage)} aria-pressed={opened}>
        {content}
      </button>
    )
  }

  return (
    <div className="dp-pipeline-scroll">
      <div className="dp-pipeline" style={GRID}>
        {renderStep('scan', 'Scan', 'bundle exec brakeman --no-pager', scan, scanStage)}
        {renderStep('test', 'Test', 'bundle exec rspec', test, testStage)}

        <svg className="dp-edges" style={{ gridArea: 'join' }} width={GAP} height={BRANCH_HEIGHT} aria-hidden="true">
          <path className={edgeClass(rollout)} d={LINE} />
          <path className={edgeClass(rollout)} d={JOIN} />
          <path className={`${edgeClass(rollout)} dp-arrow`} d={ARROWHEAD} />
          <circle className="dp-port" cx="0" cy={TOP} r={PORT} />
          <circle className="dp-port" cx="0" cy={BOTTOM} r={PORT} />
        </svg>

        {renderStep('deploy', 'Deploy', 'aws ecs wait services-stable', rollout, rolloutStage)}

        <svg className="dp-edges" style={{ gridArea: 'wire' }} width={GAP} height={STEP_HEIGHT} aria-hidden="true">
          <path className={edgeClass(canary)} d={LINE} />
          <path className={`${edgeClass(canary)} dp-arrow`} d={ARROWHEAD} />
          <circle className="dp-port" cx="0" cy={TOP} r={PORT} />
        </svg>

        {renderStep('canary', 'Canary', 'k6 run k6/canary.js', canary, canaryStage)}
      </div>
    </div>
  )
}

export default DeployPipeline
