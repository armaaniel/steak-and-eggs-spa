import { useQuery, type WatchQueryFetchPolicy } from '@apollo/client'
import { GET_DEPLOY_DETAILS } from '../lib/deployQueries.ts'
import type { DeployDetails } from '../lib/types.ts'

interface DeployDetailsData {
  deploy: DeployDetails | null
}

const useDeployDetails = (sha: string | null, fetchPolicy: WatchQueryFetchPolicy = 'cache-and-network') => {
  const { loading, error, data, previousData } = useQuery<DeployDetailsData>(GET_DEPLOY_DETAILS, { variables: { sha }, skip: sha === null, fetchPolicy })

  return { details: data?.deploy ?? null, previousDetails: previousData?.deploy ?? null, loading, error }
}

export default useDeployDetails
