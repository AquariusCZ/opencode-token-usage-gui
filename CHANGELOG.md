# Changelog

## 0.4.2 — 2026-12-20

- **Session totals now cover the whole session family (root + every descendant, any depth).** The session summary
  (`本次会话` / `Session` pill and card) used the root ledger plus direct child sessions only, and trusted Desktop's
  live `Session.cost` — which was observed to report the root session alone and can undercount subagents. Tokens and
  cost now come from the project session list `GET /api/session?project={projectID}&limit=200&order=desc` (falling
  back to `?directory={location.directory}`, then to directly fetched child sessions), walking `parentID` links
  locally from the root to find every descendant and summing each descendant's `tokens` and `cost` (`familyTotals`).
  A session's cost is `info.cost` + all descendant costs; the plugin no longer reads `Sessions.Get().cost`. The
  session card still shows `loaded` when message pagination, the session list or the ledger is incomplete.
- **Subagent events refresh their parent summary.** `session.usage.updated`, `session.step.ended` and other session
  events from a descendant now schedule a refresh of every tracked session whose family contains that id;
  `session.created` / `session.forked` schedule tracked sessions when no family matched, and `session.deleted` also
  refreshes families that contained the deleted id.
- **79 tests** (36 in `test/core.test.cjs`, 43 in `test/desktop-core.test.cjs`).

## 0.4.1 — 2026-12-20

- **Footer details card hover works again.** Removed the outer `view.Memo` around the footer slot render so
  `ui.tooltip` runs on every re-render (the host only deposits tooltip content on hover when `ui.tooltip` is called
  again); the card itself stays memoized per `session:message` + version. Hover opens the card immediately and
  leaving the trigger closes it.
- **Details card shrinks to fit.** The card root uses `maxW: 320` with `minW: 0, shrink: true` instead of a fixed
  `w: 320`, and the header row, grid and metric rows can shrink, so the host can clamp it to the available side
  space without clipping at the window edge. In the composer-pill menu the card uses the host content area's full
  width (`w: "full"`, `maxW: 320`) instead of a hard-coded 320 that overflowed the menu's content box.
- **Cache hit rate shows one decimal again.** The host's `I18n.Number` percent style rounds to an integer
  (`99.83 → "100%"`); `createFormatters.percent` now formats one decimal via the locale-aware `fixed` helper
  (`99.83 → "99.8%"`, `100 → "100.0%"`, `0 → "0.0%"`, `null → "—"`).
- **Composer pill text is shorter.** The pill reads `Session · <tokens> tokens · ¥<cost>` (for example
  `本次会话 · 109,276,834 tokens · ¥7.81`) instead of the full visible-line breakdown, so it is no longer
  truncated. The cost segment is omitted when `showCost` is off or cost is zero.
- **76 tests** (36 in `test/core.test.cjs`, 40 in `test/desktop-core.test.cjs`).

## 0.4.0 — 2026-12-20

- **Rebuilt on the OpenCode Desktop 2.6 GUI plugin API (contract 1.22).** The plugin is now a GUI window plugin:
  `gui/plugin.toml` (id `token-usage-gui`, name `Token Usage`, `capabilities = ["network"]`, `[[stores]] name="fx"`)
  plus `gui/init.js`, a single-file CommonJS bundle built from `src/desktop.ts` by esbuild and committed.
  `./gui-experimental` now exports `./gui/plugin.toml`; `files` ships `index.js`, `gui`, READMEs, CHANGELOG and
  LICENSE only — `dist/` and `assets/` are no longer published.
- **Per-turn footer is a host slot.** `defineWindow` + `ctx.AddSlot` registers `turn-footer` at
  `session.message.footer`. Desktop renders it once per turn and passes the turn aggregate
  (`inputTokens`, `outputTokens`, `reasoningTokens`, `cacheReadTokens`, `cacheWriteTokens`, `cost`, `steps`,
  `completed`) computed within the same user input / note boundary. The plugin displays those numbers and no
  longer splits turns itself, watches the DOM, or runs a 60 Hz animation/sampling loop.
- **Details card is a host tooltip.** Hover opens the `ui.tooltip` card (composition bar, six-cell metric grid,
  request count, wall time, exchange-rate line); the ⓘ button pins it and clicking ⓘ again unpins it.
  `popoverSide` (`"left"` default / `"right"`) selects the tooltip side. No body portal, z-index override,
  selector, `MutationObserver` or `requestAnimationFrame`.
- **Session summary is a composer pill.** `ctx.AddComposerPill` shows the `Session · …` line above the composer
  once usage exists; clicking it opens the session details card in a host menu overlay. Token totals come from the
  session ledger (`GET /api/session/{id}` `tokens` plus child-session `tokens`), cost prefers Desktop's live
  session cost (including subagents) with fallback to `info.cost` + child costs. Turns, requests and wall time come
  from the loaded transcript; the card shows `loaded` when pagination, child enumeration or the ledger is
  incomplete.
- **Data through the v2 server HTTP API.** Messages are paged with `GET /api/session/{id}/message?limit=200&order=desc`
  and `cursor.next` (up to 5 pages); direct child sessions are enumerated with
  `GET /api/session?parentID={id}&limit=200` (up to 6 pages); session info comes from `GET /api/session/{id}`. Refresh is
  driven by whitelisted `session.*` events (throttled 400 ms per session), with backoff retries at 2 s / 5 s /
  15 s / 60 s and a refresh when the server connection returns. After the initial full load, refresh fetches only
  the latest page and merges by id, falling back to a full reload on a detected gap or revert.
- **Exchange rate through the host `Http` service.** Manual `usdToCny: 6.68` remains the offline default. With
  `usdToCny: "auto"`, the plugin declares `network`, fetches `open.er-api.com` daily via host `Http`, caches the
  rate for 24 hours in the plugin store `fx`, and falls back to the cached or manual rate.
- **Removed options.** `animate`, `refreshMode`, `sampleMs`, `smoothMs`, `refreshMs` and `tweenMs` are removed /
  ignored as of 0.4.0. Kept: `compact`, `detailed`, `showCost`, `popoverSide`, `currency`, `usdToCny`.
- **Removed the Electron `.cjs` build and DOM injection.** Requires OpenCode Desktop 2.6+; developed and verified
  on Desktop 2.6.6 (Windows 11). On first run the new API asks for confirmation (capabilities shown, files pinned
  by SHA-256; changing files asks again). Upgrade from 0.3.x by replacing the plugin directory, deleting the old
  `dist/`, and reloading in Desktop.
- **74 tests** (36 in `test/core.test.cjs`, 38 in `test/desktop-core.test.cjs`). CI runs `npm run check`
  (build + typecheck + tests) and `git diff --exit-code -- gui`.

## 0.3.1 — 2026-10-30

- **The composer dock is now always the session summary.** One "Session" capsule above the input shows the
  session ledger total while a turn runs, while the session is idle, and while messages are queued. It is no longer
  replaced by a live "This turn" capsule.
- **Per-turn capsules stay under their turn.** The active turn's capsule updates in place in the transcript; a
  queued or steered prompt never creates a zero-value capsule.
- **Turns follow the app's idle markers.** Steers and delivered queued prompts belong to the running turn;
  synthetic/system/compaction notices never split a running turn; an orphan notice owns the assistant usage that
  follows. Transcripts without idle markers (older sessions) fall back to user-message boundaries, so their turn
  history is preserved.
- **Steer rows track the turn.** Rows whose `data-message-id` is the delivered steer id now resolve to the turn, so
  the capsule follows the live end of the turn.
- **First-step summary.** The summary keeps the transcript totals until the session ledger reports tokens, so it no
  longer disappears on the first step.
- **Grammar.** "1 turn" instead of "1 turns".
- **45 tests.**

## 0.3.0 — 2026-10-30

- **Session summary at the end.** When a session is idle with no pending/queued message, the composer dock shows a
  synthetic “Session” capsule and card. Token and cost totals come from the app's session ledger
  (`session.get().tokens`, `session.cost()`), so they include title/compaction and, when available, subagent usage;
  turn/request/active-time counts come from the loaded transcript and are marked “loaded” when older pages exist.
  The gate reads the client store's pending list, so a queued prompt with its panel closed still hides the summary,
  and the active pane's composer dock is observed so queue changes refresh within the debounce. The summary never
  calls `message.sync`/`loadMore`, so it does not mutate the transcript or scroll. Per-turn capsules remain; a new
  turn replaces it with the live capsule.
- **A real breakdown card replaces the native `title` tooltip.** Hovering or focusing the footer now opens a
  theme-aware card instead of the browser's delayed, unstyleable tooltip.
- **A target you can actually hit.** The footer is a padded pill (about 30 px tall) with a dedicated info button
  whose hit area extends past its glyph. The card stays open when the pointer moves onto it — an invisible 8 px
  bridge spans the gap — so it does not vanish while you aim at it.
- **Click to pin.** The info button pins the card; pinned text is selectable, and Escape, a second click, or a
  click outside closes it. Keyboard users get the same flow through Tab / Enter / Space.
- **Readable at a glance.** The card adds a composition bar, a six-cell metric grid (input, output, reasoning,
  cache read, cache write, cache hit), request count, wall time, and the exchange-rate source. The visible footer
  stays compact.
- **Out of the way.** The card opens on the configured side (left by default), then below, then above, so it
  does not sit on top of the turn's step rows when the window has room. It clamps to the viewport and repositions
  on scroll and resize.
- **Configurable card side.** `popoverSide` (`"left"` default, or `"right"`) picks the preferred gutter; if it
  does not fit, the card falls back below, then above. It never switches to the opposite side.
- **Occlusion-proof live line.** The active turn's capsule is a normal flow child of the composer dock, on its own
  line below the app's subagent/Goal pills and above the input. The app's z-70 composer lane can no longer paint
  over it; the dock's ResizeObserver updates the timeline inset. It starts at zero, updates live, and moves under
  the turn when it settles. Completed turns keep their own capsules.
- **Queue-safe live line.** The live capsule is the first flow child of the composer dock column, above the
  queued-message panel and the composer morph. The queue's 12px tuck lands on the composer card, not on the
  capsule, and face-flight clipping cannot reach it. It still starts at zero, updates live and returns under the
  turn when the turn settles.
- **Above the app's normal stacking contexts.** The details card is now a fixed body portal at z-index
  2147483000, above the timeline, later messages and the composer, so virtualized-row clipping and normal
  stacking contexts cannot cover or cut it.
- **Theme-native.** Background, borders, elevation, text and overlay colors come from the desktop's own v2 tokens,
  so light and dark mode both look native. `prefers-reduced-motion` is honored.
- **Actually pauses when hidden.** The sample timer is now cleared while the window is hidden (the README already
  promised this); it restarts and refreshes on visibility.
- **No ghost footers.** Stale entries are pruned on every sync, so switching sessions, reverting a turn, or a row
  the app removed no longer leaves a footer behind, while a transient re-render keeps the existing ones.
- **Zero buckets no longer leave stray separators.** Hidden items now hide their leading separator too.
- Cost-only turns (reported cost with zero tokens) now get a footer instead of being dropped.
- **Hardening.** The fallback stylesheet now survives a plugin reload; cleanup removes the live dock line; a docked
  footer survives a transient row absence; FX dates use the local timezone; malformed locales fall back to en-US;
  the vertical-card hover bridge anchors to the info button; Escape only closes a pinned card from non-editing
  surfaces — the listener is bubble-phase and `defaultPrevented`-aware, and leaves Escape to text fields,
  contenteditable (including plaintext-only) editors, selects, menus/listboxes, dialogs and question/elicitation
  docks. Added a no-fit placement test and a wrapped-footer info-anchor test (34 tests).
- Refreshed the interactive mock and screenshot; added an in-page light/dark toggle.

## 0.2.2 — 2026-10-30

- **Continuous mode (new default).** The sampler reads the store every 100 ms while the session is running and
  every 1000 ms when idle; the display runs at 60 Hz and follows the latest target with a first-order lag. A new
  sample only changes the target — it never restarts the animation — so the counter reads as one continuous
  motion from the first token to the final total.
- **`refreshMode` switch.** `"continuous"` (default) or `"interval"`; interval mode preserves the old
  `refreshMs` + `tweenMs` behavior.
- New `sampleMs` (50–1000, default 100) and `smoothMs` (50–2000, default 250) options.
- Measured CPU on a ~200-message session: continuous ~2.7% of one core, interval 500 ms ~1.6%, 60 Hz polling
  ~12.7%. Continuous keeps the 60 Hz animation without 60 Hz store polling.
- 18 unit tests; CI green.

## 0.2.0 — 2026-10-30

- Currency modes: `CNY`, `USD`, and `auto` (CNY for a Chinese UI, USD otherwise).
- Exchange-rate modes: manual `usdToCny` (no network) or `"auto"` with a 24-hour cache, daily refresh, and
  cache/default fallback. The tooltip shows the rate, source, and date.
- Configurable refresh rate: `refreshMs` (200–5000, default 500) and `tweenMs` (0–2000, default 550).
- Pauses the refresh timer while the window is hidden and refreshes on visibility.
- Replaced the real-machine screenshot with an English illustrative mock; added the HTML source.
- Expanded the README with a comparison table, currency/rate docs, refresh docs, FAQ, and roadmap.
- Added `publishConfig.access: public` for npm.

## 0.1.0 — 2026-10-30

Initial public release.

- Per-turn token aggregation across tool loops, matching OpenCode's total formula.
- Live count-up animation with `prefers-reduced-motion` support.
- Cache read and cache hit rate on the visible line; reasoning and cache writes in the tooltip.
- Per-turn cost in CNY by default (configurable rate), original USD in the tooltip.
- Revert/undo boundary handling.
- Chinese and English copy, following the app locale.
- Explicit `compact` and `detailed` display modes.
- Zero runtime dependencies; pure logic covered by Node's test runner.
- Verified against OpenCode Desktop 2.2.3 on Windows 11.
