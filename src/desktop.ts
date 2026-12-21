import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import coreModule from "./core.cjs"
import desktopModule from "./desktop-core.cjs"

const core: any = coreModule
const dc: any = desktopModule

type Options = {
  compact?: boolean
  detailed?: boolean
  showCost?: boolean
  popoverSide?: "left" | "right"
  currency?: "CNY" | "USD" | "auto"
  usdToCny?: number | "auto"
  [k: string]: unknown
}

type Rate = {
  value: number
  at: number
  source: "manual" | "auto" | "fallback"
}

type SessionState = {
  loading: boolean
  again: boolean
  loaded: boolean
  error: string | null
  retries: number
  seq: number
  messages: any[]
  complete: boolean
  forceFull: boolean
  info: any
  familyIds: Set<string>
  familyComplete: boolean
  summary: any
}

const DEFAULT_USD_TO_CNY = 6.68
const FX_URL = "https://open.er-api.com/v6/latest/USD"
const FX_TTL_MS = 24 * 60 * 60 * 1000
const FX_TIMEOUT_SECONDS = 8
const MESSAGE_LIMIT = 200
const MESSAGE_PAGE_CAP = 5
const PROJECT_LIMIT = 200
const PROJECT_PAGE_CAP = 5
const CHILD_LIMIT = 200
const CHILD_PAGE_CAP = 6
const MAX_SESSIONS = 24
const RETRY_DELAYS = [2000, 5000, 15000, 60000]
const REFRESH_EVENTS = new Set([
  "session.status",
  "session.idle",
  "session.step.ended",
  "session.step.failed",
  "session.compaction.ended",
  "session.compaction.failed",
  "session.synthetic",
  "session.created",
  "session.deleted",
  "session.renamed",
  "session.forked",
  "session.moved",
  "session.archived",
  "session.unarchived",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
])
const shouldRefresh = (type: string) =>
  REFRESH_EVENTS.has(type) ||
  type.startsWith("session.usage.") ||
  type.startsWith("session.revert.") ||
  type.startsWith("session.inbox.")
const COLORS: Record<string, string> = {
  input: "#7698fd",
  output: "#49c970",
  reasoning: "#8271f8",
  cacheRead: "#c3d4fd",
  cacheWrite: "#ff8648",
}

const COPY = {
  en: {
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
    composition: "Token composition",
    loaded: "loaded",
    showDetails: "Show token breakdown",
    hideDetails: "Hide token breakdown",
  },
  zh: {
    turnLabel: "本轮",
    turn: "轮",
    session: "本次会话",
    input: "输入",
    output: "输出",
    reasoning: "推理",
    cacheRead: "缓存读",
    cacheWrite: "缓存写",
    cacheHit: "缓存命中",
    total: "合计",
    tokens: "tokens",
    requests: "次模型请求",
    rate: "汇率",
    rateManual: "手动",
    rateAuto: "自动",
    rateFallback: "兜底",
    breakdown: "本轮明细",
    sessionBreakdown: "会话明细",
    turns: "轮",
    composition: "tokens 构成",
    loaded: "已加载",
    showDetails: "查看用量明细",
    hideDetails: "收起用量明细",
  },
}

export default plugin.defineWindow<Options>((ctx) => {
  const Sessions = ctx.GetService("Sessions")
  const Server = ctx.GetService("Server")
  const I18n = ctx.GetService("I18n")
  const Store = ctx.GetService("Store")
  const Http = ctx.GetService("Http")

  const bump = ctx.CreateSignal<[]>()
  const options = (ctx.options || {}) as Options
  const compact = options.compact === true
  const detailed = options.detailed === true
  const showCost = options.showCost !== false
  const popoverSide = core.normalizePopoverSide(options.popoverSide) as "left" | "right"
  const autoRate = String(options.usdToCny).toLowerCase() === "auto"
  const manualValue = core.finite(options.usdToCny)
  const manualRate = manualValue > 0 ? manualValue : DEFAULT_USD_TO_CNY
  const rate: Rate = { value: manualRate, at: 0, source: "manual" }
  const fxStore = Store.Value<{ rate: number; at: number } | null>("fx", null)

  const localeId = () => {
    try {
      const info = I18n.Locale()
      if (info && info.id) return String(info.id).toLowerCase()
      if (info && info.tag) return String(info.tag).toLowerCase()
    } catch {}
    return "en"
  }

  const copyFor = (id: string) => (String(id || "").toLowerCase().startsWith("zh") ? COPY.zh : COPY.en)

  const currencyFor = (): "CNY" | "USD" => core.normalizeCurrency(options.currency, localeId())

  const viewOptions = () => ({
    copy: copyFor(localeId()),
    compact,
    detailed,
    showCost,
    currency: currencyFor(),
    rate,
    fmt: dc.createFormatters(I18n),
  })

  const sessions = new Map<string, SessionState>()
  const timers = new Map<string, number>()
  const warned = new Set<string>()
  let disposed = false
  let fxLoading = false
  let pillContribution: Contribution | null = null
  let pinnedKey: string | null = null

  const warnOnce = (error: unknown) => {
    const text =
      error && (error as any).message ? String((error as any).message) : String(error)
    if (warned.has(text)) return
    warned.add(text)
    console.warn("[token-usage-gui] " + text)
  }

  const makeState = (): SessionState => ({
    loading: false,
    again: false,
    loaded: false,
    error: null,
    retries: 0,
    seq: 0,
    messages: [],
    complete: false,
    forceFull: false,
    info: null,
    familyIds: new Set<string>(),
    familyComplete: false,
    summary: null,
  })

  const clearTimers = () => {
    for (const handle of timers.values()) clearTimeout(handle)
    timers.clear()
  }

  ctx.Disposing.Connect(() => {
    disposed = true
    clearTimers()
  })

  const schedule = (sessionId: string, delay = 400) => {
    if (!sessionId || disposed) return
    if (timers.has(sessionId)) return
    const handle = setTimeout(() => {
      timers.delete(sessionId)
      if (disposed) return
      void refresh(sessionId)
    }, Math.max(0, delay))
    timers.set(sessionId, handle)
  }

  const scheduleNow = (sessionId: string) => {
    if (!sessionId || disposed) return
    const handle = timers.get(sessionId)
    if (handle !== undefined) {
      clearTimeout(handle)
      timers.delete(sessionId)
    }
    schedule(sessionId, 0)
  }

  const putState = (sessionId: string, state: SessionState) => {
    sessions.delete(sessionId)
    sessions.set(sessionId, state)
    while (sessions.size > MAX_SESSIONS) {
      let evicted = false
      for (const key of sessions.keys()) {
        if (key === sessionId) continue
        sessions.delete(key)
        const handle = timers.get(key)
        if (handle !== undefined) {
          clearTimeout(handle)
          timers.delete(key)
        }
        if (pinnedKey && pinnedKey.startsWith(key + ":")) pinnedKey = null
        evicted = true
        break
      }
      if (!evicted) break
    }
  }

  const ensure = (sessionId: string): SessionState => {
    let st = sessions.get(sessionId)
    if (!st) {
      st = makeState()
      putState(sessionId, st)
    } else {
      putState(sessionId, st)
    }
    if (!st.loaded && !st.loading && !st.error) schedule(sessionId, 0)
    return st
  }

  const refresh = async (sessionId: string): Promise<void> => {
    if (disposed) return
    let st = sessions.get(sessionId)
    if (!st) {
      st = makeState()
      putState(sessionId, st)
    }
    if (st.loading) {
      st.again = true
      return
    }
    st.loading = true
    const state = st
    task.spawn(async () => {
      try {
        const encoded = Server.EncodeUri(sessionId)
        const live = Sessions.Get(sessionId)
        const reqOptions = live && live.serverId ? { server: live.serverId } : undefined
        const get = (path: string): Promise<any> =>
          Promise.resolve(Server.RequestAsync<any>("GET", path, undefined, reqOptions)).catch((e: any) => ({
            ok: false,
            status: 0,
            error: String((e && e.message) || e),
          }))

        const fetchMessages = async (
          encoded: string,
          get: (path: string) => Promise<any>,
          maxPages: number,
        ): Promise<{ messages: any[]; complete: boolean }> => {
          const all: any[] = []
          let complete = false
          let cursor: string | null = null
          for (let page = 0; page < maxPages; page += 1) {
            const path =
              cursor === null
                ? `/api/session/${encoded}/message?limit=${MESSAGE_LIMIT}&order=desc`
                : `/api/session/${encoded}/message?limit=${MESSAGE_LIMIT}&cursor=${encodeURIComponent(cursor)}`
            const res = await get(path)
            if (disposed) return { messages: all, complete: false }
            if (!res || !res.ok) {
              throw new Error((res && (res.error || `HTTP ${res.status}`)) || "messages request failed")
            }
            const json = res.json
            if (!json || !Array.isArray(json.data)) throw new Error("unexpected message response")
            const parsed = dc.parseMessagesResponse(json)
            all.unshift(...parsed.messages)
            if (json.data.length < MESSAGE_LIMIT) {
              complete = true
              break
            }
            if (!parsed.nextCursor) {
              complete = true
              break
            }
            cursor = parsed.nextCursor
          }
          return { messages: all, complete }
        }

        const fetchProjectSessions = async (
          get: (path: string) => Promise<any>,
          filter: string,
        ): Promise<{ items: any[]; complete: boolean }> => {
          // Project session list: one page usually holds the whole family.
          const items: any[] = []
          let complete = false
          let cursor: string | null = null
          for (let page = 0; page < PROJECT_PAGE_CAP; page += 1) {
            const path =
              cursor === null
                ? `/api/session?${filter}&limit=${PROJECT_LIMIT}&order=desc`
                : `/api/session?${filter}&limit=${PROJECT_LIMIT}&cursor=${encodeURIComponent(cursor)}`
            const res = await get(path)
            if (disposed) return { items, complete: false }
            const ok = res && res.ok && res.json && Array.isArray(res.json.data)
            if (!ok) {
              if (page === 0) {
                throw new Error(
                  (res && (res.error || `HTTP ${res.status}`)) || "session list request failed",
                )
              }
              return { items, complete: false }
            }
            const data = res.json.data
            items.push(...data)
            if (data.length < PROJECT_LIMIT) {
              complete = true
              break
            }
            const next =
              res.json.cursor && typeof res.json.cursor.next === "string" ? res.json.cursor.next : null
            if (!next) {
              complete = true
              break
            }
            cursor = next
          }
          return { items, complete }
        }

        const fetchChildren = async (
          encoded: string,
          get: (path: string) => Promise<any>,
        ): Promise<{ children: any[]; complete: boolean }> => {
          // Fallback when the project list is unavailable: direct child sessions only.
          const collected: any[] = []
          const seen = new Set<string>()
          let complete = true
          let budget = CHILD_PAGE_CAP
          let cursor: string | null = null
          for (;;) {
            if (budget <= 0) {
              complete = false
              break
            }
            budget -= 1
            const path =
              cursor === null
                ? `/api/session?parentID=${encodeURIComponent(sessionId)}&limit=${CHILD_LIMIT}&order=desc`
                : `/api/session?parentID=${encodeURIComponent(sessionId)}&limit=${CHILD_LIMIT}&cursor=${encodeURIComponent(cursor)}`
            const res = await get(path)
            if (disposed) return { children: collected, complete: false }
            if (!res || !res.ok || !res.json || !Array.isArray(res.json.data)) {
              complete = false
              break
            }
            const data = res.json.data
            for (const child of data) {
              if (!child || !child.id) continue
              if (child.parentID && String(child.parentID) !== sessionId) continue
              const id = String(child.id)
              if (seen.has(id)) continue
              seen.add(id)
              collected.push(child)
            }
            if (data.length < CHILD_LIMIT) break
            const next =
              res.json.cursor && typeof res.json.cursor.next === "string" ? res.json.cursor.next : null
            if (!next) break
            cursor = next
          }
          return { children: collected, complete }
        }

        const full = !state.loaded || state.forceFull || state.messages.length === 0
        if (state.forceFull) state.forceFull = false
        const [msgRes, ires] = await Promise.all([
          fetchMessages(encoded, get, full ? MESSAGE_PAGE_CAP : 1),
          get(`/api/session/${encoded}`),
        ])
        if (disposed) return
        if (full) {
          state.messages = msgRes.messages
          state.complete = msgRes.complete
        } else if (dc.needsFullReload(state.messages, msgRes.messages, MESSAGE_LIMIT)) {
          const fullRes = await fetchMessages(encoded, get, MESSAGE_PAGE_CAP)
          if (disposed) return
          state.messages = fullRes.messages
          state.complete = fullRes.complete
        } else {
          state.messages = dc.mergeMessages(state.messages, msgRes.messages)
        }
        if (ires && ires.ok && ires.json && ires.json.data != null) {
          state.info = ires.json.data
        }
        const info = state.info
        let family: any = null
        let familyIds = new Set<string>()
        let familyComplete = false
        const filter =
          info && info.projectID
            ? `project=${encodeURIComponent(info.projectID)}`
            : info && info.location && info.location.directory
              ? `directory=${encodeURIComponent(info.location.directory)}`
              : null
        if (filter) {
          try {
            const listed = await fetchProjectSessions(get, filter)
            if (disposed) return
            const ft = dc.familyTotals(listed.items, sessionId)
            family = { cost: ft.cost, tokens: ft.tokens }
            familyIds = ft.ids
            familyComplete = listed.complete
          } catch {
            familyComplete = false
          }
        }
        if (!family) {
          const cr = await fetchChildren(encoded, get)
          if (disposed) return
          const ft = dc.familyTotals(cr.children, sessionId)
          family = { cost: ft.cost, tokens: ft.tokens }
          familyIds = ft.ids
          familyComplete = cr.complete
        }
        state.familyIds = familyIds
        state.familyComplete = familyComplete
        const revertId = info && info.revert && info.revert.messageID ? info.revert.messageID : undefined
        const transcript = dc.summarizeTranscript(state.messages, revertId)
        state.summary = dc.buildSessionSummary(transcript, {
          info,
          family,
          familyComplete,
          complete: state.complete,
        })
        state.loaded = true
        state.retries = 0
        state.error = null
      } catch (error) {
        state.error = error && (error as any).message ? String((error as any).message) : String(error)
        state.retries += 1
        warnOnce(error)
      } finally {
        state.loading = false
        if (!disposed) {
          state.seq += 1
          bump.Fire()
          try {
            if (pillContribution) pillContribution.Refresh()
          } catch {}
        }
        const stillCurrent = sessions.get(sessionId) === state
        if (state.again) {
          state.again = false
          if (stillCurrent) schedule(sessionId, 0)
        }
        if (state.error) {
          const delay = RETRY_DELAYS[Math.min(state.retries - 1, RETRY_DELAYS.length - 1)]
          if (stillCurrent) schedule(sessionId, delay)
        }
      }
    })
  }

  const cardNode = (cm: any, ikey: string, mode: "tooltip" | "menu" = "tooltip") => {
    const headLeft = ui.col({ key: "title", gap: 2, shrink: true }, [
      ui.text(cm.eyebrow, { key: "eyebrow", size: 10, weight: "semibold", color: "text-weaker" }),
      ui.row({ key: "total", gap: 5, align: "end" }, [
        ui.text(cm.total, {
          key: "total-num",
          size: 20,
          weight: "semibold",
          color: "text-strong",
          tabular: true,
          selectable: true,
        }),
        ui.text(cm.unit, { key: "total-unit", size: 10, color: "text-weaker" }),
      ]),
    ])
    const headChildren: any[] = [headLeft]
    if (cm.hasCost) {
      const costChildren: any[] = [
        ui.text(cm.costMain, {
          key: "cost-main",
          size: 14,
          weight: "semibold",
          color: "text-strong",
          tabular: true,
          selectable: true,
        }),
      ]
      if (cm.costAlt) {
        costChildren.push(
          ui.text(cm.costAlt, { key: "cost-alt", size: 10, color: "text-weaker", selectable: true }),
        )
      }
      headChildren.push(ui.col({ key: "cost", gap: 1, align: "end", shrink: true }, costChildren))
    }
    const head = ui.row(
      { key: "head", justify: "between", align: "start", gap: 14, w: "full", minW: 0 },
      headChildren,
    )

    const bar = ui.row(
      { key: "bar", w: "full", h: 6, gap: 2, radius: 3, fill: "surface-3", clip: 3 },
      cm.composition.map((part: any) =>
        ui.box({
          key: part.key,
          h: "full",
          w: `${(part.share * 100).toFixed(3)}%` as `${number}%`,
          fill: ui.hex(COLORS[part.key] || "#7698fd"),
        }),
      ),
    )

    const cellNodes: any[] = []
    for (const cell of cm.cells) {
      cellNodes.push(
        ui.row(
          { key: "c:" + cell.key, justify: "between", align: "center", gap: 6, minW: 0, shrink: true },
          [
            ui.row({ key: "cl:" + cell.key, gap: 6, align: "center" }, [
              ui.box({
                key: "dot:" + cell.key,
                w: 6,
                h: 6,
                radius: 2,
                fill: ui.hex(COLORS[cell.key] || "#7698fd"),
              }),
              ui.text(cell.label, { key: "lbl:" + cell.key, size: 11, color: "text-weak" }),
            ]),
            ui.text(cell.value, {
              key: "val:" + cell.key,
              size: 12,
              color: "text-base",
              weight: "medium",
              tabular: true,
              selectable: true,
            }),
          ],
        ),
      )
    }
    if (!cm.cacheHit.hidden) {
      cellNodes.push(
        ui.row(
          { key: "c:cacheHit", justify: "between", align: "center", gap: 6, minW: 0, shrink: true },
          [
            ui.row({ key: "cl:cacheHit", gap: 6, align: "center" }, [
              ui.box({
                key: "dot:cacheHit",
                w: 6,
                h: 6,
                radius: 3,
                border: "text-weak",
                borderWidth: 1,
              }),
              ui.text(cm.cacheHit.label, { key: "lbl:cacheHit", size: 11, color: "text-weak" }),
            ]),
            ui.text(cm.cacheHit.value, {
              key: "val:cacheHit",
              size: 12,
              color: "text-base",
              weight: "medium",
              tabular: true,
              selectable: true,
            }),
          ],
        ),
      )
    }
    const grid = ui.box(
      { key: "grid", cols: 2, gap: 6, w: "full", minW: 0, shrink: true },
      cellNodes,
    )

    const children: any[] = [
      head,
      bar,
      grid,
      ui.box({ key: "div", w: "full", h: 1, fill: "border-weak" }),
    ]
    if (cm.meta) {
      children.push(ui.text(cm.meta, { key: "meta", size: 11, color: "text-weaker", selectable: true }))
    }
    if (cm.rateText) {
      children.push(ui.text(cm.rateText, { key: "rate", size: 10, color: "text-weaker" }))
    }
    const rootProps: any =
      mode === "menu"
        ? { key: ikey, w: "full", maxW: 320, minW: 0, shrink: true, gap: 10 }
        : { key: ikey, maxW: 320, minW: 0, shrink: true, gap: 10 }
    return ui.col(rootProps, children)
  }

  const renderFooter = (
    view: View,
    args: { payload: any; sessionId: string; messageId: string },
    version: string,
  ): UiNode => {
    const { payload, sessionId, messageId } = args
    const opts = viewOptions()
    const vm = dc.visibleModel(payload, opts)
    const cm = dc.cardModel(payload, opts)
    const copy = opts.copy
    const key = `${sessionId}:${messageId}`
    const pinned = pinnedKey === key

    const rowChildren: any[] = []
    rowChildren.push(
      ui.text(vm.label, { key: "label", size: 11, color: "text-weaker", weight: "medium" }),
    )
    for (const item of vm.items) {
      rowChildren.push(ui.text("·", { key: "sep:" + item.key, color: "text-weaker" }))
      rowChildren.push(
        ui.row({ key: "i:" + item.key, gap: 4, align: "center" }, [
          ui.text(item.label, { size: 11, color: "text-weaker" }),
          ui.text(item.value, {
            size: 12,
            color: item.strong ? "text-base" : "text-weak",
            weight: item.strong ? "semibold" : "regular",
            tabular: true,
          }),
        ]),
      )
    }
    if (vm.costText) {
      rowChildren.push(ui.text("·", { key: "sep:cost", color: "text-weaker" }))
      rowChildren.push(
        ui.text(vm.costText, {
          key: "cost",
          size: 12,
          weight: "semibold",
          color: "text-base",
          tabular: true,
        }),
      )
    }
    rowChildren.push(
      ui.iconButton({
        key: "info:" + key,
        icon: "info",
        label: pinned ? copy.hideDetails : copy.showDetails,
        size: "small",
        variant: "ghost",
        pressed: pinned,
        onPress: () => {
          pinnedKey = pinnedKey === key ? null : key
          bump.Fire()
        },
      }),
    )

    const triggerRow = ui.row(
      {
        key: "row:" + key,
        wrap: true,
        gap: 6,
        align: "center",
        px: 9,
        py: 5,
        ml: -9,
        radius: 8,
        hover: "surface-hover",
      },
      rowChildren,
    )

    const card = view.Memo("tu:card:" + key, version, () => cardNode(cm, "card:" + key, "tooltip"))

    return ui.tooltip(
      {
        key: "tip:" + key,
        side: popoverSide === "right" ? "right" : "left",
        align: "center",
        gap: 8,
        open: pinned,
      },
      [triggerRow, card],
    )
  }

  I18n.Changed.Connect(() => {
    bump.Fire()
    if (autoRate && currencyFor() === "CNY" && rate.source !== "auto") task.spawn(loadRate)
  })

  Server.OnEvent<any>("session.", { allServers: true }).Connect((event) => {
    const type = (event && event.type) || ""
    if (!type || !shouldRefresh(type)) return
    const d: any = (event && event.data) || {}
    const id = d.sessionID || d.sessionId || (d.session && d.session.id) || d.id
    if (type === "session.deleted") {
      if (id) {
        if (sessions.has(id)) {
          sessions.delete(id)
          const handle = timers.get(id)
          if (handle !== undefined) {
            clearTimeout(handle)
            timers.delete(id)
          }
          if (pinnedKey && pinnedKey.startsWith(id + ":")) pinnedKey = null
          bump.Fire()
        }
        for (const [sid, st] of sessions) {
          if (st.familyIds && st.familyIds.has(id)) schedule(sid)
        }
      }
      return
    }
    if (type.startsWith("session.revert.")) {
      const st0 = id ? sessions.get(id) : undefined
      if (st0) st0.forceFull = true
    }
    if (id) {
      let matched = false
      for (const [sid, st] of sessions) {
        if (sid === id || (st.familyIds && st.familyIds.has(id))) {
          schedule(sid)
          matched = true
        }
      }
      if (!matched && (type === "session.created" || type === "session.forked")) {
        for (const sid of sessions.keys()) schedule(sid)
      }
    }
  })

  Server.Connected.Connect((connected) => {
    if (!connected) return
    for (const id of sessions.keys()) scheduleNow(id)
  })

  Sessions.RoutedChanged.Connect((s) => {
    pinnedKey = null
    if (s && s.id && sessions.has(s.id)) schedule(s.id, 0)
    bump.Fire()
  })

  ctx.AddSlot({
    id: "turn-footer",
    at: "session.message.footer",
    order: 50,
    render(view: View, props: MessageFooterSlotProps) {
      if (!props || !props.sessionId || !props.messageId) return null
      const sid = props.sessionId
      const st = ensure(sid)
      const version = [
        bump.Version(),
        st ? st.seq : 0,
        props.inputTokens,
        props.outputTokens,
        props.reasoningTokens,
        props.cacheReadTokens,
        props.cacheWriteTokens,
        props.cost,
        props.steps,
        props.completed ? "1" : "0",
        view.dark ? "d" : "l",
        localeId(),
      ].join("|")
      const input = core.finite(props.inputTokens)
      const output = core.finite(props.outputTokens)
      const reasoning = core.finite(props.reasoningTokens)
      const cacheRead = core.finite(props.cacheReadTokens)
      const cacheWrite = core.finite(props.cacheWriteTokens)
      const totals = {
        input,
        output,
        reasoning,
        cacheRead,
        cacheWrite,
        total: input + output + reasoning + cacheRead + cacheWrite,
      }
      const payload = {
        session: false,
        totals,
        cost: core.finite(props.cost),
        requests: core.finite(props.steps),
        durationMs: st && st.loaded ? dc.turnSpanFor(st.messages, props.messageId) : 0,
        cacheHitRate: core.cacheHitRate(totals),
        completed: Boolean(props.completed),
      }
      if (!dc.shouldShowSummary(payload)) return null
      return renderFooter(
        view,
        {
          payload,
          sessionId: props.sessionId,
          messageId: props.messageId,
        },
        version,
      )
    },
  })

  pillContribution = ctx.AddComposerPill({
    id: "session-summary",
    order: 50,
    show(props) {
      const sid = props && props.sessionId
      if (!sid) return null
      ensure(sid)
      const st = sessions.get(sid)
      const sum = st && st.summary
      if (!sum) return null
      if (!(sum.totals.total > 0 || sum.cost > 0)) return null
      const opts = viewOptions()
      return { label: dc.pillLabel(sum, opts), title: opts.copy.sessionBreakdown + " · " + opts.copy.session }
    },
    renderMenu(view, props) {
      const sid = props.sessionId
      const st = sessions.get(sid)
      const version = [
        bump.Version(),
        st ? st.seq : 0,
        view.dark ? "d" : "l",
        localeId(),
      ].join("|")
      return view.Memo("tu:summary:" + sid, version, () => {
        const current = sessions.get(sid)
        if (!current || !current.summary) return null
        const opts = viewOptions()
        const cm = dc.cardModel(current.summary, opts)
        return cardNode(cm, "card:summary", "menu")
      })
    },
  })

  const readFx = () => {
    let cached: any = null
    try {
      cached = fxStore.Get()
    } catch {
      cached = null
    }
    if (!cached || typeof cached !== "object") return null
    const value = Number(cached.rate)
    if (!Number.isFinite(value) || value <= 0) return null
    return { rate: value, at: Number(cached.at) || 0 }
  }

  const applyRateChange = () => {
    bump.Fire()
    try {
      if (pillContribution) pillContribution.Refresh()
    } catch {}
  }

  const loadRate = async () => {
    if (fxLoading) return
    fxLoading = true
    try {
      if (!autoRate || currencyFor() !== "CNY" || disposed) return
      const cached = readFx()
      if (cached) {
        rate.value = cached.rate
        rate.at = cached.at
        rate.source = "auto"
        applyRateChange()
        if (cached.at > 0 && Date.now() - cached.at < FX_TTL_MS) return
      }
      try {
        const res = await Http.FetchAsync<any>({
          url: FX_URL,
          method: "GET",
          headers: { accept: "application/json" },
          timeout: FX_TIMEOUT_SECONDS,
        })
        if (disposed) return
        if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 0}`)
        let json: any = res.json
        if (!json && res.text) json = JSON.parse(res.text)
        const value = Number(json && json.rates && json.rates.CNY)
        if (!Number.isFinite(value) || value <= 0) throw new Error("invalid CNY rate")
        rate.value = value
        rate.at = Date.now()
        rate.source = "auto"
        try {
          fxStore.Set({ rate: value, at: rate.at })
        } catch {}
        applyRateChange()
      } catch (error: any) {
        if (disposed) return
        if (!cached) {
          rate.value = manualRate
          rate.at = 0
          rate.source = "fallback"
          applyRateChange()
        }
        console.warn(
          "[token-usage-gui] exchange-rate fetch failed; using",
          rate.value,
          error && error.message ? error.message : error,
        )
      }
    } finally {
      fxLoading = false
    }
  }

  task.spawn(loadRate)
})
