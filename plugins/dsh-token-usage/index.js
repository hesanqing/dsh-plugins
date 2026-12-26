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
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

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

/** DeepSeek official CNY prices per 1M tokens (checked 2026-12-22). */
const PRICES = {
  flash: {
    peak: { hit: 0.04, miss: 2, output: 8 },
    offPeak: { hit: 0.02, miss: 1, output: 4 },
  },
  pro: {
    peak: { hit: 0.30, miss: 9, output: 27 },
    offPeak: { hit: 0.15, miss: 4.5, output: 13.5 },
  },
}

/** Beijing-time weekday peak: 09:00-12:00 and 14:00-18:00. */
function isPeakTime(ms) {
  const d = new Date(ms + 8 * 3600 * 1000)
  const day = d.getUTCDay()
  const hour = d.getUTCHours()
  return day >= 1 && day <= 5 && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18))
}

/** Price one session's raw JSONL text using every assistant message's model and time. */
export function priceSessionLog(content, now = Date.now()) {
  let cost = 0
  let tokens = 0
  let calls = 0
  let todayCost = 0
  let todayTokens = 0
  let todayCalls = 0
  const hours = Array.from({ length: 24 }, () => 0)
  const turnBuckets = new Map()
  const shifted = new Date(now + 8 * 3600 * 1000)
  const dayStart = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 8 * 3600 * 1000
  const dayEnd = dayStart + 24 * 3600 * 1000
  for (const line of String(content).split('\n')) {
    if (line === '') continue
    let event
    try { event = JSON.parse(line) } catch { continue }
    if (event === null || typeof event !== 'object' || event.type !== 'assistant/message') continue
    const usage = event.data?.usage
    if (usage === undefined || usage === null) continue
    const input = Number(usage.inputTokens) || 0
    const cacheRead = Number(usage.cacheReadTokens) || 0
    const cacheWrite = Number(usage.cacheWriteTokens) || 0
    const output = Number(usage.outputTokens) || 0
    if (input + cacheRead + cacheWrite + output <= 0) continue
    const model = String(event.data.message?.source?.model ?? '').toLowerCase()
    const prices = model.includes('pro') ? PRICES.pro : PRICES.flash
    const unit = Number.isFinite(event.time) && isPeakTime(event.time) ? prices.peak : prices.offPeak
    const messageCost = (input * unit.miss + cacheRead * unit.hit + cacheWrite * unit.miss + output * unit.output) / 1_000_000
    const messageTokens = input + cacheRead + cacheWrite + output
    cost += messageCost
    tokens += messageTokens
    calls += 1
    const turn = event.data?.turn
    if (Number.isSafeInteger(turn) && turn >= 0) {
      const bucket = turnBuckets.get(turn) ?? { cost: 0, tokens: 0, calls: 0 }
      bucket.cost += messageCost
      bucket.tokens += messageTokens
      bucket.calls += 1
      turnBuckets.set(turn, bucket)
    }
    if (event.time >= dayStart && event.time < dayEnd) {
      todayCost += messageCost
      todayTokens += messageTokens
      todayCalls += 1
      const hour = new Date(event.time + 8 * 3600 * 1000).getUTCHours()
      hours[hour] += messageCost
    }
  }
  const turns = {}
  for (const [turn, bucket] of turnBuckets) {
    turns[String(turn)] = {
      cost: Math.round(bucket.cost * 1_000_000) / 1_000_000,
      tokens: bucket.tokens,
      calls: bucket.calls,
    }
  }
  return {
    cost: Math.round(cost * 1_000_000) / 1_000_000,
    tokens,
    calls,
    todayCost: Math.round(todayCost * 1_000_000) / 1_000_000,
    todayTokens,
    todayCalls,
    hours: hours.map(value => Math.round(value * 1_000_000) / 1_000_000),
    turns,
  }
}

/**
 * Register the usage-span projection for the lifetime of this plugin fiber.
 * @param {import('@deepseek-ai/cordis').Context} ctx Host context.
 * @returns {Promise<void>} resolves once the projection is registered.
 */
export async function apply(ctx) {
  await ctx.sessionProjections.register(usageSpanProjection)

  // Host-side exact history pricing: read the already-decoded JSONL text via
  // the session files (zstd JSONL), cache by the client-supplied token total,
  // and never make a model call here.
  const ledger = new Map()
  let inFlight = null
  let pending = null
  const sessionsRoot = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')
  let sessionFiles = null
  function findSessionFile(id) {
    if (sessionFiles === null) {
      sessionFiles = new Map()
      try {
        for (const workspace of readdirSync(sessionsRoot, { withFileTypes: true })) {
          if (!workspace.isDirectory()) continue
          const folder = join(sessionsRoot, workspace.name)
          for (const session of readdirSync(folder, { withFileTypes: true })) {
            if (!session.isDirectory()) continue
            const file = join(folder, session.name, 'session.v4.jsonl.zstd')
            if (existsSync(file)) sessionFiles.set(session.name, file)
          }
        }
      } catch { /* leave the map empty; the caller reports no priced sessions */ }
    }
    return sessionFiles.get(id)
  }

  ctx.inject(['connection'], (scope) => {
    async function compute(requested) {
      const sessions = {}
      let totalCost = 0
      let totalTokens = 0
      let totalCalls = 0
      let todayCost = 0
      let todayTokens = 0
      let todayCalls = 0
      const hours = Array.from({ length: 24 }, () => 0)
      const now = Date.now()
      const todayKey = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10)
      for (const item of requested) {
        if (item === null || typeof item !== 'object' || typeof item.id !== 'string') continue
        const signature = (Number(item.tokens) || 0) + ':' + todayKey
        let cached = ledger.get(item.id)
        if (cached === undefined || cached.signature !== signature) {
          try {
            const file = findSessionFile(item.id)
            if (file === undefined) continue
            const buffer = await readFile(file)
            const content = zstdDecompressSync(buffer).toString('utf8')
            cached = { signature, value: priceSessionLog(content, now) }
            ledger.set(item.id, cached)
          } catch {
            continue
          }
        }
        sessions[item.id] = cached.value
        totalCost += cached.value.cost
        totalTokens += cached.value.tokens
        totalCalls += cached.value.calls
        todayCost += cached.value.todayCost
        todayTokens += cached.value.todayTokens
        todayCalls += cached.value.todayCalls
        for (let hour = 0; hour < 24; hour += 1) hours[hour] += cached.value.hours[hour]
      }
      return {
        at: now, sessions,
        total: {
          cost: Math.round(totalCost * 1_000_000) / 1_000_000,
          tokens: totalTokens,
          calls: totalCalls,
          todayCost: Math.round(todayCost * 1_000_000) / 1_000_000,
          todayTokens,
          todayCalls,
          hours: hours.map(value => Math.round(value * 1_000_000) / 1_000_000),
        },
      }
    }

    async function queued(requested) {
      pending = requested
      if (inFlight === null) {
        inFlight = (async () => {
          let result = null
          while (pending !== null) {
            const batch = pending
            pending = null
            result = await compute(batch)
          }
          return result
        })().finally(() => { inFlight = null })
      }
      return await inFlight
    }

    scope.connection.rpc.handle(COST_CHANNEL, async (endpoint, payload, signal, peer) => {
      if (typeof peer !== 'object' || peer === null || typeof peer.principal !== 'object'
        || peer.principal === null || peer.principal.kind !== 'owner') {
        return { ok: false, error: { code: 'forbidden', message: 'Only the local owner can read the cost ledger.' } }
      }
      if (endpoint === 'turnCosts') {
        const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
        const tokens = Number(payload?.tokens)
        if (sessionId === '' || !Number.isFinite(tokens) || tokens < 0) {
          return { ok: false, error: { code: 'invalid_request', message: 'A session id and token total are required.' } }
        }
        const priced = await compute([{ id: sessionId, tokens }])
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
      if (endpoint !== 'costs') return { ok: false, error: { code: 'unknown_method', message: 'Unknown operation.' } }
      const requested = payload !== null && typeof payload === 'object' && Array.isArray(payload.sessions)
        ? payload.sessions.slice(0, 2000) : []
      const full = await queued(requested)
      const sessions = {}
      for (const [id, value] of Object.entries(full.sessions)) {
        const { turns: _turnCosts, ...summary } = value
        sessions[id] = summary
      }
      return { ok: true, value: { at: full.at, sessions, total: full.total } }
    })
  })
}
