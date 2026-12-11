import { useApolloClient } from '@apollo/client'
import { useEffect } from 'react'
import { getConsumer } from '../lib/consumer.ts'
import { GET_DEPLOYS, GET_DEPLOY_DETAILS, GET_PUSH, placePush, toRow } from '../lib/deployQueries.ts'
import type { Deploy } from '../lib/types.ts'

interface DeploysData {
  deploys: Deploy[]
}

interface PushData {
  deploy: Deploy | null
}

const useLiveDeploys = () => {
  const client = useApolloClient()

  useEffect(() => {
    let connectedBefore = false

    async function refresh(sha: string) {
      const { data } = await client.query<PushData>({ query: GET_PUSH, variables: { sha }, fetchPolicy: 'no-cache' })

      if (!data.deploy) {
        return
      }

      const push = toRow(data.deploy)
      const list = client.cache.readQuery<DeploysData>({ query: GET_DEPLOYS })

      if (list) {
        client.cache.writeQuery({ query: GET_DEPLOYS, data: { ...list, deploys: placePush(list.deploys, push) }, broadcast: false })
      }

      client.writeQuery({ query: GET_PUSH, variables: { sha }, data })
    }

    const subscription = getConsumer().subscriptions.create(
      { channel: 'DeployChannel' },
      {
        connected() {
          if (connectedBefore) {
            client.refetchQueries({ include: [GET_DEPLOYS, GET_DEPLOY_DETAILS] })
          }

          connectedBefore = true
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
}

export default useLiveDeploys
