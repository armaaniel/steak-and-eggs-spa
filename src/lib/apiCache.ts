export const cachedResponses = new Map<string, unknown>()

export function clearApiCache() {
	cachedResponses.clear()
}
