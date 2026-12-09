import { gql, useQuery } from '@apollo/client'
import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import DeploysChart from '../../components/datacat/DeploysChart'
import TraceTable from '../../components/datacat/TraceTable'
import { Y_LABEL_GAP, type Hover } from '../../components/datacat/bucketChart'
import useTransition from '../../hooks/useTransition.ts'
import { STATUS_LABELS, findHeldAt, findLiveAt, findShippedWith, secondsBetween, servingFrom, shortSha, weekStart } from '../../lib/deploys.ts'
import { toBucketLabel, toDuration, toShortTime } from '../../lib/utils.ts'
import type { Column, Deploy, DeploySummary, OutletContextType } from '../../lib/types.ts'
import '../../stylesheets/datacat/loadrun.css'
import '../../stylesheets/datacat/ingester.css'
import '../../stylesheets/datacat/deploys.css'

const GET_DEPLOYS = gql`
  query getDeploys {
    deploys {
      sha
      message
      committedAt
      pushedAt
      runId
      scanResult
      testResult
      deployResult
      deployStartedAt
      liveAt
      bootedAt
      canaryRunId
      canaryResult
      status
    }
    deploySummary {
      since
      pushes
      deploys
      perWeek
      held
      leadTimeMedian
      leadTimeP90
      leadTimeMeasured
      checked
      broken
      changeFailureRate
      recoveryMedian
    }
  }
`

interface DeploysData {
  deploys: Deploy[]
  deploySummary: DeploySummary
}

type DeployRow = Deploy & { id: string }

type StopState = 'ok' | 'fail' | 'pending' | 'unknown' | 'skip'

interface Stop {
  question: string
  state: StopState
  value: string
  detail: string
}

const STOP_MARKS: Record<StopState, string> = {
  ok: '✓',
  fail: '✕',
  pending: '…',
  unknown: '?',
  skip: '–',
}

const RECORDS_PER_PAGE = 12

function toDay(at: string | null) {
  return at === null ? '-' : new Date(at).toLocaleDateString('en-us', { month: 'short', day: 'numeric' })
}

function toLocalInput(time: number) {
  const date = new Date(time)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function plural(count: number, word: string, words = `${word}s`) {
  return `${count} ${count === 1 ? word : words}`
}

function passStop(deploy: Deploy): Stop {
  const question = 'Did it pass?'

  if (deploy.testResult === null) {
    return { question, state: 'pending', value: 'Waiting for CI', detail: 'The new task booted before CI reported' }
  }

  if (deploy.status === 'held') {
    const failed = deploy.testResult !== 'success' ? 'The tests' : 'The security scan'
    return { question, state: 'fail', value: 'Held back', detail: `${failed} failed, so it never deployed` }
  }

  return { question, state: 'ok', value: 'Passed', detail: 'Security scan and tests' }
}

function runningStop(deploy: Deploy): Stop {
  const question = 'Is it running?'
  const rollout = secondsBetween(deploy.deployStartedAt, deploy.liveAt)

  switch (deploy.status) {
    case 'live':
    case 'verified':
    case 'broken':
      return { question, state: 'ok', value: 'Live', detail: rollout === null ? 'Rollout finished' : `Rollout took ${toDuration(rollout)}` }
    case 'stuck':
      return { question, state: 'fail', value: 'Rollout never finished', detail: 'The old version kept serving' }
    case 'build_failed':
      return { question, state: 'fail', value: 'Build failed', detail: 'ECS was never asked' }
    case 'deploying':
      return { question, state: 'pending', value: 'Rolling out', detail: deploy.bootedAt ? `New task booted ${toShortTime(deploy.bootedAt)}` : '' }
    case 'deployed':
      return { question, state: 'unknown', value: 'Not recorded', detail: 'Pushed before rollouts were timed' }
    default:
      return { question, state: 'skip', value: 'Never deployed', detail: '' }
  }
}

function worksStop(deploy: Deploy): Stop {
  const question = 'Does it work?'

  if (deploy.canaryResult === 'pass') {
    return { question, state: 'ok', value: 'Canary passed', detail: 'Ran right after the rollout' }
  }

  if (deploy.canaryResult === 'fail') {
    return { question, state: 'fail', value: 'Canary failed', detail: 'This version was live and not working' }
  }

  if (deploy.status === 'live' || deploy.status === 'deployed') {
    return { question, state: 'unknown', value: 'Not checked', detail: 'No canary ran after this deploy' }
  }

  return { question, state: 'skip', value: '-', detail: '' }
}

const Deploys = () => {
  const { detail, setDetail } = useOutletContext<OutletContextType>()
  const [hover, setHover] = useState<Hover | null>(null)
  const [yLabelWidth, setYLabelWidth] = useState(0)
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null)
  const [lookupAt, setLookupAt] = useState(() => toLocalInput(Date.now()))

  const { loading, error, data } = useQuery<DeploysData>(GET_DEPLOYS, { fetchPolicy: 'cache-and-network' })
  const isLoaded = useTransition(loading, data || error)

  const deploys = data?.deploys || []
  const summary = data?.deploySummary
  const chartLeft = yLabelWidth + Y_LABEL_GAP
  const selectedSha = detail?.kind === 'deploy' ? detail.deploy.sha : null

  function openDeploy(deploy: Deploy) {
    if (deploy.sha === selectedSha) {
      setDetail(null)
      return
    }

    setDetail({ kind: 'deploy', deploy, shippedWith: findShippedWith(deploys, deploy) })
  }

  const rows: DeployRow[] = deploys
    .filter((deploy) => selectedWeek === null || (deploy.pushedAt !== null && weekStart(Date.parse(deploy.pushedAt)) === selectedWeek))
    .map((deploy) => ({ ...deploy, id: deploy.sha }))

  const selectedRow = rows.find((row) => row.sha === selectedSha) ?? null

  const columns: Column<DeployRow>[] = [
    { key: 'pushedAt', label: 'Pushed', sortable: false, render: (deploy) => (deploy.pushedAt ? toBucketLabel(deploy.pushedAt) : '-') },
    { key: 'sha', label: 'Commit', sortable: false, render: (deploy) => shortSha(deploy.sha) },
    { key: 'message', label: 'Message', sortable: false, render: (deploy) => deploy.message ?? '-' },
    { key: 'status', label: 'Status', sortable: false, render: (deploy) => STATUS_LABELS[deploy.status] },
    { key: 'rollout', label: 'Rollout', sortable: false, render: (deploy) => toDuration(secondsBetween(deploy.deployStartedAt, deploy.liveAt)) },
    { key: 'canaryResult', label: 'Canary', sortable: false, render: (deploy) => (deploy.canaryResult === null ? '-' : deploy.canaryResult === 'pass' ? 'Passed' : 'Failed') },
  ]

  function renderStop(stop: Stop, index: number, stops: Stop[]) {
    const nextState = stops[index + 1]?.state

    return (
      <li key={stop.question} className="dp-stop">
        <span className="lr-stat-label">{stop.question}</span>
        <span className="dp-stop-line">
          <span className={`dp-node ${stop.state}`} aria-hidden="true">
            {STOP_MARKS[stop.state]}
          </span>
          {nextState && <span className={`dp-rail ${nextState === 'ok' || nextState === 'fail' ? '' : 'dashed'}`} />}
        </span>
        <span className="dp-stop-value">{stop.value}</span>
        {stop.detail && <span className="dc-detail-muted">{stop.detail}</span>}
      </li>
    )
  }

  function renderLatest() {
    const latest = deploys[0]

    if (!latest) {
      return null
    }

    const stops = [passStop(latest), runningStop(latest), worksStop(latest)]

    return (
      <div className={`positions-container chart-fade dp-card dp-latest ${isLoaded ? 'loaded' : ''}`}>
        <button type="button" className="dp-latest-head" onClick={() => openDeploy(latest)}>
          <span className="lr-stat-label">Latest push</span>
          <span className="dp-sha">{shortSha(latest.sha)}</span>
          <span className="dp-message">{latest.message ?? 'Waiting for CI to report'}</span>
          {latest.pushedAt && <span className="dc-detail-muted">{toShortTime(latest.pushedAt)}</span>}
        </button>
        <ol className="dp-track">{stops.map(renderStop)}</ol>
      </div>
    )
  }

  function renderTile(label: string, value: string, note: string, measured: boolean) {
    return (
      <div key={label} className={`positions-container chart-fade dp-card dp-tile ${measured ? '' : 'unmeasured'} ${isLoaded ? 'loaded' : ''}`}>
        <p className="lr-stat-label">{label}</p>
        <p className={`lr-stat-value ${measured ? '' : 'dp-none'}`}>{value}</p>
        <p className="dc-detail-muted">{note}</p>
      </div>
    )
  }

  function renderSummary() {
    if (!summary) {
      return null
    }

    const rate = summary.changeFailureRate
    let recoveryNote = 'No deploy has failed the canary yet'

    if (summary.broken > 0) {
      recoveryNote = summary.recoveryMedian === null ? 'No passing deploy since the last failure' : `Median from a broken deploy to the next passing one`
    }

    return (
      <div className="dp-tiles">
        {renderTile('Deploys a week', summary.perWeek === null ? '-' : String(summary.perWeek), `${plural(summary.deploys, 'deploy')} since ${toDay(summary.since)}`, summary.perWeek !== null)}
        {renderTile(
          'Lead time',
          summary.leadTimeMedian === null ? 'Not measured' : toDuration(summary.leadTimeMedian),
          summary.leadTimeMeasured === 0 ? 'Commit to rollout finished, once rollouts are timed' : `Median from commit to rollout finished, over ${plural(summary.leadTimeMeasured, 'timed deploy')}`,
          summary.leadTimeMedian !== null,
        )}
        {renderTile(
          'Change failure rate',
          rate === null ? 'Not measured' : `${Math.round(rate * 100)}%`,
          summary.checked === 0 ? 'Needs a canary run after each deploy' : `${summary.broken} of ${plural(summary.checked, 'checked deploy')} failed the canary`,
          rate !== null,
        )}
        {renderTile('Time to recover', summary.recoveryMedian === null ? '-' : toDuration(summary.recoveryMedian), recoveryNote, summary.recoveryMedian !== null)}
      </div>
    )
  }

  function renderLookup() {
    const at = Date.parse(lookupAt)

    if (Number.isNaN(at) || deploys.length === 0) {
      return null
    }

    const { live, next } = findLiveAt(deploys, at)
    const held = findHeldAt(deploys, at)

    function renderAnswer(kind: string, label: string, deploy: Deploy, note: string) {
      return (
        <button type="button" key={`${kind}-${deploy.sha}`} className={`dp-answer ${kind}`} onClick={() => openDeploy(deploy)}>
          <span className="lr-stat-label">{label}</span>
          <span className="dp-sha">{shortSha(deploy.sha)}</span>
          <span className="dp-message">{deploy.message ?? '-'}</span>
          <span className="dc-detail-muted">{note}</span>
        </button>
      )
    }

    return (
      <div className={`positions-container chart-fade dp-card ${isLoaded ? 'loaded' : ''}`}>
        <div className="dp-lookup-head">
          <label className="ing-card-title" htmlFor="dp-lookup-at">
            What was live at
          </label>
          <input id="dp-lookup-at" type="datetime-local" className="dp-lookup-input" value={lookupAt} onChange={(event) => setLookupAt(event.target.value)} />
        </div>

        <div className="dp-answers">
          {live ? renderAnswer('live', 'Live', live, `Serving since ${toShortTime(servingFrom(live) as string)}`) : <p className="lr-message">Nothing had deployed yet.</p>}
          {held.map((deploy) => renderAnswer('held', 'Pushed, held back by CI', deploy, `Pushed ${toShortTime(deploy.pushedAt as string)}`))}
          {next && held.length === 0 && renderAnswer('next', 'Next deploy', next, `Serving from ${toShortTime(servingFrom(next) as string)}`)}
        </div>

        <p className="dc-detail-muted dp-footnote">Before Dec 8, rollouts weren't timed, so those deploys count from their push.</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="positions-container dp-card loaded">
        <p className="lr-message">Unable to load deploys, please try again</p>
      </div>
    )
  }

  return (
    <>
      {renderLatest()}
      {renderSummary()}

      <div className={`positions-container chart-fade dp-card ${isLoaded ? 'loaded' : ''}`}>
        <DeploysChart
          deploys={deploys}
          hover={hover}
          setHover={setHover}
          chartLeft={chartLeft}
          setYLabelWidth={setYLabelWidth}
          selectedWeek={selectedWeek}
          selectWeek={setSelectedWeek}
          clearWeek={() => setSelectedWeek(null)}
        />
        {summary && summary.pushes > 0 && (
          <p className="dc-detail-muted dp-footnote">
            {summary.held} of {plural(summary.pushes, 'push', 'pushes')} since {toDay(summary.since)} were held back by CI. A held push ships with the next one that passes.
          </p>
        )}
      </div>

      <div className={`positions-container chart-fade dp-card dp-pushes ${isLoaded ? 'loaded' : ''}`}>
        <div className="dp-table-head">
          <p className="ing-card-title">{selectedWeek === null ? 'Pushes' : `Pushes in the week of ${toDay(new Date(selectedWeek).toISOString())}`}</p>
          {selectedWeek !== null && (
            <button type="button" className="dp-clear" onClick={() => setSelectedWeek(null)}>
              Show all
            </button>
          )}
        </div>
        <TraceTable key={selectedWeek ?? 'all'} traceData={rows} columns={columns} selectedTrace={selectedRow} setSelectedTrace={openDeploy} recordsPerPage={RECORDS_PER_PAGE} error={error} emptyMessage="No pushes recorded yet" />
      </div>

      {renderLookup()}
    </>
  )
}

export default Deploys
