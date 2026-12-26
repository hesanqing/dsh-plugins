import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const sandbox = { module: { exports: {} }, exports: {}, console }
vm.runInNewContext(source, sandbox, { filename: 'client.js' })
const logic = sandbox.module.exports

function beijing(year, month, day, hour, minute = 0, second = 0) {
  return Date.UTC(year, month - 1, day, hour - 8, minute, second)
}

function memoryStorage() {
  const values = new Map()
  return {
    values,
    getItem(key) {
      return values.has(key) ? values.get(key) : null
    },
    setItem(key, value) {
      values.set(key, String(value))
    },
    removeItem(key) {
      values.delete(key)
    },
  }
}

function observable(initial) {
  let value = initial
  const listeners = new Set()
  return {
    getSnapshot() {
      return value
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next) {
      value = next
      for (const listener of Array.from(listeners)) listener()
    },
    listenerCount() {
      return listeners.size
    },
  }
}

function fakeSession(sessionId) {
  const source = observable({ sessionId, pendingSubmissions: [] })
  return {
    sessionId,
    source,
    getSnapshot: source.getSnapshot,
    subscribe: source.subscribe,
    submit(requestId) {
      source.set({
        sessionId,
        pendingSubmissions: [...source.getSnapshot().pendingSubmissions, { requestId }],
      })
    },
  }
}

function fakeSessions() {
  const list = observable({ byId: {} })
  const bindings = new Map()
  return {
    list,
    bindings,
    sessions: {
      list,
      binding(id) {
        return bindings.get(id)
      },
    },
    bind(id, session) {
      bindings.set(id, { session })
      // A retained-generation change republishes the list row even when the
      // same Session id stays catalogued.
      list.set({ byId: { ...list.getSnapshot().byId, [id]: {} } })
    },
    unbind(id) {
      bindings.delete(id)
      const next = { ...list.getSnapshot().byId }
      delete next[id]
      list.set({ byId: next })
    },
  }
}

test('peak windows use Beijing time and half-open boundaries', () => {
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 8, 59, 59)), false)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 9, 0, 0)), true)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 11, 59, 59)), true)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 12, 0, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 13, 59, 59)), false)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 14, 0, 0)), true)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 17, 59, 59)), true)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 18, 0, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 22, 0, 30, 0)), false)
})

test('weekends and bundled Chinese public holidays are off-peak', () => {
  assert.equal(logic.isPeakAt(beijing(2026, 12, 26, 10, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2026, 12, 27, 10, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2026, 10, 1, 10, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2027, 2, 8, 10, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2027, 6, 9, 10, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2027, 10, 4, 10, 0)), false)
  assert.equal(logic.isPeakAt(beijing(2026, 10, 8, 10, 0)), true)
  assert.equal(logic.isPeakAt(beijing(2027, 2, 15, 10, 0)), true)
  assert.equal(logic.isPeakAt(beijing(2027, 6, 10, 10, 0)), true)
  // The official pricing terms define peak by Monday-Friday; make-up weekends
  // do not become peak days.
  assert.equal(logic.isPeakAt(beijing(2026, 2, 14, 10, 0)), false)
})

test('Beijing date key rolls over independently of the host timezone', () => {
  assert.equal(logic.beijingDateKey(Date.parse('2026-12-22T15:59:59Z')), '2026-12-22')
  assert.equal(logic.beijingDateKey(Date.parse('2026-12-22T16:00:00Z')), '2026-12-23')
  assert.equal(logic.beijingDateKey(Date.parse('2026-12-22T16:30:00Z')), '2026-12-23')
})

test('settings normalization restores defaults and bounds text', () => {
  const defaults = logic.normalizeSettings(null)
  assert.equal(defaults.enabled, true)
  assert.equal(defaults.message, logic.DEFAULT_MESSAGE)
  const custom = logic.normalizeSettings({ enabled: false, message: ' 自定义\r\n文案 ' })
  assert.equal(custom.enabled, false)
  assert.equal(custom.message, '自定义\n文案')
  assert.equal(logic.normalizeSettings({ message: '   ' }).message, logic.DEFAULT_MESSAGE)
  assert.equal(logic.countCharacters(logic.normalizeSettings({ message: '😀'.repeat(600) }).message), 500)
})

test('external settings changes sync a clean draft, protect a dirty draft, and recover after revert', () => {
  const clean = { draft: '旧文案', base: '旧文案' }
  const synced = logic.syncSettingsDraft(clean, '新文案')
  assert.equal(synced.draft, '新文案')
  assert.equal(synced.base, '新文案')
  const dirty = { draft: '正在编辑', base: '旧文案' }
  assert.equal(logic.syncSettingsDraft(dirty, '新文案'), dirty)
  const reverted = { draft: '旧文案', base: '旧文案' }
  const recovered = logic.syncSettingsDraft(reverted, '新文案')
  assert.equal(recovered.draft, '新文案')
  assert.equal(recovered.base, '新文案')
  assert.equal(logic.syncSettingsDraft(clean, '旧文案'), clean)
})

test('a controller reminds once per Beijing day and resets on the next peak day', () => {
  const storage = memoryStorage()
  const controller = logic.createReminderController({ storage })
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 8, 30)), false)
  assert.equal(controller.getSnapshot().lastShownDate, null)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 9, 0)), true)
  assert.equal(controller.getSnapshot().visible, true)
  assert.equal(controller.getSnapshot().message, logic.DEFAULT_MESSAGE)
  assert.equal(controller.getSnapshot().lastShownDate, '2026-12-22')
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 10, 0)), false)
  assert.equal(controller.getSnapshot().showId, 1)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 23, 9, 1)), true)
  assert.equal(controller.getSnapshot().lastShownDate, '2026-12-23')
  assert.equal(controller.getSnapshot().showId, 2)
})

test('off-peak, weekend, and holiday sends do not consume the daily reminder', () => {
  const storage = memoryStorage()
  const controller = logic.createReminderController({ storage })
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 12, 30)), false)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 26, 10, 0)), false)
  assert.equal(controller.handleSubmission(beijing(2026, 10, 1, 10, 0)), false)
  assert.equal(controller.getSnapshot().lastShownDate, null)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 14, 0)), true)
})

test('disabled reminders do not trigger; custom text persists and displays', () => {
  const storage = memoryStorage()
  const controller = logic.createReminderController({ storage })
  controller.updateSettings({ enabled: false })
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 10, 0)), false)
  assert.equal(controller.getSnapshot().lastShownDate, null)
  controller.updateSettings({ enabled: true, message: '  自定义提醒\n第二行  ' })
  assert.equal(controller.getSnapshot().visible, false)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 10, 0)), true)
  assert.equal(controller.getSnapshot().message, '自定义提醒\n第二行')
  const restored = logic.createReminderController({ storage })
  assert.equal(restored.getSnapshot().settings.enabled, true)
  assert.equal(restored.getSnapshot().settings.message, '自定义提醒\n第二行')
})

test('dismiss, clearToday, and disable hide the current reminder correctly', () => {
  const storage = memoryStorage()
  const controller = logic.createReminderController({ storage })
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 10, 0)), true)
  controller.dismiss()
  assert.equal(controller.getSnapshot().visible, false)
  controller.clearToday()
  assert.equal(controller.getSnapshot().lastShownDate, null)
  assert.equal(storage.getItem(logic.LAST_SHOWN_KEY), null)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 10, 1)), true)
  controller.updateSettings({ enabled: false })
  assert.equal(controller.getSnapshot().visible, false)
})

test('storage failures do not throw or stop the in-memory daily guard', () => {
  const values = new Map()
  let fail = true
  const flaky = {
    getItem(key) {
      if (fail) throw new Error('blocked')
      return values.has(key) ? values.get(key) : null
    },
    setItem(key, value) {
      if (fail) throw new Error('quota')
      values.set(key, String(value))
    },
    removeItem(key) {
      if (fail) throw new Error('blocked')
      values.delete(key)
    },
  }
  const controller = logic.createReminderController({ storage: flaky })
  assert.equal(controller.getSnapshot().storageOk, false)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 10, 0)), true)
  assert.equal(controller.handleSubmission(beijing(2026, 12, 22, 10, 2)), false)
  const failedSave = controller.updateSettings({ message: '仍然生效' })
  assert.equal(failedSave.persisted, false)
  assert.equal(failedSave.settings.message, '仍然生效')
  assert.equal(controller.getSnapshot().storageOk, false)
  fail = false
  const saved = controller.updateSettings({ message: '恢复写入' })
  assert.equal(saved.persisted, true)
  assert.equal(controller.getSnapshot().storageOk, true)
  assert.equal(controller.clearToday(), true)
  assert.equal(values.has(logic.LAST_SHOWN_KEY), false)
})

test('prompt watcher observes only newly accepted local submissions', () => {
  const fixture = fakeSessions()
  const session = fakeSession('s1')
  fixture.bind('s1', session)
  let calls = 0
  const stop = logic.watchPendingSubmissions(fixture.sessions, () => { calls += 1 })
  assert.equal(calls, 0)
  session.submit('r1')
  assert.equal(calls, 1)
  session.source.set(session.getSnapshot())
  assert.equal(calls, 1)
  session.submit('r2')
  assert.equal(calls, 2)
  stop()
  session.submit('r3')
  assert.equal(calls, 2)
  assert.equal(fixture.list.listenerCount(), 0)
  assert.equal(session.source.listenerCount(), 0)
})

test('prompt watcher follows Session retention replacement and initial pending echoes', () => {
  const fixture = fakeSessions()
  const first = fakeSession('s1')
  fixture.bind('s1', first)
  let calls = 0
  const stop = logic.watchPendingSubmissions(fixture.sessions, () => { calls += 1 })
  const replacement = fakeSession('s1')
  fixture.bind('s1', replacement)
  assert.equal(calls, 0)
  first.submit('old')
  assert.equal(calls, 0)
  replacement.submit('new')
  assert.equal(calls, 1)
  const initial = fakeSession('s2')
  initial.submit('already-pending')
  fixture.bind('s2', initial)
  assert.equal(calls, 2)
  fixture.unbind('s2')
  assert.equal(fixture.list.listenerCount(), 1)
  stop()
})
