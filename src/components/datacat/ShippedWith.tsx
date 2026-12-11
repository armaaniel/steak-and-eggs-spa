import { secondsBetween, shortSha } from '../../lib/deploys.ts'
import { toDuration } from '../../lib/utils.ts'
import type { Deploy } from '../../lib/types.ts'

interface Props {
  deploy: Deploy
  shippedWith: Deploy | null
  selectPush: (sha: string) => void
}

const ShippedWith = ({ deploy, shippedWith, selectPush }: Props) => {
  const later = shippedWith === null ? null : secondsBetween(deploy.pushedAt, shippedWith.pushedAt)

  if (shippedWith === null || later === null) {
    return <>Its code shipped with the next push that passed.</>
  }

  return (
    <>
      Its code shipped with{' '}
      <button type="button" className="dp-link dp-link-button" onClick={() => selectPush(shippedWith.sha)}>
        {shortSha(shippedWith.sha)}
      </button>
      , {toDuration(later)} later.
    </>
  )
}

export default ShippedWith
