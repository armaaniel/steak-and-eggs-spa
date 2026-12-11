import { gql } from '@apollo/client'
import type { Deploy } from './types.ts'

const DEPLOY_FIELDS = [
  'sha',
  'message',
  'committedAt',
  'pushedAt',
  'runId',
  'scanResult',
  'testResult',
  'deployResult',
  'deployStartedAt',
  'liveAt',
  'bootedAt',
  'canaryRunId',
  'canaryResult',
  'status',
  'scanSeconds',
  'testSeconds',
  'buildSeconds',
  'canarySeconds',
  'scanFailure',
  'testFailure',
  'deployFailure',
  'canaryFailure',
] as const satisfies readonly (keyof Deploy)[]

const DETAIL_FIELDS = `
  scanSummary
  testSummary
  jobs {
    stage
    id
    status
    conclusion
    queuedAt
    startedAt
    seconds
    steps {
      number
      name
      conclusion
      seconds
    }
  }
`

export const GET_DEPLOYS = gql`
  query getDeploys {
    deploys {
      ${DEPLOY_FIELDS.join('\n')}
    }
  }
`

export const GET_DEPLOY_DETAILS = gql`
  query getDeployDetails($sha: String!) {
    deploy(sha: $sha) {
      sha
      ${DETAIL_FIELDS}
    }
  }
`

export const GET_CANARY_TRACES = gql`
  query getCanaryTraces($runId: ID!) {
    syntheticRunTraces(runId: $runId) {
      id
      createdAt
      endpoint
      duration
      controller
      action
      status
      errorClass
      errorLocation
      sentryEventId
    }
    livePriceCheck(runId: $runId) {
      publishedAt
      roundTripMs
    }
  }
`

export const GET_PUSH = gql`
  query getPush($sha: String!) {
    deploy(sha: $sha) {
      ${DEPLOY_FIELDS.join('\n')}
      ${DETAIL_FIELDS}
    }
  }
`

export function toRow(push: Deploy): Deploy {
  return Object.fromEntries(DEPLOY_FIELDS.map((field) => [field, push[field]])) as unknown as Deploy
}

function byPushedAt(a: Deploy, b: Deploy) {
  if (a.pushedAt === null || b.pushedAt === null) {
    return a.pushedAt === b.pushedAt ? 0 : a.pushedAt === null ? -1 : 1
  }

  return Date.parse(b.pushedAt) - Date.parse(a.pushedAt)
}

export function placePush(deploys: Deploy[], push: Deploy) {
  return [push, ...deploys.filter((deploy) => deploy.sha !== push.sha)].sort(byPushedAt)
}
