(function (root) {
  'use strict'

  const NS = '@hesanqing/dsh-peak-hour-reminder'
  const SETTINGS_KEY = 'dsh.peak-hour-reminder.settings.v1'
  const LAST_SHOWN_KEY = 'dsh.peak-hour-reminder.lastShownDate.v1'
  const MAX_MESSAGE_LENGTH = 500
  const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
  const DEFAULT_MESSAGE = '请注意哦，现在是高峰时间 ⏰\n当前 Token 单价是空闲时段的 2 倍。'
  const DEFAULT_SETTINGS = Object.freeze({ enabled: true, message: DEFAULT_MESSAGE })

  // DeepSeek API pricing: peak hours are Beijing time Monday-Friday,
  // 09:00-12:00 and 14:00-18:00, excluding Chinese public holidays.
  // Ranges follow the State Council announcements for 2026 and 2027.
  // 2026: https://www.gov.cn/zhengce/content/202511/content_7047090.htm
  // 2027: https://www.gov.cn/zhengce/content/202611/content_7085101.htm
  const HOLIDAY_RANGES = [
    ['2026-01-01', '2026-01-03'],
    ['2026-02-15', '2026-02-23'],
    ['2026-04-04', '2026-04-06'],
    ['2026-05-01', '2026-05-05'],
    ['2026-06-19', '2026-06-21'],
    ['2026-09-25', '2026-09-27'],
    ['2026-10-01', '2026-10-07'],
    ['2027-01-01', '2027-01-03'],
    ['2027-02-05', '2027-02-13'],
    ['2027-04-03', '2027-04-05'],
    ['2027-05-01', '2027-05-05'],
    ['2027-06-09', '2027-06-09'],
    ['2027-09-15', '2027-09-15'],
    ['2027-10-01', '2027-10-07'],
  ]

  function expandDateRange(start, end) {
    const dates = []
    const cursor = new Date(start + 'T00:00:00Z')
    const last = new Date(end + 'T00:00:00Z')
    while (cursor.getTime() <= last.getTime()) {
      dates.push(cursor.toISOString().slice(0, 10))
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    return dates
  }

  const CHINA_PUBLIC_HOLIDAYS = new Set(
    HOLIDAY_RANGES.flatMap(([start, end]) => expandDateRange(start, end)),
  )

  function pad2(value) {
    return String(value).padStart(2, '0')
  }

  function beijingDateKey(now) {
    const shifted = new Date(now + BEIJING_OFFSET_MS)
    return shifted.getUTCFullYear() + '-' + pad2(shifted.getUTCMonth() + 1) + '-' + pad2(shifted.getUTCDate())
  }

  function isPeakAt(now) {
    if (typeof now !== 'number' || !Number.isFinite(now)) return false
    const shifted = new Date(now + BEIJING_OFFSET_MS)
    const weekday = shifted.getUTCDay()
    if (weekday === 0 || weekday === 6) return false
    if (CHINA_PUBLIC_HOLIDAYS.has(beijingDateKey(now))) return false
    const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
    return (minutes >= 9 * 60 && minutes < 12 * 60)
      || (minutes >= 14 * 60 && minutes < 18 * 60)
  }

  function countCharacters(text) {
    return Array.from(text).length
  }

  function normalizeSettings(value) {
    const candidate = value !== null && typeof value === 'object' ? value : {}
    const enabled = typeof candidate.enabled === 'boolean' ? candidate.enabled : DEFAULT_SETTINGS.enabled
    let message = typeof candidate.message === 'string'
      ? candidate.message.replace(/\r\n?/g, '\n').trim()
      : ''
    if (message === '') message = DEFAULT_SETTINGS.message
    message = Array.from(message).slice(0, MAX_MESSAGE_LENGTH).join('')
    return { enabled, message }
  }

  function syncSettingsDraft(current, liveMessage) {
    if (current.draft === current.base && liveMessage !== current.base) {
      return { draft: liveMessage, base: liveMessage }
    }
    return current
  }

  function createReminderController(options) {
    const opts = options !== null && typeof options === 'object' ? options : {}
    const storage = opts.storage === undefined ? null : opts.storage
    const clock = typeof opts.now === 'function' ? opts.now : Date.now
    let storageOk = storage !== null

    function readRaw(key) {
      if (storage === null || typeof storage.getItem !== 'function') {
        storageOk = false
        return null
      }
      try {
        const value = storage.getItem(key)
        storageOk = true
        return value
      } catch (error) {
        storageOk = false
        return null
      }
    }

    function writeRaw(key, value) {
      if (storage === null || typeof storage.setItem !== 'function') {
        storageOk = false
        return false
      }
      try {
        storage.setItem(key, value)
        storageOk = true
        return true
      } catch (error) {
        storageOk = false
        return false
      }
    }

    function removeRaw(key) {
      if (storage === null || typeof storage.removeItem !== 'function') {
        storageOk = false
        return false
      }
      try {
        storage.removeItem(key)
        storageOk = true
        return true
      } catch (error) {
        storageOk = false
        return false
      }
    }

    function readSettings() {
      const raw = readRaw(SETTINGS_KEY)
      if (raw === null || raw === undefined) return normalizeSettings(DEFAULT_SETTINGS)
      try {
        return normalizeSettings(JSON.parse(raw))
      } catch (error) {
        return normalizeSettings(DEFAULT_SETTINGS)
      }
    }

    function readLastShownDate() {
      const raw = readRaw(LAST_SHOWN_KEY)
      return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null
    }

    let snapshot = {
      visible: false,
      message: '',
      settings: readSettings(),
      lastShownDate: readLastShownDate(),
      showId: 0,
      storageOk,
    }
    const listeners = new Set()

    function publish(patch) {
      snapshot = Object.assign({}, snapshot, patch, { storageOk })
      for (const listener of Array.from(listeners)) {
        try {
          listener()
        } catch (error) {
          // A broken subscriber must not stop the reminder state from advancing.
        }
      }
    }

    function getSnapshot() {
      return snapshot
    }

    function subscribe(listener) {
      listeners.add(listener)
      return function unsubscribe() {
        listeners.delete(listener)
      }
    }

    function handleSubmission(at) {
      if (!snapshot.settings.enabled) return false
      const when = typeof at === 'number' && Number.isFinite(at) ? at : clock()
      if (!isPeakAt(when)) return false
      const dateKey = beijingDateKey(when)
      if (snapshot.lastShownDate === dateKey) return false
      writeRaw(LAST_SHOWN_KEY, dateKey)
      publish({
        lastShownDate: dateKey,
        message: snapshot.settings.message,
        visible: true,
        showId: snapshot.showId + 1,
      })
      return true
    }

    function dismiss() {
      if (!snapshot.visible) return
      publish({ visible: false })
    }

    function updateSettings(patch) {
      const next = normalizeSettings(Object.assign({}, snapshot.settings, patch))
      const persisted = writeRaw(SETTINGS_KEY, JSON.stringify(next))
      publish({
        settings: next,
        message: next.message,
        visible: snapshot.visible && next.enabled,
      })
      return { settings: next, persisted }
    }

    function clearToday() {
      const persisted = removeRaw(LAST_SHOWN_KEY)
      publish({ lastShownDate: null, visible: false })
      return persisted
    }

    function reloadFromStorage() {
      const nextSettings = readSettings()
      const nextLastShownDate = readLastShownDate()
      if (nextSettings.enabled === snapshot.settings.enabled
        && nextSettings.message === snapshot.settings.message
        && nextLastShownDate === snapshot.lastShownDate) return
      publish({
        settings: nextSettings,
        message: nextSettings.message,
        lastShownDate: nextLastShownDate,
        visible: snapshot.visible && nextSettings.enabled,
      })
    }

    function dispose() {
      listeners.clear()
    }

    return {
      getSnapshot,
      subscribe,
      handleSubmission,
      dismiss,
      updateSettings,
      clearToday,
      reloadFromStorage,
      dispose,
    }
  }

  /**
   * Watch every live Client Session for a newly accepted local prompt echo.
   * pendingSubmissions only tracks prompts accepted from this browser client,
   * so agent-generated messages, replayed history, and other clients do not
   * trigger a reminder.
   */
  function watchPendingSubmissions(sessions, onSubmission) {
    let active = true
    const attached = new Map()
    const seen = new Set()
    const seenOrder = []

    function remember(key) {
      seen.add(key)
      seenOrder.push(key)
      if (seenOrder.length > 1000) {
        const oldest = seenOrder.shift()
        seen.delete(oldest)
      }
    }

    function inspect(session) {
      if (!active) return
      const sessionId = session !== null && session !== undefined && session.sessionId !== undefined
        ? session.sessionId
        : 'unknown-session'
      const current = session.getSnapshot()
      const pending = current !== null && current !== undefined && Array.isArray(current.pendingSubmissions)
        ? current.pendingSubmissions
        : []
      for (const submission of pending) {
        const key = String(sessionId) + ':' + String(submission.requestId)
        if (seen.has(key)) continue
        remember(key)
        onSubmission()
      }
    }

    function bindingFor(id) {
      try {
        return sessions.binding(id)
      } catch (error) {
        return undefined
      }
    }

    function sync() {
      if (!active) return
      const state = sessions.list.getSnapshot()
      const byId = state !== null && state !== undefined && state.byId !== null && state.byId !== undefined
        ? state.byId
        : {}

      for (const [id, record] of Array.from(attached.entries())) {
        const binding = bindingFor(id)
        if (byId[id] === undefined || binding === undefined || binding.session !== record.session) {
          try {
            record.unsubscribe()
          } catch (error) {
            // The old Session generation may already have disposed its source.
          }
          attached.delete(id)
        }
      }

      for (const id of Object.keys(byId)) {
        if (attached.has(id)) continue
        const binding = bindingFor(id)
        if (binding === undefined || binding.session === null || binding.session === undefined) continue
        const session = binding.session
        const unsubscribe = session.subscribe(function () {
          inspect(session)
        })
        attached.set(id, { session, unsubscribe })
        inspect(session)
      }
    }

    const unsubscribeList = sessions.list.subscribe(sync)
    sync()

    return function stopWatching() {
      if (!active) return
      active = false
      try {
        unsubscribeList()
      } catch (error) {
        // Teardown continues even if the list source already closed.
      }
      for (const record of attached.values()) {
        try {
          record.unsubscribe()
        } catch (error) {
          // Session disposal may already have removed its snapshot listeners.
        }
      }
      attached.clear()
      seen.clear()
      seenOrder.length = 0
    }
  }

  const logic = {
    DEFAULT_SETTINGS,
    DEFAULT_MESSAGE,
    MAX_MESSAGE_LENGTH,
    SETTINGS_KEY,
    LAST_SHOWN_KEY,
    CHINA_PUBLIC_HOLIDAYS,
    beijingDateKey,
    isPeakAt,
    countCharacters,
    normalizeSettings,
    syncSettingsDraft,
    createReminderController,
    watchPendingSubmissions,
  }

  if (typeof module === 'object' && module !== null && module.exports) {
    module.exports = logic
    return
  }

  const zh = {
    'toast.dismiss': '知道了',
    'toast.dismissAria': '关闭高峰时段提醒',
    'toast.messageAria': '高峰时段提醒内容',
      'settings.nav': '峰谷省流提醒',
      'settings.title': '峰谷省流提醒 · DeepSeek 高峰时段',
    'settings.desc': '每天第一次在 DeepSeek 高峰时段发送消息后，会显示一次小提醒。',
    'settings.toggleLabel': '开启高峰提醒',
    'settings.toggleHint': '关闭后不会弹出提醒，也不会写入今日提醒记录。',
    'settings.messageLabel': '提醒文案',
    'settings.messageHint': '支持换行，最多 {max} 个字符。',
    'settings.placeholder': '输入你想显示的提醒文案',
    'settings.preview': '弹窗预览',
    'settings.previewEmpty': '在左侧输入文案后，这里会显示预览。',
    'settings.save': '保存',
    'settings.saved': '提醒文案已保存。',
    'settings.localOnly': '修改已在本次页面生效，但无法保存到浏览器本地存储。',
    'settings.reset': '恢复默认文案',
    'settings.resetDone': '已恢复默认文案。',
    'settings.conflict': '另一个标签页更新了提醒文案。请先载入最新文案，再继续编辑。',
    'settings.loadLatest': '载入最新文案',
    'settings.errorEmpty': '提醒文案不能为空。',
    'settings.errorLong': '提醒文案不能超过 {max} 个字符。',
    'settings.scheduleTitle': '什么时候提醒',
    'settings.scheduleBody': '北京时间（UTC+8）周一至周五 9:00–12:00、14:00–18:00；周末和已收录的中国法定节假日不提醒，其余时段也是空闲时段。',
    'settings.scheduleFootnote': '每天最多提醒一次，按北京时间自然日计算。',
    'settings.todayTitle': '今日提醒',
    'settings.todayShown': '今天已提醒过。',
    'settings.todayNotShown': '今天还没有提醒。',
    'settings.resetToday': '重置今天',
    'settings.resetTodayHint': '清除今天的已提醒记录，让下一次高峰时段发送再次弹出提醒。',
    'settings.resetTodayDone': '已清除今天的提醒记录。',
    'settings.resetTodayLocalOnly': '已清除本次页面的今日提醒记录，但无法写入浏览器本地存储。',
    'settings.storageError': '浏览器本地存储不可用，修改只在本次打开页面期间生效。',
  }

  const en = {
    'toast.dismiss': 'Got it',
    'toast.dismissAria': 'Dismiss peak-hour reminder',
    'toast.messageAria': 'Peak-hour reminder message',
      'settings.nav': 'Peak-Hour Saver',
      'settings.title': 'Peak-Hour Saver · DeepSeek price reminder',
    'settings.desc': 'Shows a small reminder on the first message sent during DeepSeek peak hours each day.',
    'settings.toggleLabel': 'Enable peak-hour reminder',
    'settings.toggleHint': 'When off, no reminder appears and today\'s reminder record is not updated.',
    'settings.messageLabel': 'Reminder text',
    'settings.messageHint': 'Line breaks are preserved. Up to {max} characters.',
    'settings.placeholder': 'Enter the reminder text',
    'settings.preview': 'Popup preview',
    'settings.previewEmpty': 'Type a message on the left to preview it here.',
    'settings.save': 'Save',
    'settings.saved': 'Reminder text saved.',
    'settings.localOnly': 'The change applies on this page, but browser storage could not be updated.',
    'settings.reset': 'Restore default text',
    'settings.resetDone': 'Default text restored.',
    'settings.conflict': 'Another tab changed the reminder text. Load the latest text before editing again.',
    'settings.loadLatest': 'Load latest text',
    'settings.errorEmpty': 'Reminder text cannot be empty.',
    'settings.errorLong': 'Reminder text cannot exceed {max} characters.',
    'settings.scheduleTitle': 'When it appears',
    'settings.scheduleBody': 'Beijing time (UTC+8), Monday to Friday, 9:00–12:00 and 14:00–18:00. Weekends and the bundled Chinese public holidays are off-peak, as are all other hours.',
    'settings.scheduleFootnote': 'At most one reminder per Beijing calendar day.',
    'settings.todayTitle': 'Today\'s reminder',
    'settings.todayShown': 'Already shown today.',
    'settings.todayNotShown': 'Not shown today yet.',
    'settings.resetToday': 'Reset today',
    'settings.resetTodayHint': 'Clear today\'s reminder record so the next peak-hour send can show it again.',
    'settings.resetTodayDone': 'Cleared today\'s reminder record.',
    'settings.resetTodayLocalOnly': 'Today\'s reminder was cleared on this page, but browser storage could not be updated.',
    'settings.storageError': 'Browser storage is unavailable, so changes last only while this page stays open.',
  }

  const CSS_TEXT = `
.dshphr-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  pointer-events: none;
}
.dshphr-toast {
  pointer-events: auto;
  position: fixed;
  top: max(40px, var(--dsh-frame-overlay-top, 24px));
  left: 50%;
  z-index: 60;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  box-sizing: border-box;
  width: max-content;
  max-width: min(560px, calc(100vw - 32px));
  padding: 12px 12px 12px 14px;
  border-radius: var(--dsw-radius-lg, 12px);
  background: var(--dsw-alias-toast-bg, #273247);
  color: var(--dsw-alias-toast-label, #fff);
  box-shadow: var(--dsw-shadow-lv3, 0 8px 24px rgba(0, 0, 0, 0.24));
  font-family: inherit;
  font-size: 14px;
  line-height: 22px;
  text-align: left;
  transform: translateX(-50%);
  animation: dshphr-toast-in 160ms ease-out;
}
.dshphr-toast-icon {
  display: grid;
  place-items: center;
  flex: none;
  margin-top: 1px;
  color: var(--dsw-alias-state-warn-label, #ffd166);
}
.dshphr-toast-text {
  min-width: 0;
  max-height: 40vh;
  overflow-y: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dshphr-toast-text:focus-visible {
  outline: 2px solid var(--dsw-alias-toast-action, #a6c7ff);
  outline-offset: 2px;
  border-radius: 4px;
}
.dshphr-toast-dismiss {
  flex: none;
  margin: 1px -2px 0 2px;
  padding: 2px 7px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-toast-action, #a6c7ff);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
@media (hover: hover) {
  .dshphr-toast-dismiss:hover {
    background: color-mix(in srgb, var(--dsw-alias-toast-label, #fff) 14%, transparent);
  }
}
.dshphr-toast-dismiss:focus-visible {
  outline: 2px solid var(--dsw-alias-toast-action, #a6c7ff);
  outline-offset: 1px;
}
@keyframes dshphr-toast-in {
  from { opacity: 0; transform: translate(-50%, -6px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}
@media (prefers-reduced-motion: reduce) {
  .dshphr-toast {
    animation: none;
  }
}
.dshphr-settings {
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-sizing: border-box;
  padding: 4px 0 28px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 22px;
  text-align: left;
}
.dshphr-settings *,
.dshphr-settings *::before,
.dshphr-settings *::after {
  box-sizing: border-box;
}
.dshphr-settings-title {
  margin: 0;
  font-size: 18px;
  line-height: 26px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.dshphr-settings-desc {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 21px;
}
.dshphr-card {
  padding: 14px 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-xl, 14px);
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1));
}
.dshphr-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  cursor: pointer;
}
.dshphr-row-title,
.dshphr-field-label,
.dshphr-schedule-title {
  display: block;
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
}
.dshphr-hint {
  margin: 2px 0 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 19px;
}
.dshphr-check {
  flex: none;
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
  cursor: pointer;
}
.dshphr-check:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dshphr-field-label {
  margin-bottom: 8px;
}
.dshphr-textarea {
  display: block;
  width: 100%;
  min-height: 78px;
  max-height: 240px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 8px);
  outline: none;
  background: var(--dsw-alias-bg-layer-2, transparent);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 21px;
  resize: vertical;
}
.dshphr-textarea::placeholder {
  color: var(--dsw-alias-label-tertiary);
}
.dshphr-textarea:focus {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary);
}
.dshphr-field-meta {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-top: 6px;
}
.dshphr-count {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 19px;
  font-variant-numeric: tabular-nums;
}
.dshphr-error {
  margin: 6px 0 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 19px;
}
.dshphr-storage-warning {
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-layer-2, transparent);
}
.dshphr-conflict {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-top: 10px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-layer-2, transparent);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 19px;
}
.dshphr-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.dshphr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 0 12px;
  border-radius: var(--dsw-radius-md, 8px);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
.dshphr-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.dshphr-btn-secondary {
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: transparent;
  color: var(--dsw-alias-label-primary);
}
.dshphr-btn-primary {
  border: 0.5px solid transparent;
  background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
  color: var(--dsw-alias-label-primary-foreground, #fff);
  font-weight: 500;
}
.dshphr-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
@media (hover: hover) {
  .dshphr-btn-secondary:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .dshphr-btn-primary:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary));
  }
}
.dshphr-notice {
  margin: 8px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 19px;
}
.dshphr-preview-label {
  margin-bottom: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 19px;
}
.dshphr-preview-surface {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  max-height: 200px;
  padding: 12px 14px;
  overflow-y: auto;
  border-radius: var(--dsw-radius-lg, 12px);
  background: var(--dsw-alias-toast-bg, #273247);
  color: var(--dsw-alias-toast-label, #fff);
  box-shadow: var(--dsw-shadow-lv3, 0 8px 24px rgba(0, 0, 0, 0.24));
  font-size: 14px;
  line-height: 22px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dshphr-preview-surface .dshphr-toast-icon {
  margin-top: 2px;
}
.dshphr-schedule p {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 20px;
}
.dshphr-today-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}
.dshphr-today-copy {
  min-width: 0;
  flex: 1 1 220px;
}
`

  window.__ModuleLoader__.load({
    id: NS,
    factory(require) {
      const React = require('react')
      const h = React.createElement
      const { useEffect, useId, useRef, useState, useSyncExternalStore } = React

      function AlarmGlyph(props) {
        const size = props !== null && props !== undefined && typeof props.size === 'number' ? props.size : 20
        return h('svg', {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
        },
          h('circle', { cx: 12, cy: 13, r: 8 }),
          h('path', { d: 'M12 8.8V13l2.9 1.8' }),
          h('path', { d: 'M8.4 5.5 6.8 3.9M15.6 5.5l1.6-1.6' }),
          h('path', { d: 'M8.8 20.3 7.2 21.5M15.2 20.3l1.6 1.2' }),
        )
      }

      function useReminder(controller) {
        return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
      }

      function PeakHourToast(props) {
        const controller = props.controller
        const t = props.t
        const snap = useReminder(controller)
        const previousFocus = useRef(null)

        if (!snap.visible) return null
        function dismissAndRestoreFocus() {
          const previous = previousFocus.current
          previousFocus.current = null
          controller.dismiss()
          if (previous !== null && previous !== undefined
            && previous.isConnected === true && typeof previous.focus === 'function') {
            window.setTimeout(() => {
              try {
                previous.focus()
              } catch (error) {
                // The previous control may have disappeared while the reminder was open.
              }
            }, 0)
          }
        }
        return h('div', { className: 'dshphr-overlay', 'aria-hidden': 'false' },
          h('style', { key: 'style' }, CSS_TEXT),
          h('div', {
            key: 'toast',
            className: 'dshphr-toast',
            role: 'alert',
            'data-peak-hour-reminder': 'toast',
          },
            h('span', { className: 'dshphr-toast-icon' },
              h(AlarmGlyph, { size: 20 }),
            ),
            h('div', {
              className: 'dshphr-toast-text',
              role: 'group',
              tabIndex: 0,
              'aria-label': t('toast.messageAria'),
            }, snap.message),
            h('button', {
              type: 'button',
              className: 'dshphr-toast-dismiss',
              onPointerDown: (event) => {
                previousFocus.current = document.activeElement
                event.preventDefault()
              },
              onFocus: (event) => {
                previousFocus.current = event.relatedTarget
              },
              onClick: dismissAndRestoreFocus,
              'aria-label': t('toast.dismissAria'),
            }, t('toast.dismiss')),
          ),
        )
      }

      function PeakHourSettings(props) {
        const controller = props.controller
        const t = props.t
        const snap = useReminder(controller)
        const [edit, setEdit] = useState(() => ({
          draft: snap.settings.message,
          base: snap.settings.message,
        }))
        const [notice, setNotice] = useState('')
        const fieldId = useId()
        const toggleId = useId()
        const draft = edit.draft

        const charCount = countCharacters(draft)
        const isEmpty = draft.trim() === ''
        const isTooLong = charCount > MAX_MESSAGE_LENGTH
        const error = isEmpty
          ? t('settings.errorEmpty')
          : isTooLong
            ? t('settings.errorLong', { max: MAX_MESSAGE_LENGTH })
            : ''
        const dirty = edit.draft !== edit.base
        const stale = dirty && snap.settings.message !== edit.base
        const previewText = draft.trim() === '' ? t('settings.previewEmpty') : draft
        const today = beijingDateKey(Date.now())
        const shownToday = snap.lastShownDate === today

        useEffect(() => {
          setEdit((current) => syncSettingsDraft(current, snap.settings.message))
        }, [snap.settings.message, edit.draft, edit.base])

        function loadLatest() {
          const latest = controller.getSnapshot().settings.message
          setEdit({ draft: latest, base: latest })
          setNotice('')
        }

        function saveMessage() {
          if (error !== '' || stale) return
          const result = controller.updateSettings({ message: draft })
          setEdit({ draft: result.settings.message, base: result.settings.message })
          setNotice(result.persisted ? t('settings.saved') : t('settings.localOnly'))
        }

        function restoreDefault() {
          if (stale) return
          const result = controller.updateSettings({ message: DEFAULT_MESSAGE })
          setEdit({ draft: result.settings.message, base: result.settings.message })
          setNotice(result.persisted ? t('settings.resetDone') : t('settings.localOnly'))
        }

        function resetToday() {
          const persisted = controller.clearToday()
          setNotice(persisted ? t('settings.resetTodayDone') : t('settings.resetTodayLocalOnly'))
        }

        return h('div', { className: 'dshphr-settings', 'data-peak-hour-reminder': 'settings' },
          h('style', { key: 'style' }, CSS_TEXT),
          h('div', { key: 'heading' },
            h('h2', { className: 'dshphr-settings-title' }, t('settings.title')),
            h('p', { className: 'dshphr-settings-desc' }, t('settings.desc')),
          ),
          !snap.storageOk
            ? h('p', { key: 'storage', className: 'dshphr-error dshphr-storage-warning', role: 'status' }, t('settings.storageError'))
            : null,
          h('label', { key: 'switch', className: 'dshphr-card dshphr-switch-row', htmlFor: toggleId },
            h('div', { className: 'dshphr-today-copy' },
              h('span', { className: 'dshphr-row-title' }, t('settings.toggleLabel')),
              h('p', { className: 'dshphr-hint' }, t('settings.toggleHint')),
            ),
            h('input', {
              id: toggleId,
              type: 'checkbox',
              className: 'dshphr-check',
              checked: snap.settings.enabled,
              'aria-label': t('settings.toggleLabel'),
              onChange: (event) => {
                setNotice('')
                controller.updateSettings({ enabled: event.target.checked })
              },
            }),
          ),
          h('div', { key: 'message', className: 'dshphr-card' },
            h('label', { className: 'dshphr-field-label', htmlFor: fieldId }, t('settings.messageLabel')),
            h('textarea', {
              id: fieldId,
              className: 'dshphr-textarea',
              rows: 3,
              value: draft,
              placeholder: t('settings.placeholder'),
              spellCheck: false,
              'aria-invalid': error !== '' ? 'true' : undefined,
              'aria-describedby': error !== '' ? fieldId + '-error' : undefined,
              onChange: (event) => {
                setEdit((current) => ({ ...current, draft: event.target.value }))
                setNotice('')
              },
            }),
            error !== ''
              ? h('p', { id: fieldId + '-error', className: 'dshphr-error' }, error)
              : null,
            h('div', { className: 'dshphr-field-meta' },
              h('p', { className: 'dshphr-hint' }, t('settings.messageHint', { max: MAX_MESSAGE_LENGTH })),
              h('span', { className: 'dshphr-count' }, charCount + '/' + MAX_MESSAGE_LENGTH),
            ),
            stale
              ? h('div', { className: 'dshphr-conflict', role: 'status' },
                h('span', null, t('settings.conflict')),
                h('button', {
                  type: 'button',
                  className: 'dshphr-btn dshphr-btn-secondary',
                  onClick: loadLatest,
                }, t('settings.loadLatest')),
              )
              : null,
            h('div', { className: 'dshphr-actions' },
              h('button', {
                type: 'button',
                className: 'dshphr-btn dshphr-btn-secondary',
                disabled: stale,
                onClick: restoreDefault,
              }, t('settings.reset')),
              h('button', {
                type: 'button',
                className: 'dshphr-btn dshphr-btn-primary',
                disabled: error !== '' || !dirty || stale,
                onClick: saveMessage,
              }, t('settings.save')),
            ),
            notice !== ''
              ? h('p', { className: 'dshphr-notice', role: 'status' }, notice)
              : null,
          ),
          h('div', { key: 'preview', className: 'dshphr-card' },
            h('div', { className: 'dshphr-preview-label' }, t('settings.preview')),
            h('div', { className: 'dshphr-preview-surface' },
              h('span', { className: 'dshphr-toast-icon' }, h(AlarmGlyph, { size: 18 })),
              h('div', { className: 'dshphr-toast-text' }, previewText),
            ),
          ),
          h('div', { key: 'schedule', className: 'dshphr-card dshphr-schedule' },
            h('h3', { className: 'dshphr-schedule-title' }, t('settings.scheduleTitle')),
            h('p', null, t('settings.scheduleBody')),
            h('p', null, t('settings.scheduleFootnote')),
          ),
          h('div', { key: 'today', className: 'dshphr-card dshphr-today-row' },
            h('div', { className: 'dshphr-today-copy' },
              h('h3', { className: 'dshphr-schedule-title' }, t('settings.todayTitle')),
              h('p', { className: 'dshphr-hint' },
                (shownToday ? t('settings.todayShown') : t('settings.todayNotShown'))
                + ' ' + t('settings.resetTodayHint'),
              ),
            ),
            h('button', {
              type: 'button',
              className: 'dshphr-btn dshphr-btn-secondary',
              disabled: !shownToday,
              onClick: resetToday,
            }, t('settings.resetToday')),
          ),
        )
      }

      function apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'peak-hour reminder: dictionaries')
        const controller = createReminderController({
          storage: (() => {
            try {
              return window.localStorage
            } catch (error) {
              return null
            }
          })(),
        })
        ctx.effect(() => () => controller.dispose(), 'peak-hour reminder: state cleanup')
        ctx.effect(() => watchPendingSubmissions(ctx.sessions, () => {
          controller.handleSubmission(Date.now())
        }), 'peak-hour reminder: prompt watcher')
        ctx.effect(() => {
          const onStorage = (event) => {
            if (event.key === null || event.key === SETTINGS_KEY || event.key === LAST_SHOWN_KEY) {
              controller.reloadFromStorage()
            }
          }
          window.addEventListener('storage', onStorage)
          return () => window.removeEventListener('storage', onStorage)
        }, 'peak-hour reminder: cross-tab sync')

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'peak-hour-reminder',
          order: 40,
          locale: NS,
        }, (props) => h(PeakHourToast, Object.assign({}, props, { controller }))))

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'peak-hour-reminder',
          order: 60,
          label: () => ctx.locale.bind(NS)('settings.nav'),
          locale: NS,
        }, (props) => h(PeakHourSettings, Object.assign({}, props, { controller }))))
      }

      return {
        inject: ['slots', 'locale', 'sessions'],
        apply,
      }
    },
  })
})(typeof globalThis !== 'undefined' ? globalThis : this)
