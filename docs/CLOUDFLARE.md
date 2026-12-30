# Cloudflare Workers 独立免费部署

推荐方案：自己的 GitHub + Cloudflare Workers Free，独立 HTTPS、OAuth MCP、太阳系监控与加密 API 管理。本项目不使用作者的私人 Sites、账号、密钥、数据库。可以只启用需要的模型；不能保证第三方永久免费或始终在线。

## 1. 新手：官方按钮部署

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP)

1. 登录自己的 Cloudflare（Workers Free）与 GitHub，只授权新建的部署仓库。保留 Free，不绑定银行卡、不升级。
2. 在向导填写自己喜欢的 Worker 名称（默认 solar-multi-model-mcp），新建自己的 D1 与 KV；保持 Build command 为 `npm run build`、Deploy command 为 `npm run deploy`。两个必需 Secret 按下一节填写；其余供应商相关选项留空或保持关闭。公开部署命令会生成独立的安全配置，不沿用维护者的付费优先配置。
3. 点击 Deploy，等待成功。打开页面显示的自己的 workers.dev 地址，按第三节登录并添加自有 API Key。

如果没有提示填写密钥，可在 Worker 的 Settings → Variables and Secrets 补充；不需要先接入任何收费模型。没有本机电脑与 ChatGPT Plus 也可完成 Cloudflare 部署。账号登录和授权仍由本人完成。

### 备用：手动部署（高级）

先把源码复制到自己的仓库，使用已登录的 Cloudflare CLI 或 Git 集成；在 Cloudflare 创建新的 D1 和 KV，并将各自 ID 填入你自己仓库 `wrangler.jsonc` 对应的 DB 和 OAUTH_KV 绑定。不能使用别人的资源 ID。

```bash
npm ci
npm test
npm run test:worker
npm run deploy
```

公开脚本读取用户仓库的资源 ID，以 DB 绑定名先执行迁移，再发布 Worker；缺失 ID 时停止并提示，不会尝试发布。如果是现有自定义实例，保留原有部署命令和配置，不切换公开部署脚本。维护者原有 `npm run deploy:worker` 不是新用户默认命令。

参考 [Cloudflare 官方部署按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/) 与 [Workers Git 集成](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)。

## 2. 数据库和两个独立密钥

必须核实 D1 迁移均已应用：
- `drizzle/0000_mcp_invocation_monitor.sql`：调用监控数据。
- `drizzle/0001_solar_provider_settings.sql`：加密提供商配置。
- `drizzle/0002_route_health.sql`：持久化路由冷却（升级现有实例先执行迁移）。
- `drizzle/0003_route_preferences.sql`：逐模型启停与客户端兼容设置。
- `drizzle/0004_daily_route_budgets.sql`：本地每日模型预算与计数，迁移会回填当天已派发历史。
- `drizzle/0005_client_display.sql`：客户端名称显示元数据。
- `drizzle/0006_monitor_indexes.sql`：活跃/最近调用及保留期限索引，不删除历史数据。
- 其余版本中新增的索引或迁移由部署脚本按顺序应用。

若自动迁移未执行，用自己的授权终端运行 `npm run deploy`（迁移先于发布；已执行迁移不会重复应用），或在自己的 D1 控制台执行尚未应用的 SQL。迁移不可指向另一实例；不要重建现有数据库。

在 Worker Settings → Variables and Secrets 设置下列值（类型为 Secret 的值只在 Worker 端使用，不放 GitHub 或聊天）。

| 名称 | 类型 | 内容 |
|---|---|---|
| `MCP_ACCESS_TOKEN` | Secret | 自己生成随机 64 位十六进制访问口令（至少 32 字符） |
| `MCP_SETTINGS_ENCRYPTION_KEY` | Secret | 独立生成的随机 64 位十六进制字符串，用于加密 API 管理 |
| `PUBLIC_ORIGIN` | Text | 推荐：自己的 Worker 实际 HTTPS origin，不含路径和尾部斜杠，部署成功后设置 |

两组随机值必须不同；可分别执行两次 `openssl rand -hex 32`，直接安全保存到对应 Secret 与自己的密码保险库，不要打印给 AI。
**不要删除或随意更换加密主密钥。** 遗失无法解密已经保存的提供商密钥。访问口令更改将使旧会话和 OAuth 授权失效。

## 3. 网页内管理十家提供商

新部署建议另设独立 `SOLAR_WEB_ADMIN_PASSWORD`（至少 32 字符，不能复用 MCP/Siri/App 口令），或配置自己的可选 Hub。参见 [统一登录与应急口令](HUB_LOGIN.md)。

打开自己的 Worker 网站：
- `/monitor`：使用已配置的网页管理口令或 Hub 登录；未迁移旧实例才暂时使用 MCP 口令。自己的设备可保持登录 30 天。
- `/setup`：展开提供商 → 从相应官方管理页面复制自己的 API Key → 粘贴 → 核实免费条件 → 重新输入访问口令 → 保存并启用。
- `/mcp`：供客户端使用，OAuth 认证；网页登录 Cookie 不能调用 MCP。
- `/health`：仅进程存活检查；`/ready`：仅所有者登录后可用的只读部署准备检查（配置及必要存储），不调用推理；匿名访问只检查 `/health`。

默认免费，不在部署过程中启用付费备用。可选提供商、API Key 官方入口、具体费用条件及 57 条路线见 [模型目录](MODELS.md)。新用户无需先在 Worker Secrets 中设置全部 API；通过自己的网页安全录入即可。Cloudflare AI 需要自己账户 ID 及受限令牌。选择合规免费模型后，在「模型」页逐个启停；确认免费不等于可用或已启用。

网页不会回显密码或密钥。新密钥使用 AES-256-GCM，加独立随机 IV 与 provider ID AAD 存 D1。修改同时校验 owner session、同源 POST 和重新输入访问口令。空白保留现有密钥，停用不删除，恢复原配置需确认；原 Worker Secrets 本身不被修改。单个供应商配置损坏且其他受管密文可验证时隔离该组；主密钥、数据库不可用或无法验证全部受管密文时全局拒绝推理。不要用 OAuth token 管理密钥。Node/Docker 版通过本地 .env 管理，不提供上述云端网页密钥存储。

## 4. 接入与测试

按 [添加到 ChatGPT](CHATGPT.md) 配置自己的 HTTPS /mcp 地址及 OAuth。服务端支持 OAuth 2.1、PKCE、动态客户端注册和刷新令牌，绑定单一所有者；不信任客户端自称的身份头。

先运行 `models_status({include_disabled:true})`（仅配置、无模型推理）、`tools/list`（4 个核心工具：`models_status`、`ask_model`、`cross_check`、`model_workflow`；后台作业可选）。仅在明确授权后发起非敏感短测试，并在 /monitor 核对模型、耗时、Token、费用和实际成功/失败。测试失败不要换付费 API 或自动重试。网络、免费额度和上游可用性均可能改变。

## 5. 版本更新，而不是重新部署

自己的 fork 同步当前已验证主分支代码至生产分支，由 Workers Builds 发布。保留 Worker 名称/URL、D1、KV、访问口令、加密主密钥、已有 API Keys；应用缺失迁移即可。检查 GitHub CI、Cloudflare 部署记录、/setup 和 /monitor 后再刷新 MCP 工具。不需要删除数据库或重新申请全部密钥；不要覆盖原来正常的设置。

## 6. 免费范围与安全限制

Workers Free 请求与 D1 存储有平台限额；参见 [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) 和 [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)。只用现有免费账户保护，不绑定卡、不升级、不充值，不开启 AI Gateway 付费功能。单用户私有部署；不要共享口令、OAuth token 或模型 API Key。真实生成时第三方供应商可能保留数据；本 MCP 的监控仅记录元数据。

English: Fork the project, deploy your own Workers Free instance with the Git integration, verify DB/OAUTH_KV/ASSETS and all required migrations, configure separate owner token, encryption key and PUBLIC_ORIGIN. Save your own authorized free-tier provider keys using /setup. Use /monitor for metadata and /mcp with OAuth. Update in place while preserving keys and data. Actual upstream availability is not guaranteed.

[AI 一键部署](AI-DEPLOY.md) · [添加 ChatGPT](CHATGPT.md) · [仓库首页](../README.md)

### 免费额度面板

登录 /monitor 后进入「余额」查看付费余额及独立的免费用量。可选 AIHubMix 与 TackleKey 实时账户余额适配器默认关闭，须由所有者按照 [官方额度说明](OFFICIAL-QUOTAS.md#optional-account-balance-synchronization) 授权、配置和核验，硅基流动仍保留每日快照。AMD 与 OpenRouter 通过只读官方额度接口定时更新；OrcaRouter 只读取公开零充值日上限，不声称知道账号剩余；点击刷新不产生模型调用。豆包展示已确认累计硬上限（真实余量需打开官方控制台），Cloudflare 是共享每日 Neurons 上限而非剩余 Token，Google、Groq 等用官方额度入口核对。硅基流动的共享人民币仅显示本地保护预算（非官网余额）；付费备用由用户另行授权，默认关闭。/api/quotas 必须具备网站所有者登录会话，OAuth MCP 令牌不授权浏览额度面板；不返回 API 密钥或供应商原始响应。

默认仅启用 `MCP_ENABLED_TIERS=stable`、`MCP_LEGACY_PER_MODEL_TOOLS=false`；`models_status({include_disabled:true})` 查看完整 57 条基础路由。选择 `ask_model` 的 route_id 或使用 `cross_check`（默认两个不同供应商，可明确指定多个不同已启用模型）。兼容旧客户端才开启旧工具；不得将分级启用误认为已确认免费。升级 Worker 前应用所有缺失 D1 迁移；不运行真实冒烟，除非用户明确授权。

### 可选：XT 独立 iOS App

使用 [XT 独立连接](DIALOGUE.md) 中的专用 `SOLAR_DIALOGUE_TOKEN`，在自己的 Worker Secrets 设置，不能复用现有 Siri 或管理员口令。独立接口 `POST /api/dialogue`。升级前应用 `drizzle/0013_dialogue_client_display.sql`（迁移保留原客户端历史）；该功能不需要新数据库、域名或模型 API Key；已有 Siri 配置不变。
