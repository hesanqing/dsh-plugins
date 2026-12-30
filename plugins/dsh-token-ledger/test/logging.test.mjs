import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { UsageLog, describeLogError, redactLogText, sanitizeLogFields } from '../usage-log.js'
import { UsageCostLedger } from '../usage-ledger.js'
import { apply as applyHost } from '../index.js'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'token-ledger-log-test-'))
}

function lines(file) {
  return readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line))
}

test('diagnostic text redacts absolute paths, control characters and oversized values', () => {
  const win = redactLogText('open C:\\Users\\PrivateName\\secret\\session.v4.jsonl.zstd failed')
  assert.match(win, /<path>/)
  assert.doesNotMatch(win, /PrivateName|secret/)
  const posix = redactLogText('cannot read /home/alice/.dsh/sessions/x: EACCES')
  assert.match(posix, /<path>/)
  assert.doesNotMatch(posix, /alice/)
  const long = redactLogText('x'.repeat(500))
  assert.equal(long.length, 321)
  assert.ok(long.endsWith('…'))
  assert.equal(redactLogText('line1\nline2\u0007end'), 'line1 line2 end')
})

test('log fields are scalar-only and errors never serialize raw file paths', async () => {
  const dir = tempDir()
  try {
    const file = join(dir, 'usage.log')
    const log = new UsageLog({ file, now: () => Date.parse('2026-12-29T04:00:00.000Z') })
    log.info('plugin.started', {
      version: '1.3.3',
      path: 'C:\\Users\\PrivateName\\secret\\file.txt',
      nested: { password: 'must-not-appear' },
    })
    const error = Object.assign(new Error('ENOENT: open C:\\Users\\PrivateName\\session.v4.jsonl.zstd'), { code: 'ENOENT' })
    log.warn('session.read_failed', describeLogError(error))
    await log.flush()
    const raw = readFileSync(file, 'utf8')
    assert.doesNotMatch(raw, /PrivateName|must-not-appear|nested/)
    const entries = lines(file)
    assert.equal(entries.length, 2)
    assert.deepEqual(entries[0], {
      time: '2026-12-29T04:00:00.000Z', level: 'info', event: 'plugin.started', version: '1.3.3', path: '<path>',
    })
    assert.equal(entries[1].level, 'warn')
    assert.equal(entries[1].errorCode, 'ENOENT')
    assert.match(entries[1].error, /<path>/)
    assert.equal(sanitizeLogFields({ ok: true, count: 3, bad: Infinity, fn: () => {}, arr: [1] }).count, 3)
    assert.equal('bad' in sanitizeLogFields({ bad: Infinity }), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('log rotates at the size budget while keeping a bounded recent ring', async () => {
  const dir = tempDir()
  try {
    const file = join(dir, 'usage.log')
    const log = new UsageLog({ file, maxBytes: 360, recentLimit: 4, now: () => Date.parse('2026-12-29T04:00:00.000Z') })
    for (let index = 0; index < 12; index += 1) {
      log.info('ledger.tick', { index, note: 'x'.repeat(40) })
      await log.flush()
    }
    assert.ok(existsSync(file))
    assert.ok(existsSync(file + '.1'))
    const current = readFileSync(file, 'utf8')
    assert.ok(Buffer.byteLength(current) <= 360)
    assert.ok(lines(file).every(entry => entry.event === 'ledger.tick'))
    const recent = await log.snapshot(10)
    assert.equal(recent.length, 4)
    assert.deepEqual(recent.map(entry => entry.index), [8, 9, 10, 11])
    assert.equal((await log.snapshot(2)).length, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('incremental ledger logs only safe metadata and reuses its persisted cache', async () => {
  const dir = tempDir()
  try {
    const root = join(dir, 'sessions')
    const workspace = join(root, 'ws')
    const sessionId = 'private-session-marker'
    const sessionDir = join(workspace, sessionId)
    mkdirSync(sessionDir, { recursive: true })
    const logFile = join(dir, 'usage.log')
    const cacheFile = join(dir, 'usage.cache.json')
    const sessionFile = join(sessionDir, 'session.v4.jsonl.zstd')
    const event = (turn, input, output) => JSON.stringify({
      type: 'assistant/message',
      time: Date.parse('2026-12-22T03:00:00.000Z'),
      data: {
        turn,
        usage: { inputTokens: input, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: output },
        message: { source: { model: 'deepseek-flash' } },
      },
    }) + '\n'
    const first = event(1, 1000, 500)
    writeFileSync(sessionFile, zstdCompressSync(Buffer.from(first)))
    const log = new UsageLog({ file: logFile })
    const ledger = new UsageCostLedger({ sessionsRoot: root, cacheFile, log, saveDelayMs: 20 })

    const one = await ledger.compute([{ id: sessionId, tokens: 1500 }], Date.parse('2026-12-22T04:00:00.000Z'))
    assert.equal(one.sessions[sessionId].tokens, 1500)
    assert.equal(one.sessions[sessionId].calls, 1)
    assert.ok(one.sessions[sessionId].cost > 0)

    const second = event(2, 2000, 700)
    appendFileSync(sessionFile, zstdCompressSync(Buffer.from(second)))
    const two = await ledger.compute([{ id: sessionId, tokens: 4200 }], Date.parse('2026-12-22T04:00:00.000Z'))
    assert.equal(two.sessions[sessionId].tokens, 4200)
    assert.equal(two.sessions[sessionId].calls, 2)
    assert.equal(two.sessions[sessionId].turns['1'].tokens, 1500)
    assert.equal(two.sessions[sessionId].turns['2'].tokens, 2700)

    await ledger.dispose()
    await log.flush()
    assert.ok(existsSync(cacheFile))
    const raw = readFileSync(logFile, 'utf8')
    assert.doesNotMatch(raw, /private-session-marker/)
    assert.doesNotMatch(raw, /session\.v4\.jsonl\.zstd|sessions\\\\ws/)
    const entries = lines(logFile)
    assert.ok(entries.some(entry => entry.event === 'session.updated' && entry.mode === 'new'))
    assert.ok(entries.some(entry => entry.event === 'session.updated' && entry.mode === 'append' && entry.newTokens === 2700))
    assert.ok(entries.some(entry => entry.event === 'cache.saved'))
    assert.ok(entries.every(entry => !/sessionId|path/.test(Object.keys(entry).join(','))))

    const log2 = new UsageLog({ file: logFile })
    const ledger2 = new UsageCostLedger({ sessionsRoot: root, cacheFile, log: log2, saveDelayMs: 20 })
    const three = await ledger2.compute([{ id: sessionId, tokens: 4200 }], Date.parse('2026-12-22T04:00:00.000Z'))
    assert.equal(three.sessions[sessionId].tokens, 4200)
    const entries2 = await log2.snapshot(120)
    assert.ok(entries2.some(entry => entry.event === 'ledger.loaded' && entry.cache === 'hit' && entry.cachedSessions === 1), JSON.stringify(entries2.map(entry => [entry.event, entry.cache, entry.cachedSessions, entry.newEvents])))
    assert.equal(entries2.filter(entry => entry.event === 'session.updated' && entry.newEvents > 0).length, entries.filter(entry => entry.event === 'session.updated').length)
    await ledger2.dispose()
    await log2.flush()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('owner RPC exposes sanitized logs and accepts client diagnostics only from the owner', async () => {
  const dir = tempDir()
  const previousHome = process.env.DSH_HOME
  try {
    process.env.DSH_HOME = dir
    let handler = null
    const ctx = {
      sessionProjections: { register: async () => {} },
      effect: () => {},
      inject: (_deps, callback) => callback({ connection: { rpc: { handle: (_channel, value) => { handler = value } } } }),
    }
    await applyHost(ctx)
    const signal = new AbortController().signal
    const owner = { principal: { kind: 'owner' } }
    const started = await handler('logs', { limit: 10 }, signal, owner)
    assert.equal(started.ok, true)
    assert.equal(started.value.entries[0].event, 'plugin.started')
    assert.equal(started.value.entries[0].version, '1.3.3')
    assert.equal(started.value.maxBytes, 512 * 1024)

    const event = await handler('clientEvent', {
      level: 'warn', event: 'ui.test.failure', fields: { code: 'E_TEST', path: 'C:\\Users\\PrivateName\\secret.txt', nested: { cookie: 'hidden' } },
    }, signal, owner)
    assert.equal(event.ok, true)
    const after = await handler('logs', { limit: 10 }, signal, owner)
    const line = after.value.entries.at(-1)
    assert.equal(line.event, 'ui.test.failure')
    assert.equal(line.path, '<path>')
    assert.equal('nested' in line, false)
    assert.doesNotMatch(JSON.stringify(after.value), /PrivateName|hidden/)

    const visitor = await handler('logs', {}, signal, { principal: { kind: 'visitor' } })
    assert.equal(visitor.ok, false)
    assert.equal(visitor.error.code, 'forbidden')
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    await new Promise(resolve => setTimeout(resolve, 150))
    rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  }
})

test('stale-while-revalidate returns the cached price first and marks stale for background warming', async () => {
  const dir = tempDir()
  try {
    const root = join(dir, 'sessions')
    const sessionId = 'warm-session'
    const sessionDir = join(root, 'ws', sessionId)
    mkdirSync(sessionDir, { recursive: true })
    const file = join(sessionDir, 'session.v4.jsonl.zstd')
    const event = (turn, input, output) => JSON.stringify({
      type: 'assistant/message', time: Date.parse('2026-12-22T03:00:00.000Z'),
      data: { turn, usage: { inputTokens: input, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: output }, message: { source: { model: 'deepseek-flash' } } },
    }) + '\n'
    writeFileSync(file, zstdCompressSync(Buffer.from(event(1, 1000, 500))))
    const cacheFile = join(dir, 'cache.json')
    const first = new UsageCostLedger({ sessionsRoot: root, cacheFile, saveDelayMs: 20 })
    const initial = await first.compute([{ id: sessionId, tokens: 1500 }], Date.parse('2026-12-22T04:00:00.000Z'))
    assert.equal(initial.stale, 0)
    await first.dispose()

    appendFileSync(file, zstdCompressSync(Buffer.from(event(2, 3000, 1000))))
    const cachedLedger = new UsageCostLedger({ sessionsRoot: root, cacheFile, saveDelayMs: 20 })
    const quick = await cachedLedger.compute([{ id: sessionId, tokens: 5500 }], Date.parse('2026-12-22T04:00:00.000Z'), { preferCache: true })
    assert.equal(quick.stale, 1)
    assert.equal(quick.sessions[sessionId].tokens, 1500)
    assert.equal(quick.sessions[sessionId].calls, 1)

    const refreshed = await cachedLedger.compute([{ id: sessionId, tokens: 5500 }], Date.parse('2026-12-22T04:00:00.000Z'))
    assert.equal(refreshed.stale, 0)
    assert.equal(refreshed.sessions[sessionId].tokens, 5500)
    assert.equal(refreshed.sessions[sessionId].calls, 2)
    await cachedLedger.dispose()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
