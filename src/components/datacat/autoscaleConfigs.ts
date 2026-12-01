// what each autoscale run was configured with, from main.tf at the time, oldest run first.
// a setting worded the same as the run before counts as unchanged
export interface AutoscaleSetting {
  name: string
  value: string
}

export interface AutoscaleConfig {
  runId: string
  settings: AutoscaleSetting[]
}

const TARGET_STEP = 'AWS adds as many tasks as it estimates will bring the reading back to the target.'
const DOUBLE_STEP = 'Double the tasks up to the cap: 1 → 2 → 4 → 8 → 12.'

const MINUTE_COOLDOWN = '60 s after each scale-out before the next.'

const PUMA_CHECKS = (failures: string) =>
  `A new task gets traffic after 3 passing checks, 30 s apart. Checks hit the app on port 3000, so they wait behind requests queued in Puma. ${failures} in a row kill the task and replace it.`
const LISTENER_CHECKS = (interval: string) =>
  `A new task gets traffic after 2 passing checks, ${interval} apart. Checks go to their own listener on port 3001, answered by its own thread, so a task under full load still answers in milliseconds instead of waiting behind Puma's queue and getting killed. A task only gets killed after 60 s with no request finishing.`

const ROUND_ROBIN = 'Round robin: every task gets an equal share of requests, however busy it is.'
const LEAST_BUSY = 'Least busy: each request goes to the task with the fewest in flight, so a slower task gets less work.'

const DEFAULT_DRAIN = 'A task being removed gets 300 s, the default, to finish its requests.'
const SHORT_DRAIN = 'A task being removed gets 30 s to finish its requests.'

const SMALL_CAP = '1 to 6 tasks of 0.25 vCPU.'
const CAP = '1 to 12 tasks of 0.25 vCPU.'

function settings(trigger: string, step: string, cooldown: string, healthChecks: string, routing: string, drain: string, capacity: string): AutoscaleSetting[] {
  return [
    { name: 'Scaling trigger', value: trigger },
    { name: 'Step', value: step },
    { name: 'Cooldown', value: cooldown },
    { name: 'Health checks', value: healthChecks },
    { name: 'Routing', value: routing },
    { name: 'Drain', value: drain },
    { name: 'Capacity', value: capacity },
  ]
}

export const AUTOSCALE_CONFIGS: AutoscaleConfig[] = [
  {
    runId: 'de2459bc-34c4-45e3-aa0d-6d896965e2e2',
    settings: settings(
      'Requests per task, counted by the load balancer each minute. Three one-minute readings averaging over 200 requests/s per task invoke scaling.',
      TARGET_STEP,
      MINUTE_COOLDOWN,
      PUMA_CHECKS('5 failed checks, 2.5 minutes,'),
      ROUND_ROBIN,
      DEFAULT_DRAIN,
      SMALL_CAP,
    ),
  },
  {
    runId: 'bada044c-4392-4eed-9144-a2718d39c527',
    settings: settings(
      'Average CPU across tasks, from ECS each minute. Three one-minute readings over 50% invoke scaling.',
      TARGET_STEP,
      MINUTE_COOLDOWN,
      PUMA_CHECKS('5 failed checks, 2.5 minutes,'),
      ROUND_ROBIN,
      DEFAULT_DRAIN,
      CAP,
    ),
  },
  {
    runId: 'ddff6bdd-5d63-467d-8876-694971eaaaac',
    settings: settings(
      "The busiest task's CPU, from ECS each minute. Three one-minute readings over 50% invoke scaling.",
      TARGET_STEP,
      MINUTE_COOLDOWN,
      PUMA_CHECKS('10 failed checks, 5 minutes,'),
      ROUND_ROBIN,
      SHORT_DRAIN,
      CAP,
    ),
  },
  {
    runId: 'd6a1a205-315c-4fdf-ae15-d3fe7dae25e5',
    settings: settings(
      "The busiest task's CPU, from ECS each minute. One reading over 90% invokes scaling. Run 3's three-reading trigger stays as a backstop and handles scale-in.",
      DOUBLE_STEP,
      MINUTE_COOLDOWN,
      PUMA_CHECKS('10 failed checks, 5 minutes,'),
      LEAST_BUSY,
      SHORT_DRAIN,
      CAP,
    ),
  },
  {
    runId: '43a5d426-a9f5-4c28-a2d7-ce62082cfa11',
    settings: settings(
      "The busiest task's CPU, reported every 10s by each task after boot. Two readings in a row over 90% invoke scaling.",
      DOUBLE_STEP,
      '30 s after each scale-out before the next.',
      LISTENER_CHECKS('10 s'),
      LEAST_BUSY,
      SHORT_DRAIN,
      CAP,
    ),
  },
  {
    runId: '98c5f928-16ae-4bfc-82cb-0f5612dfe5c8',
    settings: settings(
      "The busiest task's CPU, reported every 10s by each task after boot. One reading over 60% invokes scaling.",
      DOUBLE_STEP,
      'None. The next step can start as soon as AWS finishes the last one.',
      LISTENER_CHECKS('5 s'),
      LEAST_BUSY,
      SHORT_DRAIN,
      CAP,
    ),
  },
]
