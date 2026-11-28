import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import apiFetch from '../lib/apiFetch'
import { cachedResponses } from '../lib/apiCache'

function findCached(path: string | null, cache: boolean) {
	if (!cache || !path || !cachedResponses.has(path)) return null
	return path
}

function useApi<T>(path: string | null, fallback: T, { cache = false } = {}) {
	const [data, setData] = useState<T | null>(() => {
		const cachedPath = findCached(path, cache)
		return cachedPath ? cachedResponses.get(cachedPath) as T : null
	})
	const [error, setError] = useState<string | null>(null)
	const [loadedPath, setLoadedPath] = useState<string | null>(() => findCached(path, cache))
	const latestRequest = useRef(0)
	
	const getData = async () => {
		const request = ++latestRequest.current
		
		if (!path) {
			setData(null)
			setError(null)
			setLoadedPath(null)
			return
		}
		setError(null)
		
		try {
			const response = await apiFetch(path)
			if (!response) return
			if (request !== latestRequest.current) return
			
			if (response.ok) {
				const json = await response.json()
				if (request !== latestRequest.current) return
				if (cache) cachedResponses.set(path, json)
				setData(json)
				setLoadedPath(path)
			} else {
				setData(fallback)
				setLoadedPath(path)
				setError('Something went wrong')
			}
			
		} catch {
			if (request !== latestRequest.current) return
			setData(fallback)
			setLoadedPath(path)
			setError('Something went wrong')
		}
	}
	
	useLayoutEffect(() => {
		const cachedPath = findCached(path, cache)
		if (!cachedPath) return
		setData(cachedResponses.get(cachedPath) as T)
		setLoadedPath(cachedPath)
	}, [path, cache])

	useEffect(() => { getData() }, [path])
	
	return {data, error, getData, setData, loadedPath }
	
}

export default useApi

