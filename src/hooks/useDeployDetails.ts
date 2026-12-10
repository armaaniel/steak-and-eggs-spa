import { gql, useQuery } from '@apollo/client'
import type { DeployDetails } from '../lib/types.ts'

const GET_DEPLOY_DETAILS = gql`
  query getDeployDetails($sha: String!) {
    deploy(sha: $sha) {
      sha
      scanSummary
      testSummary
      jobs {
        stage
        id
        conclusion
        queuedSeconds
        seconds
        steps {
          number
          name
          conclusion
          seconds
        }
      }
    }
  }
`

interface DeployDetailsData {
  deploy: DeployDetails | null
}

const useDeployDetails = (sha: string) => {
  const { loading, error, data } = useQuery<DeployDetailsData>(GET_DEPLOY_DETAILS, { variables: { sha }, fetchPolicy: 'cache-and-network' })

  return { details: data?.deploy ?? null, loading, error }
}

export default useDeployDetails
