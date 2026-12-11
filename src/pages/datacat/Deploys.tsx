import { useQuery } from '@apollo/client'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import DeployPipeline from '../../components/datacat/DeployPipeline'
import DeploysChart from '../../components/datacat/DeploysChart'
import TraceTable from '../../components/datacat/TraceTable'
import { Y_LABEL_GAP, type Hover } from '../../components/datacat/bucketChart'
import useTransition from '../../hooks/useTransition.ts'
import useDeployDetails from '../../hooks/useDeployDetails.ts'
import useLiveDeploys from '../../hooks/useLiveDeploys.ts'
import { GET_CANARY_TRACES, GET_DEPLOYS } from '../../lib/deployQueries.ts'
import { REPO_URL, STATUS_LABELS, findContext, secondsBetween, shortSha, toSegmentKey, weekStart } from '../../lib/deploys.ts'
import { toBucketLabel, toDuration } from '../../lib/utils.ts'
import type { Column, Deploy, DeployStage, OutletContextType } from '../../lib/types.ts'
import '../../stylesheets/datacat/loadrun.css'
import '../../stylesheets/datacat/autoscale.css'
import '../../stylesheets/datacat/uptime.css'
import '../../stylesheets/datacat/deploys.css'

interface DeploysData {
  deploys: Deploy[]
}

type DeployRow = Deploy & { id: string }

interface Drawer {
  week: number | null
  keys: string[]
}

const RECORDS_PER_PAGE = 12

const FAILED_SUBJECTS: Record<string, string> = {
  scan: 'the scan',
  test: 'the test',
  deploy: 'the deploy',
  canary: 'the canary',
}

const EITHER = new Intl.ListFormat('en-us', { type: 'disjunction' })

const FAILED_STAGES: Record<ReturnType<typeof toSegmentKey>, DeployStage | null> = {
  shipped: null,
  scan: 'scan',
  test: 'test',
  deploy: 'rollout',
  canary: 'canary',
}

function toDay(at: string | null) {
  return at === null ? '-' : new Date(at).toLocaleDateString('en-us', { month: 'short', day: 'numeric' })
}

function describeKinds(keys: string[]) {
  const failed = Object.keys(FAILED_SUBJECTS).filter((key) => keys.includes(key)).map((key) => FAILED_SUBJECTS[key])
  const deployed = keys.includes('shipped') ? ['that deployed'] : []
  const failures = failed.length > 0 ? [`where ${EITHER.format(failed)} failed`] : []
  const clauses = [...deployed, ...failures]

  return clauses.length === 0 ? 'Pushes' : `Pushes ${clauses.join(' or ')}`
}

function plural(count: number, word: string, words = `${word}s`) {
  return `${count} ${count === 1 ? word : words}`
}

const Deploys = () => {
  const { detail, setDetail, selectedPush, setSelectedPush } = useOutletContext<OutletContextType>()
  const [hover, setHover] = useState<Hover | null>(null)
  const [yLabelWidth, setYLabelWidth] = useState(0)
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null)
  const [isolatedKeys, setIsolatedKeys] = useState<string[]>([])
  const [drawer, setDrawer] = useState<Drawer | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const pipelineRef = useRef<HTMLDivElement>(null)

  const drawerOpen = selectedWeek !== null || isolatedKeys.length > 0

  if (drawerOpen && (drawer?.week !== selectedWeek || drawer?.keys !== isolatedKeys)) {
    setDrawer({ week: selectedWeek, keys: isolatedKeys })
  }

  const { loading, error, data } = useQuery<DeploysData>(GET_DEPLOYS, { fetchPolicy: 'cache-and-network' })
  const isLoaded = useTransition(loading, data || error)
  useLiveDeploys()

  const deploys = data?.deploys || []
  const pushed = deploys.filter((deploy) => deploy.pushedAt !== null)
  const held = pushed.filter((deploy) => deploy.status === 'held').length
  const since = pushed.at(-1)?.pushedAt ?? null
  const chartLeft = yLabelWidth + Y_LABEL_GAP
  const latest = deploys[0] ?? null
  const selected = deploys.find((deploy) => deploy.sha === selectedPush) ?? null
  const shown = selected ?? latest
  const openedStage = detail !== null && 'deploy' in detail && detail.deploy.sha === shown?.sha ? detail.kind : null
  const { details: shownDetails } = useDeployDetails(shown?.sha ?? null)
  const shownCanaryRunId = shown?.canaryRunId ?? null

  useQuery(GET_CANARY_TRACES, { variables: { runId: shownCanaryRunId }, skip: shownCanaryRunId === null, fetchPolicy: 'cache-first' })

  useEffect(() => {
    return function forgetPush() {
      setSelectedPush(null)
    }
  }, [setSelectedPush])

  useLayoutEffect(() => {
    if (data === undefined || shown === null) {
      return
    }

    setDetail((open) => (open !== null && 'deploy' in open && open.deploy !== shown ? { kind: open.kind, deploy: shown, context: findContext(data.deploys, shown) } : open))
  }, [data, shown, setDetail])

  const drawerWeek = drawer?.week ?? null
  const drawerKeys = drawer?.keys ?? []

  const inDrawer = deploys
    .filter((deploy) => deploy.pushedAt !== null && (drawerWeek === null || weekStart(Date.parse(deploy.pushedAt)) === drawerWeek))
    .filter((deploy) => drawerKeys.length === 0 || drawerKeys.includes(toSegmentKey(deploy)))

  const failedFirst = [...inDrawer.filter((deploy) => toSegmentKey(deploy) !== 'shipped'), ...inDrawer.filter((deploy) => toSegmentKey(deploy) === 'shipped')]
  const rows: DeployRow[] = failedFirst.map((deploy) => ({ ...deploy, id: deploy.sha }))

  const selectedRow = rows.find((row) => row.sha === shown?.sha) ?? null

  const columns: Column<DeployRow>[] = [
    { key: 'pushedAt', label: 'Pushed', sortable: false, render: (deploy) => (deploy.pushedAt ? toBucketLabel(deploy.pushedAt) : '-') },
    { key: 'sha', label: 'Commit', sortable: false, render: (deploy) => shortSha(deploy.sha) },
    { key: 'message', label: 'Message', sortable: false, render: (deploy) => deploy.message ?? '-' },
    { key: 'status', label: 'Status', sortable: false, render: (deploy) => STATUS_LABELS[deploy.status] },
    { key: 'rollout', label: 'Rollout', sortable: false, render: (deploy) => toDuration(secondsBetween(deploy.deployStartedAt, deploy.liveAt)) },
    { key: 'canaryResult', label: 'Canary', sortable: false, render: (deploy) => (deploy.canaryResult === null ? '-' : deploy.canaryResult === 'pass' ? 'Passed' : 'Failed') },
  ]

  function openStage(stage: DeployStage, deploy: Deploy) {
    setDetail({ kind: stage, deploy, context: findContext(deploys, deploy) })
  }

  function toggleStage(stage: DeployStage, deploy: Deploy) {
    if (stage === openedStage) {
      setDetail(null)
      return
    }

    openStage(stage, deploy)
  }

  function showPush(deploy: Deploy) {
    const stage = FAILED_STAGES[toSegmentKey(deploy)] ?? openedStage

    setSelectedPush(deploy.sha)

    if (stage !== null) {
      openStage(stage, deploy)
    }
  }

  function choose(deploy: Deploy, shown: Deploy) {
    if (deploy.sha === shown.sha) {
      setPickerOpen(false)
      return
    }

    showPush(deploy)
  }

  function toggleIsolated(key: string) {
    const keys = isolatedKeys.includes(key) ? isolatedKeys.filter((isolated) => isolated !== key) : [...isolatedKeys, key]

    if (keys.length === 0) {
      setSelectedWeek(null)
    }

    setIsolatedKeys(keys)
  }

  function showRow(deploy: Deploy) {
    showPush(deploy)
    pipelineRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      setPickerOpen(false)
    }
  }

  function renderPush(deploy: Deploy, shown: Deploy) {
    const selected = deploy.sha === shown.sha

    return (
      <button key={deploy.sha} type="button" className={`as-row dp-push ${selected ? 'selected' : ''}`} onClick={() => choose(deploy, shown)} aria-current={selected ? 'true' : undefined}>
        <span className="as-cell dp-push-muted">{deploy.pushedAt ? toBucketLabel(deploy.pushedAt) : '-'}</span>
        <span className="as-cell dp-sha">{shortSha(deploy.sha)}</span>
        <span className="as-cell dp-push-message">{deploy.message ?? '-'}</span>
        <span className="as-cell dp-push-muted">{STATUS_LABELS[deploy.status]}</span>
      </button>
    )
  }

  function renderDrawer() {
    if (drawer === null) {
      return null
    }

    const kind = describeKinds(drawerKeys)
    const title = drawerWeek === null ? kind : `${kind} in the week of ${toDay(new Date(drawerWeek).toISOString())}`

    return (
      <div className={`uptime-drawer ${drawerOpen ? '' : 'closed'}`}>
        <div className="positions-container loaded dp-card dp-pushes">
          <p className="uptime-runs-title">{title}</p>
          <TraceTable key={`${drawerWeek}-${drawerKeys.join()}`} traceData={rows} columns={columns} selectedTrace={selectedRow} setSelectedTrace={showRow} recordsPerPage={RECORDS_PER_PAGE} error={error} emptyMessage={drawerWeek === null ? 'None yet' : 'None that week'} />
        </div>
      </div>
    )
  }

  function renderPipeline() {
    if (shown === null) {
      return null
    }

    const liveAfter = secondsBetween(shown.pushedAt, shown.liveAt)

    return (
      <div ref={pipelineRef} className={`positions-container chart-fade dp-card ${isLoaded ? 'loaded' : ''}`}>
        <div onKeyDown={closeOnEscape}>
          <div className="dp-latest-head">
            <span className="lr-stat-label">{shown === latest ? 'Latest push' : 'Push'}</span>
            <a className="dp-sha dp-link" href={`${REPO_URL}/commit/${shown.sha}`} target="_blank" rel="noreferrer">
              {shortSha(shown.sha)}
            </a>
            <button type="button" className="dp-latest-toggle" onClick={() => setPickerOpen(!pickerOpen)} aria-expanded={pickerOpen}>
              <span className="dp-message" title={shown.message ?? undefined}>{shown.message ?? 'Waiting for CI to report'}</span>
              <span className="dp-latest-times">
                {shown.pushedAt && <span className="dc-detail-muted">{toBucketLabel(shown.pushedAt)}</span>}
                {liveAfter !== null && <span className="dc-detail-muted">{toDuration(liveAfter)}</span>}
              </span>
              <span className={`as-chevron dp-chevron ${pickerOpen ? 'open' : ''}`} aria-hidden="true">
                ›
              </span>
            </button>
          </div>

          <div className={`as-collapse ${pickerOpen ? 'open' : ''}`} inert={!pickerOpen}>
            <div className="as-collapse-inner">
              <div className="dp-push-list">{deploys.map((deploy) => renderPush(deploy, shown))}</div>
            </div>
          </div>
        </div>

        <DeployPipeline deploy={shown} jobs={shownDetails?.jobs ?? []} openedStage={openedStage} openStage={(stage) => toggleStage(stage, shown)} />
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

      <div className={`positions-container chart-fade dp-card dp-chart-card ${isLoaded ? 'loaded' : ''}`}>
        <DeploysChart
          deploys={deploys}
          hover={hover}
          setHover={setHover}
          chartLeft={chartLeft}
          setYLabelWidth={setYLabelWidth}
          selectedWeek={selectedWeek}
          selectWeek={setSelectedWeek}
          clearWeek={() => setSelectedWeek(null)}
          isolatedKeys={isolatedKeys}
          toggleIsolated={toggleIsolated}
        />
        {pushed.length > 0 && (
          <p className="dc-detail-muted dp-footnote">
            {held} of {plural(pushed.length, 'push', 'pushes')} since {toDay(since)} were held back by CI
          </p>
        )}
      </div>

      {renderDrawer()}
    </>
  )
}

export default Deploys
