import { useEffect, useState } from 'react'

const FADE_MS = 200

const useFadeSwap = <T,>(value: T, key: string | null, ready: boolean) => {
  const [shown, setShown] = useState(ready && key !== null ? { value, key } : null)
  const [fadingOut, setFadingOut] = useState(false)
  const [hidden, setHidden] = useState(false)
  const changed = shown !== null && key !== shown.key

  if (ready && key !== null && (shown === null || (changed && (!fadingOut || hidden)))) {
    setShown({ value, key })
    setFadingOut(false)
    setHidden(false)
  } else if (changed && !fadingOut) {
    setFadingOut(true)
  } else if (!changed && fadingOut) {
    setFadingOut(false)
    setHidden(false)
  }

  useEffect(() => {
    if (!fadingOut || hidden) {
      return
    }

    const timer = window.setTimeout(() => setHidden(true), FADE_MS)

    return () => window.clearTimeout(timer)
  }, [fadingOut, hidden])

  return { shown: shown?.value, fadingOut }
}

export default useFadeSwap
