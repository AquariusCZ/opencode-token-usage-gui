# v0.4.2 — session totals cover the whole session family

A small fix to the session summary numbers on the OpenCode Desktop 2.6 GUI plugin API (contract 1.22).
No option changes.

## What changed

- **Session totals include every descendant session, at any depth.** The `本次会话` / `Session` pill and card now
  read the project session list (`GET /api/session?project={projectID}&limit=200&order=desc`, falling back to
  `?directory={location.directory}`, then to directly fetched child sessions) and walk `parentID` links locally from
  the root to sum every descendant's `tokens` and `cost` (new `familyTotals`). Previously only direct child sessions
  were added, so nested subagents were missed, and cost trusted Desktop's live `Session.cost`, which can report the
  root session alone. Cost is now `info.cost` + descendant costs; `Sessions.Get().cost` is no longer used.
- **Subagent events refresh the parent summary.** Events from a descendant session (for example
  `session.usage.updated` or `session.step.ended`) now schedule a refresh of every tracked session whose family
  contains that id. `session.created` / `session.forked` refresh tracked sessions when no family matched, and
  `session.deleted` also refreshes families that contained the removed id.
- **`loaded` still reports incomplete data.** Message pagination, the project session list (up to 5 pages of 200)
  or the ledger being unavailable marks the session card as partial.

## Upgrading from v0.4.1

1. Update or replace the plugin directory (for example `git pull`, or reinstall with `opencode plugin add`).
2. Desktop will ask again to confirm enabling the plugin — the pinned file SHA-256 hashes changed
   (`gui/plugin.toml` and `gui/init.js`). Confirm it so the updated bundle loads.
3. Use **Settings → Extensions → Plugins → Reload** if the new version does not appear right away (or reload the
   window).

No config changes are needed; all options and defaults are unchanged.

## Tests

`npm run check` builds `gui/init.js`, typechecks with TypeScript, and runs **79 tests**: 36 in
`test/core.test.cjs` and 43 in `test/desktop-core.test.cjs` (updated `buildSessionSummary` cases and added
`familyTotals` coverage). CI runs `npm run check` plus `git diff --exit-code -- gui`.

## Links

- Repository and README: https://github.com/AquariusCZ/opencode-token-usage-gui
- Issues and compatibility reports: https://github.com/AquariusCZ/opencode-token-usage-gui/issues
- OpenCode Discord: https://opencode.ai/discord

If the plugin saves you a scroll, a star helps other people find it. If it breaks, an issue with your desktop
version and a screenshot helps more.
