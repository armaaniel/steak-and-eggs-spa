import { gql, useQuery } from '@apollo/client'
import { useState, type KeyboardEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import DeployPipeline from '../../components/datacat/DeployPipeline'
import DeploysChart from '../../components/datacat/DeploysChart'
import { Y_LABEL_GAP, type Hover } from '../../components/datacat/bucketChart'
import useTransition from '../../hooks/useTransition.ts'
import { STATUS_LABELS, findShippedWith, shortSha, weekStart } from '../../lib/deploys.ts'
import { toBucketLabel, toShortTime } from '../../lib/utils.ts'
import type { Deploy, DeploySummary, OutletContextType } from '../../lib/types.ts'
import '../../stylesheets/datacat/loadrun.css'
import '../../stylesheets/datacat/autoscale.css'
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
  const [pickerOpen, setPickerOpen] = useState(false)

  const { loading, error, data } = useQuery<DeploysData>(GET_DEPLOYS, { fetchPolicy: 'cache-and-network' })
  const isLoaded = useTransition(loading, data || error)

  const deploys = data?.deploys || []
  const summary = data?.deploySummary
  const chartLeft = yLabelWidth + Y_LABEL_GAP
  const selectedSha = detail?.kind === 'deploy' ? detail.deploy.sha : null

  const pushes = deploys.filter((deploy) => selectedWeek === null || (deploy.pushedAt !== null && weekStart(Date.parse(deploy.pushedAt)) === selectedWeek))

  function choose(deploy: Deploy) {
    if (deploy.sha !== selectedSha) {
      setDetail({ kind: 'deploy', deploy, shippedWith: findShippedWith(deploys, deploy) })
    }

    setPickerOpen(false)
  }

  function showWeek(start: number) {
    setSelectedWeek(start)
    setPickerOpen(true)
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      setPickerOpen(false)
    }
  }

  function renderPush(deploy: Deploy, shown: Deploy) {
    const selected = deploy.sha === shown.sha

    return (
      <button key={deploy.sha} type="button" className={`as-row dp-push ${selected ? 'selected' : ''}`} onClick={() => choose(deploy)} aria-current={selected ? 'true' : undefined}>
        <span className="as-cell dp-push-muted">{deploy.pushedAt ? toBucketLabel(deploy.pushedAt) : '-'}</span>
        <span className="as-cell dp-sha">{shortSha(deploy.sha)}</span>
        <span className="as-cell dp-push-message">{deploy.message ?? '-'}</span>
        <span className="as-cell dp-push-muted">{STATUS_LABELS[deploy.status]}</span>
      </button>
    )
  }

  function renderWeek() {
    if (selectedWeek === null) {
      return null
    }

    return (
      <div className="dp-week">
        <span>Pushes in the week of {toDay(new Date(selectedWeek).toISOString())}</span>
        <button type="button" className="dp-clear" onClick={() => setSelectedWeek(null)}>
          Show all
        </button>
      </div>
    )
  }

  function renderPushes(shown: Deploy) {
    if (!pushes.length) {
      return <p className="dc-detail-muted dp-push-empty">No pushes that week</p>
    }

    return pushes.map((deploy) => renderPush(deploy, shown))
  }

  function renderPipeline() {
    const latest = deploys[0]

    if (!latest) {
      return null
    }

    const shown = deploys.find((deploy) => deploy.sha === selectedSha) ?? latest

    return (
      <div className={`positions-container chart-fade dp-card ${isLoaded ? 'loaded' : ''}`}>
        <div onKeyDown={closeOnEscape}>
          <button type="button" className="dp-latest-head" onClick={() => setPickerOpen(!pickerOpen)} aria-expanded={pickerOpen}>
            <span className="lr-stat-label">{shown === latest ? 'Latest push' : 'Push'}</span>
            <span className="dp-sha">{shortSha(shown.sha)}</span>
            <span className="dp-message">{shown.message ?? 'Waiting for CI to report'}</span>
            {shown.pushedAt && <span className="dc-detail-muted">{toShortTime(shown.pushedAt)}</span>}
            <span className={`as-chevron dp-chevron ${pickerOpen ? 'open' : ''}`} aria-hidden="true">
              ›
            </span>
          </button>

          <div className={`as-collapse ${pickerOpen ? 'open' : ''}`} inert={!pickerOpen}>
            <div className="as-collapse-inner">
              {renderWeek()}
              <div className="dp-push-list">{renderPushes(shown)}</div>
            </div>
          </div>
        </div>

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
          selectWeek={showWeek}
          clearWeek={() => setSelectedWeek(null)}
        />
        {summary && summary.pushes > 0 && (
          <p className="dc-detail-muted dp-footnote">
            {summary.held} of {plural(summary.pushes, 'push', 'pushes')} since {toDay(summary.since)} were held back by CI. A held push ships with the next one that passes.
          </p>
        )}
      </div>
    </>
  )
}

export default Deploys
