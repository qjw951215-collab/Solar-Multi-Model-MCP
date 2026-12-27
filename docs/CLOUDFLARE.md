# 自有 Cloudflare Workers 独立部署 / Independent Cloudflare hosting

本方案独立部署 MCP 服务和太阳系监控，不访问或代理其他私人 Sites。使用自己的 Workers Free 账户、自己的密钥、独立 D1 数据库和 KV OAuth 状态。不要启用付费套餐。

## GitHub 持续部署

1. Fork 或克隆本仓库。在 Cloudflare 控制台选择 Workers & Pages → Create application → Git repository，连接自己的仓库；授权仅所选仓库。Worker 名称须与 wrangler.jsonc 中的 name 一致。
2. 构建命令可留空；部署命令为 npm run deploy:worker（会构建前端、发布 Worker、应用 D1 schema）。Wrangler 自动创建 D1 与 OAuth KV；部署成功后核对 DB/OAUTH_KV/ASSETS 绑定。若平台未应用迁移，在 D1 控制台执行仓库 drizzle/0000_mcp_invocation_monitor.sql，或从经过授权的终端运行 wrangler d1 migrations apply solar-mcp-monitor --remote。现有迁移无需重复执行。
3. 在 Worker Settings → Variables and Secrets 添加随机至少 32 字符的 MCP_ACCESS_TOKEN（Secret），例如用本机 openssl rand -hex 32 生成；不要发布口令。设置 PUBLIC_ORIGIN 为自己的 HTTPS Worker origin（不含路径），用于拒绝其他主机名。选择自己的免费服务商配置，见 README 和 .env.example；API 密钥和账户 ID 都存为 Secret，确认变量只在核实免费计划后设 true。
4. 打开自己的 /monitor，使用访问口令登录，可勾选保持登录 30 天。没有口令时服务拒绝推理和监控；即使配置了口令，也必须配置并确认模型的免费计划后才能调用。
5. MCP 地址为自己的 /mcp，使用 OAuth 2.1 + PKCE 和动态客户端注册。支持该认证方法的 ChatGPT 客户端可按照 [官方连接指引](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) 添加远程 MCP；授权页必须显示客户端和回调域，确认是你主动开始的连接，再输入独立版访问口令批准，再点击「返回客户端」。客户端和账户支持情况以官方界面为准。无匿名推理，不能通过网页 cookie 调用 MCP。
6. 测试 models_status（不访问外部 API）、tools/list，确认模型目录与权限。使用非敏感测试词，只有用户授权才发起真实推理。不同部署日志和历史独立。

## 网页内 API 密钥管理
- 单所有者登录后直接管理六家提供商，每家列出对应的模型。密钥是只写字段：空白保留现有值，新密钥由 Worker 使用独立 AES-256-GCM 随机 IV 与提供商绑定 AAD 加密，写入 D1 的独立设置表。不会在页面、监控、MCP 或前端脚本回显密钥。
- 修改需要同源 POST、有效登录 cookie 和重新输入所有者口令；每次启用/替换须主动确认免费条件。原 Worker Secrets 不修改。恢复按钮需再次确认，并恢复部署时的密钥及启用标志；停用不会删除密钥。OAuth 客户端不能直接写设置。
- 不要删除或随意轮换加密主密钥；遗失后无法解密网页内保存的密钥。改变访问口令不影响独立加密密钥。存储密钥/密文损坏时自动停用模型，无法静默使用旧密钥。
- 直接提供商的免费条件仍需用户在官方后台核实；OpenRouter 调用继续执行零美元/零价格端点硬检查，豆包仅允许已核实 400,000 Token 累计硬上限，不增加付费功能。网站管理不主动发起模型调用。
- 测试覆盖拒绝未认证、CSRF、OAuth 令牌越权、错误口令、免费确认、加密写入、停用和恢复、密文损坏 fail-closed；使用合成测试密钥，无外部推理。
 
## 安全与免费限制

OAuth 使用 Cloudflare 官方 workers-oauth-provider 负责 PKCE、动态注册及令牌验证；KV 存授权状态，D1 存调用元数据。访问口令更换后原网页会话和 OAuth 授权失效。服务端不信任客户端身份头。不要公开共享口令，应用为单用户设计。保持 Workers Free；免费额度限制和平台政策可能变化，不能承诺永久可用。Cloudflare 免费套餐通常有每日请求限制，详见 [Workers 免费限制](https://developers.cloudflare.com/workers/platform/limits/) 和 [D1 定价](https://developers.cloudflare.com/d1/platform/pricing/)。

本地验证：npm ci、npm test、npm run test:worker。后者构建 Worker，并在隔离的模拟运行时中验证 D1、网页登录、OAuth PKCE、未授权拒绝、身份头伪造拒绝和 MCP 查询；不消耗真实 API 额度。真实上游仍需使用自己的账号按需测试。

English: Deploy this repository as a Cloudflare Worker via Git integration, run npm run deploy:worker, verify D1/OAUTH_KV/ASSETS bindings, configure a private strong MCP_ACCESS_TOKEN and your own verified free-tier provider secrets. The Worker serves a cookie-protected dashboard and an OAuth-protected /mcp endpoint. Use your own HTTPS URL, and do not expose API secrets or anonymous inference. Changing the owner access token invalidates prior grants. Free quotas and client eligibility may change.
