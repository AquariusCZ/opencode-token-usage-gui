<div align="center">

# OpenCode Token Usage

**See what every turn actually costs — right under the reply.**

A zero-config GUI plugin for **OpenCode Desktop 2.6+** (GUI plugin API contract 1.22; developed and verified on
OpenCode Desktop 2.6.6): per-turn tokens, cache hit rate and RMB cost, plus a session summary above the composer.
Requires the desktop app; it does not work in the TUI.

[![CI](https://github.com/AquariusCZ/opencode-token-usage-gui/actions/workflows/ci.yml/badge.svg)](https://github.com/AquariusCZ/opencode-token-usage-gui/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/AquariusCZ/opencode-token-usage-gui?label=release&color=111827)](https://github.com/AquariusCZ/opencode-token-usage-gui/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-2.6.6%2B-111827)](https://opencode.ai/)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/AquariusCZ/opencode-token-usage-gui/issues)

[Install](#install) · [Features](#features) · [Configuration](#configuration) · [How it works](#how-it-works) · [FAQ](#faq) · [中文](README.zh-CN.md)

</div>

```sh
opencode plugin add github:AquariusCZ/opencode-token-usage-gui
```

Then reload the desktop window (`Ctrl/Cmd + R`), or use **Settings → Extensions → Plugins → Reload** / restart
OpenCode Desktop. On the first run under the 2.6 plugin API, Desktop asks you to confirm enabling the plugin
(see [Install](#install)).

![OpenCode Desktop with a per-turn token footer](assets/screenshot-en.png)

*Illustrative English mock of the per-turn footer and details card (the composer pill is not shown). Not a real
session screenshot. The illustration shows `popoverSide: "right"`; the default is left.*

> OpenCode Desktop shows the latest request and the session total. It does not show what **this turn** cost.
> This plugin adds the missing line.

## The 10-second version

```text
This turn · Input 15,733 · Output 6,250 · Cache read 10,300,544 · Cache hit 99.8% · Total 10,332,638 · ¥0.288
```

Hover the line for the details card (Desktop's tooltip):

```text
Turn breakdown · 10,332,638 tokens · ¥0.288 (≈ $0.0431)
[■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■] 99.7% cache read
Input 15,733      Output 6,250
Reasoning 10,111  Cache read 10,300,544
Cache write 0     Cache hit 99.8%
21 model requests · 2m 15s · Exchange rate 6.68 · manual
```

Click the ⓘ button at the end of the line to pin the card while you read it. Click ⓘ again to unpin it.

## Why not just use the built-in context panel?

The built-in panel answers **“how big is the context right now?”**
This plugin answers **“what did this turn cost, and why?”**

| | Built-in context panel | This plugin | CLI `debug.turn_tokens` |
| --- | :---: | :---: | :---: |
| Latest request | ✅ | ❌ (per-turn) | — |
| Per-turn total | ❌ | ✅ | ✅ |
| Cache hit rate | ❌ | ✅ | — |
| Per-turn cost | ❌ | ✅ CNY / USD | ❌ |
| Inline under every reply | ❌ | ✅ | ✅ |
| Works in the desktop GUI | ✅ | ✅ | ❌ |

A turn is not one request. In a long agent loop it can contain 20+ assistant requests and tool calls.
Showing only the last assistant message hides most of the cost. This plugin shows the whole turn, then surfaces
the numbers that actually change the bill.

## Features

- **Per-turn, not per-message.** One footer per turn, rendered by Desktop in the `session.message.footer` slot.
  The host aggregates every assistant request inside the same user input / note boundary and passes the turn's
  totals to the slot; the plugin no longer splits turns or watches the timeline itself.
- **A native slot, not DOM injection.** The footer and cards are host UI nodes in Desktop's own theme and layout.
  There are no selectors, no injected elements, no body portal and no z-index overrides to break when the app
  updates.
- **A details card that is actually readable.** Hover the footer for the host tooltip: a token composition bar, a
  six-cell metric grid (input, output, reasoning, cache read, cache write, cache hit), request count, wall time and
  the exchange-rate source. Click the ⓘ button at the end of the line to pin the card; click ⓘ again to unpin.
  `popoverSide` selects the tooltip side (`"left"` by default, or `"right"`).
- **Session summary as a composer pill.** Above the composer, a pill labelled `Session · …` (or `本次会话 · …` in
  a Chinese UI) appears once the session has usage. Token totals come from the session ledger —
  `GET /api/session/{id}` `tokens` plus every descendant session's `tokens` (the whole session family, at any depth)
  — so they include title, compaction and subagent usage. Descendants are found locally from the project session
  list (`GET /api/session?project={projectID}`, or `?directory={directory}` when there is no projectID; fallback:
  direct child sessions) by following `parentID`. Cost is the session's own `info.cost` plus all descendant costs.
  Click the pill to open the session details card in a host menu overlay: composition bar, six-cell grid,
  turn/request/duration counts, a `loaded` marker and the rate line. There is no pill before the session has usage.
- **Honest about the window.** When message pagination (200 messages per page, up to 5 pages), the project session
  list (200 sessions per page, up to 5 pages; fallback: direct children, up to 6 pages) is incomplete, or when the
  session ledger is unavailable, the session card shows `loaded` so you know the counts only cover what was loaded.
- **Event-driven refresh with backoff.** The plugin reads the v2 server HTTP API and refreshes on relevant
  `session.*` events (whitelisted and throttled per session). Transient failures retry at 2 s, 5 s, 15 s and 60 s,
  and every tracked session refreshes when the server connection returns. There is no polling loop or animation
  timer — Desktop drives repaints.
- **Cache-aware.** Shows cache reads and the cache hit rate — the metric that explains most of the cost difference
  on DeepSeek and Anthropic models.
- **RMB by default.** Converts the app's USD cost with a manual or daily-cached rate; the original USD amount stays
  in the card. `"currency": "USD"` switches back, `"auto"` follows the UI language.
- **Bilingual.** Follows the app locale: 中文 or English.
- **Compact or detailed.** Default shows the decision-making numbers; `detailed` adds reasoning tokens and cache
  writes to the visible line. The card always shows the full breakdown.
- **Zero runtime dependencies.** One committed CommonJS bundle (`gui/init.js`). No telemetry, no API keys. The
  plugin declares the `network` capability for its opt-in exchange-rate fetch; with the default manual rate it
  makes no network requests at all.
- **Safe failure.** Server or API errors are caught, logged once per distinct message (never including message
  content), and retried; the last good summary stays on screen.

## Install

Requires **OpenCode Desktop 2.6+** with GUI plugin support (contract 1.22).

### The 30-second version (GitHub)

```sh
opencode plugin add github:AquariusCZ/opencode-token-usage-gui
```

Then reload the desktop window (`Ctrl/Cmd + R`), use **Settings → Extensions → Plugins → Reload**, or restart the
service:

```sh
opencode service restart
```

On the first run with the new GUI plugin API, Desktop asks you to confirm enabling the plugin. The prompt lists
the plugin's capabilities (this one declares `network`, used only by `usdToCny: "auto"`) and pins the enabled files
by SHA-256. Because of the hash pin, changing any file in the plugin directory makes Desktop ask again.

### Manual install

```sh
git clone https://github.com/AquariusCZ/opencode-token-usage-gui.git \
  ~/.config/opencode/plugins/opencode-token-usage-gui
```

Windows PowerShell:

```powershell
git clone https://github.com/AquariusCZ/opencode-token-usage-gui.git `
  "$env:USERPROFILE\.config\opencode\plugins\opencode-token-usage-gui"
```

OpenCode discovers immediate plugin directories under `~/.config/opencode/plugins/`. The directory ships with
`gui/plugin.toml` and the committed `gui/init.js`, so a fresh clone works without a build step. If the footer does
not appear, open **Settings → Extensions → Plugins** and use **Reload**, confirm the plugin is enabled, or run
`opencode service restart`.

### Upgrading from 0.3.x

1. Update or replace the plugin directory (for example `git pull`, or reinstall with `opencode plugin add`).
2. Delete the old `dist/` directory. v0.4.0 ships `gui/plugin.toml` + `gui/init.js` and no longer publishes
   `dist/` or `assets/`.
3. Reload from **Settings → Extensions → Plugins → Reload** (or reload/restart the desktop window).
4. Confirm enabling the plugin when Desktop asks — the new API pins files by SHA-256.

v0.4.0 no longer includes or supports the old Electron `.cjs` build, and Desktop 2.2.x-era builds cannot load the
new plugin. Use Desktop 2.6+. Old animation options (`animate`, `refreshMode`, `sampleMs`, `smoothMs`, `refreshMs`,
`tweenMs`) are ignored and can be removed from your config.

### Verify

1. After confirming, a footer appears at the end of each turn; above the composer, a `Session · …` pill appears
   once the session has usage.
2. **Settings → Extensions → Plugins** lists `token-usage-gui` and its switch is on.
3. `opencode plugin list` shows `token-usage-gui`.
4. If something is off, confirm the plugin is enabled / click **Reload** in **Settings → Extensions → Plugins**,
   and check `~/.local/share/opencode/log/opencode.log` for `token-usage-gui`.

### Uninstall

Remove the directory and reload. To disable only the desktop UI, use the plugin's switch in **Settings → Extensions →
Plugins**. To remove a package install:

```sh
opencode plugin remove opencode-token-usage-gui
```

## Configuration

Options go in the plugin entry of `opencode.json(c)`:

```jsonc
{
  "plugins": [
    {
      "package": "opencode-token-usage-gui",
      "options": {
        "compact": false,
        "detailed": false,
        "showCost": true,
        "popoverSide": "left",
        "currency": "CNY",
        "usdToCny": 6.68
      }
    }
  ]
}
```

| Option | Default | Description |
| --- | --- | --- |
| `compact` | `false` | Show only input, output, total and cost. |
| `detailed` | `false` | Also show reasoning tokens and cache writes on the visible line. |
| `showCost` | `true` | Show the per-turn cost. |
| `popoverSide` | `"left"` | Side passed to the host tooltip for the details card: `"left"` or `"right"`. |
| `currency` | `"CNY"` | `"CNY"`, `"USD"`, or `"auto"`. `auto` uses CNY for a Chinese UI and USD otherwise. |
| `usdToCny` | `6.68` | A number (manual rate, no network) or `"auto"` (daily cached rate; see below). |

Removed in 0.4.0: `animate`, `refreshMode`, `sampleMs`, `smoothMs`, `refreshMs`, `tweenMs`. Desktop now drives
repaints itself, so the plugin has no custom count-up animation or sampling loop. Those keys are ignored if they are
still in your config.

A local directory works the same way:

```jsonc
{
  "plugins": [
    {
      "package": "./plugins/opencode-token-usage-gui",
      "options": { "compact": true }
    }
  ]
}
```

### Card side

The details card is a Desktop tooltip, so the host controls its exact placement. `popoverSide` selects the side
passed to the host tooltip: `"left"` by default, or `"right"`.

### Currency and exchange rate

The app reports cost in USD. The footer is a **display conversion**, not a second billing source.

- `currency: "CNY"` (default) shows `¥`.
- `currency: "USD"` shows the native `$` amount.
- `currency: "auto"` uses CNY in a Chinese UI and USD otherwise.
- `usdToCny: 6.68` is a manual rate. It is deterministic and makes **no network request**.
- `usdToCny: "auto"` uses the host `Http` service (the plugin declares the `network` capability) to fetch the
  daily USD→CNY rate from `open.er-api.com`, caches it for 24 hours in the plugin store `fx`, and falls back to the
  cached rate or the manual `6.68` rate when offline. Only this opt-in mode uses the network.

The details card always tells you which rate was used:

```text
Exchange rate 6.68 · manual
Exchange rate 6.72 · auto (2026-10-30)
Exchange rate 6.68 · fallback
```

Set `usdToCny` to your actual billing rate if you want the number to match your invoice exactly.

### Display modes

| Mode | Visible line |
| --- | --- |
| Default | input · output · cache read · cache hit · total · cost |
| `compact: true` | input · output · total · cost |
| `detailed: true` | input · output · reasoning · cache read · cache write · cache hit · total · cost |

The details card always shows the full breakdown, including the composition bar, request count and wall time.

## What the numbers mean

The total follows OpenCode's own definition:

```text
input + output + reasoning + cache.read + cache.write
```

- **Turn.** Each footer is one turn as Desktop defines it: the assistant requests within the same user input / note
  boundary. Desktop aggregates the turn (input, output, reasoning, cache read, cache write, cost, steps and whether
  the turn is `completed`) and passes it to the `session.message.footer` slot; the plugin displays those numbers.
  The host decides where the slot renders, at the end of the turn. A turn can still contain many model requests and
  tool loops.
- **Session.** The composer pill shows the session ledger: `tokens` from `GET /api/session/{id}` plus the `tokens`
  of every descendant session (the whole session family, at any depth). Descendants are found locally by following
  `parentID` in the session list (`GET /api/session?project={projectID}&limit=200&order=desc`, or
  `?directory={location.directory}` when there is no projectID; fallback: directly fetched child sessions). That is
  a lifetime billed total — it includes title/compaction usage, reverted usage and subagents — so it can exceed the
  sum of the per-turn footers. Cost is `info.cost` + every descendant session's `cost`; Desktop's live session cost
  is not used (it can report the root session alone). Turn count, request count and duration come from the loaded
  transcript, with user-message boundaries; messages hidden by a revert boundary are excluded from those transcript
  counts. Token totals stay on the ledger when it is available.
- **Cache hit rate** is `cache.read / (input + cache.read + cache.write)`. It describes how much of the prompt was
  served from cache.
- **Cost** comes from the host's turn aggregate and, for the session summary, `info.cost` plus descendant session
  costs (USD). CNY is a display conversion; it is not a second billing source.
- **Requests.** In the turn footer the request count is the host's `steps` for the turn. In the session card it
  counts assistant messages in the loaded transcript.
- **Duration** is wall time. For a turn footer it is computed from the loaded session messages between that turn's
  user boundaries and is omitted until messages have loaded; for the session card it sums turns across the loaded
  transcript.
- **`loaded`** appears in the session card when message pagination or the session-family list did not finish, or
  when the session ledger is unavailable. The visible counts then cover only the loaded transcript.

If a turn has no reported cost (free models, some providers), the cost is hidden and the token counts still show.

## How it works

```text
user message
   │
   ├─ assistant request 1 ─┐
   ├─ tool call            │
   ├─ assistant request 2  ├─ one turn (host slot props)
   ├─ tool call            │
   └─ assistant request 3 ─┘
                │
                ▼
   input + output + reasoning + cache.read + cache.write
```

1. Desktop loads `gui/plugin.toml` (id `token-usage-gui`, contract 1.22, `capabilities = ["network"]`,
   `[[stores]] name="fx"`) and runs `gui/init.js`, the single-file CommonJS bundle built from `src/desktop.ts`.
   The plugin is a `defineWindow` app and uses the host services `Sessions`, `Server`, `I18n`, `Store` and `Http`.
2. **Turn footer.** `ctx.AddSlot` registers `turn-footer` at `session.message.footer` (order 50). Desktop calls
   the slot's render function once per turn with `sessionId`, `messageId` and the turn aggregate
   (`inputTokens`, `outputTokens`, `reasoningTokens`, `cacheReadTokens`, `cacheWriteTokens`, `cost`, `steps`,
   `completed`). The plugin formats the visible line and the host `ui.tooltip` details card from those props; the
   ⓘ icon button toggles the pinned state. Nothing is injected into or measured from the DOM.
3. **Session summary.** On first sight of a session the plugin fetches its data and subscribes to `session.*`
   events. Whitelisted event types (plus `session.usage.*`, `session.revert.*`, `session.inbox.*`) schedule a
   throttled refresh (400 ms per session); an event from a descendant session refreshes every tracked session whose
   family contains that id, and `session.created` / `session.forked` refresh tracked sessions when no family
   matched. `session.deleted` drops the cached state and refreshes families that contained the deleted id; a
   reconnected server refreshes all tracked sessions. Transient failures retry after 2 s, 5 s, 15 s and 60 s.
4. **Data.** It calls the v2 server HTTP API: `GET /api/session/{id}/message?limit=200&order=desc` and older pages
   through `cursor.next` (up to 5 pages), `GET /api/session/{id}` for the session ledger (`tokens`, `cost`,
   `revert`), and `GET /api/session?project={projectID}&limit=200&order=desc` for the project session list (paged
   with `cursor.next`, up to 5 pages; falls back to `?directory={directory}`, then to
   `GET /api/session?parentID={id}&limit=200` direct child sessions, up to 6 pages). Messages are reduced to `id`,
   `type`, `time`, `tokens` and `cost` before aggregation.
5. **Aggregation and pill.** `summarizeTranscript` folds loaded messages on user-message boundaries for turn,
   request and duration counts; `familyTotals` walks `parentID` links from the root to sum every descendant's
   tokens and cost; `buildSessionSummary` folds in the ledger tokens plus family tokens and `info.cost` plus family
   cost; `turnSpanFor` computes a turn footer's wall time once messages are loaded. The composer pill
   (`ctx.AddComposerPill`, id `session-summary`, order 50) shows the `Session · …` line and opens the session
   details card through the host menu overlay. If totals are incomplete, the card shows `loaded`.
6. **Exchange rate.** With the default manual rate, display conversion uses the constant `6.68` and nothing is
   fetched. With `usdToCny: "auto"` and a CNY display, the plugin reads and writes the `fx` plugin store and calls
   `open.er-api.com` through the host `Http` service (8 s timeout); the result is cached for 24 hours, and failures
   keep the cached rate or fall back to the manual rate. That is the only network path.

All rendering uses host UI primitives (`ui.row`, `ui.text`, `ui.tooltip`, `ui.iconButton`, …). There is no DOM
injection, selector, body portal, z-index override, `MutationObserver`, `requestAnimationFrame` loop, or 100 ms
sampler; Desktop owns layout, theme, focus and repaint, and the plugin only turns data into view nodes.

## Compatibility

- Requires **OpenCode Desktop 2.6+** with GUI plugin API contract 1.22. Developed and verified on OpenCode Desktop
  **2.6.6** on Windows 11.
- v0.4.0 replaces the old Electron `.cjs` form. Old desktop builds cannot load it, and the old Electron build is no
  longer published.
- macOS and Linux have not been tested.
- The GUI plugin API is still marked experimental by OpenCode and its contract may change between releases; the
  first-run confirmation is pinned to file SHA-256 hashes, so changing plugin files asks for confirmation again.
- Does not work in the TUI.

For the TUI, use the CLI's built-in `debug.turn_tokens` or one of the terminal-only token plugins.

## Privacy

- No telemetry, no API keys.
- Reads only local session data that the desktop app already has, through its local v2 server API and events.
- The default exchange rate is a manual constant; it is not fetched at runtime.
- `usdToCny: "auto"` is the only network path: one request per day to `open.er-api.com` through the host `Http`
  service, cached for 24 hours in the plugin store `fx`. Leave it on the default manual value for a fully offline
  plugin.
- Logs contain error messages and status warnings only; they never include message content.

## FAQ

**Why does Desktop ask me to enable the plugin on first run?**
The 2.6 GUI plugin API requires confirmation before running a plugin. The prompt lists the plugin's capabilities
(this plugin declares `network`, used only by `usdToCny: "auto"`) and pins its files by SHA-256. Approve it to
enable the footer and session pill; editing plugin files triggers the prompt again.

**Does it send my prompts or session data anywhere?**
No session data is sent anywhere. The plugin reads local session data through the local server API only. The sole
network request is the opt-in daily USD→CNY rate fetch (`usdToCny: "auto"`); the default plugin is fully offline.

**Why per-turn instead of per-message?**
A turn can contain many assistant requests and tool loops. Per-message numbers look smaller but are misleading.
Use `detailed` if you want more metrics on the visible line.

**Where is the total for the whole session?**
The composer pill above the input shows it. It is the session ledger total across the whole session family — the
session itself plus every descendant session (subagents at any depth), found by `parentID` in the project session
list; click it to open the session details card with composition, six metrics, turns, requests and duration. Each
turn footer shows that turn's share.

**What does `loaded` mean in the session card?**
It means the numbers are partial: message pagination or the session-family list hit its page limit, or the session
ledger was unavailable. Turn, request and duration counts then cover only the loaded transcript.

**Can I see reasoning tokens?**
Yes: set `detailed: true`, or open the details card. Reasoning is always in the card.

**Can I use USD instead of RMB?**
Yes: set `"currency": "USD"`. The card still shows the original USD amount when CNY is selected.

**How do I keep the card open?**
Click the small ⓘ button at the end of the footer to pin the card. Click ⓘ again to unpin it.

**Can I choose which side the card opens on?**
Yes: set `"popoverSide": "left"` (default) or `"popoverSide": "right"`. It selects the side passed to the host
tooltip; Desktop decides the exact placement.

**Why is the card never cut off by later messages?**
The card is Desktop's own tooltip/menu overlay, not an element injected into the scrolling timeline. The host owns
its stacking, so timeline rows cannot clip it. An app-level modal/dialog may still sit above it.

**Why is the cost zero?**
The provider did not report a cost for that request. Free models and some local providers do not report one.

**Will it survive an OpenCode update?**
The plugin uses the host's documented slot and composer-pill APIs from contract 1.22, so there are no DOM selectors
to break. The GUI plugin API is still experimental: if a future desktop release changes the contract, the plugin
will need an update. If the footer or pill disappears after an update, open an issue with your OpenCode version
and a screenshot.

**How is the exchange rate determined?**
By default it is the manual `usdToCny` number (`6.68`). With `"usdToCny": "auto"` the host `Http` service fetches
the daily rate, caches it for 24 hours in the plugin store `fx`, and falls back to the last cache or `6.68`. The
details card shows the rate, its source, and the date when it was automatic.

**Can I change how often the footer refreshes?**
No. As of 0.4.0 the plugin has no sampler or animation timer — Desktop drives repaints from its own turn data, and
summary refreshes are event-driven and throttled. The old `animate`, `refreshMode`, `sampleMs`, `smoothMs`,
`refreshMs` and `tweenMs` options are ignored.

**Does it work in the TUI?**
No. The TUI has `debug.turn_tokens`; this plugin is for the desktop GUI.

**I upgraded from 0.3.x and the plugin is not loading.**
Make sure Desktop is 2.6+, the plugin directory contains `gui/plugin.toml` and `gui/init.js`, the old `dist/`
directory is removed, and you confirmed the plugin's enable prompt in Desktop. The 0.3.x Electron build is not
compatible with Desktop 2.6.

## Roadmap

- Per-message mode for people who want a footer under every assistant message.
- Context usage percentage in the details card.
- CSV/JSON export of turn usage.
- Provider-specific price tables instead of a single USD→CNY exchange rate.
- A small settings panel instead of JSON options.

Ideas and PRs are welcome. If the plugin saves you a scroll, a star helps other people find it.

## Development

```sh
npm install
npm run build      # src/desktop.ts -> gui/init.js (esbuild, cjs/es2021)
npm run typecheck  # tsc --noEmit -p tsconfig.json (types from @opencode/plugin 2.6.6)
npm test           # 79 tests, Node's built-in runner
npm run check      # build + typecheck + test
```

The build bundles `src/desktop.ts` into a single CommonJS file at `gui/init.js`; `@opencode/*` and `@rune/*` are
left external for the host. `gui/init.js` is committed. CI runs `npm run check` and
`git diff --exit-code -- gui` to confirm the committed bundle matches the source.

Layout:

```text
src/core.cjs              pure aggregation and formatting (buildTurns and legacy helpers kept)
src/desktop-core.cjs      0.4.x pure logic: message paging/slimming, summarizeTranscript, turnSpanFor,
                          buildSessionSummary, familyTotals, formatters, visible-line and card models
src/desktop.ts            GUI half: defineWindow, AddSlot(session.message.footer), AddComposerPill,
                          events, paging, retries, FX
gui/plugin.toml           GUI plugin manifest (contract 1.22)
gui/init.js               built bundle (committed)
test/core.test.cjs        36 tests
test/desktop-core.test.cjs 43 tests
scripts/build.mjs         esbuild bundle
tsconfig.json             typecheck config
assets/mock.html          interactive illustrative mock
```

For local development, run `npm run check`, then sync the whole plugin directory to
`~/.config/opencode/plugins/opencode-token-usage-gui` (or use `opencode plugin add` / point the `plugins` entry of
`opencode.jsonc` at your local directory), and use **Settings → Extensions → Plugins → Reload** (or reload/restart
the window). You can also run a local plugin directory directly with `opencode-desktop --plugin-dir <folder>`.
Desktop asks for confirmation again whenever the plugin files change, because the enable decision is pinned by
SHA-256.

## Community

Questions / launch feedback: [OpenCode Discord](https://opencode.ai/discord) · [Issues](https://github.com/AquariusCZ/opencode-token-usage-gui/issues)

## Contributing

- Open an issue for bugs, compatibility reports, or feature requests.
- Keep `gui/init.js` rebuilt and committed in sync with `src/`; CI checks it with `git diff --exit-code -- gui`.
- Run `npm run check` before opening a PR.
- If an OpenCode update breaks the footer or pill, include the app version and a screenshot.

## License

MIT © [AquariusCZ](https://github.com/AquariusCZ)

---

[中文说明](README.zh-CN.md)
