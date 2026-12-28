# Solar Focus · 原生控制台

The owner selected concept A (Dec 28, 2026): mobile-first native-feeling navigation, automatically matching the system light/dark setting.

## Information architecture

- Overview: readiness / enabled and active request counts, recent real calls first (active requests before history), provider balance snapshot, 24-hour metrics, Siri shortcut. The real client/model topology is still accessible but collapsed by default.
- Models: search, provider/status filtering, all / enabled / backup segments, accessible switches, model details. Enabled means owner-enabled, not an assertion of upstream liveness.
- Siri: independent tab, auto/custom mode, single primary choice, searchable reviewer selection (up to three), explicit save. Existing server authorization and routing rules are unchanged.
- Quota: provider balance snapshots and actual reported allowances; local fee estimates are separate. Unknown provider balance is never inferred from local usage.
- History: model/status filters, real provider/model and client metadata, latency, token counts, status and error details.
- Settings: MCP connection, credentials management, system appearance, compatibility and session controls. Provider management uses the same palette, accessible credential form and a collapsed test section. No credentials are exposed.

## Review and selection

The redesign incorporated diverse model-generated UX feedback, prioritizing concrete mobile and desktop layout suggestions rather than decorative graphics. 

The convergent recommendations: iPhone bottom navigation, a distinct Siri entry, single-column grouped lists, native touch targets, readable typography and status labels, no decorative galaxy as the primary interface, and a separate desktop navigation rail. Provider balances must remain identified as official snapshots or unknown; there are no invented usage/rate charts.

## Appearance

CSS uses the live `prefers-color-scheme` media query in both modes. A previously stored manual theme is cleared; changes to the OS appearance require neither reloading nor saving settings. Brand marks stay bundled locally. No third-party UI requests are required. Mobile navigation respects safe-area insets, while desktop uses a fixed sidebar. The old topology remains an optional real-call visualization.
