# Security / 安全
- 每位使用者单独部署自己的实例、访问密钥、服务商密钥和数据库。访问 token 授予该实例调用模型的权限，不要分享。
- 默认仅监听本机，Docker 也只映射本机。远程访问必须有 TLS、私有网络或受控反向代理，COOKIE_SECURE=true。
- 生成随机至少 32 字符 MCP_ACCESS_TOKEN，泄漏即更换并重启。私密 .env、data/ 不能提交；密钥仅在服务端读取（Worker 可由独立加密设置存储）。
- 不信任客户端身份头；本地 HTTP MCP 只接受 Bearer，Worker MCP 使用 OAuth；网页登录 Cookie 仅用于网页所有者管理与明确授权测试，不能作为外部 MCP 凭据。
- 只存模型、状态、时间、耗时、Token、服务商报告费用。无问题、回答、密钥；启动和调用时清理超过七天的记录。备份自行管理。
- 不向第三方发送密码、API 密钥、隐私和机密。免费供应商可能保留请求内容；自行阅读条款。
- OpenRouter 每次核验零美元限额和免费目录/端点；直连依赖部署者确认账户免费计划和上限。价格与政策可能变，无法承诺永久免费；不能核实即关闭对应确认变量。无自动重试或未经授权的付费回退。
- 提交漏洞反馈不得包含真实密钥、日志或隐私；密钥泄漏时先撤销并轮换。

- Cloudflare 仅限经核实的 Workers Free 账户，固定公开模型与每日共享额度；令牌限当前账户 Workers AI 权限，禁止付费网关、升级或过量重试。若之后升级套餐应先停用此确认变量。

- Cloudflare Worker 适配器使用秘密访问口令、带服务端过期校验的签名浏览器会话和官方 OAuth Provider（PKCE、客户端注册及单次 consent）。更换访问口令撤销旧会话和 OAuth 访问。仅 owner 能授权，监控需 cookie；不要在 URL 或公开仓库中存放口令。仅保留元数据。Node 浏览器会话同样校验签名和服务端有效期。

- 网页 API 管理使用独立 MCP_SETTINGS_ENCRYPTION_KEY（32 字节随机密钥）、AES-256-GCM、12 字节随机 IV、provider ID AAD；D1 单独设置表仅保存密文。密钥不回显，不存于日志或监控；同时校验 owner session、同源 Origin、重新输入口令；OAuth token 不能修改。单个供应商密文损坏且其他受管密文可验证时隔离该组；整个设置数据库、主密钥不可用或无法验证全部受管密文时全局停止。原始 Worker Secrets 不修改；恢复必须主动确认。直接提供商免费条件由所有者核实，OpenRouter 每次调用保留零价校验。

- AMD Token Factory：一人一密钥，仅本人个人评估、开发测试及学习使用；禁止公开网关、第三方或生产使用、个人或机密数据。服务端可短期记录提示及回答。固定官方接口及模型，无付费回退。详见 [API 使用条款](https://amd-aim.github.io/radeon-cloud-docs/api/terms/)。

- NVIDIA NIM 官方直连仅使用独立的 NVIDIA_API_KEY 和 NVIDIA_DIRECT_FREE_CONFIRMED；选择固定官方免费原型端点，禁止生产/转售、敏感数据和自动付费回退。四个同名模型通过独立工具保留 OpenRouter 路线，NIM 失败不会触发 OpenRouter 请求。豆包额度为一次性试用，不自动重置。

- /api/quotas is owner-only, private/no-store, and reads only fixed AMD and OpenRouter GET allowance endpoints. The response contains whitelisted numeric quota fields, configuration state and local 24h usage metadata, not provider response bodies, credentials, prompts or answers. Unknown remaining allowance is never estimated from local usage.

- 公共默认部署只启用由部署者核实的免费路线。按量付费须由所有者明确授权并配置本人独立服务商账户与 API Key，禁止自动充值、未经授权的付费回退或对可能扣费的异常自动重试。部署者可以启用已授权的付费点名、任务路由、Siri 及交叉验证；默认本地保护按配置执行，部分付费备用可共享每日 ¥0.65 与每月 ¥20 的本地估算上限。设置 `SOLAR_LOCAL_QUOTAS=off` 后本地只统计用量，不限制金额、调用次数或 Token；这不绕过服务商官方限额、价格与余额，也不等于永久免费。日志仅记录固定错误类别与必要计量元数据，官方余额未知时不推断，明确拒绝及不确定扣费的请求保持既有保护。

- Private native model detail RPC: disabled by default; separate enable switch and the existing exact audience, owner, configured destination, pinned ES256 key and 30-second `models:read` proof are mandatory. The proof is checked again before returning. It cannot authorize a provider call or configuration mutation. Fixed projections expose only bounded local settings, optional recognized numeric official snapshots, and owner-scoped invocation/job metadata; no job IDs, encrypted content, provider credentials, raw error strings or private prompt/output data. The service's independent owner authentication and sensitive-setting reauthentication remain on the original management pages.
