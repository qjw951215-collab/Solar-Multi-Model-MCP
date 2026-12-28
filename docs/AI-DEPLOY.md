# 🪐 Solar MCP 当前版 · AI 一键部署提示词

> 推荐 Cloudflare Workers 独立免费版（不依赖作者的私人站点或设备）。使用自己的账号、API Key 和数据库。若 AI 无法操作相应平台，就让它提供准确的下一步，不要把密码或密钥交给聊天机器人。

## 先选择你的 AI

[GPT 专用](prompts/GPT.md) · [豆包工作专用](prompts/DOUBAO.md) · [DeepSeek 专用](prompts/DEEPSEEK.md) · [三平台总入口](AI-PROMPTS.md)。以下为通用部署规范，保留原有链接与中英文提示词。

## 中文：整段复制给 AI

```text
请帮我从 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/tree/main 部署 Solar Multi-Model MCP 当前已验证主分支源码（自带 API Key，BYOK），包括私有 MCP、太阳系实时监控及加密 API 密钥管理页面。请实际执行并验证，不要只给我计划。

部署要求：
1. 读取 README.md、docs/CLOUDFLARE.md、docs/CHATGPT.md、SECURITY.md 和 .env.example，核对当前版本及官方文档。优先用我自己的 Cloudflare Workers Free + GitHub 仓库，禁止依赖作者的账号、站点、数据库或密钥；不绑卡、不充值、不购买、不升级套餐、不额外启用付费服务。若无需远程接入且我明确选择本机，则使用 Node.js 24 / Docker 和本地持久化 SQLite。
2. 用我授权的 GitHub 账户 fork/克隆仓库，Cloudflare 仅授权自己的部署仓库。项目名称与 wrangler.jsonc 的 name 一致；生产分支 main，根目录为仓库根，部署命令 npm run deploy:worker。先确认 npm ci、npm run build、npm test、npm run test:worker 通过。创建并绑定我的 D1 数据库 DB、OAuth KV 命名空间 OAUTH_KV、静态资源 ASSETS；执行drizzle/ 下所有缺失 D1 迁移，保留原有数据库及历史，确认 Worker 当前使用 Free 计划。若自动建库失败，按官方指南创建并填写自己的资源 ID，不使用作者资源。
3. 为我生成互相独立的随机访问口令 MCP_ACCESS_TOKEN（至少 32 字符）和 MCP_SETTINGS_ENCRYPTION_KEY（32 随机字节，64 位十六进制）。仅通过 Worker Secret 安全设置，绝不放入公开代码、环境变量示例、日志、URL、截图或对话；加密主密钥不要随意轮换。设置 PUBLIC_ORIGIN 为我部署的实际 HTTPS origin（不含路径）。登录和必要授权请让我在官方界面完成，不要私自注册重复账号或绕过安全验证。
4. 搭建后先打开自己的 /setup。我会在各家官网申请自己的密钥，并直接粘贴到管理页。每项免费确认默认关闭；只有核实当前账户免费条件与条款后才启用。配置范围：Google AI Studio、火山方舟、AMD Radeon Cloud Token Factory、OpenRouter、NVIDIA NIM、Z.ai、Groq、Cloudflare Workers AI、OrcaRouter 和硅基流动共 10 家密钥管理（Z.ai 直连备用）、53 个固定模型/提供商入口（开启硅基流动优先后合并 5 组同款，共 48 个入口）、3 个核心 MCP 工具。默认仅主力 5 条候选路线，按需在「模型」页逐个启停；未配置的不得假装可用。
5. 特别保护：AMD DeepSeek 固定官方 DeepSeek-V4.1-Flash、Gemma-4-31B-IT 和 GLM-5.3-Flash 模型（Flash 不等于完整版），rc- 密钥限本人非生产开发评估，日免费点数耗尽停止，禁止个人/机密数据及共享网关。OrcaRouter 必须是仅允许固定 -free ID 的自有密钥、账户零美元余额并不绑卡，逐次核验零价目录，免费共享容量可能限流。OpenRouter 必须是零美元硬限额，免费目录及端点逐次核验；NVIDIA 另须确认试用条款。NVIDIA NIM 直连需使用独立 nvapi- 自有密钥，确认官方开发者免费计划，仅本人非生产开发评估，禁止共享和敏感数据；官方直连与 OpenRouter 路线独立，不自动切换。豆包一次性免费额度并非每日重置，须确认安心体验模式，或真实累计 40 万 Token 硬上限且足够免费额度；网页保存采用 40 万硬限额。Google、Groq、Z.ai、Cloudflare 需核实相应免费账户保护。Gemini Helium/Hydrogen、AMD Qwen4/Qwen Flash/MiMo/混元/Muse 和 Cloudflare Llama4/Granite 与同提供商共享现有免费额度；AMD 新入口须先核对官方目录及免费日点数硬限额。硅基流动只确认 Qwen/Qwen3-8B 零价，默认不选付费备用。禁止自动切换付费、充值、重试或启动联网收费插件。无法核实即停用。
6. 验证 /health、/monitor、/api/quotas、/setup 和 /mcp：匿名/伪造身份访问拒绝，网页登录及加密写入正常；OAuth 2.1 + PKCE 动态注册/授权/刷新正常；tools/list 应列出 3 个核心工具，models_status(include_disabled:true) 返回 37 个模型/提供商入口；监控会显示实际调用元数据，不应记录提示词、答案、密钥。额度面板只读查询 AMD 点数、OpenRouter 次数及 OrcaRouter 的公开零充值日上限；其他上限与真实剩余明确区分，不估算未开放的账户余额，不调用模型来刷新额度。测试与真实推理分别报告，只有我明确授权后才对选定模型发出合成、不含敏感资料的短测试并核对结果、费用和监控，禁止声称配置即可调用。
7. 如果我的 ChatGPT 网页端支持创建自定义 MCP，从「插件」＋添加自定义 MCP，输入我自己的 HTTPS /mcp URL，选择 OAuth，完成我的访问口令授权，检查工具，再私下安装和测试。禁止使用无认证接口、公开我的插件/服务或共享密钥。如果当前账户没有入口，说明限制并提供兼容的 MCP 客户端方式。ChatGPT 本身的使用额度和模型外部 API 免费额度独立，不保证零 GPT 用量。
8. 交付我自己的 /monitor、/setup 和 /mcp 网址、账号申请链接、如何保存/更换 API Key、实际测试结果及已知限额。不要公开访问口令或模型密钥。已有部署升级时，在保留原 Worker、D1、KV、Secrets 的前提下更新代码、应用缺失迁移并核对状态，不另建重复服务。任何需要付款或用户填写信息、确认条款的环节，暂停并说明。
```

## English: copy the entire prompt

```text
Deploy the tested main-branch source of Solar Multi-Model MCP from https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/tree/main as my own private, bring-your-own-key instance. Include the MCP server, live solar dashboard and encrypted API settings page. Execute and verify the deployment, not just describe it.

Use my own authorized GitHub repository and Cloudflare Workers Free account. Do not buy hosting, add cards, top up, upgrade plans, use the author's private infrastructure, create duplicate accounts or bypass authentication. Follow README.md, docs/CLOUDFLARE.md, docs/CHATGPT.md, SECURITY.md and .env.example. Run npm ci, npm run build, npm test and npm run test:worker, then deploy with npm run deploy:worker. Verify my own DB (D1), OAUTH_KV and ASSETS bindings and all required SQL migrations. Store independent strong MCP_ACCESS_TOKEN and 64-hex MCP_SETTINGS_ENCRYPTION_KEY in server-side Secrets; set PUBLIC_ORIGIN to my HTTPS origin. Never reveal or commit secrets. Keep my existing encryption key, data and connections during upgrades.

Configure only providers I authorize, via my private /setup page and official API keys. Keep each free-tier flag off until verified. AMD Token Factory uses my own rc- key for private nonproduction evaluation, never shared or used for personal/confidential data. Pin DeepSeek-V4.1-Flash and prohibit paid fallback or auto-retry. OrcaRouter needs its own key in a $0 unfunded workspace, allowlisted to the pinned -free model and a zero-price catalog check. OpenRouter needs a verified $0 key, zero-price catalog/endpoint checks and separate NVIDIA terms. NVIDIA NIM direct requires a separate own nvapi- key and confirmation of the free Developer Program for private nonproduction evaluation; no sensitive data or sharing. Its five entry points include four separate alternatives to OpenRouter and one new Bolt model. Verify Ark's remaining one-time free allowance and 400k hard cap for web setup, and all other provider free tiers. No paid fallback, retries, web-search tools or billing enablement.

Verify authenticated /monitor, /api/quotas, /setup and /mcp, OAuth/PKCE, anonymous and forged-header rejection, 3 default tools, 37 model/provider entry points and 9 providers, without making live model calls unless I authorize a synthetic non-sensitive test. Report actual inference separately from configuration and mock tests. If my supported ChatGPT web account permits custom MCP connections, add my own HTTPS /mcp using OAuth; otherwise explain the restriction and use a compatible client. Never publish my private connection or share keys. Deliver my private endpoint URLs, safe setup steps, and real verification results. Stop for any required user authorization or payment.
```

## 常用操作提示词

```text
调用 Solar MCP 的 models_status，仅检查配置，不调用任何生成模型。区分已配置和实际推理成功。
```

```text
经我授权，在「模型」页明确启用 DeepSeek 后调用 ask_model（model: deepseek），以一条不含个人或机密信息的个人开发测试提示，仅回复 MCP_OK。报告提供商、模型、耗时、Token 和费用；不得自动换模型或付费。
```

```text
更新我的 Solar MCP 到当前已验证主分支源码，保留现有 Worker 地址、D1、KV、加密主密钥及所有已配置 API；先运行测试，再部署并核实 /monitor、/setup、/mcp。不要删除旧数据库或重新申请密钥；若需要刷新 ChatGPT 工具列表，请先确认支持的操作。
```

返回：[仓库首页](../README.md) · [Cloudflare 独立部署](CLOUDFLARE.md) · [连接 ChatGPT](CHATGPT.md)

## 豆包工作电脑版一键安装

完整私人连接器教程、官方个人插件备选以及可复制的一键安装提示词见 [DOUBAO-DESKTOP.md](DOUBAO-DESKTOP.md)。复用自己的 HTTPS /mcp 和 OAuth，不公开服务或密钥，不承诺手机端。
