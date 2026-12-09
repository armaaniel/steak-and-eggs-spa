import type { CSSProperties } from 'react'
import { RESULT_LABELS, secondsBetween } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { Deploy } from '../../lib/types.ts'

interface Props {
  deploy: Deploy
}

type StepState = 'ok' | 'fail' | 'pending' | 'unknown' | 'skip'

interface Outcome {
  state: StepState
  value: string
  detail?: string
}

const STEP_HEIGHT = 84
const ROW_GAP = 24
const BRANCH_WIDTH = 48
const RADIUS = 10
const TOP = STEP_HEIGHT / 2
const BOTTOM = STEP_HEIGHT + ROW_GAP + TOP
const BRANCH_HEIGHT = BOTTOM + TOP
const MIDDLE = BRANCH_WIDTH / 2
const CURVE_START = MIDDLE - RADIUS
const CURVE_END = MIDDLE + RADIUS

const STRAIGHT = `M0 ${TOP}H${BRANCH_WIDTH}`
const JOIN = `M0 ${BOTTOM}H${CURVE_START}A${RADIUS} ${RADIUS} 0 0 0 ${MIDDLE} ${BOTTOM - RADIUS}V${TOP + RADIUS}A${RADIUS} ${RADIUS} 0 0 1 ${CURVE_END} ${TOP}H${BRANCH_WIDTH}`

const WIRE = 'minmax(16px, 0.4fr)'
const STEP = 'minmax(152px, 1fr)'

const GRID: CSSProperties = {
  gridTemplateColumns: `${STEP} ${BRANCH_WIDTH}px ${WIRE} ${STEP} ${WIRE} ${STEP}`,
  gridTemplateRows: `${STEP_HEIGHT}px ${STEP_HEIGHT}px`,
  gridTemplateAreas: `
    "scan join w2 deploy w3 canary"
    "test join .  .      .  .     "
  `,
  rowGap: ROW_GAP,
}

function ciOutcome(result: string | null, deploy: Deploy): Outcome {
  if (result === 'success' || (result === null && deploy.bootedAt !== null)) {
    return { state: 'ok', value: 'Passed' }
  }

  if (result === null) {
    return { state: 'unknown', value: 'Not recorded' }
  }

  if (result === 'skipped') {
    return { state: 'skip', value: 'Skipped' }
  }

  return { state: 'fail', value: RESULT_LABELS[result] ?? result }
}

function deployOutcome(deploy: Deploy): Outcome {
  const rollout = secondsBetween(deploy.deployStartedAt, deploy.liveAt)

  switch (deploy.status) {
    case 'live':
    case 'verified':
    case 'broken':
      return { state: 'ok', value: 'Live', detail: rollout === null ? 'Rollout finished' : `Rollout took ${toDuration(rollout)}` }
    case 'deployed':
      return { state: 'ok', value: 'Deployed', detail: "Rollout wasn't timed" }
    case 'deploying':
      return { state: 'pending', value: 'Rolling out', detail: 'New task has booted' }
    case 'stuck':
      return { state: 'fail', value: 'Never finished', detail: 'Old version kept serving' }
    case 'build_failed':
      return { state: 'fail', value: 'Build failed', detail: 'ECS was never asked' }
    case 'not_deployed':
      return { state: 'skip', value: deploy.deployResult === null ? "Didn't run" : RESULT_LABELS[deploy.deployResult] ?? deploy.deployResult }
    case 'held':
      return { state: 'skip', value: "Didn't run", detail: 'CI held it back' }
  }
}

function canaryOutcome(deploy: Deploy): Outcome {
  if (deploy.canaryResult === 'pass') {
    return { state: 'ok', value: 'Passed' }
  }

  if (deploy.canaryResult === 'fail') {
    return { state: 'fail', value: 'Failed', detail: 'Live and not working' }
  }

  if (deploy.status === 'live' || deploy.status === 'deployed') {
    return { state: 'unknown', value: 'Not recorded' }
  }

  return { state: 'skip', value: deploy.status === 'deploying' ? 'Not yet' : "Didn't run" }
}

const REACHED: StepState[] = ['ok', 'fail', 'pending']

function edgeClass(into: Outcome) {
  const reached = REACHED.includes(into.state)

  return reached ? 'dp-edge' : 'dp-edge dashed'
}

const DeployPipeline = ({ deploy }: Props) => {
  const scan = ciOutcome(deploy.scanResult, deploy)
  const test = ciOutcome(deploy.testResult, deploy)
  const rollout = deployOutcome(deploy)
  const canary = canaryOutcome(deploy)

  function renderWire(area: string, into: Outcome) {
    return (
      <svg className="dp-wire" style={{ gridArea: area }} height={STEP_HEIGHT} aria-hidden="true">
        <line className={edgeClass(into)} x1="0" x2="100%" y1={TOP} y2={TOP} />
      </svg>
    )
  }

  function renderStep(area: string, name: string, tool: string, outcome: Outcome) {
    return (
      <div className={`dp-step dp-step-${area}`} style={{ gridArea: area }}>
        <div className="dp-step-head">
          <span className="dp-step-name">{name}</span>
          <span className="dp-step-tool">{tool}</span>
        </div>
        <span className="dp-step-value">{outcome.value}</span>
        {outcome.detail && <span className="dp-step-detail">{outcome.detail}</span>}
      </div>
    )
  }

  return (
    <div className="dp-pipeline-scroll">
      <div className="dp-pipeline" style={GRID}>
        {renderStep('scan', 'Scan', 'Brakeman', scan)}
        {renderStep('test', 'Test', 'RSpec', test)}
        <svg style={{ gridArea: 'join' }} width={BRANCH_WIDTH} height={BRANCH_HEIGHT} aria-hidden="true">
          <path className={edgeClass(rollout)} d={STRAIGHT} />
          <path className={edgeClass(rollout)} d={JOIN} />
        </svg>

        {renderWire('w2', rollout)}
        {renderStep('deploy', 'Deploy', 'ECS', rollout)}
        {renderWire('w3', canary)}
        {renderStep('canary', 'Canary', 'k6', canary)}
      </div>
    </div>
  )
}

export default DeployPipeline
