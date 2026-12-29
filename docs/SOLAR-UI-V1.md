# Solar UI V1.0 · 第一版

This is the owner-approved design baseline for the Solar MCP web control center. UI versioning is independent of MCP/API versions and GitHub PR numbers.

## Design contract
- **Preview before change:** show the owner mobile light/dark page effects and any new interaction state; do not modify the approved visual system until they confirm. Never restyle unaffected pages to add a feature.
- **Single styling source:** `web/design-tokens.css` defines system-adaptive semantic colors, type hierarchy, spacing, radii, and 44px touch targets. The React control center and the authenticated server-rendered provider/login pages use these tokens. No fixed-theme overrides or provider-specific decorative colors.
- **Shared components:** `web/design-system.tsx` provides page and section headings, surfaces, groups, row values, semantic statuses and search fields. Reuse the existing brand badge, switch, disclosure, editor and navigation behaviors. Use a grouped list for more than one item rather than separate oversized cards. Put secondary metadata and maintenance controls inside the disclosure.
- **Information architecture:** Overview (health, enabled/available/unavailable, recent calls, balance, optional real-call topology and usage details); Models (search, provider/status/billing, primary/backup and switches); Siri (auto/custom, main/reviewer selection, save); Quota (paid official balance rows, free provider original allowance/reset, tap for details); History (request metadata, filters, recent and historical views); Settings / API providers (connection, configuration, compatibility and security).
- **Data semantics:** Display actual observed values or unknown, never invented zeros; no combining currencies, no inference from quota checking, no automatic top-ups. Retain the official balance snapshot time and distinction between account balance and local usage. Service online does not mean every model is ready. Use model-family and actual provider logos when available; unknown providers use an honest initial badge.
- **Daily failure counter:** Beijing midnight starts a new count; owner-only manual reset creates a scoped checkpoint for presentation only. Existing error metadata, historical queries, cost, call totals, cooldown state and retention are unchanged.
- **Responsive acceptance gate:** test all tabs and expanded details, real control interactions, no horizontal overflow at 320/390/768/1024/1440px, and light/dark preference. Retain API, route and Siri behaviors. Run Node suite and Worker mocked integration; never issue live model calls for visual verification.

Do not introduce new themes, arbitrary gradients, inconsistent card dimensions, or duplicated style constants. A future feature that cannot fit a shared component requires an updated preview and owner approval first.

## Refresh performance (same V1.0 design)
- Build fingerprints the public application JS/CSS; authenticated delivery uses a private immutable cache for those exact files only. HTML, metadata, balances, routes and OAuth remain no-store. No account data is persisted in the browser cache or storage.
- Reuse an in-memory fresh overview snapshot during tab changes, retrieve full history on demand and preserve the existing 1.8s / 4s live metadata cadence. The topology is mounted only while expanded. No guessed or stale model state.
- Re-entering Quota within two minutes reuses its last read-only response; refresh always queries, provider records continue to show source/check time, and the countdown uses the original server-clock anchor. Invalidate reuse at relevant Beijing/UTC day boundaries. Maintain existing 120-second quota refresh.

## SolarOS 1.6 · 潮光剧场

采用用户确认的两套系统主题：浅色「丁香暮色」(#D9C3DC → #E7C8BC → #B8D8D1)，深色「墨海极光」(#070B18 → #111027 → #09191F)。首页只使用一条静态、原始 Tide Script 透明潮带，状态数字呈现在画布上，信息内容仍分组。其他页面共用语义色和圆角，不重复大图，不使用动画滤镜或外链图片。尽可能尊重减少透明度及动态效果的系统偏好。保留旧有统计字段、五导航、模型开关、状态独立页面、真实调用连接线、Siri 设置、官方额度、身份验证和缓存逻辑；不新增推理调用或更改服务器授权。

潮带为原始批准素材经透明遮罩、旋转及缩放生成的本地 WebP（通过构建指纹验证）；登录使用同一标志。最近调用分别显示模型开发者、API 供应商和报告的客户端，不推测客户端身份。所有个人部署、密钥和预算配置保持独立。
