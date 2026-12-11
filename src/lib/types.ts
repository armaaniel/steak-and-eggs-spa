import type { DatacatRange } from '../hooks/useDatacatRange'

export interface Position {
	average_price: string
	shares: number
	symbol: string
}

export interface ChartData {
	date:string
	value:number
}

export interface Positions {
	average_price: string
	name: string
	open: number
	price: number
	shares: number
	symbol: string
}

export interface UserData {
	position?: Position
	balance: string
}

export interface TickerData {
	exchange:string
	name:string
	ticker_type:string
}

export interface Trace {	
	id:string
	createdAt:string
	endpoint:string
	duration:number
	controller:string
	action:string
	status:number
	cacheHits?:number | null
	cacheMisses?:number | null
	errorClass?:string | null
	errorLocation?:string | null
	sentryEventId?:string | null
	spans?:Span[] | null
	appMs?:number | null
	sqlMs?:number | null
	redisMs?:number | null
	httpMs?:number | null
	callbacksMs?:number | null
	renderMs?:number | null
}

export type SpanCategory = 'app' | 'sql' | 'redis' | 'http' | 'callbacks' | 'render'

export interface Span {
	name:string
	category:SpanCategory
	start:number
	duration:number
	parent:number | null
	sql?:string | null
	cached?:boolean | null
	hit?:boolean | null
	dropped?:number | null
}

export interface DependencyNode {
	id:string
	title:string
	role:string
	status:'good' | 'warn' | 'critical' | 'none'
	statusLabel:string
	metrics:{label:string; value:React.ReactNode}[]
	note?:string
	setup?:{label:string; value:string}[]
	jobs?:{label:string; value:React.ReactNode}[]
}

export type DependencyView = 'live' | 'scaled'

export type Detail =
	| {kind:'trace'; trace:Trace}
	| {kind:'dependency'; node:DependencyNode}
	| {kind:'job'; name:string; label:string}
	| {kind:DeployStage; deploy:Deploy; context:DeployContext}
	| {kind:'livePrice'; runId:string; result:SyntheticRun['result']; check:LivePriceCheck}
	| IngesterDetail

export type DeployStage = 'scan' | 'test' | 'rollout' | 'canary'

export type DeployStatus = 'checking' | 'held' | 'build_failed' | 'stuck' | 'not_deployed' | 'deployed' | 'deploying' | 'live' | 'verified' | 'broken'

export interface Deploy {
	sha:string
	message:string | null
	committedAt:string | null
	pushedAt:string | null
	runId:string | null
	scanResult:string | null
	testResult:string | null
	deployResult:string | null
	deployStartedAt:string | null
	liveAt:string | null
	bootedAt:string | null
	canaryRunId:string | null
	canaryResult:'pass' | 'fail' | null
	status:DeployStatus
	scanSeconds:number | null
	testSeconds:number | null
	buildSeconds:number | null
	canarySeconds:number | null
	scanFailure:string | null
	testFailure:string | null
	deployFailure:string | null
	canaryFailure:string | null
}

export interface DeployContext {
	shippedWith:Deploy | null
	replaced:Deploy | null
	replacedBy:Deploy | null
}

export interface DeployStep {
	number:number
	name:string
	conclusion:string | null
	seconds:number | null
}

export type DeployJobStatus = 'queued' | 'waiting' | 'in_progress' | 'completed'

export interface DeployJob {
	stage:'scan' | 'test' | 'deploy'
	id:string
	status:DeployJobStatus
	conclusion:string | null
	queuedAt:string | null
	startedAt:string | null
	seconds:number | null
	steps:DeployStep[]
}

export interface DeployDetails {
	sha:string
	scanSummary:string | null
	testSummary:string | null
	jobs:DeployJob[]
}

export interface DeploySummary {
	since:string | null
	pushes:number
	held:number
}

export interface TraceStats {
	p50: number
	p95: number
	p99: number
	totalRequests: number
	errorRate: number
}

export interface OutletContextType {
	detail: Detail | null
	setDetail: React.Dispatch<React.SetStateAction<Detail | null>>
	selectedPush: string | null
	setSelectedPush: (sha: string | null) => void
	range: DatacatRange
	setRange: (range: DatacatRange) => void
	usedRedis: boolean
	usedApi: boolean
	setEndpointStats: (stats: TraceStats | null) => void
}

export interface Column<T> {
	key:string
	label:string
	sortable:boolean
	render: (trace:T) => string | number
}	

export interface TraceSummary {
	route:string
	cleanRoute:string
	p99:number
	totalRequests:number
	cacheHitRate:number | null
}

export interface SyntheticBucket {
	bucket:string
	bucketEnd:string
	started:number
	completed:number
	failures:number
	expected:number
}

export interface CanarySlo {
	target:number
	good:number
	expected:number
	periodGood:number
	periodExpected:number
	budgetAllowed:number
	budgetUsed:number
}

export interface PolygonCalls {
	calls:number
	failures:number
	lastSuccessAt:string | null
}

export interface ServiceBucket {
	bucket:string
	bucketEnd:string
	partial?:boolean
	requests:number
	errors:number
	p50:number | null
	p95:number | null
	p99:number | null
}

export interface JobBucket {
	name:string
	bucket:string
	bucketEnd:string
	dueAt:string
	started:number
	completed:number
	failures:number
	expected:number
}

export interface JobRun {
	id:string
	name:string
	startedAt:string
	finishedAt:string | null
	errorClass:string | null
	sentryEventId:string | null
	status:'running' | 'succeeded' | 'failed'
}

export type JobDayState = 'succeeded' | 'failed' | 'missed' | 'running' | 'upcoming' | 'untracked'

export interface JobDay {
	bucket:string
	dueAt:string
	state:JobDayState
	runs:JobRun[]
}

export interface JobSummary {
	name:string
	label:string
	days:JobDay[]
	state:'good' | 'critical'
	note:string
}

export interface SyntheticRun {
  runId: string
  startedAt: string
  requestCount: number
  failures: number
  result: 'pass' | 'fail' | null
}

export interface LivePriceCheck {
  publishedAt: string
  roundTripMs: number | null
}

export type Prices = {[symbol:string]:number}

export type Price = null | string | number
export type Open = null | string
export type Error = null | string

export interface IngesterUptime {
	pct:number
	streamingSeconds:number
	idleSeconds:number
	downSeconds:number
}

export interface IngesterSpan {
	at:string
	bootId:string
	connectionId:string | null
	state:string
	seconds:number
}

export interface IngesterRatePoint {
	at:string
	eventsPerSec:number | null
	framesPerSec:number | null
	meanProcessMs:number | null
	meanIdleMs:number | null
}

export interface IngesterBoot {
	bootId:string
	startedAt:string
	lastSeenAt:string
	durationSeconds:number
	connections:number
	reconnects:number
	exitState:string
}

export interface IngesterConnection {
	connectionId:string
	bootId:string
	spawnedAt:string
	firstMessageAt:string | null
	lastMessageAt:string | null
	lastSeenAt:string
	state:string
	endedAt:string | null
	endedBy:string
	durationSeconds:number | null
	events:string | null
	p99MeanExcessMs:number | null
}

export interface RunMetricPoint {
	at:string
	minimum:number | null
	maximum:number | null
	average:number | null
}

export interface LoadRunSummary {
	runId:string
	route:string
	startedAt:string
	endedAt:string
	samples:number
}

export interface LoadCompareRow {
	bucket:string
	rps:number
	sent:number
	traced:number
	gap:number
	errors:number
	clientP50:number
	clientP99:number
	serverP50:number
	serverP99:number
}

export interface CableRunSummary {
	runId:string
	startedAt:string
	endedAt:string
	samples:number
}

export interface CableCompareRow {
	at:string
	published:number | null
	received:number | null
	clients:number | null
	expected:number | null
	peakClients:number | null
	p50LagMs:number | null
	p99LagMs:number | null
}

export interface AutoscaleRunSummary {
	runId:string
	label:string
	startedAt:string
	endedAt:string
	peak:number | null
	saturatedAt:string | null
	secondsToFirstScaleOut:number | null
	secondsToFullCapacity:number | null
	stepTasks:number[]
	stepGaps:number[]
	secondsBetweenSteps:number | null
	kills:number
	failedRequests:number | null
	droppedRequests:number | null
	servedRequests:number | null
	offeredRequests:number | null
}

export interface AutoscaleMinute {
	at:string
	offered:number | null
	served:number | null
	healthy:number | null
	p50Ms:number | null
	p99Ms:number | null
	elb5xx:number | null
	cpuMax:number | null
}

export interface AutoscaleEvent {
	at:string
	kind:string
	desired:number | null
	policy:string | null
	task:string | null
}

export interface AutoscaleCpuPoint {
	at:string
	max:number | null
}

export interface ConcurrencyOrder {
	position:number
	requestId:string
	traceId:string | null
	status:number
	startedMs:number | null
	lockRequestedMs:number | null
	lockWaitMs:number | null
	lockHoldMs:number | null
	serverMs:number | null
	balanceSeen:string | null
	sharesSeen:number | null
}

export interface ConcurrencyBurst {
	side:'buy' | 'sell'
	sent:number
	filled:number
	rejected:number
	errors:number
	balance:string | null
	sharesAfter:number | null
	sentWithinMs:number | null
	settledMs:number | null
	orders:ConcurrencyOrder[]
}

export interface ConcurrencyRun {
	runId:string
	symbol:string
	shares:number
	price:string
	priceAfter:string
	deposit:string
	startedAt:string
	endedAt:string
	bursts:ConcurrencyBurst[]
}

export interface AutoscaleStep {
	tasks:number
	at:string
	schedulingSeconds:number | null
	startingSeconds:number | null
	completingSeconds:number | null
	waitingSeconds:number | null
}

export interface AutoscaleRunDetail {
	runId:string
	startedAt:string
	endedAt:string
	minutes:AutoscaleMinute[]
	events:AutoscaleEvent[]
	cpuPoints:AutoscaleCpuPoint[]
	steps:AutoscaleStep[]
}

export interface IngesterLagPoint {
	at:string
	meanExcessMs:number | null
	sampledEvents:number | null
	symbols:number | null
}

export interface ResourcePoint {
	at:string
	cpu:number | null
	memory:number | null
}

export interface IngesterTransition {
	id:string
	at:string
	bootId:string
	connectionId:string | null
	state:string
	cause:string | null
	detail:Record<string, unknown> | null
}

export type IngesterDetail =
	| {kind:'boot'; boot:IngesterBoot; transitions:IngesterTransition[]; connections:IngesterConnection[]}
	| {kind:'connection'; connection:IngesterConnection; transitions:IngesterTransition[]}

export interface ScatterPoint {
	id:string
	at:string
	status:number | null
	duration:number
	count:number
}
