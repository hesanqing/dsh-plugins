/* global window */
/**
 * Client half of Token Ledger — a compact sidebar usage and cost panel.
 *
 * One small card in the left sidebar footer (immediately above the account
 * launcher): this session and all local conversations' cumulative tokens, a
 * cost estimate using DeepSeek's official Flash price, and the DeepSeek wallet
 * balance when its existing Remote is reachable. Usage comes from the live
 * session store, so it updates without model calls or any polling timer.
 */
window.__ModuleLoader__.load({
  id: '@hesanqing/dsh-token-ledger',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState, useSyncExternalStore } = React

    const NS = '@hesanqing/dsh-token-ledger'
    const SLOT_ID = NS + ':usage-panel'
    const P = 'dshv267'
    const COST_CHANNEL = '/dsh-usage-cost-267890ed'

    // https://api-docs.deepseek.com/zh-cn/quick_start/pricing/ — checked
    // 2026-12-22. Yuan per million tokens. Peak: Beijing time Mon–Fri
    // 09:00–12:00 and 14:00–18:00 (Chinese public holidays are not modelled).
    const FLASH_PEAK = { hit: 0.04, miss: 2, output: 8 }
    const FLASH_OFF_PEAK = { hit: 0.02, miss: 1, output: 4 }
    // Fitted from the local history at 2026-12-22 18:53 (official Flash peak /
    // off-peak price weighted by each recorded request's actual timestamp).
    // These are a starting estimate; the balance-derived multiplier below is
    // empirical and takes over after a couple of observed balance drops.
    const HISTORY_RATES_PER_M = { hit: 0.0288846908, miss: 1.6113742468, output: 6.5575620152 }

    const zh = {
      'line.usage': '本会话 {tokens} tok',
      'line.global': '全部对话 {tokens} tok',
      'line.today': '本日 {amount}',
      'line.cost': '费用 {cost}',
      'line.usageHint': '本会话已用 {count} token（含缓存读取）',
      'line.globalHint': '本机 DSH 全部 {sessions} 个有记录的会话累计使用 {count} token（含缓存读取）',
      'line.separator': ' · ',
      'line.account': 'DeepSeek 账号：余额 {balance}',
      'line.signedOut': 'DeepSeek 账号：未登录',
      'line.noSession': '未打开会话',
      'cost.approx': '≈ {amount}',
      'cost.range': '≈ {low}–{high}',
      'cost.calculating': '计算中…',
      'cost.unknown': '—',
      'cost.hint': '按本机历史每条消息的发送时刻和模型，用 DeepSeek 官网 deepseek-flash 价逐条计价后汇总，再折算成每百万 token 的均价来估算后续用量：缓存命中 ¥0.0289、未命中输入 ¥1.61、输出 ¥6.56。它已混合历史高峰与空闲时段，不会再随当前时段整体降半价；实际以账单为准',
      'cost.globalHint': '按本机全部历史消息逐条计算后汇总的每 token 均价估算；今日累计保留了历史高峰时段的费用贡献，不会因为现在进入空闲时段就整体降价。实际以账单为准',
      'cost.calibratedHint': '已用 {points} 组余额下降与本地用量变化样本校准，实测系数 ×{factor}',
      'turnCost.label': '费用 ≈ {amount}',
      'turnCost.hint': '本轮回复的费用估算：按本轮每次模型调用实际发生的时间和模型逐条计价，非官方账单，实际以扣费为准',
      'account.hint': '余额来自 DeepSeek 账号摘要；累计消费暂未接入',
      'account.remainingHint': '按本机历史平均花费估算，当前余额约可再用 {amount} token（不是官方额度承诺）',
      'panel.title': 'Token 账本',
      'curve.button': '本日api曲线',
      'curve.title': '本日 API 费用曲线',
      'curve.total': '今日 {amount} · {calls} 次回复',
      'curve.note': '全机所有本地对话 · 北京时间 00:00 至现在 · 按每条请求的实际时段和模型计价',
      'curve.loading': '正在计算今日曲线…',
      'curve.empty': '今天还没有 API 用量。',
      'curve.close': '关闭本日曲线',
      'curve.peak': '橙底 = 高峰时段（9–12、14–18 时）',
      'curve.hour': '{hour}:00',
      'log.button': '日志',
      'log.title': '运行日志',
      'log.note': '只保存在本机 · 不含对话正文或凭据 · 512 KB 自动轮转',
      'log.loading': '正在读取日志…',
      'log.empty': '还没有运行日志。',
      'log.close': '关闭运行日志',
    }

    const en = {
      'line.usage': 'This session {tokens} tok',
      'line.global': 'All chats {tokens} tok',
      'line.today': 'today {amount}',
      'line.cost': 'cost {cost}',
      'line.usageHint': '{count} tokens used in this session (including cache reads)',
      'line.globalHint': '{count} tokens used across all {sessions} local DSH conversations with recorded usage (including cache reads)',
      'line.separator': ' · ',
      'line.account': 'DeepSeek account: balance {balance}',
      'line.signedOut': 'DeepSeek account: signed out',
      'line.noSession': 'No session open',
      'cost.approx': '≈ {amount}',
      'cost.range': '≈ {low}–{high}',
      'cost.calculating': 'calculating…',
      'cost.unknown': '—',
      'cost.hint': 'Every recorded message is priced at its own timestamp and model with DeepSeek official deepseek-flash rates: peak cache hit ¥0.04/M, cache miss ¥2/M, output ¥8/M; off-peak is half price. Actual billing may differ',
      'cost.globalHint': 'Every local historical message is priced at its own timestamp and model, so today’s total keeps its earlier peak-rate contribution instead of dropping when off-peak starts. Actual billing may differ',
      'cost.calibratedHint': 'Calibrated with {points} observed balance-drop/token-use samples (empirical factor ×{factor})',
      'turnCost.label': 'cost ≈ {amount}',
      'turnCost.hint': 'Estimated cost of this completed turn: each model call is priced at its own recorded time and model. Not an official bill.',
      'account.hint': 'Balance comes from the DeepSeek account summary; cumulative spending is not wired yet',
      'account.remainingHint': 'At the local historical average cost, the current balance buys about {amount} tokens (not an official quota)',
      'panel.title': 'Token Ledger',
      'curve.button': 'Today API curve',
      'curve.title': 'Today API cost curve',
      'curve.total': 'Today {amount} · {calls} replies',
      'curve.note': 'All local chats · Beijing time 00:00 to now · priced by each request’s actual period and model',
      'curve.loading': 'Calculating today’s curve…',
      'curve.empty': 'No API usage today yet.',
      'curve.close': 'Close today’s curve',
      'curve.peak': 'Orange band = peak hours (9–12, 14–18)',
      'curve.hour': '{hour}:00',
      'log.button': 'Logs',
      'log.title': 'Diagnostic log',
      'log.note': 'Stored locally only · no conversation text or credentials · rotates at 512 KB',
      'log.loading': 'Loading the log…',
      'log.empty': 'No diagnostic entries yet.',
      'log.close': 'Close diagnostic log',
    }

    const STYLES = `
.dshv267-root {
  box-sizing: border-box;
  display: flex;
  flex: 1 1 100%;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  min-width: 0;
  margin: 2px 0 4px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 12px;
  line-height: 18px;
  text-align: left;
}
.dshv267-root *,
.dshv267-root *::before,
.dshv267-root *::after { box-sizing: border-box; }
.dshv267-line {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.dshv267-account { color: var(--dsw-alias-label-secondary); }
.dshv267-rail {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  cursor: pointer;
}
@media (hover: hover) { .dshv267-rail:hover { background: var(--dsw-alias-bg-layer-2); } }
.dshv267-rail:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dshv267-rail svg { display: block; }

/* Timeline skin: a compact left-aligned pill in teal / indigo. Timeline now
   replaces Todo, so hide the old Todo dock to avoid showing two task bars. */
body:has(.timeline-dock) [data-testid='todo-panel'] { display: none !important; }
.timeline-dock {
  align-self: flex-start !important;
  width: fit-content !important;
  max-width: min(100%, 330px) !important;
  margin: 0 auto 0 0 !important;
}
.timeline-dock .timeline-dock-bar {
  width: auto !important;
  max-width: 100% !important;
  height: 30px !important;
  min-height: 30px !important;
  margin: 0 !important;
  padding: 2px 4px 2px 10px !important;
  gap: 6px !important;
  border-radius: 999px !important;
  box-shadow: 0 1px 8px color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent) !important;
}
.timeline-dock .timeline-dock-bar::before {
  background: linear-gradient(
    100deg,
    color-mix(in srgb, #14b8a6 15%, var(--dsw-alias-bg-layer-1)),
    color-mix(in srgb, #6366f1 12%, var(--dsw-alias-bg-layer-1))
  ) !important;
  border: 1px solid color-mix(in srgb, #14b8a6 30%, var(--dsw-alias-border-l1));
  backdrop-filter: none !important;
}
.timeline-dock .timeline-dock-title {
  max-width: 105px !important;
  font-size: 12px !important;
  font-weight: 500 !important;
  color: var(--dsw-alias-label-primary) !important;
}
.timeline-dock .timeline-progress {
  height: 6px !important;
  min-width: 58px !important;
  border: 0 !important;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 15%, transparent) !important;
}
.timeline-dock .timeline-progress[data-segmented] > [data-part='done'],
.dsh-timeline .timeline-progress[data-segmented] > [data-part='done'] { background: #14b8a6 !important; }
.timeline-dock .timeline-progress[data-segmented] > [data-part='active'],
.dsh-timeline .timeline-progress[data-segmented] > [data-part='active'] { background: #6366f1 !important; }
.timeline-dock .timeline-progress[data-segmented] > [data-part='pending'],
.dsh-timeline .timeline-progress[data-segmented] > [data-part='pending'] {
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 14%, transparent) !important;
}
.timeline-dock .timeline-progress[data-segmented] > [data-part='blocked'],
.dsh-timeline .timeline-progress[data-segmented] > [data-part='blocked'] {
  background: repeating-linear-gradient(135deg, #e7a33c 0 3px, color-mix(in srgb, #e7a33c 25%, transparent) 3px 6px) !important;
}
.timeline-dock .timeline-progress-highlight { display: none !important; }
.timeline-dock .timeline-dock-percent {
  min-width: 36px !important;
  color: var(--dsw-alias-label-secondary) !important;
  font-size: 11px !important;
  text-align: right;
}
.timeline-dock .timeline-dock-action {
  width: 24px !important;
  height: 24px !important;
  color: var(--dsw-alias-label-secondary) !important;
}

.dshv267-account { display: flex; align-items: center; gap: 6px; }
.dshv267-accountText { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshv267-accountLinks { flex: none; display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
.dshv267-curveBtn {
  flex: none; margin-left: 0; padding: 0; border: 0;
  border-radius: 0; background: none; color: var(--dsw-alias-brand-primary);
  font: inherit; font-size: 10px; line-height: 16px; cursor: pointer; white-space: nowrap;
  text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 2px;
}
.dshv267-curveBtn:hover { background: none; text-decoration-thickness: 1.6px; }
.dshv267-curveBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 2px; }
.dshv267-curve {
  box-sizing: border-box; position: fixed; left: 12px; bottom: 86px; z-index: 10000;
  width: 296px; max-width: calc(100vw - 24px); padding: 11px 12px 10px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  box-shadow: 0 12px 34px color-mix(in srgb, #000 25%, transparent);
  font-size: 11px; line-height: 17px; text-align: left;
}
.dshv267-curveHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dshv267-curveTitle { font-size: 13px; line-height: 20px; font-weight: 600; }
.dshv267-curveClose {
  flex: none; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 16px;
  line-height: 22px; cursor: pointer;
}
.dshv267-curveClose:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dshv267-curveTotal { margin-top: 2px; color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 18px; font-weight: 500; }
.dshv267-curveMeta { margin-top: 3px; color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 15px; }
.dshv267-curveSvg { display: block; width: 100%; height: auto; margin-top: 5px; overflow: visible; }
.dshv267-curveSvg text { fill: var(--dsw-alias-label-secondary); font-size: 8px; font-family: inherit; }
.dshv267-curveLoading { padding: 18px 0; color: var(--dsw-alias-label-secondary); text-align: center; }
.dshv267-curvePeak { margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 15px; }
.dshv267-root .dshv267-line:not(.dshv267-account) {
  overflow: visible; white-space: normal; text-overflow: clip; overflow-wrap: anywhere;
}
.dshv267-root { font-size: 11px; line-height: 17px; padding: 5px 6px; }
.dshv267-costRows {
  display: grid; grid-template-columns: max-content max-content max-content;
  align-items: baseline; column-gap: 6px; width: 100%; min-width: 0;
  font-variant-numeric: tabular-nums;
}
.dshv267-costTokens, .dshv267-costTotal, .dshv267-costToday { white-space: nowrap; }
.dshv267-turnCost {
  display: inline-flex; align-items: center; min-width: 0;
  height: calc(28px + var(--dsh-content-font-delta, 0px));
  color: var(--dsw-alias-label-tertiary);
  font-family: inherit;
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  font-variant-numeric: tabular-nums;
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
  white-space: nowrap;
}
@media (max-width: 480px) { .dshv267-turnCost { display: none; } }
.dshv267-logs { width: 340px; max-height: min(460px, calc(100vh - 110px)); display: flex; flex-direction: column; }
.dshv267-logList {
  margin-top: 8px; min-height: 0; max-height: 310px; overflow-y: auto;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-variant-numeric: tabular-nums;
}
.dshv267-logRow {
  padding: 6px 0; border-bottom: 1px solid var(--dsw-alias-border-l1);
  border-left: 2px solid transparent; padding-left: 7px;
}
.dshv267-logRow:last-child { border-bottom: 0; }
.dshv267-logRow[data-level='warn'] { border-left-color: #d59220; }
.dshv267-logRow[data-level='error'] { border-left-color: #d1495b; }
.dshv267-logHead { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 6px; }
.dshv267-logTime { color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 15px; }
.dshv267-logLevel { font-size: 9px; line-height: 14px; font-weight: 700; letter-spacing: .03em; color: var(--dsw-alias-label-secondary); }
.dshv267-logRow[data-level='warn'] .dshv267-logLevel { color: #b8730d; }
.dshv267-logRow[data-level='error'] .dshv267-logLevel { color: #c3324b; }
.dshv267-logEvent { color: var(--dsw-alias-label-primary); font-size: 11px; line-height: 16px; font-weight: 600; overflow-wrap: anywhere; }
.dshv267-logDetail { margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 15px; overflow-wrap: anywhere; }
`

    /** @param {unknown} value */
    function isFiniteNonNegative(value) {
      return typeof value === 'number' && Number.isFinite(value) && value >= 0
    }

    /** @param {unknown} value @param {number} fallback */
    function numberOr(value, fallback) {
      return isFiniteNonNegative(value) ? value : fallback
    }

    /** @param {number} value */
    function compactTokens(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—'
      const scaled = candidate => (candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10))
      if (value < 1_000) return String(Math.round(value))
      if (value < 1_000_000) return scaled(value / 1_000) + 'K'
      if (value < 1_000_000_000) return scaled(value / 1_000_000) + 'M'
      return scaled(value / 1_000_000_000) + 'B'
    }

    /** @param {number} value */
    function exactTokens(value) {
      const digits = String(Math.round(value))
      let out = ''
      for (let i = 0; i < digits.length; i += 1) {
        if (i > 0 && (digits.length - i) % 3 === 0) out += ','
        out += digits[i]
      }
      return out
    }

    /** @param {number} value @returns {string} */
    function formatCost(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      if (value === 0) return '¥0'
      if (value < 0.01) return '¥' + value.toFixed(4)
      if (value < 1) return '¥' + value.toFixed(3)
      if (value >= 1000) return '¥' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      return '¥' + value.toFixed(2)
    }

    /** @param {unknown} usage @returns {Record<string, number>} */
    function usageBuckets(usage) {
      const source = usage !== null && typeof usage === 'object' ? usage : {}
      return {
        uncachedInputTokens: numberOr(source.uncachedInputTokens, 0),
        outputTokens: numberOr(source.outputTokens, 0),
        cacheReadTokens: numberOr(source.cacheReadTokens, 0),
        cacheWriteTokens: numberOr(source.cacheWriteTokens, 0),
      }
    }

    /** @param {Record<string, number>} buckets */
    function bucketTotal(buckets) {
      return buckets.uncachedInputTokens + buckets.outputTokens
        + buckets.cacheReadTokens + buckets.cacheWriteTokens
    }

    /**
     * Sum every row's whole-session tokenUsage projection. Imported DeepSeek
     * web conversations have no recorded usage and contribute zero.
     * @param {Record<string, any> | undefined} byId
     */
    function sumAllConversations(byId) {
      const buckets = { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
      let sessions = 0
      if (byId !== null && typeof byId === 'object') {
        for (const row of Object.values(byId)) {
          const usage = row !== null && typeof row === 'object' ? row.projectionValues?.tokenUsage : undefined
          if (usage === null || typeof usage !== 'object') continue
          const next = usageBuckets(usage)
          if (bucketTotal(next) === 0) continue
          sessions += 1
          buckets.uncachedInputTokens += next.uncachedInputTokens
          buckets.outputTokens += next.outputTokens
          buckets.cacheReadTokens += next.cacheReadTokens
          buckets.cacheWriteTokens += next.cacheWriteTokens
        }
      }
      return { buckets, sessions, total: bucketTotal(buckets) }
    }

    /** Active conversations whose recorded tokenUsage is non-zero (for exact repricing). */
    function collectCostRequests(byId) {
      const requests = []
      if (byId !== null && typeof byId === 'object') {
        for (const [id, row] of Object.entries(byId)) {
          const usage = row !== null && typeof row === 'object' ? row.projectionValues?.tokenUsage : undefined
          if (usage === null || typeof usage !== 'object') continue
          const tokens = bucketTotal(usageBuckets(usage))
          if (tokens > 0) requests.push({ id, tokens })
        }
      }
      return requests.sort((left, right) => left.id.localeCompare(right.id))
    }

    const CALIBRATION_KEY = 'dsh.view-267890ed.balance-calibration.v1'
    const CALIBRATION_MAX_SAMPLES = 180
    const beijingDayKey = ms => new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10)

    function loadCalibration() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return []
        const raw = window.localStorage.getItem(CALIBRATION_KEY)
        if (raw === null) return []
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed.filter(sample => sample !== null && typeof sample === 'object'
          && Number.isFinite(sample.balance) && Number.isFinite(sample.tokens)
          && Number.isFinite(sample.officialCost) && Number.isFinite(sample.at))
      } catch {
        return []
      }
    }

    function saveCalibration(samples) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(CALIBRATION_KEY, JSON.stringify(samples))
        }
      } catch { /* calibration still works for this page lifetime */ }
    }

    /** Current CNY balance from the formatted wallet string, or null. */
    function parseCnyBalance(value) {
      if (typeof value !== 'string') return null
      const match = value.match(/¥\s*([0-9]+(?:\.[0-9]+)?)/)
      if (match === null) return null
      const numeric = Number(match[1])
      return Number.isFinite(numeric) ? numeric : null
    }

    /**
     * Fit an empirical multiplier from observed balance drops:
     *   observed CNY spent / official-price cost of the same token delta.
     * A balance rise is a top-up (or refund) and that interval is skipped.
     * Requiring two accepted samples avoids adopting one noisy refresh.
     */
    function fitCalibration(samples) {
      let spent = 0
      let official = 0
      let tokens = 0
      let points = 0
      for (let index = 1; index < samples.length; index += 1) {
        const before = samples[index - 1]
        const after = samples[index]
        const spentDelta = before.balance - after.balance
        const tokenDelta = after.tokens - before.tokens
        const officialDelta = after.officialCost - before.officialCost
        // A top-up/refund, a token-counter dip, or a counter catching up
        // after a client reload starts a fresh measurement streak instead of
        // poisoning the fit. Never cherry-pick individual noisy intervals:
        // small polling and balance-rounding noise averages out over a streak.
        if (spentDelta < -0.0001 || tokenDelta < 0 || officialDelta < 0) {
          spent = 0
          official = 0
          tokens = 0
          points = 0
          continue
        }
        const ratio = officialDelta > 0 ? spentDelta / officialDelta : 0
        if (spentDelta <= 0.0001 || tokenDelta <= 0 || officialDelta <= 0) continue
        if (ratio < 0.05) {
          // Implausibly cheap: most likely the token counter just caught up
          // with history after a reload. Use this sample as a fresh baseline.
          spent = 0
          official = 0
          tokens = 0
          points = 0
          continue
        }
        spent += spentDelta
        tokens += tokenDelta
        official += officialDelta
        points += 1
      }
      if (points < 2 || official <= 0 || tokens <= 0) return null
      const factor = spent / official
      if (!Number.isFinite(factor) || factor < 0.05 || factor > 20) return null
      return { factor, points, spent, official, effectivePerMillion: spent / (tokens / 1_000_000) }
    }

    /**
     * Official deepseek-flash price estimate. DeepSeek has no separate cache
     * write charge, so any cache-write bucket is conservatively priced as a
     * cache miss. This is an estimate, not the account bill.
     * @param {Record<string, number>} buckets
     * @param {boolean} peak
     */
    function estimateFlashCost(buckets, peak) {
      const price = peak ? FLASH_PEAK : FLASH_OFF_PEAK
      const miss = numberOr(buckets.uncachedInputTokens, 0) + numberOr(buckets.cacheWriteTokens, 0)
      return (numberOr(buckets.cacheReadTokens, 0) * price.hit
        + miss * price.miss
        + numberOr(buckets.outputTokens, 0) * price.output) / 1_000_000
    }

    /** Historical-cost estimate using the per-bucket rates fitted from local request history. */
    function estimateHistoryCost(buckets) {
      return (numberOr(buckets.uncachedInputTokens, 0) * HISTORY_RATES_PER_M.miss
        + numberOr(buckets.cacheWriteTokens, 0) * HISTORY_RATES_PER_M.miss
        + numberOr(buckets.cacheReadTokens, 0) * HISTORY_RATES_PER_M.hit
        + numberOr(buckets.outputTokens, 0) * HISTORY_RATES_PER_M.output) / 1_000_000
    }

    /** @param {unknown} value @returns {string | null} */
    function formatWalletBalance(value) {
      const numeric = Number(value)
      if (!Number.isFinite(numeric)) return null
      if (numeric > 0 && numeric < 0.01) return '<0.01'
      return numeric.toFixed(2)
    }

    /** @param {readonly { currency?: string, balance?: unknown }[]} wallets @returns {string | null} */
    function formatWallets(wallets) {
      const parts = []
      for (const wallet of wallets) {
        if (wallet === null || typeof wallet !== 'object') continue
        const amount = formatWalletBalance(wallet.balance)
        if (amount === null) continue
        const symbol = wallet.currency === 'USD' ? '$' : wallet.currency === 'CNY' ? '¥' : String(wallet.currency ?? '') + ' '
        parts.push(symbol + amount)
      }
      return parts.length === 0 ? null : parts.join(' / ')
    }

    /** Build identity metadata for the existing account.getBalance Remote. */
    function accountClientMetadata() {
      let version = 'unknown'
      try {
        const boot = typeof window !== 'undefined' ? window.__DSH_BOOT__ : undefined
        if (boot !== null && typeof boot === 'object' && boot.release !== null && typeof boot.release === 'object'
          && typeof boot.release.version === 'string' && boot.release.version !== '') version = boot.release.version
      } catch { /* keep the safe fallback */ }
      return {
        version,
        locale: 'en',
        timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
      }
    }

    /**
     * Subscribe to a session projection face (the same bare observable that a
     * session-scoped useProjection hook wraps).
     * @param {{ getSnapshot(): unknown, subscribe(listener: () => void): () => void } | undefined} face
     */
    function useFaceSnapshot(face) {
      const subscribe = useCallback((listener) => {
        if (face === undefined || typeof face.subscribe !== 'function') return () => {}
        return face.subscribe(listener)
      }, [face])
      const getSnapshot = useCallback(() => {
        if (face === undefined || typeof face.getSnapshot !== 'function') return undefined
        return face.getSnapshot()
      }, [face])
      return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    }

    /** Small hourly cost curve for today, opened from the account line. */
    function TodayCurve(props) {
      const { t, ledger, onClose } = props
      const total = ledger !== null && ledger !== undefined && ledger.total !== null
        && typeof ledger.total === 'object' ? ledger.total : null
      const rawHours = total !== null && Array.isArray(total.hours) ? total.hours : null
      const hours = rawHours !== null && rawHours.length === 24 ? rawHours.map(value => numberOr(value, 0)) : null
      let body
      if (total === null || hours === null) {
        body = h('div', { className: P + '-curveLoading' }, t('curve.loading'))
      } else if (Math.max.apply(null, hours) <= 0) {
        body = h('div', { className: P + '-curveLoading' }, t('curve.empty'))
      } else {
        const W = 276
        const H = 112
        const left = 27
        const right = 270
        const top = 10
        const bottom = 84
        const maxCost = Math.max.apply(null, hours)
        const x = index => left + (right - left) * index / 23
        const y = cost => bottom - (cost / maxCost) * (bottom - top)
        const points = hours.map((cost, index) => x(index).toFixed(1) + ',' + y(cost).toFixed(1)).join(' ')
        const area = 'M ' + x(0).toFixed(1) + ' ' + bottom + ' L '
          + hours.map((cost, index) => x(index).toFixed(1) + ' ' + y(cost).toFixed(1)).join(' L ')
          + ' L ' + x(23).toFixed(1) + ' ' + bottom + ' Z'
        const bands = [[9, 12], [14, 18]].map(([from, to]) => h('rect', {
          key: 'peak-' + from,
          x: x(from), y: top, width: x(to) - x(from), height: bottom - top,
          rx: 2, fill: '#f59e0b', fillOpacity: 0.12,
        }))
        const grid = [0, 0.5, 1].map(fraction => h('line', {
          key: 'grid-' + fraction,
          x1: left, y1: bottom - fraction * (bottom - top),
          x2: right, y2: bottom - fraction * (bottom - top),
          stroke: 'currentColor', strokeOpacity: fraction === 0 ? 0.3 : 0.14,
          strokeDasharray: fraction === 0 ? undefined : '2 3',
        }))
        const dots = hours.map((cost, index) => cost > 0 ? h('circle', {
          key: 'dot-' + index, cx: x(index), cy: y(cost), r: 1.7,
          fill: 'var(--dsw-alias-brand-primary)',
        }) : null)
        const hourLabels = [0, 6, 12, 18, 23].map(hour => h('text', {
          key: 'hour-' + hour, x: x(hour), y: 99, textAnchor: hour === 0 ? 'start' : hour === 23 ? 'end' : 'middle',
        }, hour + ':00'))
        body = h(React.Fragment, null,
          h('svg', {
            className: P + '-curveSvg', viewBox: '0 0 282 112', role: 'img',
            'aria-label': t('curve.title'),
          },
            bands, grid,
            h('path', { d: area, fill: 'var(--dsw-alias-brand-primary)', fillOpacity: 0.10 }),
            h('polyline', {
              points, fill: 'none', stroke: 'var(--dsw-alias-brand-primary)',
              strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
            }),
            dots, hourLabels,
            h('text', { x: 0, y: top + 3, textAnchor: 'start' }, formatCost(maxCost)),
            h('text', { x: 0, y: bottom + 3, textAnchor: 'start' }, '¥0'),
          ),
          h('div', { className: P + '-curvePeak' }, t('curve.peak')),
        )
      }
      return h('div', {
        className: P + '-curve', id: P + '-curvePanel', role: 'dialog',
        'aria-label': t('curve.title'), 'data-usage-curve': 'true',
      },
        h('div', { className: P + '-curveHead' },
          h('strong', { className: P + '-curveTitle' }, t('curve.title')),
          h('button', {
            type: 'button', className: P + '-curveClose', onClick: onClose,
            'aria-label': t('curve.close'), title: t('curve.close'),
          }, '×'),
        ),
        total !== null && typeof total.todayCost === 'number'
          ? h('div', { className: P + '-curveTotal' },
            t('curve.total', { amount: formatCost(total.todayCost), calls: exactTokens(total.todayCalls || 0) }))
          : null,
        h('div', { className: P + '-curveMeta' }, t('curve.note')),
        body,
      )
    }

    /** Recent local diagnostics shown beside the usage figures. */
    function LogsPanel({ t, entries, onClose }) {
      const rows = entries === null ? null : entries.slice().reverse().map((entry, index) => {
        const time = new Date(entry.time)
        const label = Number.isNaN(time.getTime()) ? '--:--:--' : [time.getHours(), time.getMinutes(), time.getSeconds()]
          .map(value => String(value).padStart(2, '0')).join(':')
        const details = Object.keys(entry)
          .filter(key => key !== 'time' && key !== 'level' && key !== 'event')
          .map(key => key + '=' + String(entry[key]))
          .join(' · ')
        const level = entry.level === 'error' ? 'ERROR' : entry.level === 'warn' ? 'WARN' : 'INFO'
        return h('div', {
          key: String(entry.time) + '-' + index, className: P + '-logRow',
          'data-level': entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info',
        },
          h('div', { className: P + '-logHead' },
            h('span', { className: P + '-logTime' }, label),
            h('span', { className: P + '-logLevel' }, level),
            h('span', { className: P + '-logEvent' }, entry.event),
          ),
          details === '' ? null : h('div', { className: P + '-logDetail' }, details),
        )
      })
      return h('div', {
        className: P + '-curve ' + P + '-logs', id: P + '-logsPanel', role: 'dialog',
        'aria-label': t('log.title'), 'data-usage-logs': 'true',
      },
        h('div', { className: P + '-curveHead' },
          h('strong', { className: P + '-curveTitle' }, t('log.title')),
          h('button', {
            type: 'button', className: P + '-curveClose', onClick: onClose,
            'aria-label': t('log.close'), title: t('log.close'),
          }, '×'),
        ),
        h('div', { className: P + '-curveMeta' }, t('log.note')),
        rows === null
          ? h('div', { className: P + '-curveLoading' }, t('log.loading'))
          : rows.length === 0
            ? h('div', { className: P + '-curveLoading' }, t('log.empty'))
            : h('div', { className: P + '-logList', 'data-usage-log-list': 'true' }, rows),
      )
    }

    /**
     * @param {{
     *   wide?: boolean,
     *   t: (key: string, params?: Record<string, unknown>) => string,
     *   useSessions: (selector: (state: any) => any) => any,
     *   useRemoteAccess?: (action: string) => boolean,
     *   sessions: { binding(id: string): any },
     *   toggleSidebar?: () => void,
     *   fetchAccountBalance?: () => Promise<{ kind: string, balance?: string }>,
     *   fetchCostLedger?: (payload: { sessions: { id: string, tokens: number }[] }) => Promise<any>,
     *   fetchLogs?: () => Promise<{ entries: object[] } | null>,
     *   reportLog?: (level: string, event: string, fields?: Record<string, unknown>) => void,
     * }} props
     */
    function UsagePanel(props) {
      const { wide, t, useSessions, useRemoteAccess, sessions, toggleSidebar, fetchAccountBalance, fetchCostLedger, fetchLogs, reportLog } = props
      const canReadAccount = typeof useRemoteAccess === 'function' ? useRemoteAccess('account/watch') === true : false

      const byId = useSessions((state) => state === undefined || state === null ? undefined : state.byId)
      const sessionId = useSessions((state) => {
        if (state === undefined || state === null || state.byId === undefined) return undefined
        for (const row of Object.values(state.byId)) {
          if (row !== null && typeof row === 'object' && row.retainedBy !== undefined
            && (row.retainedBy.mainView ?? 0) > 0) return row.id
        }
        return undefined
      })

      let binding
      try {
        binding = sessionId === undefined ? undefined : sessions.binding(sessionId)
      } catch {
        binding = undefined
      }
      const session = binding === undefined ? undefined : binding.session
      const usage = useFaceSnapshot(session === undefined ? undefined : session.projections.faceOf('tokenUsage'))
      const [account, setAccount] = useState(null)
      const [ledger, setLedger] = useState(null)
      const [curveOpen, setCurveOpen] = useState(false)
      const [logsOpen, setLogsOpen] = useState(false)
      const [logsEntries, setLogsEntries] = useState(null)
      const [dayKey, setDayKey] = useState(() => beijingDayKey(Date.now()))

      // Ledger refresh scheduler: debounce bursts of token ticks, never fetch
      // more than once per LEDGER_MIN_INTERVAL_MS, and still refresh at least
      // once per LEDGER_MAX_WAIT_MS while a long turn keeps streaming.
      const ledgerRefresh = useRef({ timer: null, firstPendingAt: 0, lastFetchAt: 0, pending: null, mounted: true, serial: 0, retries: 0 })
      useEffect(() => {
        const scheduler = ledgerRefresh.current
        // React StrictMode runs setup -> cleanup -> setup on first mount.
        // Re-arm here so the simulated cleanup cannot leave the scheduler
        // permanently considered unmounted.
        scheduler.mounted = true
        if (typeof reportLog === 'function') reportLog('info', 'ui.panel.mounted', { scheduler: 'armed' })
        return () => {
          scheduler.mounted = false
          if (scheduler.timer !== null) window.clearTimeout(scheduler.timer)
          scheduler.timer = null
        }
      }, [])

      useEffect(() => {
        const timer = window.setInterval(() => {
          const next = beijingDayKey(Date.now())
          setDayKey(previous => previous === next ? previous : next)
        }, 30_000)
        return () => window.clearInterval(timer)
      }, [])
      useEffect(() => { setLedger(null) }, [dayKey])
      useEffect(() => {
        if (!logsOpen || typeof fetchLogs !== 'function') return undefined
        let alive = true
        const load = () => {
          Promise.resolve()
            .then(() => fetchLogs())
            .then((next) => {
              if (!alive) return
              setLogsEntries(next !== null && typeof next === 'object' && Array.isArray(next.entries) ? next.entries : [])
            })
            .catch(() => { if (alive) setLogsEntries([]) })
        }
        setLogsEntries(null)
        load()
        const timer = window.setInterval(load, 2000)
        return () => {
          alive = false
          window.clearInterval(timer)
        }
      }, [logsOpen, fetchLogs])

      const tokens = usage !== null && typeof usage === 'object' ? usage : undefined
      const totalUsed = tokens === undefined ? null : bucketTotal(usageBuckets(tokens))
      const globals = sumAllConversations(byId)

      // Best-effort DeepSeek balance through the existing account Remote. No
      // token/credential ever reaches this plugin. Cumulative spending is not
      // exposed by that Remote, so it is deliberately not guessed.
      useEffect(() => {
        if (!canReadAccount || typeof fetchAccountBalance !== 'function') {
          setAccount(null)
          return undefined
        }
        let alive = true
        const refresh = () => {
          Promise.resolve()
            .then(() => fetchAccountBalance())
            .then((next) => {
              if (!alive) return
              setAccount(previous => {
                if (next !== null && typeof next === 'object' && (next.kind === 'ready' || next.kind === 'signed-out')) return next
                return previous !== null && previous.kind === 'ready' ? previous : next
              })
            })
            .catch((error) => {
              if (typeof reportLog === 'function') reportLog('warn', 'ui.account.fetch_failed', { errorName: String(error?.name || 'Error') })
              /* keep the last known balance or no second line */
            })
        }
        refresh()
        const timer = window.setInterval(refresh, 60_000)
        return () => {
          alive = false
          window.clearInterval(timer)
        }
      }, [canReadAccount])

      // Replay local session logs in the Host to price every assistant message
      // at its own time and model. Keep the previous ledger if a transiently
      // rehydrating session list would make the displayed total go backwards.
      const LEDGER_DEBOUNCE_MS = 1500
      const LEDGER_MIN_INTERVAL_MS = 30000
      const LEDGER_MAX_WAIT_MS = 60000
      const costRequests = collectCostRequests(byId)
      const costSignature = dayKey + '|' + costRequests.map(item => item.id + ':' + item.tokens).join('|')
      useEffect(() => {
        if (costSignature === '' || typeof fetchCostLedger !== 'function') return
        const scheduler = ledgerRefresh.current
        scheduler.pending = { sessions: costRequests }
        const serial = ++scheduler.serial
        const now = Date.now()
        if (scheduler.firstPendingAt === 0) scheduler.firstPendingAt = now
        const earliest = Math.max(now, scheduler.lastFetchAt + LEDGER_MIN_INTERVAL_MS)
        const latest = Math.max(now, scheduler.firstPendingAt + LEDGER_MAX_WAIT_MS)
        // First paint reads the persisted estimate right away; later token
        // ticks are coalesced to one refresh every 30 seconds at most.
        const debounce = scheduler.lastFetchAt === 0 ? 250 : LEDGER_DEBOUNCE_MS
        const runAt = Math.min(now + debounce, latest)
        const wait = Math.max(0, Math.max(earliest, runAt) - now)
        const retry = (scheduler.retries || 0) + 1
        const scheduleRetry = () => {
          if (!scheduler.mounted || serial !== scheduler.serial) return
          scheduler.pending = { sessions: costRequests }
          scheduler.retries = retry
          scheduler.lastFetchAt = Date.now()
          if (scheduler.timer !== null) window.clearTimeout(scheduler.timer)
          scheduler.timer = window.setTimeout(() => {
            scheduler.timer = null
            runRequest(serial)
          }, 5000)
        }
        const runRequest = (requestSerial) => {
          if (!scheduler.mounted || requestSerial !== scheduler.serial) {
            if (typeof reportLog === 'function') reportLog('info', 'ui.ledger.run_skipped', { mounted: scheduler.mounted === true, serialMatches: requestSerial === scheduler.serial })
            return
          }
          const payload = scheduler.pending
          if (payload === null) return
          if (typeof reportLog === 'function') reportLog('info', 'ui.ledger.run', { sessions: payload.sessions.length, retrySlot: retry })
          scheduler.lastFetchAt = Date.now()
          Promise.resolve()
            .then(() => fetchCostLedger(payload))
            .then((next) => {
              if (!scheduler.mounted || requestSerial !== scheduler.serial) return
              if (next !== null && typeof next === 'object' && next.total !== null && typeof next.total === 'object'
                && typeof next.total.cost === 'number' && Number.isFinite(next.total.cost)) {
                scheduler.pending = null
                scheduler.firstPendingAt = 0
                scheduler.retries = 0
                setLedger(previous => {
                  if (previous === null || previous === undefined) return next
                  const previousCost = Number(previous?.total?.cost) || 0
                  const nextCost = Number(next?.total?.cost) || 0
                  return nextCost + 1e-9 < previousCost ? previous : next
                })
              } else {
                if (typeof reportLog === 'function') reportLog('warn', 'ui.ledger.waiting_for_host', { attempt: retry })
                scheduleRetry()
              }
            })
            .catch((error) => {
              if (!scheduler.mounted || requestSerial !== scheduler.serial) return
              if (typeof reportLog === 'function') reportLog('warn', 'ui.ledger.fetch_failed', { errorName: String(error?.name || 'Error'), attempt: retry })
              scheduleRetry()
            })
        }
        if (scheduler.timer !== null) window.clearTimeout(scheduler.timer)
        scheduler.timer = window.setTimeout(() => {
          scheduler.timer = null
          runRequest(serial)
        }, wait)
      }, [costSignature])

      const currentEntry = sessionId !== undefined && ledger?.sessions !== undefined ? ledger.sessions[sessionId] : undefined
      const sessionCostValue = totalUsed === 0 ? 0
        : currentEntry !== undefined && typeof currentEntry?.cost === 'number' ? currentEntry.cost : null
      const ledgerCost = Number(ledger?.total?.cost)
      const globalCostValue = Number.isFinite(ledgerCost) && ledgerCost > 0 ? ledgerCost : null
      const sessionTodayCost = totalUsed === 0 ? 0
        : currentEntry !== undefined && typeof currentEntry?.todayCost === 'number' ? currentEntry.todayCost : null
      const globalTodayCost = ledger !== null && typeof ledger?.total?.todayCost === 'number'
        ? ledger.total.todayCost : null
      const sessionCostText = sessionCostValue === null
        ? t('cost.calculating') : t('cost.approx', { amount: formatCost(sessionCostValue) })
      const globalCostText = globalCostValue === null
        ? t('cost.calculating') : t('cost.approx', { amount: formatCost(globalCostValue) })
      const sessionTodayText = sessionTodayCost === null
        ? t('cost.calculating') : formatCost(sessionTodayCost)
      const globalTodayText = globalTodayCost === null
        ? t('cost.calculating') : formatCost(globalTodayCost)

      const lineOne = sessionId === undefined
        ? t('line.noSession')
        : t('line.usage', { tokens: totalUsed === null ? '—' : compactTokens(totalUsed) })
          + t('line.separator') + t('line.cost', { cost: sessionCostText })
          + ' ' + t('line.today', { amount: sessionTodayText })
      const lineGlobal = globals.sessions === 0
        ? t('line.global', { tokens: '—' })
        : t('line.global', { tokens: compactTokens(globals.total) })
          + t('line.separator') + t('line.cost', { cost: globalCostText })
          + ' ' + t('line.today', { amount: globalTodayText })

      let lineOneTitle
      if (sessionId !== undefined) {
        lineOneTitle = totalUsed === null ? undefined : t('line.usageHint', { count: exactTokens(totalUsed) })
        lineOneTitle = (lineOneTitle === undefined ? '' : lineOneTitle + ' · ')
          + t('cost.hint')
      }
      const lineGlobalTitle = globals.sessions === 0
        ? undefined
        : t('line.globalHint', { sessions: globals.sessions, count: exactTokens(globals.total) })
          + ' · ' + t('cost.globalHint')

      let lineTwo = null
      let lineAccountTitle = t('account.hint')
      if (account !== null) {
        if (account.kind === 'ready' && typeof account.balance === 'string') {
          lineTwo = t('line.account', { balance: account.balance })
          const balanceNumber = parseCnyBalance(account.balance)
          if (balanceNumber !== null && balanceNumber > 0 && globals.total > 0
            && globalCostValue !== null && globalCostValue > 0) {
            const estimatedTokensLeft = balanceNumber / (globalCostValue / globals.total)
            if (Number.isFinite(estimatedTokensLeft) && estimatedTokensLeft > 0) {
              lineAccountTitle += ' · ' + t('account.remainingHint', { amount: compactTokens(estimatedTokensLeft) })
            }
          }
        } else if (account.kind === 'signed-out') {
          lineTwo = t('line.signedOut')
        }
      }

      const summaryLabel = (lineTwo === null ? '' : lineTwo + t('line.separator'))
        + lineOne + t('line.separator') + lineGlobal

      if (wide === false) {
        return h('button', {
          type: 'button',
          className: P + '-rail',
          'data-usage-panel': 'rail',
          'aria-label': summaryLabel,
          title: summaryLabel,
          onClick: () => { if (typeof toggleSidebar === 'function') toggleSidebar() },
        },
        h('style', { dangerouslySetInnerHTML: { __html: STYLES } }),
        h('svg', { viewBox: '0 0 22 22', width: 22, height: 22, 'aria-hidden': true },
          h('circle', {
            cx: 11, cy: 11, r: 8.5, fill: 'none',
            stroke: 'var(--dsw-alias-border-l1)', strokeWidth: 2.1,
          }),
          h('path', {
            d: 'M5.8 13.7 A6 6 0 1 1 16.2 13.7', fill: 'none',
            stroke: 'var(--dsw-alias-brand-primary)', strokeWidth: 2.1, strokeLinecap: 'round',
          }),
          h('circle', { cx: 11, cy: 11, r: 1.8, fill: 'var(--dsw-alias-brand-primary)' }),
        ))
      }

      const children = [h('style', { key: 'style', dangerouslySetInnerHTML: { __html: STYLES } })]
      children.push(h('div', {
        key: 'account',
        className: P + '-line ' + P + '-account',
        title: lineTwo === null ? undefined : lineAccountTitle,
      },
        lineTwo === null ? null : h('span', { className: P + '-accountText' }, lineTwo),
        h('span', { className: P + '-accountLinks' },
          h('button', {
            type: 'button',
            className: P + '-curveBtn',
            'data-usage-curve-button': 'true',
            'aria-expanded': curveOpen ? 'true' : 'false',
            'aria-controls': P + '-curvePanel',
            title: t('curve.title'),
            onClick: () => {
              const next = !curveOpen
              setCurveOpen(next)
              if (next) setLogsOpen(false)
            },
          }, t('curve.button')),
          h('button', {
            type: 'button',
            className: P + '-curveBtn',
            'data-usage-logs-button': 'true',
            'aria-expanded': logsOpen ? 'true' : 'false',
            'aria-controls': P + '-logsPanel',
            title: t('log.title'),
            onClick: () => {
              const next = !logsOpen
              setLogsOpen(next)
              if (next) setCurveOpen(false)
            },
          }, t('log.button')),
        ),
      ))
      const costCells = []
      if (sessionId !== undefined) {
        costCells.push(
          h('span', { key: 'usage-tokens', className: P + '-costTokens', title: lineOneTitle },
            t('line.usage', { tokens: totalUsed === null ? '—' : compactTokens(totalUsed) })),
          h('span', { key: 'usage-total', className: P + '-costTotal', title: lineOneTitle },
            t('line.cost', { cost: sessionCostText })),
          h('span', { key: 'usage-today', className: P + '-costToday', title: lineOneTitle },
            t('line.today', { amount: sessionTodayText })),
        )
      }
      if (globals.sessions > 0) {
        costCells.push(
          h('span', { key: 'global-tokens', className: P + '-costTokens', title: lineGlobalTitle },
            t('line.global', { tokens: compactTokens(globals.total) })),
          h('span', { key: 'global-total', className: P + '-costTotal', title: lineGlobalTitle },
            t('line.cost', { cost: globalCostText })),
          h('span', { key: 'global-today', className: P + '-costToday', title: lineGlobalTitle },
            t('line.today', { amount: globalTodayText })),
        )
      } else {
        costCells.push(h('span', { key: 'global-empty', className: P + '-costTokens' }, t('line.global', { tokens: '—' })))
      }
      children.push(h('div', { key: 'costRows', className: P + '-costRows' }, costCells))
      if (curveOpen && wide !== false) {
        children.push(h(TodayCurve, { key: 'curve', t, ledger, onClose: () => setCurveOpen(false) }))
      }
      if (logsOpen && wide !== false) {
        children.push(h(LogsPanel, { key: 'logs', t, entries: logsEntries, onClose: () => setLogsOpen(false) }))
      }
      return h('section', {
        className: P + '-root',
        'data-usage-panel': 'wide',
        'aria-label': t('panel.title'),
      }, children)
    }

    /**
     * Shared cache for the active session's per-turn prices. One debounced
     * Host request covers every completed turn on screen; opening another
     * transcript swaps the cache immediately and ignores any late response.
     */
    function createTurnCostStore(fetcher) {
      let activeId
      let activeTokens = 0
      let entries = null
      let status = 'idle'
      let timer = null
      let generation = 0
      const listeners = new Set()

      function emit() {
        for (const listener of [...listeners]) {
          try { listener() } catch { /* keep other subscribers alive */ }
        }
      }

      function ensure(sessionId, tokens) {
        if (typeof sessionId !== 'string' || sessionId === '' || typeof tokens !== 'number'
          || !Number.isFinite(tokens) || tokens < 0) return
        if (sessionId === activeId && tokens === activeTokens
          && (status === 'scheduled' || status === 'loading' || status === 'ready')) return
        const sameSession = sessionId === activeId
        activeId = sessionId
        activeTokens = tokens
        status = 'scheduled'
        if (!sameSession) {
          entries = null
          emit()
        }
        if (timer !== null) window.clearTimeout(timer)
        const serial = ++generation
        timer = window.setTimeout(() => {
          timer = null
          status = 'loading'
          Promise.resolve().then(() => fetcher(sessionId, tokens)).then((result) => {
            if (serial !== generation) return
            if (result !== null && typeof result === 'object' && result.turns !== null && typeof result.turns === 'object') {
              entries = result.turns
              status = 'ready'
            } else {
              status = 'error'
            }
            emit()
          }).catch(() => {
            if (serial !== generation) return
            status = 'error'
            emit()
          })
        }, 1500)
      }

      function subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }

      function snapshot() {
        return { sessionId: activeId, entries, status }
      }

      function dispose() {
        if (timer !== null) window.clearTimeout(timer)
        timer = null
        generation += 1
        listeners.clear()
      }

      return { ensure, subscribe, snapshot, dispose }
    }

    /**
     * Invisible composer-dock occupant: follows the active session's durable
     * tokenUsage projection and tells the shared cache when to reprice.
     */
    function TurnCostBridge(props) {
      const { sessionId, useProjection, turnCostStore } = props
      const usage = useProjection('tokenUsage')
      const tokens = usage !== null && typeof usage === 'object' ? bucketTotal(usageBuckets(usage)) : 0
      useEffect(() => {
        if (sessionId !== undefined && turnCostStore !== undefined) turnCostStore.ensure(sessionId, tokens)
      }, [sessionId, tokens, turnCostStore])
      return null
    }

    /**
     * One hidden marker per completed turn. It reads that turn's price from
     * the shared cache and appends a plain text reading immediately after the
     * native "用量 … tok" pill in the same action row. The inserted node is
     * owned here and removed on cleanup; a scoped observer restores it if
     * React re-renders the native action row.
     */
    function TurnCostBadge(props) {
      const { sessionId, turn, t, turnCostStore } = props
      const anchorRef = useRef(null)
      const [price, setPrice] = useState(null)
      // turnTail passes the whole captured TurnLocation; its numeric key is
      // the same turn number recorded on assistant/message events.
      const turnNumber = turn !== null && typeof turn === 'object' ? turn.turn : turn

      useEffect(() => {
        const readPrice = () => {
          const current = turnCostStore.snapshot()
          const entry = current.sessionId === sessionId && current.entries !== null
            ? current.entries[String(turnNumber)] : null
          if (entry === null || entry === undefined || typeof entry.cost !== 'number' || !Number.isFinite(entry.cost)) {
            setPrice(previous => previous === null ? previous : null)
            return
          }
          setPrice(previous => previous !== null && previous.cost === entry.cost && previous.tokens === entry.tokens
            ? previous : { cost: entry.cost, tokens: entry.tokens })
        }
        readPrice()
        return turnCostStore.subscribe(readPrice)
      }, [turnCostStore, sessionId, turnNumber])

      useEffect(() => {
        const anchor = anchorRef.current
        if (anchor === null || typeof MutationObserver === 'undefined') return undefined
        const root = anchor.closest('[data-turn-tail]')
        if (root === null) return undefined
        let badge = null
        const sync = () => {
          let usageRoot = null
          for (const button of root.querySelectorAll('button[aria-haspopup="dialog"]')) {
            const label = (button.textContent || '').replace(/\s+/g, ' ').trim()
            if (/tok|ток/iu.test(label) && button.parentElement !== null && button.parentElement.parentElement !== null) {
              usageRoot = button.parentElement
              break
            }
          }
          if (price === null || usageRoot === null) {
            if (badge !== null) {
              badge.remove()
              badge = null
            }
            return
          }
          if (badge === null) {
            badge = document.createElement('span')
            badge.className = P + '-turnCost'
            badge.setAttribute('data-usage-turn-cost', String(turnNumber))
          }
          const text = t('turnCost.label', { amount: formatCost(price.cost) })
          if (badge.textContent !== text) badge.textContent = text
          const title = t('turnCost.hint')
          if (badge.title !== title) badge.title = title
          if (badge.previousElementSibling !== usageRoot) usageRoot.insertAdjacentElement('afterend', badge)
        }
        sync()
        const observer = new MutationObserver(sync)
        observer.observe(root, { childList: true, subtree: true })
        return () => {
          observer.disconnect()
          if (badge !== null) badge.remove()
        }
      }, [price, sessionId, turnNumber, t])

      return h('span', {
        ref: anchorRef,
        'data-usage-turn-cost-anchor': String(turnNumber),
        'aria-hidden': 'true',
        style: { display: 'none' },
      })
    }

    return {
      // `remote.account` stays an optional lookup (ctx.get) so a profile without
      // the account plugin still shows the local session line.
      inject: ['slots', 'locale', 'sessions', 'connection'],
      apply(ctx) {
        const connection = ctx.connection
        const reportClient = (level, event, fields) => {
          try {
            Promise.resolve(connection.rpc.call(COST_CHANNEL, 'clientEvent', { level, event, fields })).catch(() => {})
          } catch { /* diagnostics must never affect the panel */ }
        }
        const turnCostStore = createTurnCostStore(async (sessionId, tokens) => {
          try {
            const result = await connection.rpc.call(COST_CHANNEL, 'turnCosts', { sessionId, tokens })
            if (result !== null && result !== undefined && result.ok === true) return result.value
            reportClient('warn', 'ui.turn_cost.rejected', { code: typeof result?.error?.code === 'string' ? result.error.code : 'unknown' })
            return null
          } catch (error) {
            reportClient('warn', 'ui.turn_cost.failed', { errorName: String(error?.name || 'Error') })
            return null
          }
        })
        ctx.effect(() => () => turnCostStore.dispose(), 'view-267890ed: turn-cost-store')
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'view-267890ed: dictionaries')
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: SLOT_ID,
          order: 10,
          locale: NS,
          inject: () => ({
            sessions: ctx.sessions,
            toggleSidebar: () => {
              const layout = ctx.get('layout')
              if (layout !== undefined && typeof layout.toggleSidebar === 'function') layout.toggleSidebar()
            },
            fetchCostLedger: async (payload) => {
              try {
                const result = await connection.rpc.call(COST_CHANNEL, 'costs', payload)
                if (result !== null && result !== undefined && result.ok === true) return result.value
                reportClient('warn', 'ui.ledger.rejected', { code: typeof result?.error?.code === 'string' ? result.error.code : 'unknown' })
                return null
              } catch (error) {
                reportClient('warn', 'ui.ledger.request_failed', { errorName: String(error?.name || 'Error') })
                return null
              }
            },
            fetchLogs: async () => {
              try {
                const result = await connection.rpc.call(COST_CHANNEL, 'logs', { limit: 80 })
                return result !== null && result !== undefined && result.ok === true ? result.value : null
              } catch {
                return null
              }
            },
            reportLog: reportClient,
            fetchAccountBalance: async () => {
              try {
                let accountRemote = ctx.get('remote.account')
                if (accountRemote === undefined) {
                  const remote = ctx.get('remote')
                  if (remote !== undefined && remote !== null) accountRemote = remote.account
                }
                if (accountRemote === undefined || accountRemote === null || typeof accountRemote.getBalance !== 'function') {
                  return { kind: 'unavailable' }
                }
                const base = accountClientMetadata()
                let active = 'en'
                try {
                  const localeService = ctx.get('locale')
                  const snapshot = localeService !== undefined && typeof localeService.getSnapshot === 'function'
                    ? localeService.getSnapshot() : undefined
                  if (snapshot !== undefined && snapshot !== null && typeof snapshot.active === 'string') active = snapshot.active
                } catch { /* English metadata is still valid */ }
                const result = await accountRemote.getBalance({ ...base, locale: active })
                if (result === null || result === undefined || result.ok !== true) {
                  reportClient('warn', 'ui.account.rejected', { code: typeof result?.error?.code === 'string' ? result.error.code : 'unknown' })
                  return { kind: 'failed' }
                }
                const value = result.value
                if (value === null || value === undefined) return { kind: 'signed-out' }
                if (value.status !== 'ready' || !Array.isArray(value.value)) return { kind: 'failed' }
                const balance = formatWallets(value.value)
                if (balance === null) return { kind: 'signed-out' }
                return { kind: 'ready', balance }
              } catch (error) {
                reportClient('warn', 'ui.account.failed', { errorName: String(error?.name || 'Error') })
                return { kind: 'failed' }
              }
            },
          }),
        }, UsagePanel))
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'usage-turn-cost-bridge-267890ed',
          order: 90,
          inject: () => ({ turnCostStore }),
        }, TurnCostBridge))
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'usage-turn-cost-267890ed',
          order: 90,
          locale: NS,
          inject: () => ({ turnCostStore }),
        }, TurnCostBadge))
      },
    }
  },
})
