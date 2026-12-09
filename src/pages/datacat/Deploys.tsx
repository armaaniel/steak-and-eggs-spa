import { gql, useQuery } from '@apollo/client'
import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import DeployPipeline from '../../components/datacat/DeployPipeline'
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
      held
    }
  }
`

interface DeploysData {
  deploys: Deploy[]
  deploySummary: DeploySummary
}

type DeployRow = Deploy & { id: string }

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

  function renderPipeline() {
    const latest = deploys[0]

    if (!latest) {
      return null
    }

    const shown = deploys.find((deploy) => deploy.sha === selectedSha) ?? latest

    return (
      <div className={`positions-container chart-fade dp-card ${isLoaded ? 'loaded' : ''}`}>
        <button type="button" className="dp-latest-head" onClick={() => openDeploy(shown)}>
          <span className="lr-stat-label">{shown === latest ? 'Latest push' : 'Push'}</span>
          <span className="dp-sha">{shortSha(shown.sha)}</span>
          <span className="dp-message">{shown.message ?? 'Waiting for CI to report'}</span>
          {shown.pushedAt && <span className="dc-detail-muted">{toShortTime(shown.pushedAt)}</span>}
        </button>
        <DeployPipeline deploy={shown} />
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
      {renderPipeline()}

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
