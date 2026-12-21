/*! opencode-token-usage-gui v0.4.2 | MIT | https://github.com/AquariusCZ/opencode-token-usage-gui */
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/core.cjs
var require_core = __commonJS({
  "src/core.cjs"(exports, module2) {
    "use strict";
    var METRICS = Object.freeze([
      "input",
      "output",
      "reasoning",
      "cacheRead",
      "cacheWrite",
      "total"
    ]);
    var TOKEN_KEYS = Object.freeze(["input", "output", "reasoning", "cacheRead", "cacheWrite"]);
    function finite(value) {
      const number = Number(value);
      return Number.isFinite(number) ? number : 0;
    }
    function clampNumber(value, min, max, fallback) {
      const number = Number(value);
      if (!Number.isFinite(number)) return fallback;
      return Math.min(max, Math.max(min, number));
    }
    function smoothingAlpha(dtMs, tauMs) {
      const dt = Math.max(0, finite(dtMs));
      const tau = Math.max(1, finite(tauMs));
      return Math.min(1, 1 - Math.exp(-dt / tau));
    }
    function approachValue(current, target, alpha) {
      const a = Math.min(1, Math.max(0, finite(alpha)));
      return finite(current) + (finite(target) - finite(current)) * a;
    }
    function normalizeRefreshMode(value) {
      return String(value || "continuous").toLowerCase() === "interval" ? "interval" : "continuous";
    }
    function normalizeCurrency(value, locale) {
      const code = String(value || "CNY").toUpperCase();
      if (code === "USD") return "USD";
      if (code === "AUTO") {
        return String(locale || "").toLowerCase().startsWith("zh") ? "CNY" : "USD";
      }
      return "CNY";
    }
    function normalizePopoverSide(value) {
      return String(value || "left").toLowerCase() === "right" ? "right" : "left";
    }
    function emptyTotals() {
      return {
        input: 0,
        output: 0,
        reasoning: 0,
        cacheRead: 0,
        cacheWrite: 0,
        total: 0
      };
    }
    function tokenUsage(message) {
      const tokens = message && message.tokens;
      if (!tokens || typeof tokens !== "object") return null;
      const input = finite(tokens.input);
      const output = finite(tokens.output);
      const reasoning = finite(tokens.reasoning);
      const cacheRead = finite(tokens.cache && tokens.cache.read);
      const cacheWrite = finite(tokens.cache && tokens.cache.write);
      return {
        input,
        output,
        reasoning,
        cacheRead,
        cacheWrite,
        total: input + output + reasoning + cacheRead + cacheWrite
      };
    }
    function addUsage(target, usage) {
      target.input += usage.input;
      target.output += usage.output;
      target.reasoning += usage.reasoning;
      target.cacheRead += usage.cacheRead;
      target.cacheWrite += usage.cacheWrite;
      target.total = target.input + target.output + target.reasoning + target.cacheRead + target.cacheWrite;
    }
    function addSessionTokens(target, tokens) {
      if (!tokens || typeof tokens !== "object") return;
      target.input += finite(tokens.input);
      target.output += finite(tokens.output);
      target.reasoning += finite(tokens.reasoning);
      target.cacheRead += finite(tokens.cache && tokens.cache.read);
      target.cacheWrite += finite(tokens.cache && tokens.cache.write);
      target.total = target.input + target.output + target.reasoning + target.cacheRead + target.cacheWrite;
    }
    function cacheHitRate(totals) {
      const prompt = finite(totals && totals.input) + finite(totals && totals.cacheRead) + finite(totals && totals.cacheWrite);
      if (prompt <= 0) return null;
      return finite(totals.cacheRead) / prompt * 100;
    }
    function tokenComposition(totals) {
      const values = TOKEN_KEYS.map((key) => Math.max(0, finite(totals && totals[key])));
      const sum = values.reduce((total, value) => total + value, 0);
      const denominator = sum > 0 ? sum : Math.max(0, finite(totals && totals.total));
      return TOKEN_KEYS.map((key, index) => ({
        key,
        value: values[index],
        share: denominator > 0 ? values[index] / denominator : 0
      }));
    }
    function emptyTurn(id) {
      return {
        id,
        totals: emptyTotals(),
        cost: 0,
        requests: 0,
        startedAt: 0,
        endedAt: 0,
        durationMs: 0,
        cacheHitRate: null,
        messageIds: [],
        userIds: []
      };
    }
    function visibleMessages(messages, revertMessageID) {
      if (!Array.isArray(messages)) return [];
      if (!revertMessageID) return messages;
      const boundary = messages.findIndex((message) => message && message.id === revertMessageID);
      if (boundary === -1) return [];
      return messages.slice(0, boundary);
    }
    function buildTurns(messages, revertMessageID, pendingInputIDs) {
      const turns = /* @__PURE__ */ new Map();
      const pending = pendingInputIDs && typeof pendingInputIDs.has === "function" ? pendingInputIDs : Array.isArray(pendingInputIDs) ? new Set(pendingInputIDs) : null;
      const visible = visibleMessages(messages, revertMessageID);
      let firstIdle = -1;
      for (let index = 0; index < visible.length; index += 1) {
        const message = visible[index];
        if (message && typeof message === "object" && message.type === "idle") {
          firstIdle = index;
          break;
        }
      }
      let current = null;
      const openTurn = (id) => {
        current = id;
        let turn = turns.get(id);
        if (!turn) {
          turn = emptyTurn(id);
          turns.set(id, turn);
        }
        if (id && !turn.userIds.includes(id)) turn.userIds.push(id);
        return turn;
      };
      for (let index = 0; index < visible.length; index += 1) {
        const message = visible[index];
        if (!message || typeof message !== "object") continue;
        if (message.type === "idle") {
          if (!current) continue;
          const turn2 = turns.get(current);
          if (turn2) {
            const created2 = finite(message.time && message.time.created);
            if (created2 > 0 && created2 > turn2.endedAt) turn2.endedAt = created2;
          }
          current = null;
          continue;
        }
        if (message.type === "system") continue;
        const idleMode = firstIdle !== -1 && index > firstIdle;
        if (message.type === "synthetic" || message.type === "compaction") {
          if (!current) openTurn(message.id);
          continue;
        }
        if (message.type === "user") {
          if (pending && message.id && pending.has(message.id)) continue;
          if (idleMode && current) {
            const turn2 = turns.get(current);
            if (turn2 && message.id && !turn2.userIds.includes(message.id)) {
              turn2.userIds.push(message.id);
            }
            continue;
          }
          openTurn(message.id);
          continue;
        }
        if (message.type !== "assistant" || !current) continue;
        const usage = tokenUsage(message);
        if (!usage) continue;
        const cost = finite(message.cost);
        if (usage.total <= 0 && cost <= 0) continue;
        const turn = turns.get(current);
        if (!turn) continue;
        addUsage(turn.totals, usage);
        turn.cost += cost;
        turn.requests += 1;
        if (message.id) turn.messageIds.push(message.id);
        const created = finite(message.time && message.time.created);
        const completed = finite(message.time && message.time.completed) || finite(message.time && message.time.updated) || created;
        if (created > 0) {
          if (turn.startedAt === 0 || created < turn.startedAt) turn.startedAt = created;
          if (completed > turn.endedAt) turn.endedAt = completed;
        }
      }
      for (const turn of turns.values()) {
        turn.cacheHitRate = cacheHitRate(turn.totals);
        turn.durationMs = turn.startedAt > 0 && turn.endedAt >= turn.startedAt ? turn.endedAt - turn.startedAt : 0;
      }
      return turns;
    }
    function summarizeTurns(turns) {
      const totals = emptyTotals();
      let cost = 0;
      let requests = 0;
      let durationMs = 0;
      let count = 0;
      if (turns && typeof turns.values === "function") {
        for (const turn of turns.values()) {
          if (!turn || !turn.totals) continue;
          if (turn.totals.total <= 0 && turn.cost <= 0) continue;
          addUsage(totals, turn.totals);
          cost += finite(turn.cost);
          requests += finite(turn.requests);
          durationMs += Math.max(0, finite(turn.durationMs));
          count += 1;
        }
      }
      return {
        id: "__session__",
        session: true,
        totals,
        cost,
        requests,
        durationMs,
        cacheHitRate: cacheHitRate(totals),
        messageIds: [],
        turns: count
      };
    }
    function sameTotals(a, b) {
      return METRICS.every((key) => Math.round(finite(a && a[key])) === Math.round(finite(b && b[key])));
    }
    function formatInt(value, locale) {
      return new Intl.NumberFormat(locale || "en-US", { maximumFractionDigits: 0 }).format(
        Math.round(finite(value))
      );
    }
    function formatCost(value, locale) {
      const amount = Math.max(0, finite(value));
      if (amount === 0) return "$0";
      if (amount < 5e-6) return "<$0.00001";
      const digits = amount < 1e-3 ? 5 : amount < 1 ? 4 : 2;
      const text = new Intl.NumberFormat(locale || "en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }).format(amount);
      return `$${text}`;
    }
    function formatMoney(value, currency, locale) {
      const amount = Math.max(0, finite(value));
      const code = String(currency || "CNY").toUpperCase();
      if (code === "USD") return formatCost(amount, locale);
      if (amount === 0) return "\xA50";
      if (amount < 5e-5) return "<\xA50.0001";
      const digits = amount < 0.01 ? 4 : amount < 1 ? 3 : 2;
      const text = new Intl.NumberFormat(locale || "en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }).format(amount);
      return `\xA5${text}`;
    }
    function formatPercent(value, locale) {
      if (value === null || value === void 0 || !Number.isFinite(Number(value))) return "\u2014";
      return new Intl.NumberFormat(locale || "en-US", {
        style: "percent",
        minimumFractionDigits: 1,
        maximumFractionDigits: 1
      }).format(Number(value) / 100);
    }
    function formatDuration(milliseconds) {
      const seconds = Math.max(0, Math.round(finite(milliseconds) / 1e3));
      if (seconds < 60) return `${seconds}s`;
      const minutes = Math.floor(seconds / 60);
      const rest = seconds % 60;
      if (minutes < 60) return rest > 0 ? `${minutes}m ${rest}s` : `${minutes}m`;
      const hours = Math.floor(minutes / 60);
      const restMinutes = minutes % 60;
      return restMinutes > 0 ? `${hours}h ${restMinutes}m` : `${hours}h`;
    }
    module2.exports = {
      METRICS,
      TOKEN_KEYS,
      addSessionTokens,
      addUsage,
      approachValue,
      buildTurns,
      cacheHitRate,
      clampNumber,
      emptyTotals,
      finite,
      formatCost,
      formatDuration,
      formatInt,
      formatMoney,
      formatPercent,
      normalizeCurrency,
      normalizePopoverSide,
      normalizeRefreshMode,
      sameTotals,
      smoothingAlpha,
      summarizeTurns,
      tokenComposition,
      tokenUsage,
      visibleMessages
    };
  }
});

// src/desktop-core.cjs
var require_desktop_core = __commonJS({
  "src/desktop-core.cjs"(exports, module2) {
    "use strict";
    var {
      TOKEN_KEYS,
      addSessionTokens,
      cacheHitRate,
      emptyTotals,
      finite,
      formatDuration,
      tokenComposition,
      visibleMessages
    } = require_core();
    function nonNeg(value) {
      return Math.max(0, finite(value));
    }
    function sanitizeTokens(tokens) {
      if (!tokens || typeof tokens !== "object") return null;
      return {
        input: nonNeg(tokens.input),
        output: nonNeg(tokens.output),
        reasoning: nonNeg(tokens.reasoning),
        cache: {
          read: nonNeg(tokens.cache && tokens.cache.read),
          write: nonNeg(tokens.cache && tokens.cache.write)
        }
      };
    }
    function slimMessage(message) {
      if (!message || typeof message !== "object") return null;
      return {
        id: message.id,
        type: message.type,
        time: message.time,
        tokens: message.tokens,
        cost: message.cost
      };
    }
    function parseMessagesResponse(json) {
      if (!json || !Array.isArray(json.data)) return { messages: [], nextCursor: null };
      const messages = json.data.slice().reverse().map(slimMessage).filter(Boolean);
      const nextCursor = json.cursor && typeof json.cursor.next === "string" ? json.cursor.next : null;
      return { messages, nextCursor };
    }
    function mergeMessages(existing, incoming) {
      const byId = /* @__PURE__ */ new Map();
      const add = (list) => {
        if (!Array.isArray(list)) return;
        for (const message of list) {
          if (!message || typeof message !== "object" || !message.id) continue;
          byId.set(message.id, message);
        }
      };
      add(existing);
      add(incoming);
      const merged = Array.from(byId.values());
      const createdKey = (message) => {
        const created = finite(message.time && message.time.created);
        return created > 0 ? created : Infinity;
      };
      merged.sort((a, b) => {
        const ka = createdKey(a);
        const kb = createdKey(b);
        if (ka === kb) return 0;
        return ka < kb ? -1 : 1;
      });
      return merged;
    }
    function needsFullReload(previous, page, limit) {
      if (!Array.isArray(previous) || !Array.isArray(page)) return false;
      if (previous.length === 0 || page.length === 0) return false;
      const cap = finite(limit);
      if (!(cap > 0) || page.length < cap) return false;
      const seen = /* @__PURE__ */ new Set();
      for (const message of previous) {
        if (!message || typeof message !== "object" || !message.id) continue;
        seen.add(message.id);
      }
      for (const message of page) {
        if (!message || typeof message !== "object" || !message.id) continue;
        if (seen.has(message.id)) return false;
      }
      return true;
    }
    function summarizeTranscript(messages, revertMessageID) {
      const visible = visibleMessages(messages, revertMessageID);
      const totals = emptyTotals();
      let cost = 0;
      let requests = 0;
      let durationMs = 0;
      let turns = 0;
      let inTurn = false;
      let startedAt = 0;
      let endedAt = 0;
      const closeTurn = () => {
        if (inTurn && startedAt > 0 && endedAt >= startedAt) durationMs += endedAt - startedAt;
        inTurn = false;
        startedAt = 0;
        endedAt = 0;
      };
      for (const message of visible) {
        if (!message || typeof message !== "object") continue;
        if (message.type === "user") {
          closeTurn();
          turns += 1;
          inTurn = true;
          continue;
        }
        if (message.type !== "assistant" || !inTurn) continue;
        requests += 1;
        cost += finite(message.cost);
        const tokens = message.tokens && typeof message.tokens === "object" ? message.tokens : {};
        totals.input += nonNeg(tokens.input);
        totals.output += nonNeg(tokens.output);
        totals.reasoning += nonNeg(tokens.reasoning);
        totals.cacheRead += nonNeg(tokens.cache && tokens.cache.read);
        totals.cacheWrite += nonNeg(tokens.cache && tokens.cache.write);
        const created = finite(message.time && message.time.created);
        const completed = finite(message.time && message.time.completed) || finite(message.time && message.time.updated) || created;
        if (created > 0) {
          if (startedAt === 0 || created < startedAt) startedAt = created;
          if (completed > endedAt) endedAt = completed;
        }
      }
      closeTurn();
      totals.total = totals.input + totals.output + totals.reasoning + totals.cacheRead + totals.cacheWrite;
      return { totals, cost, requests, durationMs, turns };
    }
    function turnSpanFor(messages, assistantId) {
      if (!Array.isArray(messages) || !assistantId) return 0;
      let index = -1;
      for (let i = 0; i < messages.length; i += 1) {
        const message = messages[i];
        if (message && message.id === assistantId) {
          index = i;
          break;
        }
      }
      if (index === -1) return 0;
      let from = 0;
      for (let i = index - 1; i >= 0; i -= 1) {
        const message = messages[i];
        if (message && message.type === "user") {
          from = i + 1;
          break;
        }
      }
      let end = messages.length;
      for (let i = index; i < messages.length; i += 1) {
        const message = messages[i];
        if (message && message.type === "user") {
          end = i;
          break;
        }
      }
      let minCreated = 0;
      let maxCompleted = 0;
      for (let i = from; i < end; i += 1) {
        const message = messages[i];
        if (!message || message.type !== "assistant") continue;
        const created = finite(message.time && message.time.created);
        if (!(created > 0)) continue;
        const completed = finite(message.time && message.time.completed) || finite(message.time && message.time.updated) || created;
        if (minCreated === 0 || created < minCreated) minCreated = created;
        if (completed > maxCompleted) maxCompleted = completed;
      }
      if (!(minCreated > 0)) return 0;
      const span = maxCompleted - minCreated;
      return span > 0 ? span : 0;
    }
    function familyTotals(sessions, rootId) {
      const ids = /* @__PURE__ */ new Set();
      const tokens = emptyTotals();
      let cost = 0;
      const list = Array.isArray(sessions) ? sessions : [];
      const childrenByParent = /* @__PURE__ */ new Map();
      for (const session of list) {
        if (!session || typeof session !== "object") continue;
        if (session.id === void 0 || session.id === null) continue;
        if (session.parentID === void 0 || session.parentID === null) continue;
        const id = String(session.id);
        const parent = String(session.parentID);
        if (!id || !parent) continue;
        const bucket = childrenByParent.get(parent);
        if (bucket) bucket.push(session);
        else childrenByParent.set(parent, [session]);
      }
      const root = rootId === void 0 || rootId === null ? "" : String(rootId);
      if (!root) return { ids, cost, tokens, count: 0 };
      const seen = /* @__PURE__ */ new Set([root]);
      const queue = [root];
      while (queue.length > 0) {
        const parent = queue.shift();
        const children = childrenByParent.get(parent);
        if (!children) continue;
        for (const child of children) {
          const id = String(child.id);
          if (seen.has(id)) continue;
          seen.add(id);
          ids.add(id);
          cost += nonNeg(child.cost);
          if (child.tokens && typeof child.tokens === "object") {
            addSessionTokens(tokens, sanitizeTokens(child.tokens));
          }
          queue.push(id);
        }
      }
      return { ids, cost, tokens, count: ids.size };
    }
    function buildSessionSummary(transcript, options) {
      const opts = options || {};
      const info = opts.info;
      const family = opts.family && typeof opts.family === "object" ? opts.family : null;
      const complete = Boolean(opts.complete);
      const familyComplete = Boolean(opts.familyComplete);
      const source = transcript || summarizeTranscript([]);
      const totals = source.totals || emptyTotals();
      const summary = {
        id: "__session__",
        session: true,
        totals,
        cost: finite(source.cost),
        requests: finite(source.requests),
        durationMs: finite(source.durationMs),
        turns: finite(source.turns),
        cacheHitRate: cacheHitRate(totals),
        partial: false
      };
      const ledger = emptyTotals();
      let ledgerOk = false;
      if (info && info.tokens && typeof info.tokens === "object") {
        addSessionTokens(ledger, sanitizeTokens(info.tokens));
        if (family && family.tokens && typeof family.tokens === "object") {
          addSessionTokens(ledger, sanitizeTokens(family.tokens));
        }
        ledgerOk = true;
        if (ledger.total > 0) {
          summary.totals = ledger;
          summary.cacheHitRate = cacheHitRate(ledger);
        }
      }
      if (info && Number.isFinite(Number(info.cost))) {
        const cost = nonNeg(info.cost) + (family ? nonNeg(family.cost) : 0);
        if (cost > 0) summary.cost = cost;
      }
      summary.partial = !complete || !ledgerOk || !familyComplete;
      return summary;
    }
    function createFormatters(i18nLike) {
      const num = (value, format) => {
        try {
          if (i18nLike && typeof i18nLike.Number === "function") {
            return String(i18nLike.Number(value, format));
          }
        } catch {
        }
        return String(value);
      };
      const int = (value) => num(Math.round(finite(value)), { maxFraction: 0 });
      const decimalSeparator = () => {
        try {
          if (i18nLike && typeof i18nLike.Number === "function") {
            const sample = String(i18nLike.Number(1.5, { maxFraction: 1 }));
            if (sample.indexOf(",") !== -1) return ",";
          }
        } catch {
        }
        return ".";
      };
      const fixed = (value, digits) => {
        const places = Math.max(0, Math.floor(finite(digits)));
        const factor = Math.pow(10, places);
        const rounded = Math.round(finite(value) * factor) / factor;
        if (places === 0) return num(Math.round(finite(value)), { maxFraction: 0 });
        const text = rounded.toFixed(places);
        const dot = text.indexOf(".");
        const intPart = text.slice(0, dot);
        const fracPart = text.slice(dot + 1);
        return `${num(Number(intPart), { maxFraction: 0 })}${decimalSeparator()}${fracPart}`;
      };
      const percent = (value) => {
        if (value === null || value === void 0) return "\u2014";
        const number = Number(value);
        if (!Number.isFinite(number)) return "\u2014";
        return fixed(number, 1) + "%";
      };
      const money = (usd, options) => {
        const opts = options || {};
        const currency = String(opts.currency || "CNY").toUpperCase() === "USD" ? "USD" : "CNY";
        if (currency === "USD") {
          const amount2 = Math.max(0, finite(usd));
          if (amount2 === 0) return "$0";
          if (amount2 < 5e-6) return "<$0.00001";
          const digits2 = amount2 < 1e-3 ? 5 : amount2 < 1 ? 4 : 2;
          return `$${fixed(amount2, digits2)}`;
        }
        const rawRate = opts.rate && typeof opts.rate === "object" ? opts.rate.value : opts.rate;
        const rateValue = Number.isFinite(Number(rawRate)) && Number(rawRate) > 0 ? Number(rawRate) : 1;
        const amount = Math.max(0, finite(usd) * rateValue);
        if (amount === 0) return "\xA50";
        if (amount < 5e-5) return "<\xA50.0001";
        const digits = amount < 0.01 ? 4 : amount < 1 ? 3 : 2;
        return `\xA5${fixed(amount, digits)}`;
      };
      return { int, percent, money, fixed };
    }
    function rateDateText(at) {
      const stamp = finite(at);
      if (!(stamp > 0)) return "";
      const date = new Date(stamp);
      if (Number.isNaN(date.getTime())) return "";
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${date.getFullYear()}-${month}-${day}`;
    }
    function rateLine(rate, options) {
      const opts = options || {};
      const copy = opts.copy || {};
      if (opts.currency !== "CNY") return "";
      const value = finite(rate && rate.value);
      if (!(value > 0)) return "";
      if (!opts.showCost) return "";
      if (!(finite(opts.cost) > 0)) return "";
      let source = copy.rateManual || "";
      const kind = rate && rate.source;
      if (kind === "auto") {
        source = copy.rateAuto || "";
        if (finite(rate.at) > 0 && opts.dateText) source += ` (${opts.dateText})`;
      } else if (kind === "fallback") {
        source = copy.rateFallback || "";
      }
      return `${copy.rate || ""} ${value.toFixed(2)} \xB7 ${source}`;
    }
    function visibleModel(payload, view) {
      const data = payload || {};
      const totals = data.totals || emptyTotals();
      const copy = view && view.copy || {};
      const fmt = view && view.fmt || createFormatters(null);
      const compact = Boolean(view && view.compact);
      const detailed = Boolean(view && view.detailed);
      const showCost = Boolean(view && view.showCost);
      const currency = view && view.currency;
      const rate = view && view.rate;
      const label = data.session ? copy.session : copy.turnLabel;
      const items = [];
      const add = (key) => {
        const item = {
          key,
          label: copy[key],
          value: key === "cacheHit" ? fmt.percent(data.cacheHitRate) : fmt.int(totals[key])
        };
        if (key === "total") item.strong = true;
        items.push(item);
      };
      add("input");
      add("output");
      if (!compact) {
        if (detailed) add("reasoning");
        add("cacheRead");
        if (detailed) add("cacheWrite");
        const hit = data.cacheHitRate;
        if (hit !== null && hit !== void 0 && Number.isFinite(Number(hit))) add("cacheHit");
      }
      add("total");
      const cost = finite(data.cost);
      const costText = showCost && cost > 0 ? fmt.money(cost, { currency, rate }) : "";
      return { label, items, costText };
    }
    function lineText(model) {
      const m = model || {};
      const items = Array.isArray(m.items) ? m.items : [];
      return [m.label, ...items.map((item) => `${item.label} ${item.value}`), m.costText].filter(Boolean).join(" \xB7 ");
    }
    function pillLabel(payload, view) {
      const data = payload || {};
      const copy = view && view.copy || {};
      const fmt = view && view.fmt || createFormatters(null);
      const showCost = Boolean(view && view.showCost);
      const currency = view && view.currency;
      const rate = view && view.rate;
      const total = finite(data.totals && data.totals.total);
      const cost = finite(data.cost);
      const tokensText = total > 0 ? `${fmt.int(total)} ${copy.tokens || ""}`.trim() : "";
      const costText = showCost && cost > 0 ? fmt.money(cost, { currency, rate }) : "";
      return [copy.session, tokensText, costText].filter(Boolean).join(" \xB7 ");
    }
    function cardModel(payload, view) {
      const data = payload || {};
      const totals = data.totals || emptyTotals();
      const copy = view && view.copy || {};
      const fmt = view && view.fmt || createFormatters(null);
      const showCost = Boolean(view && view.showCost);
      const currency = view && view.currency;
      const rate = view && view.rate;
      const cost = finite(data.cost);
      const eyebrow = data.session ? copy.sessionBreakdown : copy.breakdown;
      const total = fmt.int(totals.total);
      const unit = copy.tokens;
      const hasCost = showCost && cost > 0;
      const costMain = hasCost ? fmt.money(cost, { currency, rate }) : "";
      const costAlt = currency === "CNY" && hasCost ? `\u2248 ${fmt.money(cost, { currency: "USD" })}` : "";
      const composition = tokenComposition(totals).filter((part) => part.share > 0).map((part) => ({ key: part.key, share: part.share }));
      const cells = TOKEN_KEYS.map((key) => ({
        key,
        label: copy[key],
        value: fmt.int(totals[key])
      }));
      const rawHit = data.cacheHitRate;
      const hit = rawHit !== null && rawHit !== void 0 && Number.isFinite(Number(rawHit)) ? Number(rawHit) : null;
      const cacheHit = {
        label: copy.cacheHit,
        value: hit === null ? "\u2014" : fmt.percent(hit),
        hidden: hit === null
      };
      const turns = finite(data.turns);
      const requests = finite(data.requests);
      const durationMs = finite(data.durationMs);
      const metaParts = [];
      if (data.session && turns > 0) {
        metaParts.push(`${fmt.int(turns)} ${turns === 1 ? copy.turn : copy.turns}`);
      }
      metaParts.push(`${fmt.int(requests)} ${copy.requests}`);
      if (durationMs > 0) metaParts.push(formatDuration(durationMs));
      if (data.session && data.partial) metaParts.push(copy.loaded);
      const meta = metaParts.filter(Boolean).join(" \xB7 ");
      const dateText = rateDateText(rate && rate.at);
      const rateText = rateLine(rate, { currency, copy, showCost, cost, dateText });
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
        rateText
      };
    }
    function shouldShowSummary(payload) {
      if (!payload) return false;
      return finite(payload.totals && payload.totals.total) > 0 || finite(payload.cost) > 0;
    }
    module2.exports = {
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
      visibleModel
    };
  }
});

// src/desktop.ts
var desktop_exports = {};
__export(desktop_exports, {
  default: () => desktop_default
});
module.exports = __toCommonJS(desktop_exports);
var import_plugin = __toESM(require("@opencode/plugin"), 1);
var import_ui = __toESM(require("@opencode/ui"), 1);
var import_core = __toESM(require_core(), 1);
var import_desktop_core = __toESM(require_desktop_core(), 1);
var core = import_core.default;
var dc = import_desktop_core.default;
var DEFAULT_USD_TO_CNY = 6.68;
var FX_URL = "https://open.er-api.com/v6/latest/USD";
var FX_TTL_MS = 24 * 60 * 60 * 1e3;
var FX_TIMEOUT_SECONDS = 8;
var MESSAGE_LIMIT = 200;
var MESSAGE_PAGE_CAP = 5;
var PROJECT_LIMIT = 200;
var PROJECT_PAGE_CAP = 5;
var CHILD_LIMIT = 200;
var CHILD_PAGE_CAP = 6;
var MAX_SESSIONS = 24;
var RETRY_DELAYS = [2e3, 5e3, 15e3, 6e4];
var REFRESH_EVENTS = /* @__PURE__ */ new Set([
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
  "session.execution.interrupted"
]);
var shouldRefresh = (type) => REFRESH_EVENTS.has(type) || type.startsWith("session.usage.") || type.startsWith("session.revert.") || type.startsWith("session.inbox.");
var COLORS = {
  input: "#7698fd",
  output: "#49c970",
  reasoning: "#8271f8",
  cacheRead: "#c3d4fd",
  cacheWrite: "#ff8648"
};
var COPY = {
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
    hideDetails: "Hide token breakdown"
  },
  zh: {
    turnLabel: "\u672C\u8F6E",
    turn: "\u8F6E",
    session: "\u672C\u6B21\u4F1A\u8BDD",
    input: "\u8F93\u5165",
    output: "\u8F93\u51FA",
    reasoning: "\u63A8\u7406",
    cacheRead: "\u7F13\u5B58\u8BFB",
    cacheWrite: "\u7F13\u5B58\u5199",
    cacheHit: "\u7F13\u5B58\u547D\u4E2D",
    total: "\u5408\u8BA1",
    tokens: "tokens",
    requests: "\u6B21\u6A21\u578B\u8BF7\u6C42",
    rate: "\u6C47\u7387",
    rateManual: "\u624B\u52A8",
    rateAuto: "\u81EA\u52A8",
    rateFallback: "\u515C\u5E95",
    breakdown: "\u672C\u8F6E\u660E\u7EC6",
    sessionBreakdown: "\u4F1A\u8BDD\u660E\u7EC6",
    turns: "\u8F6E",
    composition: "tokens \u6784\u6210",
    loaded: "\u5DF2\u52A0\u8F7D",
    showDetails: "\u67E5\u770B\u7528\u91CF\u660E\u7EC6",
    hideDetails: "\u6536\u8D77\u7528\u91CF\u660E\u7EC6"
  }
};
var desktop_default = import_plugin.default.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions");
  const Server = ctx.GetService("Server");
  const I18n = ctx.GetService("I18n");
  const Store = ctx.GetService("Store");
  const Http = ctx.GetService("Http");
  const bump = ctx.CreateSignal();
  const options = ctx.options || {};
  const compact = options.compact === true;
  const detailed = options.detailed === true;
  const showCost = options.showCost !== false;
  const popoverSide = core.normalizePopoverSide(options.popoverSide);
  const autoRate = String(options.usdToCny).toLowerCase() === "auto";
  const manualValue = core.finite(options.usdToCny);
  const manualRate = manualValue > 0 ? manualValue : DEFAULT_USD_TO_CNY;
  const rate = { value: manualRate, at: 0, source: "manual" };
  const fxStore = Store.Value("fx", null);
  const localeId = () => {
    try {
      const info = I18n.Locale();
      if (info && info.id) return String(info.id).toLowerCase();
      if (info && info.tag) return String(info.tag).toLowerCase();
    } catch {
    }
    return "en";
  };
  const copyFor = (id) => String(id || "").toLowerCase().startsWith("zh") ? COPY.zh : COPY.en;
  const currencyFor = () => core.normalizeCurrency(options.currency, localeId());
  const viewOptions = () => ({
    copy: copyFor(localeId()),
    compact,
    detailed,
    showCost,
    currency: currencyFor(),
    rate,
    fmt: dc.createFormatters(I18n)
  });
  const sessions = /* @__PURE__ */ new Map();
  const timers = /* @__PURE__ */ new Map();
  const warned = /* @__PURE__ */ new Set();
  let disposed = false;
  let fxLoading = false;
  let pillContribution = null;
  let pinnedKey = null;
  const warnOnce = (error) => {
    const text = error && error.message ? String(error.message) : String(error);
    if (warned.has(text)) return;
    warned.add(text);
    console.warn("[token-usage-gui] " + text);
  };
  const makeState = () => ({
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
    familyIds: /* @__PURE__ */ new Set(),
    familyComplete: false,
    summary: null
  });
  const clearTimers = () => {
    for (const handle of timers.values()) clearTimeout(handle);
    timers.clear();
  };
  ctx.Disposing.Connect(() => {
    disposed = true;
    clearTimers();
  });
  const schedule = (sessionId, delay = 400) => {
    if (!sessionId || disposed) return;
    if (timers.has(sessionId)) return;
    const handle = setTimeout(() => {
      timers.delete(sessionId);
      if (disposed) return;
      void refresh(sessionId);
    }, Math.max(0, delay));
    timers.set(sessionId, handle);
  };
  const scheduleNow = (sessionId) => {
    if (!sessionId || disposed) return;
    const handle = timers.get(sessionId);
    if (handle !== void 0) {
      clearTimeout(handle);
      timers.delete(sessionId);
    }
    schedule(sessionId, 0);
  };
  const putState = (sessionId, state) => {
    sessions.delete(sessionId);
    sessions.set(sessionId, state);
    while (sessions.size > MAX_SESSIONS) {
      let evicted = false;
      for (const key of sessions.keys()) {
        if (key === sessionId) continue;
        sessions.delete(key);
        const handle = timers.get(key);
        if (handle !== void 0) {
          clearTimeout(handle);
          timers.delete(key);
        }
        if (pinnedKey && pinnedKey.startsWith(key + ":")) pinnedKey = null;
        evicted = true;
        break;
      }
      if (!evicted) break;
    }
  };
  const ensure = (sessionId) => {
    let st = sessions.get(sessionId);
    if (!st) {
      st = makeState();
      putState(sessionId, st);
    } else {
      putState(sessionId, st);
    }
    if (!st.loaded && !st.loading && !st.error) schedule(sessionId, 0);
    return st;
  };
  const refresh = async (sessionId) => {
    if (disposed) return;
    let st = sessions.get(sessionId);
    if (!st) {
      st = makeState();
      putState(sessionId, st);
    }
    if (st.loading) {
      st.again = true;
      return;
    }
    st.loading = true;
    const state = st;
    task.spawn(async () => {
      try {
        const encoded = Server.EncodeUri(sessionId);
        const live = Sessions.Get(sessionId);
        const reqOptions = live && live.serverId ? { server: live.serverId } : void 0;
        const get = (path) => Promise.resolve(Server.RequestAsync("GET", path, void 0, reqOptions)).catch((e) => ({
          ok: false,
          status: 0,
          error: String(e && e.message || e)
        }));
        const fetchMessages = async (encoded2, get2, maxPages) => {
          const all = [];
          let complete = false;
          let cursor = null;
          for (let page = 0; page < maxPages; page += 1) {
            const path = cursor === null ? `/api/session/${encoded2}/message?limit=${MESSAGE_LIMIT}&order=desc` : `/api/session/${encoded2}/message?limit=${MESSAGE_LIMIT}&cursor=${encodeURIComponent(cursor)}`;
            const res = await get2(path);
            if (disposed) return { messages: all, complete: false };
            if (!res || !res.ok) {
              throw new Error(res && (res.error || `HTTP ${res.status}`) || "messages request failed");
            }
            const json = res.json;
            if (!json || !Array.isArray(json.data)) throw new Error("unexpected message response");
            const parsed = dc.parseMessagesResponse(json);
            all.unshift(...parsed.messages);
            if (json.data.length < MESSAGE_LIMIT) {
              complete = true;
              break;
            }
            if (!parsed.nextCursor) {
              complete = true;
              break;
            }
            cursor = parsed.nextCursor;
          }
          return { messages: all, complete };
        };
        const fetchProjectSessions = async (get2, filter2) => {
          const items = [];
          let complete = false;
          let cursor = null;
          for (let page = 0; page < PROJECT_PAGE_CAP; page += 1) {
            const path = cursor === null ? `/api/session?${filter2}&limit=${PROJECT_LIMIT}&order=desc` : `/api/session?${filter2}&limit=${PROJECT_LIMIT}&cursor=${encodeURIComponent(cursor)}`;
            const res = await get2(path);
            if (disposed) return { items, complete: false };
            const ok = res && res.ok && res.json && Array.isArray(res.json.data);
            if (!ok) {
              if (page === 0) {
                throw new Error(
                  res && (res.error || `HTTP ${res.status}`) || "session list request failed"
                );
              }
              return { items, complete: false };
            }
            const data = res.json.data;
            items.push(...data);
            if (data.length < PROJECT_LIMIT) {
              complete = true;
              break;
            }
            const next = res.json.cursor && typeof res.json.cursor.next === "string" ? res.json.cursor.next : null;
            if (!next) {
              complete = true;
              break;
            }
            cursor = next;
          }
          return { items, complete };
        };
        const fetchChildren = async (encoded2, get2) => {
          const collected = [];
          const seen = /* @__PURE__ */ new Set();
          let complete = true;
          let budget = CHILD_PAGE_CAP;
          let cursor = null;
          for (; ; ) {
            if (budget <= 0) {
              complete = false;
              break;
            }
            budget -= 1;
            const path = cursor === null ? `/api/session?parentID=${encodeURIComponent(sessionId)}&limit=${CHILD_LIMIT}&order=desc` : `/api/session?parentID=${encodeURIComponent(sessionId)}&limit=${CHILD_LIMIT}&cursor=${encodeURIComponent(cursor)}`;
            const res = await get2(path);
            if (disposed) return { children: collected, complete: false };
            if (!res || !res.ok || !res.json || !Array.isArray(res.json.data)) {
              complete = false;
              break;
            }
            const data = res.json.data;
            for (const child of data) {
              if (!child || !child.id) continue;
              if (child.parentID && String(child.parentID) !== sessionId) continue;
              const id = String(child.id);
              if (seen.has(id)) continue;
              seen.add(id);
              collected.push(child);
            }
            if (data.length < CHILD_LIMIT) break;
            const next = res.json.cursor && typeof res.json.cursor.next === "string" ? res.json.cursor.next : null;
            if (!next) break;
            cursor = next;
          }
          return { children: collected, complete };
        };
        const full = !state.loaded || state.forceFull || state.messages.length === 0;
        if (state.forceFull) state.forceFull = false;
        const [msgRes, ires] = await Promise.all([
          fetchMessages(encoded, get, full ? MESSAGE_PAGE_CAP : 1),
          get(`/api/session/${encoded}`)
        ]);
        if (disposed) return;
        if (full) {
          state.messages = msgRes.messages;
          state.complete = msgRes.complete;
        } else if (dc.needsFullReload(state.messages, msgRes.messages, MESSAGE_LIMIT)) {
          const fullRes = await fetchMessages(encoded, get, MESSAGE_PAGE_CAP);
          if (disposed) return;
          state.messages = fullRes.messages;
          state.complete = fullRes.complete;
        } else {
          state.messages = dc.mergeMessages(state.messages, msgRes.messages);
        }
        if (ires && ires.ok && ires.json && ires.json.data != null) {
          state.info = ires.json.data;
        }
        const info = state.info;
        let family = null;
        let familyIds = /* @__PURE__ */ new Set();
        let familyComplete = false;
        const filter = info && info.projectID ? `project=${encodeURIComponent(info.projectID)}` : info && info.location && info.location.directory ? `directory=${encodeURIComponent(info.location.directory)}` : null;
        if (filter) {
          try {
            const listed = await fetchProjectSessions(get, filter);
            if (disposed) return;
            const ft = dc.familyTotals(listed.items, sessionId);
            family = { cost: ft.cost, tokens: ft.tokens };
            familyIds = ft.ids;
            familyComplete = listed.complete;
          } catch {
            familyComplete = false;
          }
        }
        if (!family) {
          const cr = await fetchChildren(encoded, get);
          if (disposed) return;
          const ft = dc.familyTotals(cr.children, sessionId);
          family = { cost: ft.cost, tokens: ft.tokens };
          familyIds = ft.ids;
          familyComplete = cr.complete;
        }
        state.familyIds = familyIds;
        state.familyComplete = familyComplete;
        const revertId = info && info.revert && info.revert.messageID ? info.revert.messageID : void 0;
        const transcript = dc.summarizeTranscript(state.messages, revertId);
        state.summary = dc.buildSessionSummary(transcript, {
          info,
          family,
          familyComplete,
          complete: state.complete
        });
        state.loaded = true;
        state.retries = 0;
        state.error = null;
      } catch (error) {
        state.error = error && error.message ? String(error.message) : String(error);
        state.retries += 1;
        warnOnce(error);
      } finally {
        state.loading = false;
        if (!disposed) {
          state.seq += 1;
          bump.Fire();
          try {
            if (pillContribution) pillContribution.Refresh();
          } catch {
          }
        }
        const stillCurrent = sessions.get(sessionId) === state;
        if (state.again) {
          state.again = false;
          if (stillCurrent) schedule(sessionId, 0);
        }
        if (state.error) {
          const delay = RETRY_DELAYS[Math.min(state.retries - 1, RETRY_DELAYS.length - 1)];
          if (stillCurrent) schedule(sessionId, delay);
        }
      }
    });
  };
  const cardNode = (cm, ikey, mode = "tooltip") => {
    const headLeft = import_ui.default.col({ key: "title", gap: 2, shrink: true }, [
      import_ui.default.text(cm.eyebrow, { key: "eyebrow", size: 10, weight: "semibold", color: "text-weaker" }),
      import_ui.default.row({ key: "total", gap: 5, align: "end" }, [
        import_ui.default.text(cm.total, {
          key: "total-num",
          size: 20,
          weight: "semibold",
          color: "text-strong",
          tabular: true,
          selectable: true
        }),
        import_ui.default.text(cm.unit, { key: "total-unit", size: 10, color: "text-weaker" })
      ])
    ]);
    const headChildren = [headLeft];
    if (cm.hasCost) {
      const costChildren = [
        import_ui.default.text(cm.costMain, {
          key: "cost-main",
          size: 14,
          weight: "semibold",
          color: "text-strong",
          tabular: true,
          selectable: true
        })
      ];
      if (cm.costAlt) {
        costChildren.push(
          import_ui.default.text(cm.costAlt, { key: "cost-alt", size: 10, color: "text-weaker", selectable: true })
        );
      }
      headChildren.push(import_ui.default.col({ key: "cost", gap: 1, align: "end", shrink: true }, costChildren));
    }
    const head = import_ui.default.row(
      { key: "head", justify: "between", align: "start", gap: 14, w: "full", minW: 0 },
      headChildren
    );
    const bar = import_ui.default.row(
      { key: "bar", w: "full", h: 6, gap: 2, radius: 3, fill: "surface-3", clip: 3 },
      cm.composition.map(
        (part) => import_ui.default.box({
          key: part.key,
          h: "full",
          w: `${(part.share * 100).toFixed(3)}%`,
          fill: import_ui.default.hex(COLORS[part.key] || "#7698fd")
        })
      )
    );
    const cellNodes = [];
    for (const cell of cm.cells) {
      cellNodes.push(
        import_ui.default.row(
          { key: "c:" + cell.key, justify: "between", align: "center", gap: 6, minW: 0, shrink: true },
          [
            import_ui.default.row({ key: "cl:" + cell.key, gap: 6, align: "center" }, [
              import_ui.default.box({
                key: "dot:" + cell.key,
                w: 6,
                h: 6,
                radius: 2,
                fill: import_ui.default.hex(COLORS[cell.key] || "#7698fd")
              }),
              import_ui.default.text(cell.label, { key: "lbl:" + cell.key, size: 11, color: "text-weak" })
            ]),
            import_ui.default.text(cell.value, {
              key: "val:" + cell.key,
              size: 12,
              color: "text-base",
              weight: "medium",
              tabular: true,
              selectable: true
            })
          ]
        )
      );
    }
    if (!cm.cacheHit.hidden) {
      cellNodes.push(
        import_ui.default.row(
          { key: "c:cacheHit", justify: "between", align: "center", gap: 6, minW: 0, shrink: true },
          [
            import_ui.default.row({ key: "cl:cacheHit", gap: 6, align: "center" }, [
              import_ui.default.box({
                key: "dot:cacheHit",
                w: 6,
                h: 6,
                radius: 3,
                border: "text-weak",
                borderWidth: 1
              }),
              import_ui.default.text(cm.cacheHit.label, { key: "lbl:cacheHit", size: 11, color: "text-weak" })
            ]),
            import_ui.default.text(cm.cacheHit.value, {
              key: "val:cacheHit",
              size: 12,
              color: "text-base",
              weight: "medium",
              tabular: true,
              selectable: true
            })
          ]
        )
      );
    }
    const grid = import_ui.default.box(
      { key: "grid", cols: 2, gap: 6, w: "full", minW: 0, shrink: true },
      cellNodes
    );
    const children = [
      head,
      bar,
      grid,
      import_ui.default.box({ key: "div", w: "full", h: 1, fill: "border-weak" })
    ];
    if (cm.meta) {
      children.push(import_ui.default.text(cm.meta, { key: "meta", size: 11, color: "text-weaker", selectable: true }));
    }
    if (cm.rateText) {
      children.push(import_ui.default.text(cm.rateText, { key: "rate", size: 10, color: "text-weaker" }));
    }
    const rootProps = mode === "menu" ? { key: ikey, w: "full", maxW: 320, minW: 0, shrink: true, gap: 10 } : { key: ikey, maxW: 320, minW: 0, shrink: true, gap: 10 };
    return import_ui.default.col(rootProps, children);
  };
  const renderFooter = (view, args, version) => {
    const { payload, sessionId, messageId } = args;
    const opts = viewOptions();
    const vm = dc.visibleModel(payload, opts);
    const cm = dc.cardModel(payload, opts);
    const copy = opts.copy;
    const key = `${sessionId}:${messageId}`;
    const pinned = pinnedKey === key;
    const rowChildren = [];
    rowChildren.push(
      import_ui.default.text(vm.label, { key: "label", size: 11, color: "text-weaker", weight: "medium" })
    );
    for (const item of vm.items) {
      rowChildren.push(import_ui.default.text("\xB7", { key: "sep:" + item.key, color: "text-weaker" }));
      rowChildren.push(
        import_ui.default.row({ key: "i:" + item.key, gap: 4, align: "center" }, [
          import_ui.default.text(item.label, { size: 11, color: "text-weaker" }),
          import_ui.default.text(item.value, {
            size: 12,
            color: item.strong ? "text-base" : "text-weak",
            weight: item.strong ? "semibold" : "regular",
            tabular: true
          })
        ])
      );
    }
    if (vm.costText) {
      rowChildren.push(import_ui.default.text("\xB7", { key: "sep:cost", color: "text-weaker" }));
      rowChildren.push(
        import_ui.default.text(vm.costText, {
          key: "cost",
          size: 12,
          weight: "semibold",
          color: "text-base",
          tabular: true
        })
      );
    }
    rowChildren.push(
      import_ui.default.iconButton({
        key: "info:" + key,
        icon: "info",
        label: pinned ? copy.hideDetails : copy.showDetails,
        size: "small",
        variant: "ghost",
        pressed: pinned,
        onPress: () => {
          pinnedKey = pinnedKey === key ? null : key;
          bump.Fire();
        }
      })
    );
    const triggerRow = import_ui.default.row(
      {
        key: "row:" + key,
        wrap: true,
        gap: 6,
        align: "center",
        px: 9,
        py: 5,
        ml: -9,
        radius: 8,
        hover: "surface-hover"
      },
      rowChildren
    );
    const card = view.Memo("tu:card:" + key, version, () => cardNode(cm, "card:" + key, "tooltip"));
    return import_ui.default.tooltip(
      {
        key: "tip:" + key,
        side: popoverSide === "right" ? "right" : "left",
        align: "center",
        gap: 8,
        open: pinned
      },
      [triggerRow, card]
    );
  };
  I18n.Changed.Connect(() => {
    bump.Fire();
    if (autoRate && currencyFor() === "CNY" && rate.source !== "auto") task.spawn(loadRate);
  });
  Server.OnEvent("session.", { allServers: true }).Connect((event) => {
    const type = event && event.type || "";
    if (!type || !shouldRefresh(type)) return;
    const d = event && event.data || {};
    const id = d.sessionID || d.sessionId || d.session && d.session.id || d.id;
    if (type === "session.deleted") {
      if (id) {
        if (sessions.has(id)) {
          sessions.delete(id);
          const handle = timers.get(id);
          if (handle !== void 0) {
            clearTimeout(handle);
            timers.delete(id);
          }
          if (pinnedKey && pinnedKey.startsWith(id + ":")) pinnedKey = null;
          bump.Fire();
        }
        for (const [sid, st] of sessions) {
          if (st.familyIds && st.familyIds.has(id)) schedule(sid);
        }
      }
      return;
    }
    if (type.startsWith("session.revert.")) {
      const st0 = id ? sessions.get(id) : void 0;
      if (st0) st0.forceFull = true;
    }
    if (id) {
      let matched = false;
      for (const [sid, st] of sessions) {
        if (sid === id || st.familyIds && st.familyIds.has(id)) {
          schedule(sid);
          matched = true;
        }
      }
      if (!matched && (type === "session.created" || type === "session.forked")) {
        for (const sid of sessions.keys()) schedule(sid);
      }
    }
  });
  Server.Connected.Connect((connected) => {
    if (!connected) return;
    for (const id of sessions.keys()) scheduleNow(id);
  });
  Sessions.RoutedChanged.Connect((s) => {
    pinnedKey = null;
    if (s && s.id && sessions.has(s.id)) schedule(s.id, 0);
    bump.Fire();
  });
  ctx.AddSlot({
    id: "turn-footer",
    at: "session.message.footer",
    order: 50,
    render(view, props) {
      if (!props || !props.sessionId || !props.messageId) return null;
      const sid = props.sessionId;
      const st = ensure(sid);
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
        localeId()
      ].join("|");
      const input = core.finite(props.inputTokens);
      const output = core.finite(props.outputTokens);
      const reasoning = core.finite(props.reasoningTokens);
      const cacheRead = core.finite(props.cacheReadTokens);
      const cacheWrite = core.finite(props.cacheWriteTokens);
      const totals = {
        input,
        output,
        reasoning,
        cacheRead,
        cacheWrite,
        total: input + output + reasoning + cacheRead + cacheWrite
      };
      const payload = {
        session: false,
        totals,
        cost: core.finite(props.cost),
        requests: core.finite(props.steps),
        durationMs: st && st.loaded ? dc.turnSpanFor(st.messages, props.messageId) : 0,
        cacheHitRate: core.cacheHitRate(totals),
        completed: Boolean(props.completed)
      };
      if (!dc.shouldShowSummary(payload)) return null;
      return renderFooter(
        view,
        {
          payload,
          sessionId: props.sessionId,
          messageId: props.messageId
        },
        version
      );
    }
  });
  pillContribution = ctx.AddComposerPill({
    id: "session-summary",
    order: 50,
    show(props) {
      const sid = props && props.sessionId;
      if (!sid) return null;
      ensure(sid);
      const st = sessions.get(sid);
      const sum = st && st.summary;
      if (!sum) return null;
      if (!(sum.totals.total > 0 || sum.cost > 0)) return null;
      const opts = viewOptions();
      return { label: dc.pillLabel(sum, opts), title: opts.copy.sessionBreakdown + " \xB7 " + opts.copy.session };
    },
    renderMenu(view, props) {
      const sid = props.sessionId;
      const st = sessions.get(sid);
      const version = [
        bump.Version(),
        st ? st.seq : 0,
        view.dark ? "d" : "l",
        localeId()
      ].join("|");
      return view.Memo("tu:summary:" + sid, version, () => {
        const current = sessions.get(sid);
        if (!current || !current.summary) return null;
        const opts = viewOptions();
        const cm = dc.cardModel(current.summary, opts);
        return cardNode(cm, "card:summary", "menu");
      });
    }
  });
  const readFx = () => {
    let cached = null;
    try {
      cached = fxStore.Get();
    } catch {
      cached = null;
    }
    if (!cached || typeof cached !== "object") return null;
    const value = Number(cached.rate);
    if (!Number.isFinite(value) || value <= 0) return null;
    return { rate: value, at: Number(cached.at) || 0 };
  };
  const applyRateChange = () => {
    bump.Fire();
    try {
      if (pillContribution) pillContribution.Refresh();
    } catch {
    }
  };
  const loadRate = async () => {
    if (fxLoading) return;
    fxLoading = true;
    try {
      if (!autoRate || currencyFor() !== "CNY" || disposed) return;
      const cached = readFx();
      if (cached) {
        rate.value = cached.rate;
        rate.at = cached.at;
        rate.source = "auto";
        applyRateChange();
        if (cached.at > 0 && Date.now() - cached.at < FX_TTL_MS) return;
      }
      try {
        const res = await Http.FetchAsync({
          url: FX_URL,
          method: "GET",
          headers: { accept: "application/json" },
          timeout: FX_TIMEOUT_SECONDS
        });
        if (disposed) return;
        if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 0}`);
        let json = res.json;
        if (!json && res.text) json = JSON.parse(res.text);
        const value = Number(json && json.rates && json.rates.CNY);
        if (!Number.isFinite(value) || value <= 0) throw new Error("invalid CNY rate");
        rate.value = value;
        rate.at = Date.now();
        rate.source = "auto";
        try {
          fxStore.Set({ rate: value, at: rate.at });
        } catch {
        }
        applyRateChange();
      } catch (error) {
        if (disposed) return;
        if (!cached) {
          rate.value = manualRate;
          rate.at = 0;
          rate.source = "fallback";
          applyRateChange();
        }
        console.warn(
          "[token-usage-gui] exchange-rate fetch failed; using",
          rate.value,
          error && error.message ? error.message : error
        );
      }
    } finally {
      fxLoading = false;
    }
  };
  task.spawn(loadRate);
});
module.exports = module.exports && module.exports.default ? module.exports.default : module.exports;
