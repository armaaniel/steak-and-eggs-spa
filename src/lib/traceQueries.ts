import { gql } from '@apollo/client'

export const GET_TRACE_WATERFALL = gql`
  query getTraceWaterfall($id: ID!) {
    trace(id: $id) {
      id
      duration
      spans { name category start duration parent sql cached hit dropped }
      appMs
      sqlMs
      redisMs
      httpMs
      callbacksMs
      renderMs
      errorClass
      errorLocation
      sentryEventId
    }
  }
`
