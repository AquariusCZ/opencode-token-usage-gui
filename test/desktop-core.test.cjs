"use strict"

const test = require("node:test")
const assert = require("node:assert/strict")

const {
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
} = require("../src/desktop-core.cjs")

function makeI18n(locale) {
  return {
    Number(value, format) {
      const options = format || {}
      const intl = { maximumFractionDigits: options.maxFraction ?? 3 }
      if (options.style) intl.style = options.style
      return new Intl.NumberFormat(locale, intl).format(value)
    },
  }
}

const i18nLike = makeI18n("en-US")
const commaI18n = makeI18n("de-DE")

const COPY = {
  turnLabel: "This turn",
  turn: "turn",
  session: "Session",
  input: "Input",
  output: "Output",
  reasoning: "Reasoning",
  cacheRead: "Cache read",
  cacheWrite: "Cache write",
  cacheHit: "Cache hit",
  total: "Total",
  tokens: "tokens",
  requests: "model requests",
  rate: "Exchange rate",
  rateManual: "manual",
  rateAuto: "auto",
  rateFallback: "fallback",
  breakdown: "Turn breakdown",
  sessionBreakdown: "Session breakdown",
  turns: "turns",
  loaded: "loaded",
}

function user(id, created = 0) {
  return { id, type: "user", time: { created }, text: "hi" }
}

function assistant(id, tokens, options = {}) {
  const time = { created: options.created ?? 0, completed: options.completed ?? 0 }
  if (options.updated !== undefined) time.updated = options.updated
  return {
    id,
    type: "assistant",
    model: { id: "deepseek-chat", providerID: "deepseek" },
    time,
    cost: options.cost ?? 0,
    tokens,
    finish: "stop",
  }
}

function idle(id, at = 0) {
  return { id, type: "idle", time: { created: at }, outcome: "succeeded" }
}

test("parseMessagesResponse reverses a desc page, slims messages and returns nextCursor", () => {
  const json = {
    data: [
      {
        id: "c",
        type: "assistant",
        content: "secret",
        text: "x",
        files: [1],
        time: { created: 3 },
        tokens: { input: 1 },
        cost: 0.1,
        model: { id: "m" },
      },
      { id: "b", type: "user", time: { created: 2 } },
      { id: "a", type: "assistant", time: { created: 1 } },
    ],
    cursor: { next: "older-page-2", previous: "newer-page" },
  }
  const parsed = parseMessagesResponse(json)

  assert.deepEqual(parsed.messages.map((message) => message.id), ["a", "b", "c"])
  assert.equal(parsed.nextCursor, "older-page-2")
  assert.deepEqual(Object.keys(parsed.messages[2]).sort(), ["cost", "id", "time", "tokens", "type"])
  assert.equal(parsed.messages[2].content, undefined)
  assert.equal(parsed.messages[2].text, undefined)
  assert.equal(parsed.messages[2].files, undefined)
  assert.equal(parsed.messages[2].model, undefined)
  assert.notEqual(parsed.messages, json.data)
  assert.deepEqual(json.data.map((message) => message.id), ["c", "b", "a"])
})

test("parseMessagesResponse handles malformed payloads and skips non-objects", () => {
  assert.deepEqual(parseMessagesResponse(null), { messages: [], nextCursor: null })
  assert.deepEqual(parseMessagesResponse({ data: "nope", cursor: { next: "x" } }), {
    messages: [],
    nextCursor: null,
  })
  assert.deepEqual(parseMessagesResponse({ data: [], cursor: { next: 42 } }), {
    messages: [],
    nextCursor: null,
  })
  const parsed = parseMessagesResponse({ data: [null, 1, { id: "a" }, "x"] })
  assert.equal(parsed.messages.length, 1)
  assert.equal(parsed.messages[0].id, "a")
  assert.equal(parseMessagesResponse({ data: [] }).nextCursor, null)
})

test("mergeMessages replaces same ids, appends new ids and sorts by created", () => {
  const existing = [
    { id: "a", time: { created: 10 }, v: 1 },
    { id: "b", time: { created: 20 }, v: 1 },
  ]
  const incoming = [
    { id: "b", time: { created: 20 }, v: 2 },
    { id: "c", time: { created: 30 }, v: 1 },
    { id: "d", time: { created: 5 }, v: 1 },
    { id: "a", time: { created: 10 }, v: 3 },
  ]
  const merged = mergeMessages(existing, incoming)

  assert.deepEqual(
    merged.map((message) => [message.id, message.v]),
    [
      ["d", 1],
      ["a", 3],
      ["b", 2],
      ["c", 1],
    ],
  )

  const tied = mergeMessages(
    [
      { id: "x", time: { created: 5 } },
      { id: "y", time: { created: 5 } },
    ],
    [{ id: "z", time: { created: 5 } }],
  )
  assert.deepEqual(
    tied.map((message) => message.id),
    ["x", "y", "z"],
  )
})

test("mergeMessages sorts missing or zero created last and skips invalid rows", () => {
  const existing = [
    { id: "zero", time: { created: 0 } },
    { id: "none" },
    null,
    "nope",
    { type: "user" },
    { id: "neg", time: { created: -5 } },
  ]
  const incoming = [
    { id: "fresh", time: { created: 7 } },
    { id: "also-none" },
    undefined,
  ]
  const merged = mergeMessages(existing, incoming)

  assert.deepEqual(
    merged.map((message) => message.id),
    ["fresh", "zero", "none", "neg", "also-none"],
  )
  assert.equal(mergeMessages(existing, incoming).length, 5)
})

test("mergeMessages returns a new array, handles empty input and does not mutate inputs", () => {
  const existing = [
    { id: "a", time: { created: 2 } },
    { id: "b", time: { created: 1 } },
  ]
  const incoming = [{ id: "a", time: { created: 2 }, v: 2 }]
  const existingBefore = JSON.parse(JSON.stringify(existing))
  const incomingBefore = JSON.parse(JSON.stringify(incoming))
  const merged = mergeMessages(existing, incoming)

  assert.notEqual(merged, existing)
  assert.notEqual(merged, incoming)
  assert.deepEqual(existing, existingBefore)
  assert.deepEqual(incoming, incomingBefore)
  assert.deepEqual(
    merged.map((message) => message.id),
    ["b", "a"],
  )
  assert.equal(merged[1].v, 2)

  assert.deepEqual(mergeMessages([], []), [])
  assert.deepEqual(mergeMessages(null, undefined), [])
  assert.deepEqual(
    mergeMessages(undefined, [{ id: "a", time: { created: 1 } }]).map((message) => message.id),
    ["a"],
  )
  assert.deepEqual(
    mergeMessages([{ id: "a", time: { created: 1 } }], null).map((message) => message.id),
    ["a"],
  )
})

test("needsFullReload flags a full latest page with no overlap against the cache", () => {
  const previous = [user("u1", 1), assistant("a1", null, { created: 2 })]
  const page = [
    user("u2", 3),
    assistant("a2", null, { created: 4 }),
    user("u3", 5),
    assistant("a3", null, { created: 6 }),
  ]
  assert.equal(needsFullReload(previous, page, 4), true)
  assert.equal(needsFullReload(previous, page, 3), true)
})

test("needsFullReload ignores a full page that overlaps the cache", () => {
  const previous = [user("u1", 1), assistant("a1", null, { created: 2 })]
  const page = [
    assistant("a1", null, { created: 2 }),
    user("u2", 3),
    assistant("a2", null, { created: 4 }),
    user("u3", 5),
  ]
  assert.equal(needsFullReload(previous, page, 4), false)
})

test("needsFullReload ignores short pages and an empty cache", () => {
  const previous = [user("u1", 1)]
  const shortPage = [user("u2", 2), assistant("a2", null, { created: 3 })]
  assert.equal(needsFullReload(previous, shortPage, 4), false)
  assert.equal(needsFullReload([], shortPage, 2), false)
  assert.equal(needsFullReload([], shortPage, 1), false)
})

test("needsFullReload returns false for malformed input", () => {
  const page = [user("u1", 1), user("u2", 2)]
  assert.equal(needsFullReload(null, page, 2), false)
  assert.equal(needsFullReload(undefined, page, 2), false)
  assert.equal(needsFullReload("nope", page, 2), false)
  assert.equal(needsFullReload(page, null, 2), false)
  assert.equal(needsFullReload(page, "nope", 2), false)
  assert.equal(needsFullReload(page, page, Number.NaN), false)
  assert.equal(needsFullReload(page, page, 0), false)
})

test("summarizeTranscript groups assistant usage under user boundaries", () => {
  const messages = [
    user("u1", 1000),
    { id: "as1", type: "agent-switched", time: { created: 1010 } },
    assistant(
      "a1",
      { input: 100, output: 10, reasoning: 5, cache: { read: 50, write: 4 } },
      { cost: 0.001, created: 1100, completed: 1500 },
    ),
    { id: "sk1", type: "skill", time: { created: 1600 } },
    idle("i1", 5000),
    assistant(
      "a2",
      { input: 10, output: 2, reasoning: 0, cache: { read: 30, write: 0 } },
      { cost: 0.002, created: 2000, completed: 4000 },
    ),
    { id: "s1", type: "synthetic", time: { created: 4100 } },
    user("u2", 6000),
    {
      id: "c1",
      type: "compaction",
      cost: 0.5,
      tokens: { input: 1000, output: 100, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created: 6100 },
    },
    assistant(
      "a3",
      { input: 7, output: 1, reasoning: 0, cache: { read: 2, write: 0 } },
      { cost: 0.0001, created: 7000, completed: 8000 },
    ),
    idle("i2", 9000),
  ]
  const result = summarizeTranscript(messages)

  assert.equal(result.turns, 2)
  assert.equal(result.requests, 3)
  assert.deepEqual(result.totals, {
    input: 117,
    output: 13,
    reasoning: 5,
    cacheRead: 82,
    cacheWrite: 4,
    total: 221,
  })
  assert.ok(Math.abs(result.cost - 0.0031) < 1e-12)
  assert.equal(result.durationMs, 3900)
})

test("summarizeTranscript counts requests and cost for steps without tokens", () => {
  const messages = [
    user("u1", 100),
    { id: "e1", type: "assistant", cost: 0.02, time: { created: 110, completed: 120 } },
    {
      id: "e2",
      type: "assistant",
      cost: Number.NaN,
      tokens: { input: -5, output: 3, reasoning: -1, cache: { read: -2, write: 4 } },
      time: { created: 130, completed: 140 },
    },
    { id: "e3", type: "assistant", cost: 0, tokens: null, time: { created: 150, updated: 170 } },
  ]
  const result = summarizeTranscript(messages)

  assert.equal(result.turns, 1)
  assert.equal(result.requests, 3)
  assert.ok(Math.abs(result.cost - 0.02) < 1e-12)
  assert.deepEqual(result.totals, {
    input: 0,
    output: 3,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 4,
    total: 7,
  })
  assert.equal(result.durationMs, 60)
})

test("summarizeTranscript ignores assistants before the first user and empty input", () => {
  const orphan = assistant("a0", { input: 9, output: 9 }, { cost: 1, created: 1, completed: 2 })
  const result = summarizeTranscript([orphan, user("u1", 3)])

  assert.equal(result.turns, 1)
  assert.equal(result.requests, 0)
  assert.equal(result.cost, 0)
  assert.equal(result.durationMs, 0)
  assert.deepEqual(result.totals, {
    input: 0,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    total: 0,
  })

  for (const input of [[], null, undefined, "nope"]) {
    assert.deepEqual(summarizeTranscript(input), {
      totals: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      cost: 0,
      requests: 0,
      durationMs: 0,
      turns: 0,
    })
  }
})

test("summarizeTranscript respects the revert boundary", () => {
  const a1 = assistant(
    "a1",
    { input: 3, output: 2, reasoning: 0, cache: { read: 5, write: 0 } },
    { cost: 0.001, created: 2, completed: 3 },
  )
  const a2 = assistant(
    "a2",
    { input: 100, output: 50, reasoning: 0, cache: { read: 0, write: 0 } },
    { cost: 0.5, created: 5, completed: 6 },
  )
  const messages = [user("u1", 1), a1, user("u2", 4), a2]

  const beforeU2 = summarizeTranscript(messages, "u2")
  assert.equal(beforeU2.turns, 1)
  assert.equal(beforeU2.requests, 1)
  assert.deepEqual(beforeU2.totals, {
    input: 3,
    output: 2,
    reasoning: 0,
    cacheRead: 5,
    cacheWrite: 0,
    total: 10,
  })
  assert.ok(Math.abs(beforeU2.cost - 0.001) < 1e-12)
  assert.equal(beforeU2.durationMs, 1)

  const beforeA2 = summarizeTranscript(messages, "a2")
  assert.equal(beforeA2.turns, 2)
  assert.equal(beforeA2.requests, 1)

  const missing = summarizeTranscript(messages, "missing")
  assert.equal(missing.turns, 0)
  assert.equal(missing.requests, 0)
  assert.equal(missing.totals.total, 0)
})

test("summarizeTranscript ignores idle, synthetic, compaction and other notices", () => {
  const messages = [
    idle("i0", 5),
    { id: "s0", type: "synthetic", time: { created: 6 } },
    user("u1", 10),
    idle("i1", 11),
    { id: "s1", type: "synthetic", time: { created: 12 } },
    {
      id: "c1",
      type: "compaction",
      cost: 0.5,
      tokens: { input: 1000, output: 100, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created: 13 },
    },
    assistant(
      "a1",
      { input: 4, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
      { cost: 0.002, created: 14, completed: 20 },
    ),
    { id: "as1", type: "agent-switched", time: { created: 21 } },
  ]
  const result = summarizeTranscript(messages)

  assert.equal(result.turns, 1)
  assert.equal(result.requests, 1)
  assert.deepEqual(result.totals, {
    input: 4,
    output: 1,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    total: 5,
  })
  assert.ok(Math.abs(result.cost - 0.002) < 1e-12)
  assert.equal(result.durationMs, 6)
})

test("summarizeTranscript counts steps with missing timing toward requests and cost only", () => {
  const result = summarizeTranscript([
    user("u1", 10),
    { id: "e1", type: "assistant", cost: 0.03 },
    { id: "e2", type: "assistant", cost: 0.02, time: { created: 30, completed: 50 } },
  ])

  assert.equal(result.requests, 2)
  assert.ok(Math.abs(result.cost - 0.05) < 1e-12)
  assert.equal(result.durationMs, 20)
})

test("turnSpanFor measures assistant timing inside the host user boundary", () => {
  const messages = [
    assistant("a0", null, { created: 1, completed: 2 }),
    user("u1", 100),
    assistant("a1", null, { created: 110, completed: 150 }),
    assistant("a2", null, { created: 200, completed: 400 }),
    idle("i1", 500),
    user("u2", 1000),
    assistant("a3", null, { created: 1100, completed: 1200 }),
  ]

  assert.equal(turnSpanFor(messages, "a1"), 290)
  assert.equal(turnSpanFor(messages, "a2"), 290)
  assert.equal(turnSpanFor(messages, "a3"), 100)
  assert.equal(turnSpanFor(messages, "a0"), 1)
})

test("turnSpanFor does not cross user boundaries", () => {
  const messages = [
    user("u1", 1),
    assistant("a1", null, { created: 10, completed: 20 }),
    assistant("a2", null, { created: 30, completed: 40 }),
    user("u2", 50),
    assistant("a3", null, { created: 60, completed: 600 }),
  ]

  assert.equal(turnSpanFor(messages, "a2"), 30)
  assert.equal(turnSpanFor(messages, "a3"), 540)
})

test("turnSpanFor returns 0 when the id or timing is unusable", () => {
  const messages = [
    user("u1", 1),
    { id: "a1", type: "assistant", time: { created: 100, completed: 50 } },
    { id: "a2", type: "assistant" },
  ]

  assert.equal(turnSpanFor(messages, "a1"), 0)
  assert.equal(turnSpanFor(messages, "a2"), 0)
  assert.equal(turnSpanFor(messages, "missing"), 0)
  assert.equal(turnSpanFor(null, "a1"), 0)
  assert.equal(turnSpanFor([], "a1"), 0)
  assert.equal(turnSpanFor(messages, ""), 0)
})

test("turnSpanFor treats updated as completion time", () => {
  const messages = [
    user("u1", 1),
    { id: "a1", type: "assistant", time: { created: 10, updated: 35 } },
  ]

  assert.equal(turnSpanFor(messages, "a1"), 25)
})

test("buildSessionSummary folds the info ledger and family tokens into the summary", () => {
  const transcript = summarizeTranscript([
    user("u1", 1),
    assistant(
      "a1",
      { input: 10, output: 2, reasoning: 0, cache: { read: 1, write: 0 } },
      { cost: 0.001, created: 2, completed: 3 },
    ),
    idle("i1", 4),
  ])
  const info = {
    tokens: { input: 100, output: 20, reasoning: 5, cache: { read: 50, write: 4 } },
    cost: 0.01,
  }
  const family = {
    tokens: { input: 11, output: 6, reasoning: 1, cache: { read: 2, write: 1 } },
    cost: 0.05,
  }
  const summary = buildSessionSummary(transcript, {
    info,
    family,
    familyComplete: true,
    complete: true,
  })

  assert.equal(summary.id, "__session__")
  assert.equal(summary.session, true)
  assert.deepEqual(summary.totals, {
    input: 111,
    output: 26,
    reasoning: 6,
    cacheRead: 52,
    cacheWrite: 5,
    total: 200,
  })
  assert.ok(Math.abs(summary.cacheHitRate - (52 / 168) * 100) < 1e-9)
  assert.ok(Math.abs(summary.cost - 0.06) < 1e-12)
  assert.equal(summary.requests, 1)
  assert.equal(summary.turns, 1)
  assert.equal(summary.durationMs, 1)
  assert.equal(summary.partial, false)
})

test("buildSessionSummary accepts family ledgers with partial token fields and a missing family", () => {
  const summary = buildSessionSummary(summarizeTranscript([]), {
    info: { tokens: { input: 1 } },
    family: { tokens: { output: 2, cache: { read: 3 } } },
    complete: true,
    familyComplete: true,
  })

  assert.deepEqual(summary.totals, {
    input: 1,
    output: 2,
    reasoning: 0,
    cacheRead: 3,
    cacheWrite: 0,
    total: 6,
  })
  assert.equal(summary.partial, false)

  const noFamily = buildSessionSummary(summarizeTranscript([]), {
    info: { tokens: { input: 1 } },
    family: null,
    complete: true,
  })
  assert.equal(noFamily.totals.total, 1)
  assert.equal(noFamily.totals.input, 1)
  assert.equal(noFamily.partial, true)

  const noFamilyTokens = buildSessionSummary(summarizeTranscript([]), {
    info: { tokens: { input: 1 } },
    family: { tokens: null, cost: 0 },
    complete: true,
    familyComplete: true,
  })
  assert.equal(noFamilyTokens.totals.total, 1)
  assert.equal(noFamilyTokens.partial, false)
})

test("buildSessionSummary keeps transcript totals and cost when info has no ledger", () => {
  const transcript = summarizeTranscript([
    user("u1", 1),
    assistant(
      "a1",
      { input: 3, output: 2, reasoning: 0, cache: { read: 5, write: 0 } },
      { cost: 0.001, created: 2, completed: 3 },
    ),
  ])
  const family = {
    tokens: { input: 500, output: 500, reasoning: 0, cache: { read: 0, write: 0 } },
    cost: 0.5,
  }

  const familyOnly = buildSessionSummary(transcript, {
    info: null,
    family,
    complete: true,
    familyComplete: true,
  })
  assert.equal(familyOnly.totals.total, 10)
  assert.equal(familyOnly.totals.input, 3)
  assert.ok(Math.abs(familyOnly.cost - 0.001) < 1e-12)
  assert.equal(familyOnly.partial, true)

  const withoutTokens = buildSessionSummary(transcript, {
    info: { cost: 0.004 },
    family: { cost: 0.002 },
    complete: true,
    familyComplete: true,
  })
  assert.equal(withoutTokens.totals.total, 10)
  assert.ok(Math.abs(withoutTokens.cost - 0.006) < 1e-12)
  assert.equal(withoutTokens.partial, true)
})

test("buildSessionSummary marks a zero info ledger complete without replacing totals", () => {
  const transcript = summarizeTranscript([
    user("u1", 1),
    assistant(
      "a1",
      { input: 3, output: 2, reasoning: 0, cache: { read: 5, write: 0 } },
      { cost: 0.001, created: 2, completed: 3 },
    ),
  ])
  const summary = buildSessionSummary(transcript, {
    info: { tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, cost: 0 },
    family: { tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, cost: 0 },
    complete: true,
    familyComplete: true,
  })

  assert.equal(summary.totals.total, 10)
  assert.ok(Math.abs(summary.cost - 0.001) < 1e-12)
  assert.equal(summary.partial, false)
})

test("buildSessionSummary marks partial when pages or the family are incomplete", () => {
  const transcript = summarizeTranscript([])
  const info = { tokens: { input: 10, output: 10, reasoning: 0, cache: { read: 0, write: 0 } } }
  const base = { info, family: { cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } } }

  assert.equal(buildSessionSummary(transcript, base).partial, true)
  assert.equal(buildSessionSummary(transcript, { ...base, complete: true }).partial, true)
  assert.equal(buildSessionSummary(transcript, { ...base, familyComplete: true }).partial, true)
  assert.equal(
    buildSessionSummary(transcript, { ...base, complete: true, familyComplete: false }).partial,
    true,
  )
  assert.equal(
    buildSessionSummary(transcript, { ...base, complete: false, familyComplete: true }).partial,
    true,
  )
  assert.equal(
    buildSessionSummary(transcript, { ...base, complete: true, familyComplete: true }).partial,
    false,
  )
})

test("buildSessionSummary adds info.cost and family.cost and ignores sessionCost", () => {
  const transcript = summarizeTranscript([
    user("u1", 1),
    assistant(
      "a1",
      { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
      { cost: 0.001, created: 2, completed: 3 },
    ),
  ])
  const info = { cost: 0.01 }
  const family = { cost: 0.02 }

  assert.ok(Math.abs(buildSessionSummary(transcript, { info, family }).cost - 0.03) < 1e-12)
  assert.ok(
    Math.abs(buildSessionSummary(transcript, { info, family, sessionCost: 0.5 }).cost - 0.03) < 1e-12,
  )
  assert.ok(
    Math.abs(buildSessionSummary(transcript, { info: { cost: "0.01" }, family }).cost - 0.03) < 1e-12,
  )
  for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const summary = buildSessionSummary(transcript, { info, family: { cost: bad } })
    assert.ok(Math.abs(summary.cost - 0.01) < 1e-12, String(bad))
  }

  const stale = buildSessionSummary(transcript, {
    info,
    family,
    complete: true,
    familyComplete: false,
  })
  assert.ok(Math.abs(stale.cost - 0.03) < 1e-12)
  assert.equal(stale.partial, true)

  assert.equal(buildSessionSummary(transcript, { info: { cost: 0 }, family: { cost: 0 } }).cost, 0.001)
  assert.ok(
    Math.abs(buildSessionSummary(transcript, { info: { cost: -2 }, family }).cost - 0.02) < 1e-12,
  )
  assert.equal(buildSessionSummary(transcript, { info: { cost: -2 }, family: { cost: 0 } }).cost, 0.001)
  assert.equal(buildSessionSummary(transcript, { info: {}, family }).cost, 0.001)
  assert.equal(buildSessionSummary(transcript, { info: null, family }).cost, 0.001)
})

test("buildSessionSummary clamps negatives and NaNs to zero", () => {
  const summary = buildSessionSummary(summarizeTranscript([]), {
    info: {
      tokens: { input: -50, output: Number.NaN, reasoning: 3, cache: { read: -1, write: 2 } },
      cost: 0.5,
    },
    family: {
      tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
      cost: -1,
    },
    sessionCost: Number.NaN,
    complete: true,
    familyComplete: true,
  })

  assert.deepEqual(summary.totals, {
    input: 1,
    output: 1,
    reasoning: 3,
    cacheRead: 0,
    cacheWrite: 2,
    total: 7,
  })
  assert.ok(Math.abs(summary.cost - 0.5) < 1e-12)
  assert.equal(summary.partial, false)
})

test("familyTotals sums every descendant at any depth and excludes unrelated sessions", () => {
  const sessions = [
    {
      id: "root",
      cost: 9,
      tokens: { input: 900, output: 900, reasoning: 0, cache: { read: 0, write: 0 } },
    },
    {
      id: "c1",
      parentID: "root",
      cost: 0.1,
      tokens: { input: 10, output: 2, reasoning: 1, cache: { read: 3, write: 4 } },
    },
    {
      id: "c2",
      parentID: "root",
      cost: 0.2,
      tokens: { input: 20, output: 5, reasoning: 0, cache: { read: 1, write: 0 } },
    },
    {
      id: "g1",
      parentID: "c1",
      cost: 0.3,
      tokens: { input: 30, output: 3, reasoning: 2, cache: { read: 5, write: 1 } },
    },
    {
      id: "gg1",
      parentID: "g1",
      cost: 0.4,
      tokens: { input: 40, output: 4, reasoning: 0, cache: { read: 0, write: 0 } },
    },
    {
      id: "other",
      parentID: "other-root",
      cost: 5,
      tokens: { input: 500, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    },
  ]
  const result = familyTotals(sessions, "root")

  assert.deepEqual([...result.ids].sort(), ["c1", "c2", "g1", "gg1"])
  assert.equal(result.ids.has("root"), false)
  assert.equal(result.count, 4)
  assert.ok(Math.abs(result.cost - 1) < 1e-12)
  assert.deepEqual(result.tokens, {
    input: 100,
    output: 14,
    reasoning: 3,
    cacheRead: 9,
    cacheWrite: 5,
    total: 131,
  })
})

test("familyTotals defends against cycles, duplicates, shared parents and missing fields", () => {
  const sessions = [
    null,
    "nope",
    { parentID: "root", cost: 1, tokens: { input: 1 } },
    { id: "a", parentID: "root", cost: 0.1, tokens: { input: 5 } },
    { id: "a", parentID: "root", cost: 0.1, tokens: { input: 5 } },
    { id: "b", parentID: "a" },
    {
      id: "c",
      parentID: "b",
      cost: -2,
      tokens: { input: -5, output: 3, cache: { read: -2, write: 4 } },
    },
    { id: "root", parentID: "c", cost: 7, tokens: { input: 70 } },
    { id: "d", parentID: "c", cost: Number.NaN, tokens: null },
    { id: "shared", parentID: "root", cost: 0.01, tokens: { input: 1 } },
    { id: "shared", parentID: "c", cost: 0.01, tokens: { input: 1 } },
  ]
  const result = familyTotals(sessions, "root")

  assert.deepEqual([...result.ids].sort(), ["a", "b", "c", "d", "shared"])
  assert.equal(result.count, 5)
  assert.ok(Math.abs(result.cost - 0.11) < 1e-12)
  assert.deepEqual(result.tokens, {
    input: 6,
    output: 3,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 4,
    total: 13,
  })
})

test("familyTotals returns empty totals for a leaf root or invalid input", () => {
  const zero = {
    input: 0,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    total: 0,
  }
  const empty = familyTotals([], "root")
  assert.equal(empty.count, 0)
  assert.equal(empty.ids.size, 0)
  assert.equal(empty.cost, 0)
  assert.deepEqual(empty.tokens, zero)

  for (const input of [null, undefined, "nope", {}]) {
    const result = familyTotals(input, "root")
    assert.equal(result.count, 0)
    assert.equal(result.ids.size, 0)
    assert.equal(result.cost, 0)
    assert.deepEqual(result.tokens, zero)
  }

  const selfParent = familyTotals([{ id: "root", parentID: "root", cost: 1 }], "root")
  assert.equal(selfParent.count, 0)
  assert.equal(selfParent.cost, 0)

  const noRoot = familyTotals([{ id: "a", parentID: "root", cost: 1 }], "")
  assert.equal(noRoot.count, 0)
  assert.equal(noRoot.cost, 0)

  const nullRoot = familyTotals([{ id: "a", parentID: "root", cost: 1 }], null)
  assert.equal(nullRoot.count, 0)
  assert.equal(nullRoot.cost, 0)
})

test("createFormatters formats ints and percents with one-decimal percent", () => {
  const fmt = createFormatters(i18nLike)

  assert.equal(fmt.int(1234.6), "1,235")
  assert.equal(fmt.int(Number.NaN), "0")
  assert.equal(fmt.int(0), "0")

  assert.equal(fmt.percent(39.2157), "39.2%")
  assert.equal(fmt.percent(99.83), "99.8%")
  assert.equal(fmt.percent(100), "100.0%")
  assert.equal(fmt.percent(0), "0.0%")
  assert.equal(fmt.percent(null), "—")
  assert.equal(fmt.percent(undefined), "—")
  assert.equal(fmt.percent(Number.NaN), "—")
  assert.equal(fmt.percent(Infinity), "—")

  const comma = createFormatters(commaI18n)
  assert.equal(comma.percent(99.83), "99,8%")
})

test("createFormatters fixed uses the host decimal separator", () => {
  const fmt = createFormatters(i18nLike)
  assert.equal(fmt.fixed(0.92376, 3), "0.924")
  assert.equal(fmt.fixed(0.288, 3), "0.288")
  assert.equal(fmt.fixed(1234.5, 2), "1,234.50")
  assert.equal(fmt.fixed(5, 0), "5")

  const comma = createFormatters(commaI18n)
  assert.equal(comma.fixed(1234.5, 2), "1.234,50")
  assert.equal(comma.fixed(0.5, 3), "0,500")
  assert.equal(comma.int(1234.6), "1.235")

  assert.equal(createFormatters(null).fixed(1.25, 2), "1.25")
  const broken = createFormatters({
    Number() {
      throw new Error("boom")
    },
  })
  assert.equal(broken.fixed(1.25, 2), "1.25")
})

test("createFormatters money formats USD thresholds", () => {
  const fmt = createFormatters(i18nLike)

  assert.equal(fmt.money(0, { currency: "USD" }), "$0")
  assert.equal(fmt.money(-1, { currency: "USD" }), "$0")
  assert.equal(fmt.money(0.000001, { currency: "USD" }), "<$0.00001")
  assert.equal(fmt.money(0.000006, { currency: "USD" }), "$0.00001")
  assert.equal(fmt.money(0.00012, { currency: "USD" }), "$0.00012")
  assert.equal(fmt.money(0.01234, { currency: "USD" }), "$0.0123")
  assert.equal(fmt.money(1.234, { currency: "USD" }), "$1.23")
})

test("createFormatters money formats CNY thresholds and rate", () => {
  const fmt = createFormatters(i18nLike)

  assert.equal(fmt.money(0, { currency: "CNY", rate: { value: 7 } }), "¥0")
  assert.equal(fmt.money(-1, { currency: "CNY", rate: { value: 7 } }), "¥0")
  assert.equal(fmt.money(0.000001, { currency: "CNY", rate: { value: 1 } }), "<¥0.0001")
  assert.equal(fmt.money(0.00006, { currency: "CNY", rate: { value: 1 } }), "¥0.0001")
  assert.equal(fmt.money(0.92376, { currency: "CNY", rate: { value: 1 } }), "¥0.924")
  assert.equal(fmt.money(12.345, { currency: "CNY", rate: { value: 1 } }), "¥12.35")
  assert.equal(fmt.money(1, { currency: "CNY", rate: { value: 6.68 } }), "¥6.68")
  assert.equal(fmt.money(0.1, { currency: "CNY", rate: { value: 0.05 } }), "¥0.0050")
  assert.equal(fmt.money(1.234, { currency: "CNY" }), "¥1.23")
})

const payload = {
  session: false,
  totals: { input: 1000, output: 200, reasoning: 50, cacheRead: 500, cacheWrite: 20, total: 1770 },
  cost: 0.0123,
  requests: 3,
  durationMs: 4500,
  cacheHitRate: (500 / 1520) * 100,
  completed: true,
}

const fmt = createFormatters(i18nLike)
const baseView = {
  copy: COPY,
  compact: false,
  detailed: false,
  showCost: true,
  currency: "USD",
  rate: { value: 6.68, at: 0, source: "manual" },
  fmt,
}

test("visibleModel renders the default, detailed and compact item sets", () => {
  const normal = visibleModel(payload, baseView)
  assert.equal(normal.label, "This turn")
  assert.deepEqual(
    normal.items.map((item) => item.key),
    ["input", "output", "cacheRead", "cacheHit", "total"],
  )
  assert.equal(normal.items[0].label, "Input")
  assert.equal(normal.items[0].value, "1,000")
  assert.equal(normal.items[1].value, "200")
  assert.equal(normal.items[2].value, "500")
  assert.equal(normal.items[3].value, "32.9%")
  assert.equal(normal.items[4].value, "1,770")
  assert.equal(normal.items[4].strong, true)
  assert.equal(normal.items[0].strong, undefined)
  assert.equal(normal.costText, "$0.0123")

  const detailed = visibleModel(payload, { ...baseView, detailed: true })
  assert.deepEqual(
    detailed.items.map((item) => item.key),
    ["input", "output", "reasoning", "cacheRead", "cacheWrite", "cacheHit", "total"],
  )
  assert.equal(detailed.items[2].value, "50")
  assert.equal(detailed.items[4].value, "20")

  const compact = visibleModel(payload, { ...baseView, compact: true })
  assert.deepEqual(
    compact.items.map((item) => item.key),
    ["input", "output", "total"],
  )
  assert.equal(compact.costText, "$0.0123")

  const session = visibleModel({ ...payload, session: true }, baseView)
  assert.equal(session.label, "Session")
})

test("visibleModel hides cacheHit when null and cost when off or zero", () => {
  const noHit = visibleModel({ ...payload, cacheHitRate: null }, baseView)
  assert.deepEqual(
    noHit.items.map((item) => item.key),
    ["input", "output", "cacheRead", "total"],
  )

  const missingHit = visibleModel({ ...payload, cacheHitRate: undefined }, baseView)
  assert.equal(missingHit.items.some((item) => item.key === "cacheHit"), false)

  const noCost = visibleModel(payload, { ...baseView, showCost: false })
  assert.equal(noCost.costText, "")

  const zeroCost = visibleModel({ ...payload, cost: 0 }, baseView)
  assert.equal(zeroCost.costText, "")

  const negCost = visibleModel({ ...payload, cost: -1 }, baseView)
  assert.equal(negCost.costText, "")
})

test("lineText joins the label, items and cost with middots", () => {
  const line = lineText(visibleModel(payload, baseView))
  assert.equal(
    line,
    "This turn · Input 1,000 · Output 200 · Cache read 500 · Cache hit 32.9% · Total 1,770 · $0.0123",
  )

  const compact = lineText(
    visibleModel({ ...payload, session: true }, { ...baseView, compact: true, showCost: false }),
  )
  assert.equal(compact, "Session · Input 1,000 · Output 200 · Total 1,770")
})

test("cardModel builds the session breakdown card", () => {
  const sessionPayload = {
    id: "__session__",
    session: true,
    totals: { input: 1000, output: 200, reasoning: 50, cacheRead: 500, cacheWrite: 20, total: 1770 },
    cost: 0.0123,
    requests: 3,
    durationMs: 65000,
    cacheHitRate: 50,
    turns: 2,
    partial: true,
  }
  const cm = cardModel(sessionPayload, {
    ...baseView,
    currency: "CNY",
    rate: { value: 6.68, at: 0, source: "manual" },
  })

  assert.equal(cm.eyebrow, "Session breakdown")
  assert.equal(cm.total, "1,770")
  assert.equal(cm.unit, "tokens")
  assert.equal(cm.hasCost, true)
  assert.equal(cm.costMain, "¥0.082")
  assert.equal(cm.costAlt, "≈ $0.0123")
  assert.deepEqual(
    cm.composition.map((part) => part.key),
    ["input", "output", "reasoning", "cacheRead", "cacheWrite"],
  )
  assert.ok(Math.abs(cm.composition.reduce((sum, part) => sum + part.share, 0) - 1) < 1e-9)
  assert.equal(cm.cells.length, 5)
  assert.deepEqual(
    cm.cells.map((cell) => cell.key),
    ["input", "output", "reasoning", "cacheRead", "cacheWrite"],
  )
  assert.equal(cm.cells[0].label, "Input")
  assert.equal(cm.cells[0].value, "1,000")
  assert.equal(cm.cells[3].label, "Cache read")
  assert.deepEqual(cm.cacheHit, { label: "Cache hit", value: "50.0%", hidden: false })
  assert.equal(cm.meta, "2 turns · 3 model requests · 1m 5s · loaded")
  assert.equal(cm.rateText, "Exchange rate 6.68 · manual")
})

test("cardModel renders a footer payload without session-only metadata", () => {
  const cm = cardModel(payload, baseView)
  assert.equal(cm.eyebrow, "Turn breakdown")
  assert.equal(cm.hasCost, true)
  assert.equal(cm.costMain, "$0.0123")
  assert.equal(cm.costAlt, "")
  assert.equal(cm.rateText, "")
  assert.deepEqual(cm.cacheHit, { label: "Cache hit", value: "32.9%", hidden: false })
  assert.equal(cm.meta, "3 model requests · 5s")

  const bare = { ...payload, cost: 0.5, requests: 1, durationMs: 0, cacheHitRate: null, partial: true }
  const noMeta = cardModel(bare, baseView)
  assert.equal(noMeta.eyebrow, "Turn breakdown")
  assert.equal(noMeta.hasCost, true)
  assert.equal(noMeta.costMain, "$0.5000")
  assert.equal(noMeta.costAlt, "")
  assert.equal(noMeta.rateText, "")
  assert.deepEqual(noMeta.cacheHit, { label: "Cache hit", value: "—", hidden: true })
  assert.equal(noMeta.meta, "1 model requests")

  const hidden = cardModel(payload, { ...baseView, showCost: false })
  assert.equal(hidden.hasCost, false)
  assert.equal(hidden.costMain, "")
  assert.equal(hidden.costAlt, "")
  assert.equal(hidden.rateText, "")

  const zero = cardModel({ ...payload, cost: 0 }, baseView)
  assert.equal(zero.hasCost, false)
  assert.equal(zero.costMain, "")
})

test("cardModel reports the auto and fallback exchange-rate lines", () => {
  const at = new Date(2026, 11, 20, 12, 0, 0).getTime()
  const sessionPayload = {
    id: "__session__",
    session: true,
    totals: { input: 10, output: 10, reasoning: 0, cacheRead: 0, cacheWrite: 0, total: 20 },
    cost: 0.5,
    requests: 1,
    durationMs: 0,
    cacheHitRate: null,
    turns: 1,
    partial: false,
  }
  const cnyView = { ...baseView, currency: "CNY" }

  const auto = cardModel(sessionPayload, {
    ...cnyView,
    rate: { value: 7.1234, at, source: "auto" },
  })
  assert.equal(auto.rateText, "Exchange rate 7.12 · auto (2026-12-20)")
  assert.equal(auto.costMain, "¥3.56")
  assert.equal(auto.costAlt, "≈ $0.5000")
  assert.equal(auto.meta, "1 turn · 1 model requests")

  const fallback = cardModel(sessionPayload, {
    ...cnyView,
    rate: { value: 6.68, at: 0, source: "fallback" },
  })
  assert.equal(fallback.rateText, "Exchange rate 6.68 · fallback")
})

test("rateLine reports the rate only for paid CNY values", () => {
  const base = { currency: "CNY", copy: COPY, showCost: true, cost: 0.1, dateText: "2026-12-20" }

  assert.equal(rateLine({ value: 6.68, at: 0, source: "manual" }, base), "Exchange rate 6.68 · manual")
  assert.equal(
    rateLine({ value: 7.1, at: 123, source: "auto" }, base),
    "Exchange rate 7.10 · auto (2026-12-20)",
  )
  assert.equal(rateLine({ value: 7.1, at: 0, source: "auto" }, base), "Exchange rate 7.10 · auto")
  assert.equal(
    rateLine({ value: 6.68, at: 0, source: "fallback" }, base),
    "Exchange rate 6.68 · fallback",
  )

  assert.equal(rateLine({ value: 6.68, at: 0, source: "manual" }, { ...base, currency: "USD" }), "")
  assert.equal(rateLine({ value: 6.68, at: 0, source: "manual" }, { ...base, showCost: false }), "")
  assert.equal(rateLine({ value: 6.68, at: 0, source: "manual" }, { ...base, cost: 0 }), "")
  assert.equal(rateLine({ value: 0, at: 0, source: "manual" }, base), "")

  assert.equal(rateDateText(0), "")
  assert.equal(rateDateText(new Date(2026, 0, 5, 8, 0, 0).getTime()), "2026-01-05")
})

const ZH_COPY = { ...COPY, session: "本次会话" }

test("pillLabel shortens the composer pill to session, tokens and cost", () => {
  const summary = {
    session: true,
    totals: { total: 109276834 },
    cost: 7.81,
  }
  const view = {
    ...baseView,
    currency: "CNY",
    rate: { value: 1, at: 0, source: "manual" },
  }
  assert.equal(
    pillLabel(summary, { ...view, copy: ZH_COPY }),
    "本次会话 · 109,276,834 tokens · ¥7.81",
  )
  assert.equal(pillLabel(summary, view), "Session · 109,276,834 tokens · ¥7.81")

  const costOnly = { ...summary, totals: { total: 0 } }
  assert.equal(pillLabel(costOnly, { ...view, copy: ZH_COPY }), "本次会话 · ¥7.81")
  assert.equal(pillLabel(costOnly, view), "Session · ¥7.81")

  assert.equal(
    pillLabel(summary, { ...view, copy: ZH_COPY, showCost: false }),
    "本次会话 · 109,276,834 tokens",
  )

  assert.equal(pillLabel({ ...summary, cost: 0 }, { ...view, copy: ZH_COPY }), "本次会话 · 109,276,834 tokens")
  assert.equal(pillLabel({ session: true, totals: { total: 0 }, cost: 0 }, { ...view, copy: ZH_COPY }), "本次会话")
})

test("pillLabel defends against missing payloads and formats both currencies", () => {
  assert.equal(pillLabel(null, baseView), "Session")
  assert.equal(pillLabel(undefined, baseView), "Session")
  assert.equal(pillLabel({}, baseView), "Session")
  assert.equal(pillLabel(null, null), "")
  assert.equal(pillLabel({ totals: { total: 5 } }, null), "5")
  assert.equal(pillLabel({ totals: { total: "12.6" }, cost: "0.5" }, null), "13")
  assert.equal(
    pillLabel({ totals: { total: 1000 }, cost: 0.0123 }, { ...baseView, showCost: true, currency: "USD" }),
    "Session · 1,000 tokens · $0.0123",
  )
  assert.equal(
    pillLabel(
      { totals: { total: 1000 }, cost: 0.1 },
      { ...baseView, showCost: true, currency: "CNY", rate: { value: 6.68, at: 0, source: "manual" } },
    ),
    "Session · 1,000 tokens · ¥0.668",
  )
  assert.equal(pillLabel({ totals: { total: 1000 }, cost: 0.1 }, { ...baseView, showCost: false }), "Session · 1,000 tokens")
})

test("shouldShowSummary requires tokens or cost", () => {
  assert.equal(shouldShowSummary(null), false)
  assert.equal(shouldShowSummary({}), false)
  assert.equal(shouldShowSummary({ totals: { total: 0 }, cost: 0 }), false)
  assert.equal(shouldShowSummary({ totals: { total: 5 }, cost: 0 }), true)
  assert.equal(shouldShowSummary({ totals: { total: 0 }, cost: 0.01 }), true)
  assert.equal(shouldShowSummary({ totals: { total: 5 }, cost: 0.01 }), true)
  assert.equal(shouldShowSummary({ totals: {}, cost: 0 }), false)
  assert.equal(shouldShowSummary({ totals: { total: NaN }, cost: 0 }), false)
  assert.equal(shouldShowSummary({ totals: { total: -5 }, cost: 0 }), false)
  assert.equal(shouldShowSummary({ totals: { total: 0 }, cost: NaN }), false)
  assert.equal(shouldShowSummary({ totals: { total: -1 }, cost: -0.01 }), false)
})
