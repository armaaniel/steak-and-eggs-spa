import { useQuery } from '@apollo/client'
import { GET_DEPLOY_DETAILS } from '../lib/deployQueries.ts'
import type { DeployDetails } from '../lib/types.ts'

interface DeployDetailsData {
  deploy: DeployDetails | null
}

const useDeployDetails = (sha: string | null) => {
  const { loading, error, data } = useQuery<DeployDetailsData>(GET_DEPLOY_DETAILS, { variables: { sha }, skip: sha === null, fetchPolicy: 'cache-and-network' })

  return { details: data?.deploy ?? null, loading, error }
}

export default useDeployDetails
