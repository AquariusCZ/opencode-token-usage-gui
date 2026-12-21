# v0.4.0 — rebuilt for OpenCode Desktop 2.6

This release moves the plugin onto the OpenCode Desktop 2.6 GUI plugin API (contract 1.22). The per-turn footer and
the session summary are still here, but they are now rendered through host APIs — a `session.message.footer` slot
and a composer pill — instead of being injected into the DOM. The old Electron `.cjs` build and the DOM selectors
are gone.

## What changed

- **New plugin shape.** `gui/plugin.toml` (id `token-usage-gui`, name `Token Usage`, contract 1.22,
  `capabilities = ["network"]`, `[[stores]] name="fx"`) plus `gui/init.js`, a single-file CommonJS bundle built
  from `src/desktop.ts` by esbuild and committed. `./gui-experimental` now points at `./gui/plugin.toml`; the npm
  package ships `index.js`, `gui`, READMEs, CHANGELOG and LICENSE only — no `dist/` and no `assets/`.
- **Per-turn footer in a host slot.** `defineWindow` + `ctx.AddSlot` registers `turn-footer` at
  `session.message.footer`. Desktop renders it once per turn, at the end of the turn, and passes the turn-level
  aggregate (`inputTokens`, `outputTokens`, `reasoningTokens`, `cacheReadTokens`, `cacheWriteTokens`, `cost`,
  `steps`, `completed`) for the assistant requests inside the same user input / note boundary. The visible line is
  unchanged: `This turn · Input … · Output … · Cache read … · Cache hit … · Total … · ¥…`. `compact`, `detailed`
  and `showCost` behave as before.
- **Details card is a host tooltip.** Hovering opens the `ui.tooltip` card with the composition bar, six-cell
  metric grid, request count, wall time and exchange-rate line. Clicking the ⓘ button pins the card; clicking ⓘ
  again unpins it. `popoverSide` (`"left"` default / `"right"`) selects the tooltip side.
- **Session summary is a composer pill.** `ctx.AddComposerPill` shows a `Session · …` pill above the composer
  once the session has usage. Token totals come from the session ledger (`GET /api/session/{id}` `tokens` plus
  child-session `tokens`); cost prefers Desktop's live session cost (which includes subagents) and falls back to
  `info.cost` + child costs. Clicking the pill opens the session details card in a host menu overlay with the
  composition bar, six cells, turns/requests/duration, a `loaded` marker and the rate line. No pill appears
  without usage.
- **Paged data, event-driven refresh.** The plugin reads the v2 server HTTP API: messages via
  `GET /api/session/{id}/message` (`order=desc`, `cursor.next` for older pages, 200 per page, up to 5 pages),
  session info via `GET /api/session/{id}`, and direct child sessions via
  `GET /api/session?parentID={id}&limit=200` (paged, up to 6 pages). It refreshes on whitelisted `session.*` events (throttled
  400 ms per session), retries transient failures at 2 s / 5 s / 15 s / 60 s, and refreshes when the server
  connection returns. After the initial full load, refresh fetches only the latest page and merges by id, falling
  back to a full reload on a detected gap or revert. The `loaded` marker appears when pagination or child enumeration is incomplete, or when the
  ledger is unavailable. Turn wall time is computed from the loaded session messages by user boundary and omitted
  until they load.
- **Exchange rate through the host `Http` service.** The default manual `usdToCny: 6.68` still makes no network
  requests. With `usdToCny: "auto"`, the plugin declares `network`, fetches `open.er-api.com` through host `Http`,
  caches the rate for 24 hours in the plugin store `fx`, and falls back to the cached or manual rate. That is the
  only network path.
- **Removed options.** `animate`, `refreshMode`, `sampleMs`, `smoothMs`, `refreshMs` and `tweenMs` are ignored /
  removed as of 0.4.0: Desktop now drives repaints itself, so the plugin has no custom count-up animation or
  sampling loop. Kept options: `compact`, `detailed`, `showCost`, `popoverSide`, `currency`, `usdToCny`.
- **Removed the Electron `.cjs` build and DOM injection.** No DOM selectors, body portal, z-index override,
  `MutationObserver` or `requestAnimationFrame`; everything is rendered with host UI primitives.

## Install

Requires **OpenCode Desktop 2.6+** (GUI plugin API contract 1.22; developed and verified on Desktop 2.6.6,
Windows 11).

```sh
opencode plugin add github:AquariusCZ/opencode-token-usage-gui
```

Then reload the window (`Ctrl/Cmd + R`), use **Settings → Extensions → Plugins → Reload**, or restart the
service:

```sh
opencode service restart
```

On first run under the new API, Desktop asks you to confirm enabling the plugin. The prompt lists its capabilities
(this plugin declares `network`, used only by `usdToCny: "auto"`) and pins the enabled files by SHA-256; editing
plugin files triggers the confirmation again.

## Upgrading from v0.3.x

1. Update or replace the plugin directory (for example `git pull`, or reinstall with `opencode plugin add`).
2. Delete the old `dist/` directory. v0.4.0 ships `gui/plugin.toml` + `gui/init.js` and no longer publishes
   `dist/` or `assets/`.
3. Reload from **Settings → Extensions → Plugins → Reload** (or reload/restart the desktop window).
4. Confirm enabling the plugin when Desktop asks — the new API pins files by SHA-256.

The old Electron `.cjs` form is no longer supported: Desktop 2.2.x-era builds cannot load v0.4.0, and v0.4.0 does
not load the old Electron build. Old animation options (`animate`, `refreshMode`, `sampleMs`, `smoothMs`,
`refreshMs`, `tweenMs`) are ignored and can be deleted from your config. If the footer or pill does not appear
after upgrading, confirm the plugin is enabled / click **Reload** in **Settings → Extensions → Plugins**, and
search `~/.local/share/opencode/log/opencode.log` for `token-usage-gui`.

## Compatibility and caveats

- Built for the **OpenCode Desktop 2.6 GUI plugin API**, contract 1.22. The API is still marked experimental and
  its contract may change between OpenCode releases; the first-run confirmation is pinned to file SHA-256 hashes,
  so changing plugin files asks for confirmation again.
- Tested with **OpenCode Desktop 2.6.6** on Windows 11. macOS and Linux have not been tested. It does not work in
  the TUI.
- The footer is rendered by the host slot at the end of each turn; its exact placement is decided by Desktop, not
  by the plugin.
- The session summary pill opens the session details card on click (host menu overlay); there is no hover card on
  the pill.
- Pinned cards toggle with the ⓘ button; the plugin relies on the host tooltip for hover/pin behavior.
- The screenshot in the README is an **illustrative mock**, clearly labeled, and does not show the composer pill.
  A real capture is a to-do.
- Not an official OpenCode plugin; MIT-licensed community work.

## Tests

`npm run check` builds `gui/init.js`, typechecks with TypeScript (types from `@opencode/plugin@2.6.6`), and runs
**74 tests**: 36 in `test/core.test.cjs` and 38 in `test/desktop-core.test.cjs` (message paging and slimming,
`summarizeTranscript`, `turnSpanFor`, `buildSessionSummary`, formatters, visible-line and card models). CI runs
`npm run check` plus `git diff --exit-code -- gui` to confirm the committed bundle matches the source.

## Links

- Repository and README: https://github.com/AquariusCZ/opencode-token-usage-gui
- Screenshot: https://github.com/AquariusCZ/opencode-token-usage-gui/blob/main/assets/screenshot-en.png
- Issues and compatibility reports: https://github.com/AquariusCZ/opencode-token-usage-gui/issues
- OpenCode Discord: https://opencode.ai/discord

If the plugin saves you a scroll, a star helps other people find it. If it breaks, an issue with your desktop
version and a screenshot helps more.
