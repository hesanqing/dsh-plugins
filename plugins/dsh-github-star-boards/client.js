/* global window */
/**
 * Client half of the "GitHub 星榜" plugin.
 *
 * Registers one additive entry in the left sidebar's global panel list
 * (`sidebar.panellist`) and its matching standalone page in the `main` slot.
 * The page shows the bundled Top-1000 GitHub search snapshot, one Chinese
 * usage sentence per repository and 100 rows per page. Opening the page only
 * reads the saved local snapshot. Only the explicit Refresh button asks the
 * Host to call GitHub and replace the saved snapshot.
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/view-270de532-ac26-46a5-87f3-b653553a976a',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = '@dsh-local/view-270de532-ac26-46a5-87f3-b653553a976a'
    const PANEL_ID = 'github-star-board-270de532'
    const GLOBAL_PANEL_ID = 'github-global-board-270de532'
    const RPC_CHANNEL = '/dsh-star-board-270de532'
    const PAGE_SIZE = 100
    const FULL_NAME_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

    const zh = {
      panel: 'GitHub 星榜',
      panelGlobal: 'GitHub 总榜',
      title: 'GitHub 星榜',
      titleGlobal: 'GitHub 总榜',
      listLabel: 'DSH 相关仓库星数排行',
      listLabelGlobal: '全 GitHub 公共仓库星数排行',
      subtitle: '检索 DSH 相关仓库并按星数降序排列：每页 100 条，一句话说明用途，英文简介翻成中文。',
      subtitleGlobal: '从全 GitHub 公共仓库中按星数取前 1,000 个，不限于 DeepSeek Harness：每页 100 条，一句话说明用途。',
      refresh: '刷新',
      refreshing: '正在刷新…',
      back: '返回对话',
      retry: '重试',
      updatedBadge: '已保存 · {time}',
      starUnit: '星',
      rankLabel: '第 {rank} 名',
      starsTitle: '{name}：{stars} 星',
      updatedLabel: '最后更新',
      updatedUnavailable: '暂无更新时间',
      openRepo: '在 GitHub 查看',
      openRepoAria: '在 GitHub 打开 {name}',
      loading: '正在读取榜单…',
      loadError: '无法读取榜单数据：{message}',
      invalidSnapshot: '榜单数据格式不符合预期。',
      unknownError: '未知错误',
      transportError: '无法连接本机服务，请稍后重试。',
      refreshedAll: '已从 GitHub 获取 {total} 个仓库（{time}）。',
      refreshFailed: '刷新失败，仍显示上次的数据。',
      reasonRateLimited: 'GitHub 公开搜索接口的请求次数已达上限，请稍后再试。',
      reasonNetwork: '无法连接 GitHub，请检查网络后重试。',
      reasonForbidden: 'GitHub 拒绝了这次只读请求。',
      reasonInvalidResponse: 'GitHub 返回的数据格式不符合预期。',
      reasonHttp: 'GitHub 返回了 HTTP {status} 错误。',
      reasonUnknown: '请稍后重试。',
      snapshotNote: '正在使用上次保存的 GitHub 检索快照：{time}，共载入 {total} 个仓库（当时 GitHub 命中 {hit} 个）。不会自动刷新；只有点「刷新」时才会重新请求 GitHub 并保存新结果。',
      rateLimitNote: '只读 GitHub 公开接口，不登录、不会点星或修改仓库，也不消耗 DeepSeek token。未登录的搜索接口限制为每分钟 10 次请求，一次完整刷新读取 10 页。',
      scopeNote: '检索条件：{query}。GitHub 搜索最多只开放前 1,000 条，因此命中更多时只能显示星数最高的前 1,000 个；每页 100 条。',
      summaryNote: '每行是一句中文用途说明，不是原始简介；鼠标停在说明上可看原始简介。',
      pageFooter: '数据来源：GitHub Search API（只读）',
      pageInfo: '第 {page} / {pages} 页 · 每页 100 条 · 第 {from}–{to} 名',
      loadedInfo: '已载入 {loaded} 个 · 命中 {hit} 个',
      prevPage: '上一页',
      nextPage: '下一页',
      pageSelect: '跳到第 {page} 页',
      empty: '没有检索到相关仓库。',
    }

    const en = {
      panel: 'GitHub star board',
      panelGlobal: 'GitHub overall',
      title: 'GitHub star board',
      titleGlobal: 'GitHub overall',
      listLabel: 'DSH-related repositories ranked by stars',
      listLabelGlobal: 'Most-starred public repositories across GitHub',
      subtitle: 'DSH-related repositories sorted by stars: 100 per page, one Chinese sentence of practical use, English descriptions translated.',
      subtitleGlobal: 'The 1,000 most-starred public repositories across all of GitHub, not limited to DeepSeek Harness: 100 per page, one Chinese usage sentence each.',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      back: 'Back to conversation',
      retry: 'Retry',
      updatedBadge: 'Saved · {time}',
      starUnit: 'stars',
      rankLabel: 'Rank {rank}',
      starsTitle: '{name}: {stars} stars',
      updatedLabel: 'Last updated',
      updatedUnavailable: 'No update time',
      openRepo: 'View on GitHub',
      openRepoAria: 'Open {name} on GitHub',
      loading: 'Loading the board…',
      loadError: 'Could not load the board: {message}',
      invalidSnapshot: 'The board data did not have the expected shape.',
      unknownError: 'Unknown error',
      transportError: 'Could not reach the local service. Try again shortly.',
      refreshedAll: 'Fetched {total} repositories from GitHub ({time}).',
      refreshFailed: 'Refresh failed; still showing the previous data.',
      reasonRateLimited: 'The public GitHub search rate limit was reached. Try again later.',
      reasonNetwork: 'Could not connect to GitHub. Check the network and try again.',
      reasonForbidden: 'GitHub refused this read-only request.',
      reasonInvalidResponse: 'GitHub returned data in an unexpected shape.',
      reasonHttp: 'GitHub returned HTTP {status}.',
      reasonUnknown: 'Try again later.',
      snapshotNote: 'Using the last saved GitHub search snapshot from {time}: {total} loaded of {hit} matches. It does not refresh automatically; only the Refresh button requests GitHub and saves a new result.',
      rateLimitNote: 'Reads the public GitHub API only: no sign-in, no stars or repo changes, and no DeepSeek tokens. Unauthenticated search allows 10 requests per minute; one complete refresh reads 10 pages.',
      scopeNote: 'Search: {query}. GitHub exposes at most the first 1,000 results, so a larger match set is shown as its top 1,000 by stars, 100 per page.',
      summaryNote: 'Each line is a one-sentence Chinese usage summary, not the raw description; hover it to read the original description.',
      pageFooter: 'Source: GitHub Search API (read-only)',
      pageInfo: 'Page {page} / {pages} · 100 per page · ranks {from}–{to}',
      loadedInfo: '{loaded} loaded · {hit} matches',
      prevPage: 'Previous',
      nextPage: 'Next',
      pageSelect: 'Go to page {page}',
      empty: 'No matching repositories.',
    }

    const CSS_TEXT = `
.gsb-page {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  padding: 0 clamp(16px, 4vw, 40px) 48px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.55;
  text-align: left;
}
.gsb-page *, .gsb-page *::before, .gsb-page *::after { box-sizing: border-box; }
.gsb-inner { width: 100%; max-width: 1000px; margin: 0 auto; }
.gsb-header {
  display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between;
  gap: 12px 24px; padding-top: 28px; margin-bottom: 14px;
}
[data-platform='darwin'] .gsb-header { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.gsb-heading { min-width: 0; flex: 1 1 320px; }
.gsb-title-row { display: flex; align-items: center; gap: 8px; margin: 0; }
.gsb-title-icon { flex: none; color: var(--dsw-alias-brand-primary); }
.gsb-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.gsb-subtitle { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.gsb-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 2px; }
.gsb-badge {
  display: inline-flex; align-items: center; gap: 6px; min-height: 28px;
  padding: 3px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary);
  font-size: 12px; line-height: 18px; white-space: nowrap; font-variant-numeric: tabular-nums;
}
.gsb-badge[data-live='true'] { color: var(--dsw-alias-label-primary); }
.gsb-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.gsb-badge[data-live='true'] .gsb-dot { background: var(--dsw-alias-state-success-primary); }
.gsb-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 32px; padding: 5px 12px; box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; font-weight: 500; line-height: 20px; cursor: pointer;
  white-space: nowrap;
  transition: background-color .12s ease, border-color .12s ease, color .12s ease;
}
.gsb-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.gsb-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.gsb-btn:disabled { opacity: .45; cursor: default; }
.gsb-btn-primary {
  color: var(--dsw-alias-brand-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 65%, var(--dsw-alias-border-l2));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
}
.gsb-btn-primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, var(--dsw-alias-bg-layer-1));
}
.gsb-btnSmall { min-height: 28px; padding: 3px 10px; font-size: 12px; flex: none; }
.gsb-spin { display: inline-flex; flex: none; width: 14px; height: 14px; animation: gsb-rotate .9s linear infinite; }
.gsb-spin svg { display: block; }
@keyframes gsb-rotate { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .gsb-spin { animation: none; } }
.gsb-notice {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  box-sizing: border-box; margin: 0 0 12px; padding: 10px 12px 10px 14px;
  border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1); font-size: 13px; line-height: 20px;
}
.gsb-notice[data-tone='ok'] { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, var(--dsw-alias-border-l1)); }
.gsb-notice[data-tone='error'] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1)); }
.gsb-noticeText { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.gsb-loading {
  display: flex; align-items: center; gap: 10px; padding: 22px 16px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary);
  font-size: 13px; line-height: 20px;
}
.gsb-pager {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px;
  margin: 10px 0 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.gsb-pagerInfo { min-width: 0; overflow-wrap: anywhere; }
.gsb-pagerBtns { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.gsb-pageSelect {
  min-height: 28px; padding: 2px 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px;
}
.gsb-list { list-style: none; display: flex; flex-direction: column; gap: 8px; margin: 0 0 16px; padding: 0; }
.gsb-row {
  display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: start;
  gap: 6px 14px; padding: 10px 14px; box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px;
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color .12s ease, background-color .12s ease;
}
.gsb-row:hover { border-color: var(--dsw-alias-border-l2); }
.gsb-rank {
  display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 24px;
  margin-top: 1px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; line-height: 1;
  font-variant-numeric: tabular-nums;
}
.gsb-row[data-top='true'] .gsb-rank {
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
}
.gsb-main { min-width: 0; }
.gsb-name {
  display: inline-block; max-width: 100%; overflow-wrap: anywhere;
  color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 600; line-height: 22px;
  text-decoration: none;
}
.gsb-name:hover { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-underline-offset: 2px; }
.gsb-name:focus-visible, .gsb-link:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 4px; }
.gsb-desc { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.gsb-desc[data-empty='true'] { opacity: .8; }
.gsb-meta {
  display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; margin-top: 5px;
  color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.gsb-updated { white-space: nowrap; }
.gsb-metaLabel { color: var(--dsw-alias-label-secondary); }
.gsb-link {
  display: inline-flex; align-items: center; gap: 3px; color: var(--dsw-alias-brand-primary);
  text-decoration: none; white-space: nowrap;
}
.gsb-link:hover { text-decoration: underline; text-underline-offset: 2px; }
.gsb-stars {
  display: flex; align-items: baseline; gap: 4px; padding-top: 1px; white-space: nowrap;
  color: var(--dsw-alias-brand-primary); font-variant-numeric: tabular-nums;
}
.gsb-starIcon { align-self: center; flex: none; }
.gsb-starCount { font-size: 18px; font-weight: 600; line-height: 24px; letter-spacing: -0.01em; }
.gsb-starUnit { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.gsb-notes {
  display: flex; flex-direction: column; gap: 4px; margin: 0; padding-top: 12px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px;
}
.gsb-note { margin: 0; overflow-wrap: anywhere; }
.gsb-footnote { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.gsb-sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%);
  white-space: nowrap; border: 0;
}
@media (max-width: 640px) {
  .gsb-row { grid-template-columns: 30px minmax(0, 1fr); }
  .gsb-stars { grid-column: 2; padding-top: 0; }
  .gsb-starCount { font-size: 16px; }
  .gsb-updated { white-space: normal; }
}
`

    /** @param {unknown} value */
    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value)
    }

    /** @param {unknown} value */
    function isStarCount(value) {
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 && Math.floor(value) === value
    }

    /** @param {unknown} value */
    function isIsoDate(value) {
      return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))
    }

    /** @param {number} value */
    function pad2(value) {
      return value < 10 ? '0' + value : String(value)
    }

    /** @param {number} value */
    function formatCount(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      const digits = String(Math.round(value))
      let output = ''
      for (let i = 0; i < digits.length; i += 1) {
        if (i > 0 && (digits.length - i) % 3 === 0) output += ','
        output += digits[i]
      }
      return output
    }

    /** @param {string} iso */
    function formatUpdatedAt(iso) {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return null
      const text = date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
        + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
      let title = iso
      try {
        title = date.toLocaleString() + ' · ' + iso
      } catch {
        title = iso
      }
      return { text, title }
    }

    /** @param {number} ms */
    function formatTime(ms) {
      const date = new Date(ms)
      if (Number.isNaN(date.getTime())) return ''
      const text = date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
        + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
      return text
    }

    /** @param {number} ms */
    function formatClock(ms) {
      const date = new Date(ms)
      if (Number.isNaN(date.getTime())) return ''
      return pad2(date.getHours()) + ':' + pad2(date.getMinutes())
    }

    /**
     * Stable star-descending order; equal counts keep their incoming order.
     * @param {Array<any>} entries
     */
    function sortEntries(entries) {
      return entries
        .map((entry, index) => ({
          ...entry,
          snapshotIndex: typeof entry.snapshotIndex === 'number' && Number.isFinite(entry.snapshotIndex)
            ? entry.snapshotIndex : index,
        }))
        .sort((left, right) => right.stars - left.stars || left.snapshotIndex - right.snapshotIndex)
    }

    /** Validate and normalize either the initial state or a refresh response. */
    function normalizeSnapshot(value) {
      if (!isRecord(value) || !Array.isArray(value.entries)) return null
      const entries = []
      for (const raw of value.entries) {
        if (!isRecord(raw)) return null
        if (typeof raw.fullName !== 'string' || !FULL_NAME_PATTERN.test(raw.fullName)) return null
        if (!isStarCount(raw.stars) || !isIsoDate(raw.updatedAt)) return null
        if (!(typeof raw.description === 'string' || raw.description === null)) return null
        if (typeof raw.summary !== 'string') return null
        entries.push({
          fullName: raw.fullName,
          stars: raw.stars,
          description: raw.description,
          summary: raw.summary.trim(),
          updatedAt: raw.updatedAt,
          url: 'https://github.com/' + raw.fullName,
          language: typeof raw.language === 'string' ? raw.language : null,
          topics: Array.isArray(raw.topics) ? raw.topics.filter(topic => typeof topic === 'string').slice(0, 12) : [],
          snapshotIndex: typeof raw.snapshotIndex === 'number' && Number.isFinite(raw.snapshotIndex)
            ? raw.snapshotIndex : entries.length,
        })
      }
      return {
        entries: sortEntries(entries),
        totalCount: isStarCount(value.totalCount) ? value.totalCount : entries.length,
        fetchedAt: typeof value.fetchedAt === 'number' && Number.isFinite(value.fetchedAt) ? value.fetchedAt : Date.now(),
        query: typeof value.query === 'string' ? value.query : '',
      }
    }

    /** @param {string} code */
    function errorReasonKey(code) {
      if (code === 'forbidden') return 'reasonForbidden'
      if (code === 'transport' || code === 'network' || code === 'timeout') return 'reasonNetwork'
      if (code === 'rate_limited') return 'reasonRateLimited'
      if (code === 'invalid_response') return 'reasonInvalidResponse'
      if (/^http_\d+$/.test(code)) return 'reasonHttp'
      return 'reasonUnknown'
    }

    /**
     * @param {{ code?: unknown, message?: unknown } | undefined} error
     * @param {(key: string, params?: Record<string, unknown>) => string} t
     */
    function errorMessage(error, t) {
      if (error && typeof error.message === 'string' && error.message.length > 0) return error.message
      if (error && error.code === 'transport') return t('transportError')
      return t('unknownError')
    }

    /** Filled five-point star used beside the title and inside each star count. */
    function StarGlyph(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'currentColor',
        className: props.className,
        'aria-hidden': true,
        focusable: 'false',
      }, h('path', {
        d: 'M8 1.6 9.587 5.816 14.086 6.023 10.568 8.834 11.762 13.177 8 10.7 4.238 13.177 5.432 8.834 1.914 6.023 6.413 5.816Z',
        stroke: 'currentColor',
        strokeWidth: 0.9,
        strokeLinejoin: 'round',
      }))
    }

    /** Sidebar leaderboard glyph: an outlined star above a ranking baseline. */
    function StarBoardGlyph(props) {
      const edge = typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: edge,
        height: edge,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.15,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: 'false',
      },
        h('path', {
          d: 'M8 1.9 9.62 5.39 13.42 5.89 10.65 8.55 11.32 12.29 8 10.49 4.68 12.29 5.35 8.55 2.58 5.89 6.38 5.39Z',
          fill: 'currentColor',
          strokeWidth: 0.9,
        }),
        h('path', { d: 'M3.6 14.1h8.8' }),
      )
    }

    // Board state survives switching to another sidebar panel and back within
    // the same page lifetime; a full page reload starts from the snapshot again.
    function createBoardState() {
      return {
        entries: null,
        totalCount: 0,
        fetchedAt: null,
        query: '',
        lastAttemptAt: 0,
        status: null,
        refreshing: false,
        page: 1,
      }
    }
    const boards = { dsh: createBoardState(), global: createBoardState() }

    const SPINNER = h('svg', {
      viewBox: '0 0 16 16',
      width: 14,
      height: 14,
      fill: 'none',
      'aria-hidden': true,
    },
      h('circle', { cx: 8, cy: 8, r: 6, stroke: 'currentColor', strokeOpacity: 0.25, strokeWidth: 1.7 }),
      h('path', { d: 'M8 2a6 6 0 0 1 6 6', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
    )

    /**
     * @param {{
     *   t: (key: string, params?: Record<string, unknown>) => string,
     *   callHost: (method: string, payload?: unknown) => Promise<any>,
     *   closePanel: () => void,
     *   boardId?: 'dsh' | 'global',
     * }} props
     */
    function StarBoardPage(props) {
      const { t, callHost, closePanel, boardId = 'dsh' } = props
      const board = boards[boardId]
      const [view, setView] = useState(() => ({ ...board }))
      const [loadError, setLoadError] = useState(null)
      const [hydrating, setHydrating] = useState(board.entries === null)
      const mounted = useRef(false)
      const refreshToken = useRef(0)
      const pageRef = useRef(null)

      const update = useCallback((patch) => {
        Object.assign(board, patch)
        if (mounted.current) setView({ ...board })
      }, [board])

      const hydrate = useCallback(async () => {
        setHydrating(true)
        setLoadError(null)
        let response
        try {
          response = await callHost('state', { board: boardId })
        } catch {
          response = { ok: false, error: { code: 'transport', message: '' } }
        }
        if (!response || response.ok !== true) {
          setHydrating(false)
          setLoadError({ key: 'loadError', params: { message: errorMessage(response && response.error, t) } })
          return false
        }
        const normalized = normalizeSnapshot(response.value)
        if (normalized === null) {
          setHydrating(false)
          setLoadError({ key: 'invalidSnapshot', params: {} })
          return false
        }
        update({
          entries: normalized.entries,
          totalCount: normalized.totalCount,
          fetchedAt: normalized.fetchedAt,
          query: normalized.query,
          page: Math.min(Math.max(1, board.page || 1), Math.max(1, Math.ceil(normalized.entries.length / PAGE_SIZE))),
        })
        setHydrating(false)
        return true
      }, [callHost, t, update, board])

      const runRefresh = useCallback(async (force) => {
        const token = ++refreshToken.current
        update({ refreshing: true, lastAttemptAt: Date.now() })
        let response
        try {
          response = await callHost('refresh', { board: boardId, force: force === true })
        } catch {
          response = { ok: false, error: { code: 'transport', message: '' } }
        }
        if (token !== refreshToken.current) return
        if (!response || response.ok !== true) {
          const error = response && response.error && typeof response.error === 'object' ? response.error : {}
          const code = typeof error.code === 'string' ? error.code : ''
          if (code === 'cancelled') {
            update({ refreshing: false })
            return
          }
          update({
            refreshing: false,
            status: {
              tone: 'error', key: 'refreshFailed', params: {},
              reasonKey: errorReasonKey(code), reasonParams: { status: String(code).slice(5) },
            },
          })
          return
        }
        const normalized = normalizeSnapshot(response.value)
        if (normalized === null || normalized.entries.length === 0) {
          update({
            refreshing: false,
            status: { tone: 'error', key: 'refreshFailed', params: {}, reasonKey: 'reasonInvalidResponse', reasonParams: {} },
          })
          return
        }
        update({
          entries: normalized.entries,
          totalCount: normalized.totalCount,
          fetchedAt: normalized.fetchedAt,
          query: normalized.query || board.query,
          page: Math.min(Math.max(1, board.page || 1), Math.max(1, Math.ceil(normalized.entries.length / PAGE_SIZE))),
          refreshing: false,
          status: {
            tone: 'ok', key: 'refreshedAll',
            params: { total: normalized.entries.length, time: formatClock(normalized.fetchedAt) },
            reasonKey: null, reasonParams: {},
          },
        })
      }, [callHost, update, board])

      useEffect(() => {
        mounted.current = true
        let cancelled = false
        const start = async () => {
          if (board.entries === null) {
            const ready = await hydrate()
            if (!ready || cancelled) return
          }
          setHydrating(false)
        }
        void start()
        return () => {
          cancelled = true
          mounted.current = false
        }
      }, [hydrate, runRefresh])

      const handleRefresh = useCallback(() => {
        void runRefresh(true)
      }, [runRefresh])

      const handleRetry = useCallback(() => {
        void hydrate()
      }, [hydrate])

      const goPage = useCallback((next) => {
        update({ page: next })
        try {
          if (pageRef.current && typeof pageRef.current.scrollTo === 'function') {
            pageRef.current.scrollTo({ top: 0 })
          }
        } catch { /* scrolling is cosmetic */ }
      }, [update])

      const entries = Array.isArray(view.entries) ? view.entries : []
      const totalCount = typeof view.totalCount === 'number' ? view.totalCount : entries.length
      const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE))
      const page = Math.min(Math.max(1, view.page || 1), pageCount)
      const start = (page - 1) * PAGE_SIZE
      const pageEntries = entries.slice(start, start + PAGE_SIZE)
      const loaded = view.entries !== null
      const live = typeof view.fetchedAt === 'number' && Number.isFinite(view.fetchedAt)
      const boardTitle = t(boardId === 'global' ? 'titleGlobal' : 'title')
      const boardSubtitle = t(boardId === 'global' ? 'subtitleGlobal' : 'subtitle')
      const boardListLabel = t(boardId === 'global' ? 'listLabelGlobal' : 'listLabel')
      const defaultQuery = boardId === 'global' ? 'stars:>0' : 'topic:dsh-plugin dsh in:name,description'
      const badgeText = live ? t('updatedBadge', { time: formatTime(view.fetchedAt) }) : boardTitle
      const loading = hydrating && view.entries === null && loadError === null

      let noticeView = null
      if (loadError !== null) {
        noticeView = h('div', { className: 'gsb-notice', 'data-tone': 'error', role: 'alert' },
          h('span', { className: 'gsb-noticeText' }, t(loadError.key, loadError.params)),
          h('button', { type: 'button', className: 'gsb-btn gsb-btnSmall', onClick: handleRetry }, t('retry')),
        )
      } else if (view.status) {
        const status = view.status
        let text = t(status.key, status.params || {})
        if (status.reasonKey) text += ' ' + t(status.reasonKey, status.reasonParams || {})
        noticeView = h('div', {
          className: 'gsb-notice',
          'data-tone': status.tone,
          role: status.tone === 'error' ? 'alert' : 'status',
        }, h('span', { className: 'gsb-noticeText' }, text))
      }

      let pager = null
      if (entries.length > 0) {
        const pageOptions = []
        for (let number = 1; number <= pageCount; number += 1) {
          pageOptions.push(h('option', { key: number, value: String(number) }, t('pageSelect', { page: number })))
        }
        pager = h('div', { className: 'gsb-pager', 'data-gsb-pager': 'true' },
          h('span', { className: 'gsb-pagerInfo' },
            t('pageInfo', { page, pages: pageCount, from: start + 1, to: start + pageEntries.length })
            + ' · ' + t('loadedInfo', { loaded: formatCount(entries.length), hit: formatCount(totalCount) }),
          ),
          h('div', { className: 'gsb-pagerBtns' },
            h('button', {
              type: 'button', className: 'gsb-btn gsb-btnSmall',
              disabled: page <= 1, onClick: () => goPage(page - 1),
            }, '← ' + t('prevPage')),
            h('select', {
              className: 'gsb-pageSelect', value: String(page),
              'aria-label': t('pageSelect', { page }),
              onChange: (event) => {
                const next = Number(event.target.value)
                if (Number.isInteger(next) && next >= 1 && next <= pageCount) goPage(next)
              },
            }, pageOptions),
            h('button', {
              type: 'button', className: 'gsb-btn gsb-btnSmall',
              disabled: page >= pageCount, onClick: () => goPage(page + 1),
            }, t('nextPage') + ' →'),
          ),
        )
      }

      let body = null
      if (loading) {
        body = h('div', { className: 'gsb-loading', role: 'status' },
          h('span', { className: 'gsb-spin', 'aria-hidden': true }, SPINNER),
          h('span', null, t('loading')),
        )
      } else if (loaded && entries.length === 0) {
        body = h('div', { className: 'gsb-loading' }, t('empty'))
      } else if (entries.length > 0) {
        const rows = pageEntries.map((entry, index) => {
          const rank = start + index + 1
          const starsText = formatCount(entry.stars)
          const updated = formatUpdatedAt(entry.updatedAt)
          const summary = typeof entry.summary === 'string' && entry.summary.trim() !== ''
            ? entry.summary : t('empty')
          const original = typeof entry.description === 'string' && entry.description.trim() !== ''
            ? '原简介：' + entry.description.replace(/\s+/g, ' ').trim() : undefined
          return h('li', {
            key: entry.fullName,
            className: 'gsb-row',
            'data-repo': entry.fullName,
            'data-stars': String(entry.stars),
            'data-rank': String(rank),
            'data-top': rank <= 3 ? 'true' : 'false',
          },
            h('span', { className: 'gsb-rank', 'aria-hidden': 'true' }, pad2(rank)),
            h('span', { className: 'gsb-sr' }, t('rankLabel', { rank })),
            h('div', { className: 'gsb-main' },
              h('div', { className: 'gsb-nameRow' },
                h('a', {
                  className: 'gsb-name', href: entry.url, target: '_blank', rel: 'noopener noreferrer', title: entry.url,
                }, entry.fullName),
              ),
              h('p', { className: 'gsb-desc', title: original }, summary),
              h('div', { className: 'gsb-meta' },
                h('span', { className: 'gsb-updated', title: updated ? updated.title : undefined },
                  h('span', { className: 'gsb-metaLabel' }, t('updatedLabel') + ' '),
                  h('span', null, updated === null ? t('updatedUnavailable') : updated.text),
                ),
                h('a', {
                  className: 'gsb-link', href: entry.url, target: '_blank', rel: 'noopener noreferrer',
                  'aria-label': t('openRepoAria', { name: entry.fullName }),
                }, t('openRepo'), h('span', { 'aria-hidden': 'true' }, ' ↗')),
              ),
            ),
            h('div', { className: 'gsb-stars', title: t('starsTitle', { name: entry.fullName, stars: starsText }) },
              h(StarGlyph, { size: 15, className: 'gsb-starIcon' }),
              h('span', { className: 'gsb-starCount' }, starsText),
              h('span', { className: 'gsb-starUnit' }, t('starUnit')),
            ),
          )
        })
        const list = h('ol', { className: 'gsb-list', 'aria-label': boardListLabel, start: start + 1 }, rows)
        body = h(React.Fragment, null,
          React.cloneElement(pager, { key: 'pager-top' }),
          list,
          React.cloneElement(pager, { key: 'pager-bottom' }),
        )
      }

      return h('div', {
        className: 'gsb-page', 'data-github-star-board-page': 'true', 'data-board': boardId, ref: pageRef,
      },
        h('style', { dangerouslySetInnerHTML: { __html: CSS_TEXT } }),
        h('div', { className: 'gsb-inner' },
          h('header', { className: 'gsb-header' },
            h('div', { className: 'gsb-heading' },
              h('div', { className: 'gsb-title-row' },
                h(StarGlyph, { size: 22, className: 'gsb-title-icon' }),
                h('h1', { className: 'gsb-title' }, boardTitle),
              ),
              h('p', { className: 'gsb-subtitle' }, boardSubtitle),
            ),
            h('div', { className: 'gsb-actions' },
              h('span', { className: 'gsb-badge', 'data-live': live ? 'true' : 'false' },
                h('span', { className: 'gsb-dot', 'aria-hidden': 'true' }),
                badgeText,
              ),
              h('button', {
                type: 'button', className: 'gsb-btn gsb-btn-primary',
                onClick: handleRefresh, disabled: view.refreshing === true,
                'aria-busy': view.refreshing === true ? 'true' : undefined,
              },
                view.refreshing === true ? h('span', { className: 'gsb-spin', 'aria-hidden': true }, SPINNER) : null,
                view.refreshing === true ? t('refreshing') : t('refresh'),
              ),
              h('button', { type: 'button', className: 'gsb-btn', onClick: closePanel }, t('back')),
            ),
          ),
          noticeView,
          body,
          h('div', { className: 'gsb-notes' },
            h('p', { className: 'gsb-note' }, t('snapshotNote', {
              time: live ? formatTime(view.fetchedAt) : '—',
              total: formatCount(entries.length),
              hit: formatCount(totalCount),
            })),
            h('p', { className: 'gsb-note' }, t('rateLimitNote')),
            h('p', { className: 'gsb-note' }, t('scopeNote', { query: view.query || defaultQuery })),
            h('p', { className: 'gsb-note' }, t('summaryNote')),
            h('p', { className: 'gsb-footnote' }, t('pageFooter')),
          ),
        ),
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'github star board: dictionaries')
      const t = ctx.locale.bind(NS)
      const connection = ctx.connection

      async function callHost(method, payload) {
        try {
          const result = await connection.rpc.call(RPC_CHANNEL, method, payload)
          if (result && result.ok === true) return { ok: true, value: result.value }
          if (result && result.ok === false && result.error) {
            return {
              ok: false,
              error: {
                code: typeof result.error.code === 'string' ? result.error.code : 'error',
                message: typeof result.error.message === 'string' ? result.error.message : '',
              },
            }
          }
          return { ok: false, error: { code: 'transport', message: '' } }
        } catch (error) {
          return {
            ok: false,
            error: { code: 'transport', message: error instanceof Error ? error.message : String(error) },
          }
        }
      }

      const face = {
        callHost,
        closePanel: () => {
          try {
            ctx.layout.selectPanel(null)
          } catch (error) {
            ctx.logger?.warn?.('github star board: could not return to the conversation', error)
          }
        },
      }

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({ ...face, boardId: 'dsh' }),
      }, StarBoardPage))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: GLOBAL_PANEL_ID,
        locale: NS,
        inject: () => ({ ...face, boardId: 'global' }),
      }, StarBoardPage))

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 30,
        locale: NS,
        label: () => t('panel'),
      }, StarBoardGlyph))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: GLOBAL_PANEL_ID,
        order: 31,
        locale: NS,
        label: () => t('panelGlobal'),
      }, StarBoardGlyph))

      ctx.effect(() => () => {
        try {
          const info = ctx.layout.panelInfo
          const snapshot = info && typeof info.getSnapshot === 'function' ? info.getSnapshot() : null
          if (snapshot && (snapshot.activePanelId === PANEL_ID || snapshot.activePanelId === GLOBAL_PANEL_ID)) {
            ctx.layout.selectPanel(null)
          }
        } catch (error) {
          ctx.logger?.warn?.('github star board: could not leave the panel on teardown', error)
        }
      }, 'github star board: leave owned panel')
    }

    return {
      inject: ['slots', 'locale', 'layout', 'connection'],
      apply,
    }
  },
})
