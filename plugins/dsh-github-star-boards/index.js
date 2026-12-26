/**
 * Host half of the "GitHub 星榜" plugin.
 *
 * Two read-only leaderboards share one owner-only RPC channel:
 * - dsh:    DSH-related repositories (topic:dsh-plugin + dsh in name/description)
 * - global: the most-starred public repositories across all of GitHub (stars:>0)
 *
 * Each board bundles 1,000 entries with one-line Chinese usage summaries.
 * Opening the page only reads the saved snapshot from disk. Only an explicit
 * manual refresh calls GitHub's public read-only Search API, then writes the
 * fresh 1,000-entry snapshot back to that board's catalog file for next time.
 * It signs in to nothing, stars nothing, and calls no model: it costs no
 * DeepSeek tokens.
 */

import { readFileSync, writeFileSync, renameSync } from 'node:fs'

const CHANNEL = '/dsh-star-board-270de532'
const SEARCH_URL = 'https://api.github.com/search/repositories'
const PAGE_SIZE = 100
const MAX_RESULTS = 1000
const MAX_PAGES = Math.ceil(MAX_RESULTS / PAGE_SIZE)
const FETCH_TIMEOUT_MS = 20_000

const BOARD_FILES = {
  dsh: { file: './catalog.json', fallbackQuery: 'topic:dsh-plugin dsh in:name,description' },
  global: { file: './catalog-global.json', fallbackQuery: 'stars:>0' },
}

/** Validate one repository entry coming from a bundled catalog or GitHub. */
function normalizeEntry(raw, snapshotIndex, summary) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const fullName = raw.fullName ?? raw.full_name
  if (typeof fullName !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName)) return null
  const stars = raw.stars ?? raw.stargazers_count
  if (typeof stars !== 'number' || !Number.isSafeInteger(stars) || stars < 0) return null
  const updatedAt = raw.updatedAt ?? raw.updated_at
  if (typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) return null
  const description = typeof raw.description === 'string' ? raw.description : null
  const topics = Array.isArray(raw.topics)
    ? raw.topics.filter(topic => typeof topic === 'string').slice(0, 12)
    : []
  return {
    fullName,
    stars,
    updatedAt,
    description,
    summary,
    url: 'https://github.com/' + fullName,
    language: typeof raw.language === 'string' ? raw.language : null,
    topics,
    snapshotIndex,
  }
}

/** Conservative Chinese fallback for a repository added after the snapshot. */
function fallbackSummary(description) {
  const text = typeof description === 'string' ? description.replace(/\s+/g, ' ').trim() : ''
  if (text === '') return '暂无简介，点开仓库查看用途。'
  if (/[\u4e00-\u9fff]/.test(text)) {
    const first = text.split(/[。！？!?]/)[0].trim()
    return first.length > 0 ? first.slice(0, 90) + (first.endsWith('。') ? '' : '。') : text.slice(0, 90)
  }
  return '有新仓库进入榜单，暂无中文用途说明，点开仓库查看原简介。'
}

function buildEntries(items, summaries) {
  const entries = []
  const seen = new Set()
  for (const raw of items) {
    if (typeof raw !== 'object' || raw === null) continue
    const fullName = raw.fullName ?? raw.full_name
    if (typeof fullName !== 'string' || seen.has(fullName)) continue
    const summary = summaries.get(fullName)
      ?? (typeof raw.summary === 'string' && raw.summary.trim().length > 0 ? raw.summary.trim() : null)
      ?? fallbackSummary(raw.description)
    const entry = normalizeEntry(raw, entries.length, summary)
    if (entry === null) continue
    seen.add(fullName)
    entries.push(entry)
  }
  return entries.sort((left, right) => right.stars - left.stars || left.snapshotIndex - right.snapshotIndex)
}

function loadBoard(spec) {
  const raw = JSON.parse(readFileSync(new URL(spec.file, import.meta.url), 'utf8'))
  const items = Array.isArray(raw.items) ? raw.items : []
  const summaries = new Map()
  for (const item of items) {
    if (typeof item.fullName === 'string' && typeof item.summary === 'string' && item.summary.trim() !== '') {
      summaries.set(item.fullName, item.summary.trim())
    }
  }
  return {
    query: typeof raw.query === 'string' && raw.query.length > 0 ? raw.query : spec.fallbackQuery,
    totalCount: Number.isFinite(raw.totalCount) ? raw.totalCount : items.length,
    fetchedAt: Number.isFinite(Date.parse(raw.fetchedAt)) ? Date.parse(raw.fetchedAt) : Date.now(),
    entries: buildEntries(items, summaries),
    summaries,
  }
}

const boards = {}
for (const [id, spec] of Object.entries(BOARD_FILES)) {
  const loaded = loadBoard(spec)
  boards[id] = {
    query: loaded.query,
    summaries: loaded.summaries,
    cache: { fetchedAt: loaded.fetchedAt, totalCount: loaded.totalCount, entries: loaded.entries },
    inFlight: null,
  }
}

function ok(value) {
  return { ok: true, value }
}

function fail(code, message, details = {}) {
  return { ok: false, error: { code, message, details } }
}

function wireCache(id, value) {
  return {
    board: id,
    query: boards[id].query,
    totalCount: value.totalCount,
    fetchedAt: value.fetchedAt,
    pageSize: PAGE_SIZE,
    maxResults: MAX_RESULTS,
    entries: value.entries,
  }
}

/** Persist a successful manual refresh so later page opens use it directly. */
function persistBoard(boardId, value) {
  const target = new URL(BOARD_FILES[boardId].file, import.meta.url)
  const temporary = new URL(BOARD_FILES[boardId].file + '.tmp', import.meta.url)
  const snapshot = {
    query: boards[boardId].query,
    totalCount: value.totalCount,
    fetchedAt: new Date(value.fetchedAt).toISOString(),
    generatedAt: new Date(value.fetchedAt).toISOString(),
    source: 'GitHub Search API (manual refresh)',
    items: value.entries.map((entry, index) => ({ ...entry, snapshotIndex: index })),
  }
  writeFileSync(temporary, JSON.stringify(snapshot), 'utf8')
  renameSync(temporary, target)
}

/** One GitHub Search page. Every failure is converted to a stable code. */
async function fetchSearchPage(page, query) {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, FETCH_TIMEOUT_MS)
  try {
    const url = new URL(SEARCH_URL)
    url.searchParams.set('q', query)
    url.searchParams.set('sort', 'stars')
    url.searchParams.set('order', 'desc')
    url.searchParams.set('per_page', String(PAGE_SIZE))
    url.searchParams.set('page', String(page))
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'dsh-github-star-board/2.1',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: controller.signal,
    })
    if (!response.ok) {
      if ((response.status === 403 || response.status === 429)
        && response.headers.get('x-ratelimit-remaining') === '0') {
        const reset = Number(response.headers.get('x-ratelimit-reset'))
        return fail('rate_limited', 'GitHub public search rate limit reached.', {
          ...(Number.isFinite(reset) && reset > 0 ? { retryAt: reset * 1000 } : {}),
        })
      }
      if (response.status === 403) return fail('forbidden', 'GitHub refused the read-only search.')
      return fail('http_' + response.status, 'GitHub returned HTTP ' + response.status + '.')
    }
    let data
    try {
      data = await response.json()
    } catch {
      return fail('invalid_response', 'GitHub returned invalid JSON.')
    }
    if (typeof data !== 'object' || data === null
      || !Array.isArray(data.items) || typeof data.total_count !== 'number') {
      return fail('invalid_response', 'GitHub returned an unexpected search shape.')
    }
    return ok({ items: data.items, totalCount: data.total_count })
  } catch {
    return fail(timedOut ? 'timeout' : 'network', 'Could not reach the GitHub search API.')
  } finally {
    clearTimeout(timer)
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * GitHub's unauthenticated search quota is shared per IP and can already be
 * partly consumed. Wait for its advertised reset and retry the same page, up
 * to three attempts, so one five-minute refresh can still finish all ten pages.
 */
async function fetchSearchPageWithWait(page, query) {
  for (let attempt = 0; ; attempt += 1) {
    const result = await fetchSearchPage(page, query)
    if (result.ok || result.error.code !== 'rate_limited' || attempt >= 2) return result
    const retryAt = Number(result.error.details?.retryAt)
    const waitMs = Number.isFinite(retryAt) && retryAt > 0
      ? Math.min(75_000, Math.max(1500, retryAt - Date.now() + 1500))
      : 10_000
    await sleep(waitMs)
  }
}

/** Read the first 1,000 public search results, in ten 100-item pages. */
async function performRefresh(boardId) {
  const board = boards[boardId]
  const first = await fetchSearchPageWithWait(1, board.query)
  if (!first.ok) return first
  const items = [...first.value.items]
  const totalCount = first.value.totalCount
  const pages = Math.max(1, Math.min(MAX_PAGES, Math.ceil(Math.min(totalCount, MAX_RESULTS) / PAGE_SIZE)))
  for (let page = 2; page <= pages; page += 1) {
    const next = await fetchSearchPageWithWait(page, board.query)
    if (!next.ok) return next
    items.push(...next.value.items)
  }
  const entries = buildEntries(items, board.summaries)
  if (entries.length === 0) return fail('empty', 'GitHub returned no repositories for this search.')
  return ok({ fetchedAt: Date.now(), totalCount, entries })
}

export function apply(ctx) {
  async function readState(boardId) {
    return wireCache(boardId, boards[boardId].cache)
  }

  function boardIdFrom(payload) {
    const id = payload !== null && typeof payload === 'object' && typeof payload.board === 'string'
      ? payload.board : 'dsh'
    return Object.prototype.hasOwnProperty.call(boards, id) ? id : null
  }

  async function refresh(boardId, payload) {
    if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
      return fail('invalid_request', 'Invalid request payload.')
    }
    const board = boards[boardId]
    if (board.inFlight === null) {
      const run = performRefresh(boardId).then((result) => {
        if (result.ok) {
          try {
            persistBoard(boardId, result.value)
          } catch (error) {
            ctx.logger?.warn?.('github star board: could not save refreshed snapshot', error)
          }
          // Replace the board with the fresh Top 1,000 so the in-memory view
          // matches the snapshot just saved to disk.
          board.cache = { ...result.value }
        }
        return result.ok ? ok(wireCache(boardId, board.cache)) : result
      }).finally(() => {
        if (board.inFlight === run) board.inFlight = null
      })
      board.inFlight = run
    }
    return await board.inFlight
  }

  async function handle(endpoint, payload, signal, peer) {
    try {
      // Local-owner page only: a visitor on a shared session cannot make the
      // Host spend its GitHub requests on that visitor's behalf.
      if (typeof peer !== 'object' || peer === null || typeof peer.principal !== 'object'
        || peer.principal === null || peer.principal.kind !== 'owner') {
        return fail('forbidden', 'Only the local owner can read the GitHub star board.')
      }
      if (signal && signal.aborted) return fail('cancelled', 'The request was cancelled.')
      const boardId = boardIdFrom(payload)
      if (boardId === null) return fail('unknown_board', 'Unknown star board.')
      switch (endpoint) {
        case 'state':
          return ok(await readState(boardId))
        case 'refresh':
          return await refresh(boardId, payload)
        default:
          return fail('unknown_method', 'Unknown operation.')
      }
    } catch (error) {
      ctx.logger?.warn?.('github star board: request failed', error)
      return fail('internal', error instanceof Error ? error.message : String(error))
    }
  }

  ctx.inject(['connection'], (scope) => {
    scope.connection.rpc.handle(CHANNEL, handle)
  })
}

// Cache-bust note: this host module reads catalog-global.json at evaluation time.
