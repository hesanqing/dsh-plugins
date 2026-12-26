/* global window, document */
/**
 * Client half of the "Big Fat Fish & Skill console" bundle.
 *
 * Registers one additive entry in the left sidebar's global panel list
 * (`sidebar.panellist`) and its matching standalone page in the `main` slot.
 *
 * The upper half reads and writes the dsh-pet display configuration through
 * dsh-pet's own HTTP endpoints (`GET /dsh-pet-7340/config`,
 * `POST /dsh-pet-7340/pet-display`). Its single switch is deliberately
 * normalized: turning it on leaves exactly one pet displayed and only in the
 * web page; turning it off sets every pet to `none`.
 *
 * The lower half reads the current session's user-invocable Skill catalog with
 * the existing `skills/list` Remote (`ctx.remote.skills.list`). Nothing here
 * writes a Skill, loads Skill bodies, or adds a data source of its own.
 *
 * Nothing here replaces a shipped slot, reads another plugin's DOM, or appends
 * to document.body. The only persistent state is the dsh-pet display config
 * that dsh-pet itself owns.
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/view-30898c8f-5afa-4c78-9739-2395eb6a74c9',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = '@dsh-local/view-30898c8f-5afa-4c78-9739-2395eb6a74c9'
    const PANEL_ID = 'more-master-30898c8f'
    const SIDEBAR_ORDER = 40
    const PET_SEGMENT = '/dsh-pet-7340'
    const VALID_DISPLAYS = ['web', 'desktop', 'both', 'none']
    const POLL_MS = 2000
    const SESSION_SOURCE = 'moreMasterSkillCatalog'
    const MAX_SKILL_SEARCH_TERMS = 12

    const zh = {
      panel: '大肥鱼与 Skill 总控',
      title: '大肥鱼与 Skill 总控',
      subtitle: '一只大肥鱼，清楚可控；一库 Skill，随查随用。',
      back: '返回对话',
      fishKicker: '桌宠总控',
      fishTitle: '大肥鱼',
      countLabel: '当前数量',
      countUnit: '只',
      configured: '已配置 {count} 只',
      surfaces: '网页 {web} 处 · 桌面 {desktop} 处',
      statusRunning: '运行中',
      statusSleeping: '睡觉中',
      statusStopped: '已停止',
      statusMultiple: '多开中',
      statusUnavailable: '未检测到',
      statusNoPets: '未配置',
      statusError: '读取失败',
      statusLoading: '读取中…',
      switchOnHint: '打开：只启动一只',
      switchOffHint: '关闭：全部停掉',
      switchStartAria: '启动大肥鱼，只启动一只',
      switchStopAria: '停掉全部大肥鱼',
      switchBusy: '正在切换大肥鱼显示状态',
      hintOff: '打开后只显示一只大肥鱼（仅网页端），不会同时出现两只。',
      hintOne: '当前只显示一只大肥鱼。关闭开关会把它全部停掉。',
      hintMultiple: '当前有 {count} 只大肥鱼同时运行。关掉开关会全部停掉，再打开只启动一只。',
      hintSurfaces: '同一只大肥鱼同时在网页和桌面显示（共 {count} 处）。关掉开关再打开，只会保留网页端这一只。',
      hintUnavailable: '未检测到已启用的 dsh-pet 桌宠插件。安装并启用后，这里会显示大肥鱼的数量与状态。',
      hintNoPets: '桌宠配置里还没有大肥鱼可以启动。',
      hintError: '无法读取大肥鱼状态：{message}',
      unknownError: '未知错误',
      dismiss: '关闭',
      retry: '重试',
      refresh: '刷新',
      refreshing: '正在刷新…',
      activeNames: '正在运行：{names}',
      nameSep: '、',
      skillsTitle: 'Skill 库',
      skillsSubtitle: '当前会话可用的 Skill 及其用途，可按名称或用途搜索。',
      skillsCount: '共 {count} 个 Skill',
      skillsShown: '显示 {shown} / {total} 个',
      skillsSearchPlaceholder: '搜索 Skill 名称或用途…',
      skillsSearchLabel: '搜索 Skill 名称或用途',
      skillsClear: '清空搜索',
      skillsLoading: '正在读取 Skill 库…',
      skillsEmpty: '当前会话没有可用的 Skill。',
      skillsNoMatch: '没有找到匹配「{query}」的 Skill。',
      skillsError: '读取 Skill 库失败：{message}',
      skillsNoSession: '还没有可用的会话，暂时读不到会话的 Skill 目录。打开或新建一个会话后回到这里即可查看。',
      skillsRefreshAria: '刷新 Skill 库',
      skillsListAria: '当前会话可用的 Skill',
      skillsWhenToUse: '适用场景：{text}',
      skillsUserOnly: '仅手动调用',
      skillsNoDesc: '暂无说明。',
      footer: '大肥鱼开关只修改 dsh-pet 的显示位置，不会新增或删除宠物；Skill 库只读取当前会话的 Skill 目录，不会修改 Skill。',
    }

    const en = {
      panel: 'Big Fish & Skill console',
      title: 'Big Fish & Skill console',
      subtitle: 'One clear switch for Big Fat Fish, and one searchable library for every Skill.',
      back: 'Back to conversation',
      fishKicker: 'Desktop pet control',
      fishTitle: 'Big Fat Fish',
      countLabel: 'Current count',
      countUnit: 'fish',
      configured: '{count} configured',
      surfaces: 'Web {web} · Desktop {desktop}',
      statusRunning: 'Running',
      statusSleeping: 'Sleeping',
      statusStopped: 'Stopped',
      statusMultiple: 'Multiple running',
      statusUnavailable: 'Not detected',
      statusNoPets: 'Not configured',
      statusError: 'Read failed',
      statusLoading: 'Loading…',
      switchOnHint: 'On: start just one',
      switchOffHint: 'Off: stop them all',
      switchStartAria: 'Start Big Fat Fish; starts exactly one',
      switchStopAria: 'Stop all Big Fat Fish',
      switchBusy: 'Changing the Big Fat Fish display state',
      hintOff: 'Turning this on shows exactly one Big Fat Fish, in the web page only, so two never appear together.',
      hintOne: 'One Big Fat Fish is showing. Turning the switch off stops it completely.',
      hintMultiple: '{count} Big Fat Fish are running. Turn the switch off to stop all of them; turning it on again starts just one.',
      hintSurfaces: 'The same fish is shown in both the web page and on the desktop ({count} displays). Turn the switch off and on again to keep only the web one.',
      hintUnavailable: 'The dsh-pet desktop pet plugin is not installed or not enabled. Its count and status will appear here once it is.',
      hintNoPets: 'The pet configuration has no Big Fat Fish to start.',
      hintError: 'Could not read the Big Fat Fish state: {message}',
      unknownError: 'Unknown error',
      dismiss: 'Dismiss',
      retry: 'Retry',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      activeNames: 'Running: {names}',
      nameSep: ', ',
      skillsTitle: 'Skill library',
      skillsSubtitle: 'Skills available to the current session and what each one is for. Search by name or purpose.',
      skillsCount: '{count} Skills',
      skillsShown: 'Showing {shown} of {total}',
      skillsSearchPlaceholder: 'Search Skill names or purposes…',
      skillsSearchLabel: 'Search Skill names or purposes',
      skillsClear: 'Clear search',
      skillsLoading: 'Loading the Skill library…',
      skillsEmpty: 'The current session has no available Skills.',
      skillsNoMatch: 'No Skill matches “{query}”.',
      skillsError: 'Could not read the Skill library: {message}',
      skillsNoSession: 'No session is available yet, so the session Skill catalog cannot be read. Open or start a conversation, then come back here.',
      skillsRefreshAria: 'Refresh the Skill library',
      skillsListAria: 'Skills available to the current session',
      skillsWhenToUse: 'Use when: {text}',
      skillsUserOnly: 'Manual use only',
      skillsNoDesc: 'No description.',
      footer: 'The Big Fat Fish switch only changes dsh-pet display settings; it never adds or deletes a pet. The Skill library only reads the current session’s Skill catalog and never modifies a Skill.',
    }

    const CSS_TEXT = `
.fms-page {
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
.fms-page *, .fms-page *::before, .fms-page *::after { box-sizing: border-box; }
.fms-inner { width: 100%; max-width: 980px; margin: 0 auto; }
.fms-header {
  display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between;
  gap: 12px 24px; padding-top: 28px; margin-bottom: 16px;
}
[data-platform='darwin'] .fms-header { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.fms-heading { min-width: 0; flex: 1 1 320px; }
.fms-titleRow { display: flex; align-items: center; gap: 8px; margin: 0; }
.fms-titleIcon { flex: none; color: var(--dsw-alias-brand-primary); }
.fms-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.fms-subtitle { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.fms-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 2px; }
.fms-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 32px; padding: 5px 12px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; font-weight: 500; line-height: 20px; cursor: pointer;
  white-space: nowrap;
  transition: background-color .12s ease, border-color .12s ease, color .12s ease;
}
.fms-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.fms-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.fms-btn:disabled { opacity: .55; cursor: default; }
.fms-btnSmall { min-height: 28px; padding: 3px 10px; font-size: 12px; flex: none; }
.fms-spin { display: inline-flex; flex: none; width: 14px; height: 14px; animation: fms-rotate .9s linear infinite; }
.fms-spin svg { display: block; }
@keyframes fms-rotate { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .fms-spin { animation: none; } }

.fms-fishCard {
  position: relative; overflow: hidden; margin: 0 0 24px; padding: 20px 22px 18px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px;
  background: var(--dsw-alias-bg-layer-1);
}
.fms-fishCard::after {
  content: ''; position: absolute; right: -70px; top: -90px; width: 240px; height: 240px;
  border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle at center,
    color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent) 0%,
    transparent 68%);
}
.fms-fishBody { position: relative; z-index: 1; min-width: 0; }
.fms-cardHead {
  display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px 20px;
}
.fms-kicker {
  display: block; margin-bottom: 2px; font-size: 11px; line-height: 16px;
  letter-spacing: .06em; text-transform: uppercase; color: var(--dsw-alias-label-secondary);
}
.fms-cardTitle { margin: 0; font-size: 18px; line-height: 26px; font-weight: 600; }
.fms-switchWrap { display: flex; align-items: center; gap: 10px; padding-top: 2px; }
.fms-switch {
  position: relative; flex: none; width: 44px; height: 26px; padding: 0;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2); cursor: pointer;
  transition: background-color .16s ease, border-color .16s ease;
}
.fms-switch[aria-checked='true'] {
  background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary);
}
.fms-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.fms-switch:disabled { opacity: .55; cursor: default; }
.fms-switchThumb {
  position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%;
  background: var(--dsw-alias-bg-base);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 22%, transparent);
  transition: transform .16s ease;
}
.fms-switch[aria-checked='true'] .fms-switchThumb { transform: translateX(18px); }
@media (prefers-reduced-motion: reduce) { .fms-switch, .fms-switchThumb { transition: none; } }
.fms-switchHint { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }

.fms-stats { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px 28px; margin-top: 16px; }
.fms-countBlock { flex: none; min-width: 140px; }
.fms-countLabel { display: block; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.fms-countRow { display: flex; align-items: baseline; gap: 6px; margin-top: 2px; }
.fms-countNum {
  font-size: 40px; line-height: 44px; font-weight: 600; letter-spacing: -.03em;
  font-variant-numeric: tabular-nums;
}
.fms-countUnit { font-size: 13px; color: var(--dsw-alias-label-secondary); }
.fms-statusBlock { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding-bottom: 3px; }
.fms-statusChip {
  display: inline-flex; align-items: center; gap: 7px; align-self: flex-start;
  min-height: 26px; padding: 2px 10px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px; background: var(--dsw-alias-bg-layer-2);
  font-size: 12px; line-height: 18px; font-weight: 500; white-space: nowrap;
}
.fms-statusDot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.fms-statusChip[data-tone='success'] .fms-statusDot { background: var(--dsw-alias-state-success-primary); }
.fms-statusChip[data-tone='warn'] .fms-statusDot { background: var(--dsw-alias-state-warn-primary); }
.fms-statusChip[data-tone='error'] .fms-statusDot { background: var(--dsw-alias-state-error-primary); }
.fms-surfaceText { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; font-variant-numeric: tabular-nums; }
.fms-hint { margin: 14px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.fms-activeNames { margin: 6px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.fms-notice {
  display: flex; align-items: flex-start; flex-wrap: wrap; justify-content: space-between; gap: 8px;
  margin: 14px 0 0; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px; background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px;
}
.fms-notice[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l1));
  color: var(--dsw-alias-label-primary);
}
.fms-notice[data-tone='error'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l1));
  color: var(--dsw-alias-label-primary);
}
.fms-noticeMain { flex: 1 1 220px; min-width: 0; overflow-wrap: anywhere; }
.fms-noticeActions { display: flex; flex: none; align-items: center; gap: 6px; }

.fms-skills { margin-top: 2px; }
.fms-skillsHead {
  display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between;
  gap: 10px 18px; margin-bottom: 12px;
}
.fms-sectionTitle {
  display: flex; align-items: center; gap: 8px; margin: 0;
  font-size: 16px; line-height: 24px; font-weight: 600;
}
.fms-sectionIcon { flex: none; color: var(--dsw-alias-brand-primary); }
.fms-sectionSubtitle { margin: 3px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.fms-skillsTools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.fms-countBadge {
  display: inline-flex; align-items: center; min-height: 28px; padding: 3px 10px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary);
  font-size: 12px; line-height: 18px; white-space: nowrap; font-variant-numeric: tabular-nums;
}
.fms-searchRow {
  display: flex; align-items: center; gap: 8px; margin-bottom: 12px;
  padding: 5px 10px 5px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color .12s ease;
}
.fms-searchRow:focus-within {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l2));
}
.fms-searchIcon { flex: none; display: inline-flex; color: var(--dsw-alias-label-secondary); }
.fms-searchInput {
  flex: 1 1 auto; min-width: 0; padding: 4px 0; border: 0; outline: none;
  background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; line-height: 20px;
}
.fms-searchInput::placeholder { color: var(--dsw-alias-label-secondary); opacity: .85; }
.fms-searchInput::-webkit-search-cancel-button { display: none; }
.fms-searchClear {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 16px; line-height: 1; cursor: pointer;
}
.fms-searchClear:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.fms-searchClear:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.fms-searchCount { flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }

.fms-skillGrid {
  list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 10px; margin: 0; padding: 0;
}
.fms-skill {
  display: flex; flex-direction: column; gap: 6px; min-width: 0;
  padding: 13px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color .12s ease, background-color .12s ease;
}
.fms-skill:hover { border-color: var(--dsw-alias-border-l2); }
.fms-skillHead { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-width: 0; }
.fms-skillGlyph { flex: none; display: inline-flex; color: var(--dsw-alias-brand-primary); }
.fms-skillName {
  margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 13px; line-height: 20px; font-weight: 600; overflow-wrap: anywhere;
}
.fms-tag {
  flex: none; margin-left: auto; padding: 1px 7px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
  font-size: 10px; line-height: 16px; white-space: nowrap;
}
.fms-skillDesc {
  margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere; white-space: pre-wrap;
}
.fms-skillWhen {
  margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary);
  opacity: .92; overflow-wrap: anywhere;
}

.fms-loading {
  display: flex; align-items: center; gap: 10px; padding: 22px 16px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary);
  font-size: 13px; line-height: 20px;
}
.fms-empty {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 24px 16px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px;
  color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; text-align: center;
}
.fms-emptyText { margin: 0; max-width: 560px; overflow-wrap: anywhere; }
.fms-footNote {
  margin: 18px 0 0; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; overflow-wrap: anywhere;
}
.fms-sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%);
  white-space: nowrap; border: 0;
}
@media (max-width: 640px) {
  .fms-header { padding-top: 20px; }
  .fms-fishCard { padding: 16px; border-radius: 14px; }
  .fms-countNum { font-size: 34px; line-height: 38px; }
  .fms-switchWrap { width: 100%; justify-content: flex-start; }
  .fms-skillGrid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 460px) {
  .fms-searchCount { display: none; }
}
`

    // ---------------------------------------------------------------------
    // Small value helpers
    // ---------------------------------------------------------------------

    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value)
    }

    function messageOf(error) {
      if (error && typeof error.message === 'string' && error.message !== '') return error.message
      if (typeof error === 'string' && error !== '') return error
      return ''
    }

    function abortError() {
      const error = new Error('aborted')
      error.name = 'AbortError'
      return error
    }

    function isAborted(signal, error) {
      return Boolean((signal && signal.aborted) || (error && error.name === 'AbortError'))
    }

    // ---------------------------------------------------------------------
    // dsh-pet display configuration (its own HTTP routes)
    // ---------------------------------------------------------------------

    const PET_ROUTE = (function () {
      let prefix = ''
      try {
        const url = new URL(document.baseURI)
        prefix = url.pathname.replace(/\/+$/, '')
      } catch {
        prefix = ''
      }
      return prefix + PET_SEGMENT
    })()

    /**
     * Flatten the merged dsh-pet config into the pets this page can control.
     * Returns null when the payload does not look like a dsh-pet config at all.
     */
    function collectPets(merged) {
      if (!isRecord(merged)) return null
      let sawPetsArray = false
      const pets = []
      const seen = new Set()
      for (const entry of Object.keys(merged)) {
        const conf = merged[entry]
        if (!isRecord(conf) || !Array.isArray(conf.pets)) continue
        sawPetsArray = true
        for (const raw of conf.pets) {
          if (!isRecord(raw)) continue
          const id = typeof raw.id === 'string' && raw.id !== '' ? raw.id : null
          if (id === null || seen.has(id)) continue
          seen.add(id)
          const displayRaw = typeof raw.display === 'string' ? raw.display : ''
          const display = VALID_DISPLAYS.indexOf(displayRaw) >= 0 ? displayRaw : 'both'
          const name = typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name.trim() : id
          pets.push({ id, name, display, entry })
        }
      }
      return sawPetsArray ? pets : null
    }

    async function fetchPetSnapshot() {
      let response
      try {
        response = await fetch(PET_ROUTE + '/config', { cache: 'no-store', credentials: 'same-origin' })
      } catch (error) {
        return { kind: 'error', message: messageOf(error) }
      }
      if (response.status === 404) return { kind: 'unavailable', message: 'HTTP 404' }
      if (!response.ok) return { kind: 'error', message: 'HTTP ' + response.status }
      let body
      try {
        body = await response.json()
      } catch {
        return { kind: 'unavailable', message: 'response is not JSON' }
      }
      if (!isRecord(body)) return { kind: 'unavailable', message: 'unexpected response' }
      if (body.ok === false) {
        return { kind: 'error', message: typeof body.reason === 'string' && body.reason !== '' ? body.reason : 'config failed' }
      }
      const pets = collectPets(body)
      if (pets === null) return { kind: 'unavailable', message: 'no pet config in response' }
      return { kind: 'ok', pets }
    }

    async function postPetDisplay(id, display) {
      const response = await fetch(PET_ROUTE + '/pet-display', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, display }),
      })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      let body
      try {
        body = await response.json()
      } catch {
        throw new Error('response is not JSON')
      }
      if (isRecord(body) && body.ok === false) {
        throw new Error(typeof body.reason === 'string' && body.reason !== '' ? body.reason : 'request rejected')
      }
      return body
    }

    /** Prefer the shipped `main` pet; otherwise the first pet in config order. */
    function chooseStartTarget(pets) {
      for (const pet of pets) if (pet.id === 'main') return pet
      return pets.length > 0 ? pets[0] : null
    }

    /**
     * Apply the one-switch rule.
     * - turnOn: stop every other displayed pet first, then show the chosen one
     *   with `display: 'web'` (one pet, one visible surface).
     * - turnOff: set every displayed pet to `display: 'none'`.
     * Stop-all keeps attempting the remaining pets after a failure so it is not
     * stopped half way by one bad entry; turning on aborts before the target is
     * shown if any other pet could not be stopped first.
     */
    async function controlPets(pets, turnOn) {
      if (!turnOn) {
        const failures = []
        for (const pet of pets) {
          if (pet.display === 'none') continue
          try {
            await postPetDisplay(pet.id, 'none')
          } catch (error) {
            failures.push(pet.name + ': ' + messageOf(error))
          }
        }
        if (failures.length > 0) throw new Error(failures.join('; '))
        return
      }
      const target = chooseStartTarget(pets)
      if (target === null) throw new Error('no pets to start')
      for (const pet of pets) {
        if (pet.id === target.id || pet.display === 'none') continue
        await postPetDisplay(pet.id, 'none')
      }
      if (target.display !== 'web') await postPetDisplay(target.id, 'web')
    }

    // ---------------------------------------------------------------------
    // Skill catalog (existing skills/list Remote of the current session)
    // ---------------------------------------------------------------------

    function normalizeSkills(raw) {
      const out = []
      const seen = new Set()
      if (!Array.isArray(raw)) return out
      for (const item of raw) {
        if (!isRecord(item)) continue
        const name = typeof item.name === 'string' ? item.name : ''
        if (name === '' || seen.has(name)) continue
        seen.add(name)
        out.push({
          name,
          description: typeof item.description === 'string' ? item.description : '',
          whenToUse: typeof item.whenToUse === 'string' ? item.whenToUse : '',
          path: typeof item.path === 'string' ? item.path : '',
          modelInvocable: item.modelInvocable !== false,
        })
      }
      return out
    }

    function queryTerms(query) {
      const text = String(query == null ? '' : query).trim().toLowerCase()
      if (text === '') return []
      return text.split(/\s+/).filter(Boolean).slice(0, MAX_SKILL_SEARCH_TERMS)
    }

    function filterSkills(skills, terms) {
      if (terms.length === 0) return skills
      return skills.filter((skill) => {
        const haystack = (skill.name + ' ' + skill.description + ' ' + skill.whenToUse + ' ' + skill.path).toLowerCase()
        for (const term of terms) if (haystack.indexOf(term) < 0) return false
        return true
      })
    }

    // ---------------------------------------------------------------------
    // Presentational glyphs
    // ---------------------------------------------------------------------

    function FishGlyph(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 18 18', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round', strokeLinejoin: 'round',
        className: props.className, 'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M1.4 10.8c1.3-2.5 3.6-3.9 6-3.9 1.7 0 3.1.6 4.3 1.7l1.4-1.3v7l-1.4-1.3c-1.2 1.1-2.6 1.7-4.3 1.7-2.4 0-4.7-1.4-6-3.9Z' }),
        h('circle', { cx: 4.9, cy: 9.9, r: 0.88, fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M9.2 1.1l.64 1.94 1.94.64-1.94.64-.64 1.94-.64-1.94-1.94-.64 1.94-.64Z', fill: 'currentColor', stroke: 'none' }),
      )
    }

    function SparkGlyph(props) {
      const size = typeof props.size === 'number' ? props.size : 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'currentColor',
        className: props.className, 'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M8 1.2l1.5 4.3 4.3 1.5-4.3 1.5L8 12.8 6.5 8.5 2.2 7l4.3-1.5Z' }),
      )
    }

    function SearchGlyph(props) {
      const size = typeof props.size === 'number' ? props.size : 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
        className: props.className, 'aria-hidden': true, focusable: 'false',
      },
        h('circle', { cx: 7, cy: 7, r: 4.3 }),
        h('path', { d: 'M10.2 10.2L14 14' }),
      )
    }

    function Spinner() {
      return h('span', { className: 'fms-spin', 'aria-hidden': true },
        h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none' },
          h('circle', {
            cx: 8, cy: 8, r: 6, stroke: 'currentColor', strokeWidth: 2,
            strokeDasharray: '20 16', strokeLinecap: 'round',
          }),
        ),
      )
    }

    function SkillCard(props) {
      const { skill, t } = props
      return h('li', { className: 'fms-skill' },
        h('div', { className: 'fms-skillHead' },
          h('span', { className: 'fms-skillGlyph' }, h(SparkGlyph, { size: 13 })),
          h('h3', { className: 'fms-skillName' }, skill.name),
          skill.modelInvocable === false
            ? h('span', { className: 'fms-tag' }, t('skillsUserOnly'))
            : null,
        ),
        h('p', { className: 'fms-skillDesc' }, skill.description !== '' ? skill.description : t('skillsNoDesc')),
        skill.whenToUse !== ''
          ? h('p', { className: 'fms-skillWhen' }, t('skillsWhenToUse', { text: skill.whenToUse }))
          : null,
      )
    }

    /** Sidebar panel icon; receives the sidebar's `size` and `active` owner props. */
    function MasterGlyph(props) {
      const edge = props && typeof props.size === 'number' ? props.size : 16
      return h(FishGlyph, { size: edge })
    }

    // ---------------------------------------------------------------------
    // The page
    // ---------------------------------------------------------------------

    function MasterPage(props) {
      const { t, closePanel, face } = props

      const [petState, setPetState] = useState({ phase: 'loading', pets: [], message: '', sleeping: {} })
      const [busy, setBusy] = useState(false)
      const [actionError, setActionError] = useState(null)
      const [query, setQuery] = useState('')
      // Pin the first session id we can read: while this page is open there is
      // no conversation selected, so later list updates must not move the
      // Skill catalog to a different session.
      const [sessionId, setSessionId] = useState(() => (
        face && typeof face.readSessionId === 'function' ? face.readSessionId() : null
      ))
      const [skills, setSkills] = useState([])
      const [skillsLoading, setSkillsLoading] = useState(true)
      const [skillsError, setSkillsError] = useState(null)
      const [skillsReloadKey, setSkillsReloadKey] = useState(0)

      const busyRef = useRef(false)
      const mountedRef = useRef(true)

      useEffect(() => {
        mountedRef.current = true
        return () => { mountedRef.current = false }
      }, [])

      const applyPetResult = useCallback((result) => {
        if (!mountedRef.current) return
        if (result.kind === 'ok') {
          let sleeping = {}
          try {
            const read = face && face.readSleepingMap
            if (typeof read === 'function') sleeping = read() || {}
          } catch { sleeping = {} }
          setPetState({ phase: 'ok', pets: result.pets, message: '', sleeping })
        } else if (result.kind === 'unavailable') {
          setPetState({ phase: 'unavailable', pets: [], message: result.message || '', sleeping: {} })
        } else {
          setPetState({ phase: 'error', pets: [], message: result.message || '', sleeping: {} })
        }
      }, [face])

      const refreshPets = useCallback(async () => {
        const result = await fetchPetSnapshot()
        applyPetResult(result)
        return result
      }, [applyPetResult])

      // Poll the pet configuration and the preferred session id while mounted.
      useEffect(() => {
        let cancelled = false
        let tickBusy = false
        const tick = async () => {
          if (cancelled || tickBusy) return
          tickBusy = true
          try {
            if (!busyRef.current && document.visibilityState !== 'hidden') {
              const result = await fetchPetSnapshot()
              if (!cancelled) applyPetResult(result)
            }
            if (!cancelled) {
              const next = face && typeof face.readSessionId === 'function' ? face.readSessionId() : null
              if (next) setSessionId((previous) => (previous === null ? next : previous))
            }
          } catch {
            // A failed poll is shown by the next fetch result; never throw from the timer.
          } finally {
            tickBusy = false
          }
        }
        void tick()
        const timer = setInterval(() => { void tick() }, POLL_MS)
        const onVisible = () => { if (document.visibilityState === 'visible') void tick() }
        document.addEventListener('visibilitychange', onVisible)
        window.addEventListener('focus', onVisible)
        return () => {
          cancelled = true
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
          window.removeEventListener('focus', onVisible)
        }
      }, [applyPetResult, face])

      // Read the Skill catalog for the selected session; a refresh or a changed
      // session aborts the previous read and starts a new one.
      useEffect(() => {
        if (!sessionId) {
          setSkills([])
          setSkillsError({ code: 'no-session', message: '' })
          setSkillsLoading(false)
          return undefined
        }
        const controller = new AbortController()
        let alive = true
        setSkillsLoading(true)
        setSkillsError(null)
        Promise.resolve()
          .then(() => face.loadSkills(sessionId, controller.signal))
          .then((result) => {
            if (!alive) return
            if (result && result.ok === true) {
              setSkills(Array.isArray(result.skills) ? result.skills : [])
              setSkillsError(null)
            } else if (!result || result.code !== 'aborted') {
              setSkillsError({
                code: result && result.code ? result.code : 'error',
                message: result && result.message ? result.message : '',
              })
            }
            setSkillsLoading(false)
          }, (error) => {
            if (!alive) return
            if (!isAborted(controller.signal, error)) {
              setSkillsError({ code: 'error', message: messageOf(error) })
            }
            setSkillsLoading(false)
          })
        return () => {
          alive = false
          controller.abort()
        }
      }, [sessionId, skillsReloadKey, face])

      const refreshSkills = useCallback(() => {
        setSkillsReloadKey((key) => key + 1)
      }, [])

      const dismissActionError = useCallback(() => { setActionError(null) }, [])

      const phase = petState.phase
      const pets = petState.pets
      const activePets = pets.filter((pet) => pet.display !== 'none')
      const activeCount = activePets.length
      let webCount = 0
      let desktopCount = 0
      for (const pet of pets) {
        if (pet.display === 'web' || pet.display === 'both') webCount += 1
        if (pet.display === 'desktop' || pet.display === 'both') desktopCount += 1
      }
      const surfaces = webCount + desktopCount
      const on = activeCount > 0
      const sleepingNow = activeCount === 1 && Boolean(petState.sleeping && petState.sleeping[activePets[0].id])

      let tone = 'idle'
      let statusText = t('statusStopped')
      let countText = String(activeCount)
      if (phase === 'loading') {
        countText = '—'
        statusText = t('statusLoading')
      } else if (phase === 'unavailable') {
        tone = 'idle'
        countText = '—'
        statusText = t('statusUnavailable')
      } else if (phase === 'error') {
        tone = 'error'
        countText = '—'
        statusText = t('statusError')
      } else if (pets.length === 0) {
        tone = 'idle'
        countText = '0'
        statusText = t('statusNoPets')
      } else if (activeCount === 0) {
        tone = 'idle'
        statusText = t('statusStopped')
      } else if (activeCount >= 2) {
        tone = 'warn'
        statusText = t('statusMultiple')
      } else if (sleepingNow) {
        tone = 'success'
        statusText = t('statusSleeping')
      } else {
        tone = 'success'
        statusText = t('statusRunning')
      }

      const switchDisabled = busy || phase !== 'ok' || pets.length === 0
      const showSwitchHint = phase === 'ok' && pets.length > 0
      const switchLabel = busy
        ? t('switchBusy')
        : (on ? t('switchStopAria') : t('switchStartAria'))

      async function handleToggle() {
        if (busyRef.current) return
        if (petState.phase !== 'ok' || petState.pets.length === 0) return
        const snapshot = petState.pets
        const turnOn = snapshot.every((pet) => pet.display === 'none')
        busyRef.current = true
        setBusy(true)
        setActionError(null)
        try {
          await controlPets(snapshot, turnOn)
        } catch (error) {
          if (mountedRef.current) setActionError(messageOf(error) || t('unknownError'))
        } finally {
          try {
            const result = await fetchPetSnapshot()
            applyPetResult(result)
          } catch { /* the next poll / manual retry re-reads the state */ }
          busyRef.current = false
          if (mountedRef.current) setBusy(false)
        }
      }

      let hint = null
      let hintTone = 'plain'
      if (phase === 'unavailable') {
        hint = t('hintUnavailable')
      } else if (phase === 'ok') {
        if (pets.length === 0) {
          hint = t('hintNoPets')
        } else if (activeCount === 0) {
          hint = t('hintOff')
        } else if (activeCount >= 2) {
          hint = t('hintMultiple', { count: activeCount })
          hintTone = 'warn'
        } else if (surfaces > 1) {
          hint = t('hintSurfaces', { count: surfaces })
          hintTone = 'warn'
        } else {
          hint = t('hintOne')
        }
      }

      const petNotice = phase === 'error'
        ? h('div', { className: 'fms-notice', 'data-tone': 'error', role: 'alert' },
            h('div', { className: 'fms-noticeMain' }, t('hintError', { message: petState.message || t('unknownError') })),
            h('div', { className: 'fms-noticeActions' },
              h('button', {
                type: 'button', className: 'fms-btn fms-btnSmall',
                onClick: () => { void refreshPets() },
              }, t('retry')),
            ),
          )
        : null

      const actionNotice = actionError === null
        ? null
        : h('div', { className: 'fms-notice', 'data-tone': 'error', role: 'alert' },
            h('div', { className: 'fms-noticeMain' }, actionError),
            h('div', { className: 'fms-noticeActions' },
              h('button', {
                type: 'button', className: 'fms-btn fms-btnSmall',
                onClick: dismissActionError,
              }, t('dismiss')),
            ),
          )

      const hintNode = hint === null
        ? null
        : hintTone === 'warn'
          ? h('div', { className: 'fms-notice', 'data-tone': 'warn', role: 'status' },
              h('div', { className: 'fms-noticeMain' }, hint),
            )
          : h('p', { className: 'fms-hint' }, hint)

      const surfaceNode = phase === 'ok' && pets.length > 0
        ? h('p', { className: 'fms-surfaceText' },
            t('surfaces', { web: webCount, desktop: desktopCount }) + ' · ' + t('configured', { count: pets.length }),
          )
        : null

      const namesNode = phase === 'ok' && activeCount > 0
        ? h('p', { className: 'fms-activeNames' },
            t('activeNames', { names: activePets.map((pet) => pet.name).join(t('nameSep')) }),
          )
        : null

      const terms = queryTerms(query)
      const trimmedQuery = String(query).trim()
      const filteredSkills = filterSkills(skills, terms)

      let skillsBody = null
      if (skillsError && skillsError.code === 'no-session') {
        skillsBody = h('div', { className: 'fms-empty', role: 'status' },
          h('p', { className: 'fms-emptyText' }, t('skillsNoSession')),
        )
      } else if (skillsLoading && skills.length === 0) {
        skillsBody = h('div', { className: 'fms-loading', role: 'status' },
          h(Spinner),
          h('span', null, t('skillsLoading')),
        )
      } else if (skillsError && skills.length === 0) {
        skillsBody = h('div', { className: 'fms-notice', 'data-tone': 'error', role: 'alert' },
          h('div', { className: 'fms-noticeMain' },
            t('skillsError', { message: skillsError.message || t('unknownError') }),
          ),
          h('div', { className: 'fms-noticeActions' },
            h('button', {
              type: 'button', className: 'fms-btn fms-btnSmall',
              onClick: refreshSkills,
            }, t('retry')),
          ),
        )
      } else if (skills.length === 0) {
        skillsBody = h('div', { className: 'fms-empty', role: 'status' },
          h('p', { className: 'fms-emptyText' }, t('skillsEmpty')),
        )
      } else if (filteredSkills.length === 0) {
        skillsBody = h('div', { className: 'fms-empty', role: 'status' },
          h('p', { className: 'fms-emptyText' }, t('skillsNoMatch', { query: trimmedQuery })),
          h('button', {
            type: 'button', className: 'fms-btn fms-btnSmall',
            onClick: () => setQuery(''),
          }, t('skillsClear')),
        )
      } else {
        skillsBody = h('ul', { className: 'fms-skillGrid', 'aria-label': t('skillsListAria') },
          filteredSkills.map((skill) => h(SkillCard, { key: skill.name, skill, t })),
        )
      }

      const skillsErrorNotice = skillsError && skillsError.code !== 'no-session' && skills.length > 0
        ? h('div', { className: 'fms-notice', 'data-tone': 'error', role: 'alert' },
            h('div', { className: 'fms-noticeMain' },
              t('skillsError', { message: skillsError.message || t('unknownError') }),
            ),
            h('div', { className: 'fms-noticeActions' },
              h('button', {
                type: 'button', className: 'fms-btn fms-btnSmall',
                onClick: refreshSkills,
              }, t('retry')),
            ),
          )
        : null

      const showSkillCounts = skills.length > 0 || (!skillsLoading && !skillsError)
      const skillsCountBadge = showSkillCounts
        ? h('span', { className: 'fms-countBadge' }, t('skillsCount', { count: skills.length }))
        : null

      const refreshing = skillsLoading && skills.length > 0

      return h('div', { className: 'fms-page', 'data-fish-master-page': 'true' },
        h('style', { dangerouslySetInnerHTML: { __html: CSS_TEXT } }),
        h('div', { className: 'fms-inner' },
          h('header', { className: 'fms-header' },
            h('div', { className: 'fms-heading' },
              h('div', { className: 'fms-titleRow' },
                h(FishGlyph, { size: 24, className: 'fms-titleIcon' }),
                h('h1', { className: 'fms-title' }, t('title')),
              ),
              h('p', { className: 'fms-subtitle' }, t('subtitle')),
            ),
            h('div', { className: 'fms-actions' },
              h('button', {
                type: 'button', className: 'fms-btn',
                onClick: closePanel,
              }, t('back')),
            ),
          ),

          h('section', { className: 'fms-fishCard', 'aria-labelledby': 'fms-fish-title' },
            h('div', { className: 'fms-fishBody' },
              h('div', { className: 'fms-cardHead' },
                h('div', null,
                  h('span', { className: 'fms-kicker' }, t('fishKicker')),
                  h('h2', { id: 'fms-fish-title', className: 'fms-cardTitle' }, t('fishTitle')),
                ),
                h('div', { className: 'fms-switchWrap' },
                  h('button', {
                    type: 'button',
                    role: 'switch',
                    className: 'fms-switch',
                    'aria-checked': on ? 'true' : 'false',
                    'aria-label': switchLabel,
                    'aria-busy': busy ? 'true' : undefined,
                    title: switchLabel,
                    disabled: switchDisabled,
                    onClick: () => { void handleToggle() },
                  },
                    h('span', { className: 'fms-switchThumb', 'aria-hidden': 'true' }),
                  ),
                  showSwitchHint
                    ? h('span', { className: 'fms-switchHint', 'aria-hidden': 'true' },
                        on ? t('switchOffHint') : t('switchOnHint'),
                      )
                    : null,
                ),
              ),
              h('div', { className: 'fms-stats' },
                h('div', { className: 'fms-countBlock' },
                  h('span', { className: 'fms-countLabel' }, t('countLabel')),
                  h('div', { className: 'fms-countRow' },
                    h('span', { className: 'fms-countNum', 'data-testid': 'fish-count' }, countText),
                    h('span', { className: 'fms-countUnit' }, t('countUnit')),
                  ),
                ),
                h('div', { className: 'fms-statusBlock' },
                  h('span', { className: 'fms-statusChip', 'data-tone': tone },
                    h('span', { className: 'fms-statusDot', 'aria-hidden': 'true' }),
                    statusText,
                  ),
                  surfaceNode,
                ),
              ),
              namesNode,
              petNotice,
              hintNode,
              actionNotice,
            ),
          ),

          h('section', { className: 'fms-skills', 'aria-labelledby': 'fms-skills-title' },
            h('div', { className: 'fms-skillsHead' },
              h('div', null,
                h('h2', { id: 'fms-skills-title', className: 'fms-sectionTitle' },
                  h('span', { className: 'fms-sectionIcon' }, h(SparkGlyph, { size: 16 })),
                  t('skillsTitle'),
                ),
                h('p', { className: 'fms-sectionSubtitle' }, t('skillsSubtitle')),
              ),
              h('div', { className: 'fms-skillsTools' },
                skillsCountBadge,
                h('button', {
                  type: 'button', className: 'fms-btn fms-btnSmall',
                  'aria-label': t('skillsRefreshAria'),
                  title: t('skillsRefreshAria'),
                  disabled: skillsLoading,
                  onClick: refreshSkills,
                },
                  refreshing ? h(Spinner) : null,
                  refreshing ? t('refreshing') : t('refresh'),
                ),
              ),
            ),
            skills.length > 0
              ? h('div', { className: 'fms-searchRow' },
                  h('span', { className: 'fms-searchIcon' }, h(SearchGlyph, { size: 14 })),
                  h('input', {
                    className: 'fms-searchInput',
                    type: 'search',
                    value: query,
                    placeholder: t('skillsSearchPlaceholder'),
                    'aria-label': t('skillsSearchLabel'),
                    autoComplete: 'off',
                    spellCheck: false,
                    onChange: (event) => setQuery(event.target.value),
                    onKeyDown: (event) => {
                      if (event.key === 'Escape' && query !== '') {
                        event.preventDefault()
                        setQuery('')
                      }
                    },
                  }),
                  query !== ''
                    ? h('button', {
                        type: 'button', className: 'fms-searchClear',
                        'aria-label': t('skillsClear'), title: t('skillsClear'),
                        onClick: () => setQuery(''),
                      }, '×')
                    : null,
                  h('span', { className: 'fms-searchCount', 'aria-live': 'polite' },
                    t('skillsShown', { shown: filteredSkills.length, total: skills.length }),
                  ),
                )
              : null,
            skillsErrorNotice,
            skillsBody,
          ),

          h('p', { className: 'fms-footNote' }, t('footer')),
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Client plugin body
    // ---------------------------------------------------------------------

    function readSessionIdFrom(ctx) {
      try {
        const sessions = ctx.sessions || (ctx.get ? ctx.get('sessions') : undefined)
        const store = sessions && sessions.list
        const state = store && typeof store.getSnapshot === 'function' ? store.getSnapshot() : null
        if (!isRecord(state) || !isRecord(state.byId)) return null
        const rows = []
        for (const key of Object.keys(state.byId)) {
          const row = state.byId[key]
          if (isRecord(row) && typeof row.id === 'string') rows.push(row)
        }
        // 1. The conversation currently retained by the main view, when present.
        for (const row of rows) {
          if (isRecord(row.retainedBy) && Number(row.retainedBy.mainView) > 0) return row.id
        }
        // 2. Otherwise the most recently updated top-level session in the host list.
        const ids = Array.isArray(state.ids) ? state.ids : []
        const top = rows.filter((row) => !row.parentId && (ids.length === 0 || ids.indexOf(row.id) >= 0))
        top.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
        if (top.length > 0) return top[0].id
        return ids.length > 0 && typeof ids[0] === 'string' ? ids[0] : null
      } catch {
        return null
      }
    }

    /** Read-only view of dsh-pet's same-page sleep leaves, when that older/newer service exists. */
    function readSleepingMapFrom(ctx) {
      try {
        const service = ctx.get ? ctx.get('petApi7340') : undefined
        if (!service || typeof service.getState !== 'function') return {}
        const state = service.getState()
        if (!isRecord(state) || !isRecord(state.pets)) return {}
        const sleeping = {}
        for (const id of Object.keys(state.pets)) {
          const entry = state.pets[id]
          const leaf = isRecord(entry) && isRecord(entry.sleep) ? entry.sleep : null
          const data = leaf && isRecord(leaf.data) ? leaf.data : null
          if (data && data.sleeping === true) sleeping[id] = true
        }
        return sleeping
      } catch {
        return {}
      }
    }

    async function loadSkillsFrom(ctx, sessionId, signal) {
      if (!sessionId) return { ok: false, code: 'no-session', message: '' }
      const sessions = ctx.sessions || (ctx.get ? ctx.get('sessions') : undefined)
      const remote = ctx.remote || (ctx.get ? ctx.get('remote') : undefined)
      const skillsRemote = remote && remote.skills ? remote.skills : null
      if (!sessions || typeof sessions.using !== 'function' || !skillsRemote || typeof skillsRemote.list !== 'function') {
        return { ok: false, code: 'unavailable', message: '' }
      }
      try {
        if (signal && signal.aborted) throw abortError()
        const raw = await sessions.using(sessionId, { source: SESSION_SOURCE, signal }, async (reference) => {
          if (signal && signal.aborted) throw abortError()
          const snapshot = reference.binding.session.getSnapshot()
          if (!snapshot || snapshot.openState !== 'open') {
            const openError = snapshot && snapshot.openError
            throw new Error(openError && openError.message ? openError.message : 'session is not open')
          }
          const result = await skillsRemote.list({ sessionId }, signal)
          if (!result || result.ok !== true) {
            const failure = result && result.error
            throw new Error(failure ? String(failure.code || 'error') + ': ' + String(failure.message || '') : 'skills/list failed')
          }
          return result.value && Array.isArray(result.value.skills) ? result.value.skills : []
        })
        if (signal && signal.aborted) throw abortError()
        return { ok: true, skills: normalizeSkills(raw) }
      } catch (error) {
        if (isAborted(signal, error)) return { ok: false, code: 'aborted', message: '' }
        return { ok: false, code: 'error', message: messageOf(error) }
      }
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'more master: dictionaries')
      const t = ctx.locale.bind(NS)

      const face = {
        closePanel: () => {
          try {
            ctx.layout.selectPanel(null)
          } catch (error) {
            ctx.logger?.warn?.('more master: could not return to the conversation', error)
          }
        },
        readSessionId: () => readSessionIdFrom(ctx),
        readSleepingMap: () => readSleepingMapFrom(ctx),
        loadSkills: (sessionId, signal) => loadSkillsFrom(ctx, sessionId, signal),
      }

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({ face }),
      }, MasterPage))

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: SIDEBAR_ORDER,
        locale: NS,
        label: () => t('panel'),
      }, MasterGlyph))

      // Leave our panel only while it is the selected one: another plugin's
      // page must never be reset when this plugin unloads.
      ctx.effect(() => () => {
        try {
          const info = ctx.layout.panelInfo
          const snapshot = info && typeof info.getSnapshot === 'function' ? info.getSnapshot() : null
          if (snapshot && snapshot.activePanelId === PANEL_ID) ctx.layout.selectPanel(null)
        } catch (error) {
          ctx.logger?.warn?.('more master: could not leave the panel on teardown', error)
        }
      }, 'more master: leave owned panel')
    }

    return {
      inject: ['slots', 'locale', 'layout', 'sessions', 'remote', 'remote.skills'],
      apply,
    }
  },
})
