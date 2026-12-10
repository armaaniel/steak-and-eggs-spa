import { useApolloClient } from '@apollo/client'
import { useEffect, useState } from 'react'
import { getConsumer } from '../lib/consumer.ts'
import { GET_DEPLOYS, GET_DEPLOY_DETAILS, GET_DEPLOY_SUMMARY, GET_PUSH, placePush, toRow } from '../lib/deployQueries.ts'
import type { Deploy, DeploySummary } from '../lib/types.ts'

export type LiveState = 'connecting' | 'live' | 'reconnecting'

interface DeploysData {
  deploys: Deploy[]
  deploySummary: DeploySummary
}

interface PushData {
  deploy: Deploy | null
}

const useLiveDeploys = () => {
  const client = useApolloClient()
  const [state, setState] = useState<LiveState>('connecting')

  useEffect(() => {
    let connectedBefore = false

    async function refresh(sha: string) {
      const { data } = await client.query<PushData>({ query: GET_PUSH, variables: { sha }, fetchPolicy: 'network-only' })

      if (!data.deploy) {
        return
      }

      const push = toRow(data.deploy)
      client.cache.updateQuery<DeploysData>({ query: GET_DEPLOYS }, (list) => list && { ...list, deploys: placePush(list.deploys, push) })
      await client.query({ query: GET_DEPLOY_SUMMARY, fetchPolicy: 'network-only' })
    }

    const subscription = getConsumer().subscriptions.create(
      { channel: 'DeployChannel' },
      {
        connected() {
          setState('live')

          if (connectedBefore) {
            client.refetchQueries({ include: [GET_DEPLOYS, GET_DEPLOY_DETAILS] })
          }

          connectedBefore = true
        },
        disconnected() {
          setState('reconnecting')
        },
        received(message: { sha: string }) {
          refresh(message.sha).catch(() => null)
        },
      },
    )

    return function unsubscribe() {
      subscription.unsubscribe()
    }
  }, [client])

  return state
}

export default useLiveDeploys
