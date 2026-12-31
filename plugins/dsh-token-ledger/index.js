/**
 * Host half of the "Token 与使用时长" sidebar plugin.
 *
 * Registers one small, client-visible session projection that accumulates how
 * long the session has spent inside turns (`turn/start` → `turn/end`, including
 * an open turn). Everything else the panel shows already travels through the
 * harness' own projections: `tokenUsage`, `contextPressure` and `sessionStats`.
 *
 * The projection is registered on this plugin's fiber, so unloading or removing
 * the plugin releases it together with the sidebar entry.
 *
 * Pricing lives in `usage-ledger.js`: it decodes only newly appended Zstandard
 * frames, keeps per-session/per-turn/per-day buckets, and persists a stat-keyed
 * cache so refreshes no longer re-read whole session logs on every token tick.
 */

import { UsageCostLedger } from './usage-ledger.js'
import { UsageLog, describeLogError } from './usage-log.js'

export { scanZstdFrames, decompressZstdLog, priceSessionLog } from './usage-ledger.js'
export { USAGE_LOG_NAME, UsageLog, redactLogText } from './usage-log.js'

/** Client-visible projection key; package-specific so it cannot collide. */
export const USAGE_SPAN_KEY = 'viewUsage_267890ed_72db_444b_bafb_86dd5a840441'

/** Version of the persisted state shape below. */
const STATE_VERSION = 1

/**
 * @param {unknown} value candidate value
 * @returns {value is number} whether the value is a finite non-negative number
 */
function isNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/**
 * Validate (and normalise) the persisted/wire state. Only `.parse` is used by
 * the projection registry, so this minimal schema object needs nothing else.
 * @param {unknown} value candidate state or wire view
 * @returns {{ activeMs: number, openTurnStart: number | null }} validated value
 */
function parseSpan(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('usage span must be an object')
  }
  const { activeMs, openTurnStart } = value
  if (!isNonNegativeNumber(activeMs)) {
    throw new TypeError('usage span activeMs must be a finite non-negative number')
  }
  if (openTurnStart !== null && !isNonNegativeNumber(openTurnStart)) {
    throw new TypeError('usage span openTurnStart must be null or a finite non-negative number')
  }
  return { activeMs, openTurnStart }
}

const spanSchema = { parse: parseSpan }

/**
 * Pure fold over the durable session log.
 *
 * A turn contributes the wall time from its `turn/start` to its `turn/end`
 * (clamped at zero for a backwards clock). A still-open turn contributes live
 * time in the client until its `turn/end` arrives. Unrelated events return the
 * same state reference so the projection change feed stays quiet.
 *
 * @param {{ activeMs: number, openTurnStart: number | null }} state
 * @param {{ type: string, time: number }} event
 * @returns {{ activeMs: number, openTurnStart: number | null }}
 */
export function applyUsageSpanEvent(state, event) {
  if (event.type === 'turn/start') {
    if (!isNonNegativeNumber(event.time)) return state
    // A turn without a recorded end (for example after a crash) contributes no
    // closed interval; a new start simply opens a fresh one. This avoids
    // counting the potentially long gap as usage time.
    return { activeMs: state.activeMs, openTurnStart: event.time }
  }
  if (event.type === 'turn/end') {
    if (state.openTurnStart === null || !isNonNegativeNumber(event.time)) return state
    return {
      activeMs: state.activeMs + Math.max(0, event.time - state.openTurnStart),
      openTurnStart: null,
    }
  }
  return state
}

/** Projection definition registered on the Host. */
export const usageSpanProjection = {
  key: USAGE_SPAN_KEY,
  stateVersion: STATE_VERSION,
  stateSchema: spanSchema,
  init: () => ({ activeMs: 0, openTurnStart: null }),
  apply: applyUsageSpanEvent,
  wire: {
    viewSchema: spanSchema,
    view: state => ({ activeMs: state.activeMs, openTurnStart: state.openTurnStart }),
    // The summary-only list rows do not need this value; retained sessions
    // still receive it in their full follow baseline.
    summary: false,
  },
}

/** Cordis waits for the projection registry before activating this plugin. */
export const inject = ['sessionProjections']

/** Owner-only RPC: replay recorded assistant messages at their own timestamp. */
export const COST_CHANNEL = '/dsh-usage-cost-267890ed'
export const PLUGIN_VERSION = '1.3.4'

/**
 * Register the usage-span projection for the lifetime of this plugin fiber.
 * @param {import('@deepseek-ai/cordis').Context} ctx Host context.
 * @returns {Promise<void>} resolves once the projection is registered.
 */
export async function apply(ctx) {
  await ctx.sessionProjections.register(usageSpanProjection)

  // Host-side exact history pricing with an incremental, persisted ledger.
  // All ledger work is serialized so concurrent RPCs (global summary and
  // per-turn badge) can never decode the same appended frames twice.
  const log = new UsageLog()
  const ledger = new UsageCostLedger({ log })
  log.info('plugin.started', { version: PLUGIN_VERSION, node: process.versions.node })
  let stopRpcRetry = false
  let rpcRetryTimer = null
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      stopRpcRetry = true
      if (rpcRetryTimer !== null) clearTimeout(rpcRetryTimer)
      rpcRetryTimer = null
      Promise.resolve().then(async () => {
        await ledger.dispose()
        log.info('plugin.stopped')
        await log.flush()
      }).catch(() => {})
    }, 'view-267890ed: usage-cost-ledger')
  }
  let tail = Promise.resolve()
  function serialized(task) {
    const run = tail.then(task, task)
    tail = run.catch(() => {})
    return run
  }

  // Stale-while-revalidate warmer: never make the panel wait for a large
  // overnight history catch-up. At most four sessions are decoded per turn,
  // with a short yield between batches so the Host event loop stays responsive.
  let warmQueue = []
  let warmBusy = false
  let warmTimer = null
  function pumpWarmQueue() {
    warmTimer = null
    if (warmBusy) return
    const batch = warmQueue.splice(0, 4)
    if (batch.length === 0) return
    warmBusy = true
    serialized(() => ledger.compute(batch)).catch((error) => {
      log.warn('ledger.warm_batch_failed', describeLogError(error))
    }).finally(() => {
      warmBusy = false
      if (warmQueue.length > 0 && warmTimer === null) warmTimer = setTimeout(pumpWarmQueue, 120)
      if (typeof warmTimer?.unref === 'function') warmTimer.unref()
    })
  }
  function scheduleWarmRefresh(requested) {
    if (warmBusy || warmQueue.length > 0) return
    warmQueue = requested.slice()
    if (warmQueue.length > 0 && warmTimer === null) {
      warmTimer = setTimeout(pumpWarmQueue, 180)
      if (typeof warmTimer?.unref === 'function') warmTimer.unref()
      log.info('ledger.warm_scheduled', { sessions: warmQueue.length, batchSize: 4, yieldMs: 120 })
    }
  }

  ctx.inject(['connection'], (scope) => {
    let attempts = 0
    const retryRegistration = () => {
      if (stopRpcRetry || attempts >= 40) {
        if (!stopRpcRetry) log.error('rpc.registration_stopped', { channel: COST_CHANNEL, attempts })
        return
      }
      attempts += 1
      const rpc = scope.connection?.rpc
      if (rpc === undefined || rpc === null || typeof rpc.handle !== 'function') {
        if (attempts === 1 || attempts % 10 === 0) log.warn('rpc.waiting_for_service', { attempt: attempts })
        rpcRetryTimer = setTimeout(retryRegistration, Math.min(2000, 250 * attempts))
        if (typeof rpcRetryTimer?.unref === 'function') rpcRetryTimer.unref()
        return
      }
      try {
        log.info('rpc.registering', { channel: COST_CHANNEL, attempt: attempts })
        rpc.handle(COST_CHANNEL, async (endpoint, payload, signal, peer) => {
      if (typeof peer !== 'object' || peer === null || typeof peer.principal !== 'object'
        || peer.principal === null || peer.principal.kind !== 'owner') {
        return { ok: false, error: { code: 'forbidden', message: 'Only the local owner can read the cost ledger.' } }
      }
      if (endpoint === 'logs') {
        const limit = Number(payload?.limit)
        return { ok: true, value: { entries: await log.snapshot(limit), maxBytes: 512 * 1024 } }
      }
      if (endpoint === 'clientEvent') {
        const level = ['info', 'warn', 'error'].includes(payload?.level) ? payload.level : 'info'
        const event = typeof payload?.event === 'string' && payload.event.length <= 64 ? payload.event : 'client.unknown'
        log.write(level, event, payload?.fields)
        return { ok: true, value: { recorded: true } }
      }
      if (endpoint === 'turnCosts') {
        const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
        const tokens = Number(payload?.tokens)
        if (sessionId === '' || !Number.isFinite(tokens) || tokens < 0) {
          log.warn('rpc.invalid_request', { endpoint: 'turnCosts', reason: 'session_or_tokens' })
          return { ok: false, error: { code: 'invalid_request', message: 'A session id and token total are required.' } }
        }
        let priced
        try {
          priced = await serialized(() => ledger.compute([{ id: sessionId, tokens }]))
        } catch (error) {
          log.error('rpc.failed', { endpoint: 'turnCosts', ...describeLogError(error) })
          return { ok: false, error: { code: 'internal', message: 'Could not price this turn.' } }
        }
        const entry = priced.sessions[sessionId]
        return {
          ok: true,
          value: {
            at: priced.at,
            sessionId,
            cost: entry === undefined ? null : entry.cost,
            todayCost: entry === undefined ? null : entry.todayCost,
            turns: entry === undefined ? {} : entry.turns,
          },
        }
      }
      if (endpoint !== 'costs') {
        log.warn('rpc.unknown_endpoint', { endpoint: String(endpoint).slice(0, 48) })
        return { ok: false, error: { code: 'unknown_method', message: 'Unknown operation.' } }
      }
      const requested = payload !== null && typeof payload === 'object' && Array.isArray(payload.sessions)
        ? payload.sessions.slice(0, 2000) : []
      const rpcStartedAt = Date.now()
      let full
      try {
        full = await serialized(() => ledger.compute(requested, Date.now(), { preferCache: true }))
      } catch (error) {
        log.error('rpc.failed', { endpoint: 'costs', ...describeLogError(error) })
        return { ok: false, error: { code: 'internal', message: 'Could not price the usage ledger.' } }
      }
      const rpcMs = Date.now() - rpcStartedAt
      if (rpcMs >= 250) log.info('rpc.slow', { endpoint: 'costs', requested: requested.length, durationMs: rpcMs })
      if (full.stale > 0) scheduleWarmRefresh(requested)
      const sessions = {}
      for (const [id, value] of Object.entries(full.sessions)) {
        const { turns: _turnCosts, ...summary } = value
        sessions[id] = summary
      }
      return { ok: true, value: { at: full.at, sessions, total: full.total } }
        })
        log.info('rpc.registered', { channel: COST_CHANNEL, attempt: attempts })
      } catch (error) {
        log.warn('rpc.register_failed', { attempt: attempts, ...describeLogError(error) })
        rpcRetryTimer = setTimeout(retryRegistration, Math.min(2000, 250 * attempts))
        if (typeof rpcRetryTimer?.unref === 'function') rpcRetryTimer.unref()
      }
    }
    retryRegistration()
  })
}
