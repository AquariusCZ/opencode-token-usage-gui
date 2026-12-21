"use strict"

const {
  TOKEN_KEYS,
  addSessionTokens,
  cacheHitRate,
  emptyTotals,
  finite,
  formatDuration,
  tokenComposition,
  visibleMessages,
} = require("./core.cjs")

function nonNeg(value) {
  return Math.max(0, finite(value))
}

function sanitizeTokens(tokens) {
  if (!tokens || typeof tokens !== "object") return null
  return {
    input: nonNeg(tokens.input),
    output: nonNeg(tokens.output),
    reasoning: nonNeg(tokens.reasoning),
    cache: {
      read: nonNeg(tokens.cache && tokens.cache.read),
      write: nonNeg(tokens.cache && tokens.cache.write),
    },
  }
}

function slimMessage(message) {
  if (!message || typeof message !== "object") return null
  return {
    id: message.id,
    type: message.type,
    time: message.time,
    tokens: message.tokens,
    cost: message.cost,
  }
}

/**
 * The v2 server returns messages newest-first (`order=desc`). Turns must be
 * built from oldest to newest, so reverse a copy, keep only the fields the
 * summary needs, and report the cursor for older pages.
 */
function parseMessagesResponse(json) {
  if (!json || !Array.isArray(json.data)) return { messages: [], nextCursor: null }
  const messages = json.data
    .slice()
    .reverse()
    .map(slimMessage)
    .filter(Boolean)
  const nextCursor =
    json.cursor && typeof json.cursor.next === "string" ? json.cursor.next : null
  return { messages, nextCursor }
}

/**
 * Merge a freshly fetched message page into the cached transcript: existing
 * order stays, same-id rows are replaced in place, new ids are appended, then
 * the result is stably sorted oldest-first by `time.created` (rows without a
 * usable timestamp sort last). Inputs are never mutated.
 */
function mergeMessages(existing, incoming) {
  const byId = new Map()
  const add = (list) => {
    if (!Array.isArray(list)) return
    for (const message of list) {
      if (!message || typeof message !== "object" || !message.id) continue
      byId.set(message.id, message)
    }
  }
  add(existing)
  add(incoming)
  const merged = Array.from(byId.values())
  const createdKey = (message) => {
    const created = finite(message.time && message.time.created)
    return created > 0 ? created : Infinity
  }
  merged.sort((a, b) => {
    const ka = createdKey(a)
    const kb = createdKey(b)
    if (ka === kb) return 0
    return ka < kb ? -1 : 1
  })
  return merged
}

/**
 * Detect a gap between the cached transcript and the latest fetched page: a
 * full page (>= limit rows) that shares no id with the cache means more than
 * one page of messages appeared between refreshes, so merging would silently
 * leave a permanent hole and the caller must reload all pages instead.
 */
function needsFullReload(previous, page, limit) {
  if (!Array.isArray(previous) || !Array.isArray(page)) return false
  if (previous.length === 0 || page.length === 0) return false
  const cap = finite(limit)
  if (!(cap > 0) || page.length < cap) return false
  const seen = new Set()
  for (const message of previous) {
    if (!message || typeof message !== "object" || !message.id) continue
    seen.add(message.id)
  }
  for (const message of page) {
    if (!message || typeof message !== "object" || !message.id) continue
    if (seen.has(message.id)) return false
  }
  return true
}

/**
 * Fold a visible (ascending) transcript into session totals using the same
 * user boundary the host footer uses: a user message opens a turn, every
 * assistant message after it (until the next user) belongs to that turn.
 * Assistant rows without tokens still count as a request and toward cost.
 */
function summarizeTranscript(messages, revertMessageID) {
  const visible = visibleMessages(messages, revertMessageID)
  const totals = emptyTotals()
  let cost = 0
  let requests = 0
  let durationMs = 0
  let turns = 0
  let inTurn = false
  let startedAt = 0
  let endedAt = 0

  const closeTurn = () => {
    if (inTurn && startedAt > 0 && endedAt >= startedAt) durationMs += endedAt - startedAt
    inTurn = false
    startedAt = 0
    endedAt = 0
  }

  for (const message of visible) {
    if (!message || typeof message !== "object") continue
    if (message.type === "user") {
      closeTurn()
      turns += 1
      inTurn = true
      continue
    }
    if (message.type !== "assistant" || !inTurn) continue

    requests += 1
    cost += finite(message.cost)
    const tokens = message.tokens && typeof message.tokens === "object" ? message.tokens : {}
    totals.input += nonNeg(tokens.input)
    totals.output += nonNeg(tokens.output)
    totals.reasoning += nonNeg(tokens.reasoning)
    totals.cacheRead += nonNeg(tokens.cache && tokens.cache.read)
    totals.cacheWrite += nonNeg(tokens.cache && tokens.cache.write)

    const created = finite(message.time && message.time.created)
    const completed =
      finite(message.time && message.time.completed) ||
      finite(message.time && message.time.updated) ||
      created
    if (created > 0) {
      if (startedAt === 0 || created < startedAt) startedAt = created
      if (completed > endedAt) endedAt = completed
    }
  }
  closeTurn()
  totals.total =
    totals.input + totals.output + totals.reasoning + totals.cacheRead + totals.cacheWrite
  return { totals, cost, requests, durationMs, turns }
}

/**
 * Duration of the turn that owns `assistantId`, using the host's user
 * boundary: the assistant rows after the previous user message and before
 * the next one. Returns 0 when the message is unknown or timing is unusable.
 */
function turnSpanFor(messages, assistantId) {
  if (!Array.isArray(messages) || !assistantId) return 0
  let index = -1
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i]
    if (message && message.id === assistantId) {
      index = i
      break
    }
  }
  if (index === -1) return 0

  let from = 0
  for (let i = index - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (message && message.type === "user") {
      from = i + 1
      break
    }
  }
  let end = messages.length
  for (let i = index; i < messages.length; i += 1) {
    const message = messages[i]
    if (message && message.type === "user") {
      end = i
      break
    }
  }

  let minCreated = 0
  let maxCompleted = 0
  for (let i = from; i < end; i += 1) {
    const message = messages[i]
    if (!message || message.type !== "assistant") continue
    const created = finite(message.time && message.time.created)
    if (!(created > 0)) continue
    const completed =
      finite(message.time && message.time.completed) ||
      finite(message.time && message.time.updated) ||
      created
    if (minCreated === 0 || created < minCreated) minCreated = created
    if (completed > maxCompleted) maxCompleted = completed
  }
  if (!(minCreated > 0)) return 0
  const span = maxCompleted - minCreated
  return span > 0 ? span : 0
}

/**
 * Walk the session tree from `rootId` through `parentID` links and fold every
 * descendant (any depth, excluding the root itself) into one cost/token total.
 * The returned `ids` are the descendant session ids (for event matching) and
 * `count` is how many descendants were found.
 */
function familyTotals(sessions, rootId) {
  const ids = new Set()
  const tokens = emptyTotals()
  let cost = 0
  const list = Array.isArray(sessions) ? sessions : []
  const childrenByParent = new Map()
  for (const session of list) {
    if (!session || typeof session !== "object") continue
    if (session.id === undefined || session.id === null) continue
    if (session.parentID === undefined || session.parentID === null) continue
    const id = String(session.id)
    const parent = String(session.parentID)
    if (!id || !parent) continue
    const bucket = childrenByParent.get(parent)
    if (bucket) bucket.push(session)
    else childrenByParent.set(parent, [session])
  }
  const root = rootId === undefined || rootId === null ? "" : String(rootId)
  if (!root) return { ids, cost, tokens, count: 0 }
  const seen = new Set([root])
  const queue = [root]
  while (queue.length > 0) {
    const parent = queue.shift()
    const children = childrenByParent.get(parent)
    if (!children) continue
    for (const child of children) {
      const id = String(child.id)
      if (seen.has(id)) continue
      seen.add(id)
      ids.add(id)
      cost += nonNeg(child.cost)
      if (child.tokens && typeof child.tokens === "object") {
        addSessionTokens(tokens, sanitizeTokens(child.tokens))
      }
      queue.push(id)
    }
  }
  return { ids, cost, tokens, count: ids.size }
}

/**
 * Fold the transcript summary and the v2 session ledger into the session
 * summary. `info.tokens` plus the family's descendant `tokens` is the lifetime
 * billed total (title, compaction, reverted usage and subagents at any depth
 * included); without an info ledger the transcript totals stay in place. Cost
 * is `info.cost + family.cost` (the plugin no longer trusts the live session
 * cost, which can report the root session alone); without an info cost the
 * transcript cost stays in place.
 */
function buildSessionSummary(transcript, options) {
  const opts = options || {}
  const info = opts.info
  const family = opts.family && typeof opts.family === "object" ? opts.family : null
  const complete = Boolean(opts.complete)
  const familyComplete = Boolean(opts.familyComplete)
  const source = transcript || summarizeTranscript([])
  const totals = source.totals || emptyTotals()
  const summary = {
    id: "__session__",
    session: true,
    totals,
    cost: finite(source.cost),
    requests: finite(source.requests),
    durationMs: finite(source.durationMs),
    turns: finite(source.turns),
    cacheHitRate: cacheHitRate(totals),
    partial: false,
  }

  const ledger = emptyTotals()
  let ledgerOk = false
  if (info && info.tokens && typeof info.tokens === "object") {
    addSessionTokens(ledger, sanitizeTokens(info.tokens))
    if (family && family.tokens && typeof family.tokens === "object") {
      addSessionTokens(ledger, sanitizeTokens(family.tokens))
    }
    ledgerOk = true
    if (ledger.total > 0) {
      summary.totals = ledger
      summary.cacheHitRate = cacheHitRate(ledger)
    }
  }

  if (info && Number.isFinite(Number(info.cost))) {
    const cost = nonNeg(info.cost) + (family ? nonNeg(family.cost) : 0)
    if (cost > 0) summary.cost = cost
  }

  summary.partial = !complete || !ledgerOk || !familyComplete
  return summary
}

/**
 * Number formatting through the host's I18n service. The plugin runtime does
 * not guarantee Intl, so only `i18nLike.Number` writes digits and separators.
 */
function createFormatters(i18nLike) {
  const num = (value, format) => {
    try {
      if (i18nLike && typeof i18nLike.Number === "function") {
        return String(i18nLike.Number(value, format))
      }
    } catch {}
    return String(value)
  }

  const int = (value) => num(Math.round(finite(value)), { maxFraction: 0 })

  const decimalSeparator = () => {
    try {
      if (i18nLike && typeof i18nLike.Number === "function") {
        const sample = String(i18nLike.Number(1.5, { maxFraction: 1 }))
        if (sample.indexOf(",") !== -1) return ","
      }
    } catch {}
    return "."
  }

  const fixed = (value, digits) => {
    const places = Math.max(0, Math.floor(finite(digits)))
    const factor = Math.pow(10, places)
    const rounded = Math.round(finite(value) * factor) / factor
    if (places === 0) return num(Math.round(finite(value)), { maxFraction: 0 })
    const text = rounded.toFixed(places)
    const dot = text.indexOf(".")
    const intPart = text.slice(0, dot)
    const fracPart = text.slice(dot + 1)
    return `${num(Number(intPart), { maxFraction: 0 })}${decimalSeparator()}${fracPart}`
  }

  const percent = (value) => {
    if (value === null || value === undefined) return "—"
    const number = Number(value)
    if (!Number.isFinite(number)) return "—"
    return fixed(number, 1) + "%"
  }

  const money = (usd, options) => {
    const opts = options || {}
    const currency = String(opts.currency || "CNY").toUpperCase() === "USD" ? "USD" : "CNY"
    if (currency === "USD") {
      const amount = Math.max(0, finite(usd))
      if (amount === 0) return "$0"
      if (amount < 0.000005) return "<$0.00001"
      const digits = amount < 0.001 ? 5 : amount < 1 ? 4 : 2
      return `$${fixed(amount, digits)}`
    }
    const rawRate = opts.rate && typeof opts.rate === "object" ? opts.rate.value : opts.rate
    const rateValue = Number.isFinite(Number(rawRate)) && Number(rawRate) > 0 ? Number(rawRate) : 1
    const amount = Math.max(0, finite(usd) * rateValue)
    if (amount === 0) return "¥0"
    if (amount < 0.00005) return "<¥0.0001"
    const digits = amount < 0.01 ? 4 : amount < 1 ? 3 : 2
    return `¥${fixed(amount, digits)}`
  }

  return { int, percent, money, fixed }
}

function rateDateText(at) {
  const stamp = finite(at)
  if (!(stamp > 0)) return ""
  const date = new Date(stamp)
  if (Number.isNaN(date.getTime())) return ""
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function rateLine(rate, options) {
  const opts = options || {}
  const copy = opts.copy || {}
  if (opts.currency !== "CNY") return ""
  const value = finite(rate && rate.value)
  if (!(value > 0)) return ""
  if (!opts.showCost) return ""
  if (!(finite(opts.cost) > 0)) return ""
  let source = copy.rateManual || ""
  const kind = rate && rate.source
  if (kind === "auto") {
    source = copy.rateAuto || ""
    if (finite(rate.at) > 0 && opts.dateText) source += ` (${opts.dateText})`
  } else if (kind === "fallback") {
    source = copy.rateFallback || ""
  }
  return `${copy.rate || ""} ${value.toFixed(2)} · ${source}`
}

function visibleModel(payload, view) {
  const data = payload || {}
  const totals = data.totals || emptyTotals()
  const copy = (view && view.copy) || {}
  const fmt = (view && view.fmt) || createFormatters(null)
  const compact = Boolean(view && view.compact)
  const detailed = Boolean(view && view.detailed)
  const showCost = Boolean(view && view.showCost)
  const currency = view && view.currency
  const rate = view && view.rate
  const label = data.session ? copy.session : copy.turnLabel

  const items = []
  const add = (key) => {
    const item = {
      key,
      label: copy[key],
      value: key === "cacheHit" ? fmt.percent(data.cacheHitRate) : fmt.int(totals[key]),
    }
    if (key === "total") item.strong = true
    items.push(item)
  }

  add("input")
  add("output")
  if (!compact) {
    if (detailed) add("reasoning")
    add("cacheRead")
    if (detailed) add("cacheWrite")
    const hit = data.cacheHitRate
    if (hit !== null && hit !== undefined && Number.isFinite(Number(hit))) add("cacheHit")
  }
  add("total")

  const cost = finite(data.cost)
  const costText = showCost && cost > 0 ? fmt.money(cost, { currency, rate }) : ""
  return { label, items, costText }
}

function lineText(model) {
  const m = model || {}
  const items = Array.isArray(m.items) ? m.items : []
  return [m.label, ...items.map((item) => `${item.label} ${item.value}`), m.costText]
    .filter(Boolean)
    .join(" · ")
}

function pillLabel(payload, view) {
  const data = payload || {}
  const copy = (view && view.copy) || {}
  const fmt = (view && view.fmt) || createFormatters(null)
  const showCost = Boolean(view && view.showCost)
  const currency = view && view.currency
  const rate = view && view.rate
  const total = finite(data.totals && data.totals.total)
  const cost = finite(data.cost)
  const tokensText = total > 0 ? `${fmt.int(total)} ${copy.tokens || ""}`.trim() : ""
  const costText = showCost && cost > 0 ? fmt.money(cost, { currency, rate }) : ""
  return [copy.session, tokensText, costText].filter(Boolean).join(" · ")
}

function cardModel(payload, view) {
  const data = payload || {}
  const totals = data.totals || emptyTotals()
  const copy = (view && view.copy) || {}
  const fmt = (view && view.fmt) || createFormatters(null)
  const showCost = Boolean(view && view.showCost)
  const currency = view && view.currency
  const rate = view && view.rate
  const cost = finite(data.cost)

  const eyebrow = data.session ? copy.sessionBreakdown : copy.breakdown
  const total = fmt.int(totals.total)
  const unit = copy.tokens
  const hasCost = showCost && cost > 0
  const costMain = hasCost ? fmt.money(cost, { currency, rate }) : ""
  const costAlt = currency === "CNY" && hasCost ? `≈ ${fmt.money(cost, { currency: "USD" })}` : ""

  const composition = tokenComposition(totals)
    .filter((part) => part.share > 0)
    .map((part) => ({ key: part.key, share: part.share }))
  const cells = TOKEN_KEYS.map((key) => ({
    key,
    label: copy[key],
    value: fmt.int(totals[key]),
  }))
  const rawHit = data.cacheHitRate
  const hit = rawHit !== null && rawHit !== undefined && Number.isFinite(Number(rawHit)) ? Number(rawHit) : null
  const cacheHit = {
    label: copy.cacheHit,
    value: hit === null ? "—" : fmt.percent(hit),
    hidden: hit === null,
  }

  const turns = finite(data.turns)
  const requests = finite(data.requests)
  const durationMs = finite(data.durationMs)
  const metaParts = []
  if (data.session && turns > 0) {
    metaParts.push(`${fmt.int(turns)} ${turns === 1 ? copy.turn : copy.turns}`)
  }
  metaParts.push(`${fmt.int(requests)} ${copy.requests}`)
  if (durationMs > 0) metaParts.push(formatDuration(durationMs))
  if (data.session && data.partial) metaParts.push(copy.loaded)
  const meta = metaParts.filter(Boolean).join(" · ")

  const dateText = rateDateText(rate && rate.at)
  const rateText = rateLine(rate, { currency, copy, showCost, cost, dateText })
  return {
    eyebrow,
    total,
    unit,
    hasCost,
    costMain,
    costAlt,
    composition,
    cells,
    cacheHit,
    meta,
    rateText,
  }
}

function shouldShowSummary(payload) {
  if (!payload) return false
  return finite(payload.totals && payload.totals.total) > 0 || finite(payload.cost) > 0
}

module.exports = {
  buildSessionSummary,
  cardModel,
  createFormatters,
  familyTotals,
  lineText,
  mergeMessages,
  needsFullReload,
  parseMessagesResponse,
  pillLabel,
  rateDateText,
  rateLine,
  shouldShowSummary,
  summarizeTranscript,
  turnSpanFor,
  visibleModel,
}
