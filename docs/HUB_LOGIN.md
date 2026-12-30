# JT 多模型管理后台 · MCP Hub 统一登录（可选）
统一登录仅用于人类管理网页；MCP Bearer/OAuth、Siri、独立 App 密钥以及模型供应商授权不改变、不共享跨域 Cookie。正常访问优先显示 Hub 登录按钮，已有 Hub 会话时无需再次填写 JT 多模型后台口令。可选本地应急登录使用独立的后台口令。密钥管理等已有额外确认操作仍需按原规则授权。退出 JT 多模型 退出本地会话，不自动退出其他后台；Hub 会话撤销也不保证立即终止此前已发出的本地会话（SSO 新会话有效 24 小时）。

部署者自行设置以下独立变量：
- MCP_HUB_ISSUER：Hub 的精确 HTTPS origin，不含路径、参数及凭据。
- MCP_HUB_PUBLIC_URL：JT 多模型的精确 HTTPS origin。Node 反代须保留公开 Host；Worker 现有 PUBLIC_ORIGIN 如设置必须一致。
- MCP_HUB_CLIENT_ID：固定 `solar`；Hub 注册此 client，redirect URI 固定为 JT 多模型 origin + `/sso/callback`。
- MCP_HUB_CLIENT_SECRET：独立随机 64 位十六进制 Secret，与任何现有 API/MCP 密钥不同。
- MCP_HUB_SESSION_KEY：另外独立随机 64 位十六进制 Secret，不与上面或现有密钥重复。
- MCP_HUB_OWNER_SUB：Hub 所有者的精确匿名 subject，不使用邮件、手机号作身份判断。
- SOLAR_WEB_ADMIN_PASSWORD：至少32字符的独立随机应急口令（不得与 MCP、Siri、Hub 或供应商密钥重复）。配置后旧 MCP 口令不再用于网页登录，旧本地会话失效。Hub 已配置而无独立口令时，仅显示 Hub 登录且拒绝旧 MCP 口令；在部署端配置独立口令即可恢复应急。既有尚未启用 Hub、未设置独立口令的站点仅暂时保留旧登录，迁移建议先配独立口令并验证，再启用 Hub。新部署应配置独立口令或 Hub。
上述 Secrets 不得写到公开仓库、URL 或客户端。不要在正式部署开启 loopback 测试设置。

只有配置完整且有效才显示统一登录主按钮；无有效 Hub 地址则不显示切换入口。
固定授权码+PKCE S256、state/nonce 与配置绑定、ES256 签名和精确 issuer/aud/sub 校验后，
仅签发 JT 多模型自有独立 __Host- Secure HttpOnly Lax 本地 session（随机 nonce，独立HKDF签名）。正常浏览器会话不等于 MCP 调用许可。
SSO失败时可返回本地应急登录；不自动重试、不把 access token 转发其他服务。

本地验证（全部使用合成数据）：`node --test test/solar-hub.test.mjs`；Worker 构建后运行 `node test/worker-hub.integration.mjs`。可选真实浏览器响应式检查 `scripts/test-hub-header-browser.mjs`（仅本机合成站点）。
