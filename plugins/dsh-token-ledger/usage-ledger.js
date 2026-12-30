/**
 * Incremental pricing ledger for the local "Token 与使用时长" sidebar plugin.
 *
 * The original implementation re-read, re-decompressed and re-parsed the whole
 * session log whenever the visible token total moved. The largest logs are tens
 * of megabytes of Zstandard frames, so every refresh blocked the Host event
 * loop for a noticeable time.
 *
 * This module keeps one accumulated state per session:
 *   - only newly appended, complete Zstandard frames are decoded and parsed;
 *   - per-turn and per-day (Beijing time) buckets are maintained incrementally;
 *   - states are persisted so an app restart only validates file stats instead
 *     of rebuilding every ledger from scratch;
 *   - a session whose token total matches the client's projection and whose
 *     persisted state has been validated is not even re-stat'ed.
 */

import { existsSync, statSync } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { describeLogError } from './usage-log.js'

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

export function beijingDayKey(ms) {
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function hourOf(ms) {
  return new Date(ms + 8 * 3600 * 1000).getUTCHours()
}

function round6(value) {
  return Math.round(value * 1_000_000) / 1_000_000
}

/**
 * DSH session logs are a concatenation of independently compressed, checksummed
 * Zstandard frames (one or more frames per append batch). Node's
 * `zstdDecompressSync` decodes only the first frame, so calling it on the whole
 * file returned just the `session` header and priced every message as zero.
 *
 * Mirror the structural frame scanner used by
 * `@deepseek-ai/dsh-session-persistence-jsonl` (lib/types/zstd.js): find the
 * complete frame boundaries from the Zstandard header/block headers, then
 * decode each frame separately. An incomplete final frame (a write in progress)
 * is ignored; the next update will include it once complete.
 */
const ZSTD_MAGIC = 0xFD2FB528

/**
 * Locate complete Zstandard frames without decompressing their blocks.
 * @param {Buffer} buffer raw bytes of the session log (or an appended tail)
 * @returns {{ frames: { start: number, end: number }[], tornStart?: number }}
 */
export function scanZstdFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) return { frames, tornStart: start }
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) {
      throw new Error(`invalid Zstandard frame magic at byte ${offset}`)
    }
    offset += 4
    if (offset === buffer.length) return { frames, tornStart: start }
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    if ((descriptor & 24) !== 0) {
      throw new Error(`reserved Zstandard frame-header bit at byte ${offset - 1}`)
    }
    const contentSizeFlag = descriptor >>> 6
    const singleSegment = (descriptor & 32) !== 0
    const checksum = (descriptor & 4) !== 0
    const dictionaryFlag = descriptor & 3
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
    if (buffer.length - offset < remainingHeaderBytes) return { frames, tornStart: start }
    offset += remainingHeaderBytes
    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start }
      const blockHeader = buffer.readUIntLE(offset, 3)
      offset += 3
      const lastBlock = (blockHeader & 1) !== 0
      const blockType = (blockHeader >>> 1) & 3
      const blockSize = blockHeader >>> 3
      if (blockType === 3) throw new Error(`reserved Zstandard block type at byte ${offset - 3}`)
      const payloadBytes = blockType === 1 ? 1 : blockSize
      if (buffer.length - offset < payloadBytes) return { frames, tornStart: start }
      offset += payloadBytes
      if (lastBlock) break
    }
    if (checksum) {
      if (buffer.length - offset < 4) return { frames, tornStart: start }
      offset += 4
    }
    frames.push({ start, end: offset })
  }
  return { frames }
}

/**
 * Decode every complete frame in a DSH session log and return the full
 * decompressed bytes. A torn final frame is ignored rather than failing the
 * whole ledger; a corrupt complete frame rejects so the caller can skip it.
 * @param {Buffer} buffer raw bytes of the session log
 * @returns {Buffer} concatenated plaintext of all complete frames
 */
export function decompressZstdLog(buffer) {
  const { frames } = scanZstdFrames(buffer)
  const chunks = []
  for (const { start, end } of frames) {
    try {
      chunks.push(zstdDecompressSync(buffer.subarray(start, end)))
    } catch (error) {
      throw new Error(`corrupt Zstandard session log frame at byte ${start}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return Buffer.concat(chunks)
}

/** Decode complete frames from a buffer; returns plaintext and consumed bytes. */
function decodeCompleteFrames(buffer) {
  const { frames, tornStart } = scanZstdFrames(buffer)
  const chunks = []
  for (const { start, end } of frames) {
    chunks.push(zstdDecompressSync(buffer.subarray(start, end)))
  }
  return {
    text: chunks.length === 0 ? '' : Buffer.concat(chunks).toString('utf8'),
    consumed: tornStart === undefined ? buffer.length : tornStart,
  }
}

function createState() {
  return {
    path: undefined,
    rawOffset: 0,
    mtimeMs: 0,
    size: 0,
    carry: '',
    cost: 0,
    tokens: 0,
    calls: 0,
    days: new Map(),
    turns: new Map(),
    validated: false,
  }
}

function bucketFor(map, key, make) {
  let bucket = map.get(key)
  if (bucket === undefined) {
    bucket = make()
    map.set(key, bucket)
  }
  return bucket
}

/** Fold one parsed session event into the accumulated state. */
function applyEvent(state, event) {
  if (event === null || typeof event !== 'object' || event.type !== 'assistant/message') return
  const usage = event.data?.usage
  if (usage === undefined || usage === null) return
  const input = Number(usage.inputTokens) || 0
  const cacheRead = Number(usage.cacheReadTokens) || 0
  const cacheWrite = Number(usage.cacheWriteTokens) || 0
  const output = Number(usage.outputTokens) || 0
  if (input + cacheRead + cacheWrite + output <= 0) return
  const model = String(event.data.message?.source?.model ?? '').toLowerCase()
  const prices = model.includes('pro') ? PRICES.pro : PRICES.flash
  const unit = Number.isFinite(event.time) && isPeakTime(event.time) ? prices.peak : prices.offPeak
  const messageCost = (input * unit.miss + cacheRead * unit.hit + cacheWrite * unit.miss + output * unit.output) / 1_000_000
  const messageTokens = input + cacheRead + cacheWrite + output
  state.cost += messageCost
  state.tokens += messageTokens
  state.calls += 1
  const turn = event.data?.turn
  if (Number.isSafeInteger(turn) && turn >= 0) {
    const bucket = bucketFor(state.turns, String(turn), () => ({ cost: 0, tokens: 0, calls: 0 }))
    bucket.cost += messageCost
    bucket.tokens += messageTokens
    bucket.calls += 1
  }
  if (Number.isFinite(event.time)) {
    const bucket = bucketFor(state.days, beijingDayKey(event.time), () => ({
      cost: 0, tokens: 0, calls: 0, hours: Array.from({ length: 24 }, () => 0),
    }))
    bucket.cost += messageCost
    bucket.tokens += messageTokens
    bucket.calls += 1
    bucket.hours[hourOf(event.time)] += messageCost
  }
}

/**
 * Fold newly decoded plaintext into the state, keeping an unfinished final
 * line in `carry` until its newline arrives. A trailing line that already is
 * complete JSON is folded immediately (JSONL writers do not always emit the
 * final newline), and the following newline simply yields an empty line.
 */
function consumePlaintext(state, text) {
  if (text === '') return
  const full = state.carry + text
  const lines = full.split('\n')
  state.carry = lines.pop() ?? ''
  for (const line of lines) {
    if (line === '') continue
    let event
    try { event = JSON.parse(line) } catch { continue }
    applyEvent(state, event)
  }
  if (state.carry !== '') {
    try {
      const event = JSON.parse(state.carry)
      state.carry = ''
      applyEvent(state, event)
    } catch { /* wait for the rest of the line */ }
  }
}

/** Price one session's raw JSONL text using every assistant message's model and time. */
export function priceSessionLog(content, now = Date.now()) {
  const state = createState()
  consumePlaintext(state, String(content))
  return summarizeState(state, now)
}

/** Derive the wire result for a given "today" from an accumulated state. */
function summarizeState(state, now) {
  const day = state.days.get(beijingDayKey(now))
  const hours = day === undefined ? Array.from({ length: 24 }, () => 0) : day.hours.map(round6)
  const turns = {}
  for (const [turn, bucket] of state.turns) {
    turns[turn] = {
      cost: round6(bucket.cost),
      tokens: bucket.tokens,
      calls: bucket.calls,
    }
  }
  return {
    cost: round6(state.cost),
    tokens: state.tokens,
    calls: state.calls,
    todayCost: round6(day === undefined ? 0 : day.cost),
    todayTokens: day === undefined ? 0 : day.tokens,
    todayCalls: day === undefined ? 0 : day.calls,
    hours,
    turns,
  }
}

function serializeState(state) {
  return {
    rawOffset: state.rawOffset,
    mtimeMs: state.mtimeMs,
    size: state.size,
    carry: state.carry,
    cost: state.cost,
    tokens: state.tokens,
    calls: state.calls,
    days: Object.fromEntries(state.days),
    turns: Object.fromEntries(state.turns),
  }
}

function deserializeState(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const { rawOffset, mtimeMs, size, carry, cost, tokens, calls, days, turns } = raw
  if (!Number.isSafeInteger(rawOffset) || rawOffset < 0) return null
  if (typeof cost !== 'number' || !Number.isFinite(cost)) return null
  if (!Number.isSafeInteger(tokens) || tokens < 0) return null
  if (!Number.isSafeInteger(calls) || calls < 0) return null
  const state = createState()
  state.rawOffset = rawOffset
  state.mtimeMs = typeof mtimeMs === 'number' ? mtimeMs : 0
  state.size = typeof size === 'number' ? size : rawOffset
  state.carry = typeof carry === 'string' ? carry : ''
  state.cost = cost
  state.tokens = tokens
  state.calls = calls
  if (days !== null && typeof days === 'object') {
    for (const [key, bucket] of Object.entries(days)) {
      if (bucket === null || typeof bucket !== 'object') continue
      const hours = Array.isArray(bucket.hours) && bucket.hours.length === 24
        ? bucket.hours.map(value => Number.isFinite(value) ? value : 0)
        : Array.from({ length: 24 }, () => 0)
      state.days.set(key, {
        cost: Number(bucket.cost) || 0,
        tokens: Number(bucket.tokens) || 0,
        calls: Number(bucket.calls) || 0,
        hours,
      })
    }
  }
  if (turns !== null && typeof turns === 'object') {
    for (const [key, bucket] of Object.entries(turns)) {
      if (bucket === null || typeof bucket !== 'object') continue
      state.turns.set(key, {
        cost: Number(bucket.cost) || 0,
        tokens: Number(bucket.tokens) || 0,
        calls: Number(bucket.calls) || 0,
      })
    }
  }
  return state
}

export const USAGE_COST_CACHE_VERSION = 1
export const USAGE_COST_CACHE_NAME = 'usage-cost-267890ed.cache.json'

/** Read exactly `length` bytes at `position` without loading the whole file. */
async function readRange(file, position, length) {
  if (length <= 0) return Buffer.alloc(0)
  let handle
  try {
    handle = await open(file, 'r')
    const buffer = Buffer.allocUnsafe(length)
    let filled = 0
    while (filled < length) {
      const { bytesRead } = await handle.read(buffer, filled, length - filled, position + filled)
      if (bytesRead === 0) break
      filled += bytesRead
    }
    return filled === length ? buffer : buffer.subarray(0, filled)
  } finally {
    if (handle !== undefined) await handle.close().catch(() => {})
  }
}

/**
 * Per-session incremental ledger with a persistent on-disk cache.
 * All public methods that touch state are meant to be serialized by the caller.
 */
export class UsageCostLedger {
  constructor(options = {}) {
    const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
    this.sessionsRoot = options.sessionsRoot || join(dshHome, 'sessions')
    this.cacheFile = options.cacheFile || join(dshHome, 'storages', USAGE_COST_CACHE_NAME)
    this.saveDelayMs = options.saveDelayMs ?? 1500
    this.log = options.log || null
    this.states = new Map()
    this.sessionFiles = null
    this.sessionFilesScannedAt = 0
    this.scanPromise = null
    this.loadPromise = null
    this.saveTimer = null
    this.dirty = false
  }

  /** Session ids are never written to diagnostics; this short key is only for correlating lines. */
  sessionKey(id) {
    return createHash('sha256').update(String(id)).digest('hex').slice(0, 8)
  }

  info(event, fields) { this.log?.info?.(event, fields) }
  warn(event, fields) { this.log?.warn?.(event, fields) }

  ensureLoaded() {
    if (this.loadPromise === null) this.loadPromise = this.load()
    return this.loadPromise
  }

  async load() {
    const startedAt = Date.now()
    let cacheStatus = 'miss'
    let cachedSessions = 0
    try {
      const text = await readFile(this.cacheFile, 'utf8')
      const parsed = JSON.parse(text)
      if (parsed !== null && typeof parsed === 'object'
        && parsed.version === USAGE_COST_CACHE_VERSION
        && parsed.sessions !== null && typeof parsed.sessions === 'object') {
        for (const [id, raw] of Object.entries(parsed.sessions)) {
          const state = deserializeState(raw)
          if (state !== null) this.states.set(id, state)
        }
        cacheStatus = this.states.size > 0 ? 'hit' : 'empty'
        cachedSessions = this.states.size
      } else {
        cacheStatus = 'invalid'
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        cacheStatus = 'invalid'
        this.warn('cache.read_failed', describeLogError(error))
      }
      /* missing or corrupt cache: rebuild on demand */
    }
    // Cache values can be served immediately; scanning 1,400+ session folders
    // only attaches filesystem paths for later warm refreshes, so never make
    // the first paint wait for it.
    this.info('ledger.loaded', {
      cache: cacheStatus, cachedSessions, durationMs: Date.now() - startedAt, scan: this.sessionFiles === null ? 'background' : 'ready',
    })
    if (this.sessionFiles === null) {
      this.scanPromise = this.scanSessionFiles().finally(() => { this.scanPromise = null })
      if (typeof this.scanPromise.catch === 'function') this.scanPromise.catch(() => {})
    }
  }

  async scanSessionFiles() {
    const startedAt = Date.now()
    const next = new Map()
    try {
      const workspaces = await readdir(this.sessionsRoot, { withFileTypes: true })
      for (const workspace of workspaces) {
        if (!workspace.isDirectory()) continue
        const folder = join(this.sessionsRoot, workspace.name)
        let sessions
        try { sessions = await readdir(folder, { withFileTypes: true }) } catch { continue }
        for (const session of sessions) {
          if (!session.isDirectory()) continue
          const file = join(folder, session.name, 'session.v4.jsonl.zstd')
          if (existsSync(file)) next.set(session.name, file)
        }
      }
      this.sessionFiles = next
      this.sessionFilesScannedAt = Date.now()
      let attached = 0
      for (const [id, state] of this.states) {
        const file = next.get(id)
        if (file !== undefined) {
          state.path = file
          attached += 1
        }
      }
      this.info('sessions.scanned', { found: next.size, attachedSessions: attached, durationMs: Date.now() - startedAt })
    } catch (error) {
      this.warn('sessions.scan_failed', { ...describeLogError(error), durationMs: Date.now() - startedAt })
      if (this.sessionFiles === null) this.sessionFiles = next
    }
  }

  async findSessionFile(id) {
    if (this.sessionFiles === null) {
      if (this.scanPromise !== null) await this.scanPromise.catch(() => {})
      if (this.sessionFiles === null) await this.scanSessionFiles()
    } else if (!this.sessionFiles.has(id) && Date.now() - this.sessionFilesScannedAt > 2000) {
      // Sessions created after the previous scan were previously never priced
      // ("费用 计算中…" forever). Rescan on a miss, at most once per 2 seconds.
      await this.scanSessionFiles()
    }
    return this.sessionFiles === null ? undefined : this.sessionFiles.get(id)
  }

  freshState(id, file) {
    const state = createState()
    state.path = file
    this.states.set(id, state)
    return state
  }

  scheduleSave() {
    this.dirty = true
    if (this.saveTimer !== null) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.saveNow().catch((error) => { this.warn('cache.save_failed', describeLogError(error)) })
    }, this.saveDelayMs)
    if (typeof this.saveTimer.unref === 'function') this.saveTimer.unref()
  }

  async saveNow() {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    if (!this.dirty) return
    this.dirty = false
    const startedAt = Date.now()
    const sessions = {}
    for (const [id, state] of this.states) {
      if (state.rawOffset > 0 || state.tokens > 0) sessions[id] = serializeState(state)
    }
    const payload = JSON.stringify({
      version: USAGE_COST_CACHE_VERSION,
      savedAt: Date.now(),
      sessionsRoot: this.sessionsRoot,
      sessions,
    })
    await mkdir(dirname(this.cacheFile), { recursive: true })
    const temporary = this.cacheFile + '.' + process.pid + '.tmp'
    await writeFile(temporary, payload, 'utf8')
    await rename(temporary, this.cacheFile)
    this.info('cache.saved', {
      sessions: Object.keys(sessions).length, bytes: Buffer.byteLength(payload, 'utf8'), durationMs: Date.now() - startedAt,
    })
  }

  async dispose() {
    try { await this.saveNow() } catch (error) {
      this.warn('cache.save_failed', describeLogError(error))
      /* best effort */
    }
  }

  /**
   * Bring one session state up to date. A normal refresh reads and decodes only
   * the frames appended since the previous refresh. A torn frame is left for
   * the next refresh; the file is rebuilt from zero only when it shrank or its
   * append region is no longer a valid Zstandard frame boundary.
   */
  async updateSession(id, file, existing) {
    let state = existing
    const key = this.sessionKey(id)
    const created = state === undefined || (state.path !== undefined && state.path !== file)
    let rebuildReason = null
    if (created) {
      state = this.freshState(id, file)
    } else if (state.path === undefined) {
      state.path = file
    }
    // statSync is intentional: a single stat is tens of microseconds, while
    // 1000+ sequential fs.promises.stat round-trips through the threadpool take
    // seconds of wall time during the one-time cache validation pass.
    const info = statSync(file)
    if (state.rawOffset > 0 && info.size === state.rawOffset && info.mtimeMs === state.mtimeMs) {
      state.validated = true
      return state
    }
    if (info.size < state.rawOffset) {
      rebuildReason = 'file_shrank'
      state = this.freshState(id, file)
    }
    const startedAt = Date.now()
    let initialOffset = state.rawOffset
    let initialTokens = state.tokens
    let initialCalls = state.calls
    const readAndConsume = async (fromOffset, length) => {
      const slice = await readRange(file, fromOffset, length)
      if (slice.length === 0) return 0
      const { text, consumed } = decodeCompleteFrames(slice)
      if (text !== '') consumePlaintext(state, text)
      return consumed
    }
    try {
      const consumed = await readAndConsume(state.rawOffset, info.size - state.rawOffset)
      state.rawOffset += consumed
    } catch (error) {
      if (state.rawOffset === 0) throw error
      // The file was rewritten in place (or corrupted): rebuild it once.
      this.warn('session.rebuild', {
        session: key, reason: 'invalid_tail', fromOffset: state.rawOffset, ...describeLogError(error),
      })
      rebuildReason = 'invalid_tail'
      state = this.freshState(id, file)
      initialOffset = 0
      initialTokens = 0
      initialCalls = 0
      const consumed = await readAndConsume(0, info.size)
      state.rawOffset = consumed
    }
    state.mtimeMs = info.mtimeMs
    state.size = info.size
    state.validated = true
    this.scheduleSave()
    if (created || rebuildReason !== null || state.rawOffset > initialOffset) {
      this.info('session.updated', {
        session: key,
        mode: created ? 'new' : rebuildReason === null ? 'append' : 'rebuild',
        ...(rebuildReason === null ? {} : { reason: rebuildReason }),
        bytesRead: info.size - initialOffset,
        consumedBytes: state.rawOffset - initialOffset,
        pendingBytes: Math.max(0, info.size - state.rawOffset),
        newEvents: state.calls - initialCalls,
        newTokens: state.tokens - initialTokens,
        durationMs: Date.now() - startedAt,
      })
    }
    return state
  }

  /**
   * Compute the ledger for the requested session projections.
   * @param {{ id: string, tokens: number }[]} requested
   * @param {number} now
   */
  async compute(requested, now = Date.now(), options = {}) {
    const startedAt = Date.now()
    const preferCache = options.preferCache === true
    let cached = 0
    let updated = 0
    let missing = 0
    let errors = 0
    let stale = 0
    await this.ensureLoaded()
    const sessions = {}
    let totalCost = 0
    let totalTokens = 0
    let totalCalls = 0
    let todayCost = 0
    let todayTokens = 0
    let todayCalls = 0
    const hours = Array.from({ length: 24 }, () => 0)
    for (const item of requested) {
      if (item === null || typeof item !== 'object' || typeof item.id !== 'string') continue
      const expectedTokens = Number(item.tokens) || 0
      let state = this.states.get(item.id)
      if (state !== undefined && state.validated && state.tokens === expectedTokens) {
        cached += 1
      } else if (state !== undefined && preferCache) {
        // Stale-while-revalidate: return the last persisted value immediately.
        // The RPC handler warms this session in a small background batch.
        stale += 1
      } else {
        try {
          const file = await this.findSessionFile(item.id)
          if (file === undefined) {
            missing += 1
            if (state === undefined) continue
          } else {
            state = await this.updateSession(item.id, file, state)
            updated += 1
          }
        } catch (error) {
          errors += 1
          this.warn('session.read_failed', { session: this.sessionKey(item.id), ...describeLogError(error) })
          if (state === undefined) continue
          // keep the last known state if a transient read failed
        }
      }
      if (state === undefined) continue
      const value = summarizeState(state, now)
      sessions[item.id] = value
      totalCost += value.cost
      totalTokens += value.tokens
      totalCalls += value.calls
      todayCost += value.todayCost
      todayTokens += value.todayTokens
      todayCalls += value.todayCalls
      for (let hour = 0; hour < 24; hour += 1) hours[hour] += value.hours[hour]
    }
    if (updated > 0 || missing > 0 || errors > 0) {
      this.info('ledger.compute', {
        requested: requested.length, priced: Object.keys(sessions).length,
        cached, stale, updated, missing, errors, durationMs: Date.now() - startedAt,
      })
    }
    return {
      at: now,
      sessions,
      stale,
      total: {
        cost: round6(totalCost),
        tokens: totalTokens,
        calls: totalCalls,
        todayCost: round6(todayCost),
        todayTokens,
        todayCalls,
        hours: hours.map(round6),
      },
    }
  }
}
