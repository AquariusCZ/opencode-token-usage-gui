# v0.4.1 — display fixes for the 2.6 plugin

A small follow-up to v0.4.0 fixing four display issues on the OpenCode Desktop 2.6 GUI plugin API (contract 1.22).
No option, data or API changes.

## What changed

- **Footer details card hover works again.** The footer slot no longer wraps the whole tooltip render in
  `view.Memo`; `ui.tooltip` now runs on every re-render, as the host requires to deposit the tooltip content on
  hover. Only the card node itself is memoized per `session:message` + version. Hover opens the card immediately
  and leaving the trigger closes it; the ⓘ button still pins the card.
- **Details card shrinks to fit.** The card root uses `maxW: 320` with `minW: 0, shrink: true` instead of a fixed
  `w: 320`, and inner rows can shrink, so the host can clamp it to the available side space without the card being
  clipped by the window's right edge. In the composer-pill menu, the card uses `w: "full"` with `maxW: 320` so it
  fits the host's menu content area instead of overflowing it.
- **Cache hit rate shows one decimal again.** The host's `I18n.Number` percent style rounds to an integer
  (`99.83 → "100%"`). `percent` now formats one decimal with the locale-aware `fixed` helper:
  `99.83 → "99.8%"`, `100 → "100.0%"`, `0 → "0.0%"`, `null → "—"`.
- **Composer pill text is shorter.** The pill now reads `Session · <tokens> tokens · ¥<cost>`, e.g.
  `本次会话 · 109,276,834 tokens · ¥7.81` or `Session · 109,276,834 tokens · ¥7.81`, instead of the full visible
  line, so it is no longer truncated. With `showCost: false` (or zero cost) the cost segment is omitted.

## Upgrading from v0.4.0

1. Update or replace the plugin directory (for example `git pull`, or reinstall with `opencode plugin add`).
2. Desktop will ask again to confirm enabling the plugin — the pinned file SHA-256 hashes changed
   (`gui/plugin.toml` and `gui/init.js`). Confirm it so the updated bundle loads.
3. Use **Settings → Extensions → Plugins → Reload** if the new version does not appear right away (or reload the
   window).

No config changes are needed; all v0.4.0 options and defaults are unchanged.

## Tests

`npm run check` builds `gui/init.js`, typechecks with TypeScript, and runs **76 tests**: 36 in
`test/core.test.cjs` and 40 in `test/desktop-core.test.cjs` (added one-decimal percent cases and `pillLabel`
coverage). CI runs `npm run check` plus `git diff --exit-code -- gui`.

## Links

- Repository and README: https://github.com/AquariusCZ/opencode-token-usage-gui
- Issues and compatibility reports: https://github.com/AquariusCZ/opencode-token-usage-gui/issues
- OpenCode Discord: https://opencode.ai/discord

If the plugin saves you a scroll, a star helps other people find it. If it breaks, an issue with your desktop
version and a screenshot helps more.
