import { gql, useQuery } from '@apollo/client'
import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import DeployPipeline from '../../components/datacat/DeployPipeline'
import DeploysChart from '../../components/datacat/DeploysChart'
import TraceTable from '../../components/datacat/TraceTable'
import { Y_LABEL_GAP, type Hover } from '../../components/datacat/bucketChart'
import useTransition from '../../hooks/useTransition.ts'
import { STATUS_LABELS, findShippedWith, secondsBetween, shortSha, weekStart } from '../../lib/deploys.ts'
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
      scanSeconds
      testSeconds
      buildSeconds
      canarySeconds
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

function plural(count: number, word: string, words = `${word}s`) {
  return `${count} ${count === 1 ? word : words}`
}

const Deploys = () => {
  const { detail, setDetail } = useOutletContext<OutletContextType>()
  const [hover, setHover] = useState<Hover | null>(null)
  const [yLabelWidth, setYLabelWidth] = useState(0)
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null)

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
    </>
  )
}

export default Deploys
