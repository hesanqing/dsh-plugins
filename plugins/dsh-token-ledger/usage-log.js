/**
 * Local diagnostic log for Token Ledger.
 *
 * This is deliberately a small, dependency-free, local-only journal. It is
 * meant to answer "what did the ledger do, how long did it take, and why was a
 * refresh skipped or retried?" without touching conversation contents,
 * credentials, account balance, or session identifiers.
 *
 * The file is JSON Lines in DSH_HOME/storages, bounded by simple size
 * rotation, and every entry also stays in a small in-memory ring so the UI
 * viewer does not need to read the file on each poll.
 */

import { appendFile, mkdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const USAGE_LOG_NAME = 'usage-cost-267890ed.log'
export const USAGE_LOG_MAX_BYTES = 512 * 1024
export const USAGE_LOG_RECENT_LIMIT = 120
export const USAGE_LOG_MAX_FIELD_LENGTH = 320

/** Strip machine-specific absolute paths and control characters from free text. */
export function redactLogText(value) {
  let text = typeof value === 'string' ? value : String(value ?? '')
  text = text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
  text = text.replace(/(?:[A-Za-z]:[\\/](?:[^\\/\s"'`<>:|]+[\\/]?)*|(?:\\\\|\\\\)[^\\/\s"'`<>]+[\\/][^\\/\s"'`<>]+|\/(?:Users|home|root|tmp|var|opt|mnt)\/[^\s"'`<>]+)/gi, '<path>')
  text = text.replace(/\s+/g, ' ').trim()
  return text.length > USAGE_LOG_MAX_FIELD_LENGTH ? text.slice(0, USAGE_LOG_MAX_FIELD_LENGTH) + '…' : text
}

/**
 * Keep a compact, predictable shape: scalar metadata only. Nested objects are
 * intentionally dropped instead of risking accidental serialization of
 * conversation payloads, request headers, or credentials.
 */
export function sanitizeLogFields(fields) {
  const clean = {}
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) return clean
  for (const [key, raw] of Object.entries(fields)) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,39}$/.test(key)) continue
    if (raw === null || typeof raw === 'boolean') {
      clean[key] = raw
    } else if (typeof raw === 'number') {
      if (Number.isFinite(raw)) clean[key] = raw
    } else if (typeof raw === 'string') {
      clean[key] = redactLogText(raw)
    }
  }
  return clean
}

/** Build safe, bounded diagnostic fields from an unknown thrown value. */
export function describeLogError(error) {
  const fields = {}
  if (error !== null && typeof error === 'object') {
    if (typeof error.name === 'string') fields.errorName = redactLogText(error.name)
    if (typeof error.code === 'string' || typeof error.code === 'number') fields.errorCode = redactLogText(String(error.code))
    try {
      if (typeof error.message === 'string') fields.error = redactLogText(error.message)
    } catch { /* hostile getter: leave the message absent */ }
  }
  if (fields.error === undefined) fields.error = redactLogText(error)
  return fields
}

function defaultLogFile() {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(dshHome, 'storages', USAGE_LOG_NAME)
}

export class UsageLog {
  constructor(options = {}) {
    this.file = options.file || defaultLogFile()
    this.maxBytes = options.maxBytes ?? USAGE_LOG_MAX_BYTES
    this.recentLimit = options.recentLimit ?? USAGE_LOG_RECENT_LIMIT
    this.now = options.now || Date.now
    this.recent = []
    this.queue = Promise.resolve()
    this.ready = this.loadTail()
  }

  async loadTail() {
    try {
      const info = await stat(this.file)
      if (!info.isFile() || info.size <= 0) return
      const tail = await readFile(this.file, 'utf8')
      for (const line of tail.split('\n')) {
        if (line === '') continue
        try {
          const entry = JSON.parse(line)
          if (entry !== null && typeof entry === 'object'
            && typeof entry.time === 'string' && typeof entry.level === 'string' && typeof entry.event === 'string') {
            this.recent.push(entry)
          }
        } catch { /* ignore a torn or forged line */ }
      }
      if (this.recent.length > this.recentLimit) this.recent.splice(0, this.recent.length - this.recentLimit)
    } catch { /* first run or unreadable log: start with an empty ring */ }
  }

  write(level, event, fields) {
    const safeLevel = level === 'error' || level === 'warn' ? level : 'info'
    const safeEvent = typeof event === 'string' && /^[a-z0-9_.-]{1,64}$/i.test(event) ? event : 'unknown'
    const entry = {
      time: new Date(this.now()).toISOString(),
      level: safeLevel,
      event: safeEvent,
      ...sanitizeLogFields(fields),
    }
    this.recent.push(entry)
    if (this.recent.length > this.recentLimit) this.recent.splice(0, this.recent.length - this.recentLimit)
    const line = JSON.stringify(entry) + '\n'
    this.queue = this.queue.then(() => this.appendLine(line)).catch(() => {})
    return entry
  }

  info(event, fields) { return this.write('info', event, fields) }
  warn(event, fields) { return this.write('warn', event, fields) }
  error(event, fields) { return this.write('error', event, fields) }

  async appendLine(line) {
    await this.ready
    await mkdir(dirname(this.file), { recursive: true })
    const bytes = Buffer.byteLength(line, 'utf8')
    try {
      const info = await stat(this.file)
      if (info.size + bytes > this.maxBytes) {
        const previous = this.file + '.1'
        await rm(previous, { force: true })
        await rename(this.file, previous)
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
    await appendFile(this.file, line, 'utf8')
  }

  async flush() {
    await this.ready
    await this.queue
  }

  async snapshot(limit = 80) {
    await this.ready
    const count = Math.max(1, Math.min(this.recentLimit, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 80))
    return this.recent.slice(-count).map(entry => ({ ...entry }))
  }
}
