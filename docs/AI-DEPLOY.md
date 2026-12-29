# SolarOS · AI 自助安装通用规范

优先 [选择你常用的 AI，复制专用提示词](AI-PROMPTS.md)（支持 ChatGPT/Codex、Claude、Gemini、豆包普通免费版、DeepSeek 等）。下方通用版可给任意具有实际执行能力的 AI，不依赖付费 AI 会员。

## 中文：整段复制给 AI

```text
你是我的 SolarOS 部署助手，优先自动执行安全授权的任务。
请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。
按 docs/CLIENTS.md 选择实际可使用的客户端连接方式。基础模型目录包含 57 个固定路线，不能把配置状态当作模型可用性。
如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

## English: copy the entire prompt

```text
Set up my own private SolarOS MCP directly from the verified main branch of https://github.com/qjw951215-collab/Solar-Multi-Model-MCP. Execute authorized steps instead of only giving me a plan. First read README.md, docs/CLOUDFLARE.md, docs/CLIENTS.md and SECURITY.md; check for my existing deployment and reuse its Worker, D1, KV, Secrets and settings.
For a new deployment, prefer the official Cloudflare Deploy button: https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP. Use only my own GitHub and Cloudflare Workers Free accounts. Keep npm run build and npm run deploy, and use my own resource bindings to apply database migrations before deployment. Never use the maintainer's infrastructure, endpoint, IDs, credentials or billing. If tools are unavailable, guide me through only the minimum required steps and continue other authorized work.
Let me complete authentication, verification, terms and account grants myself on official pages. My independent access token and 64-hex encryption key must be entered and stored securely, never requested or revealed in chat, logs, screenshots, URLs or public source code. No paid services, cards, upgrades, top-ups or inference calls.
Use my credentials only via my private /setup; leave unconfigured or unverified free tiers disabled. Check /health, owner-authorized /ready, tools/list and models_status(include_disabled:true) without calling any inference tools. If my current AI client supports the connector, follow its official instructions in docs/CLIENTS.md; otherwise explain the specific limitation. Report my own /monitor, /setup and /mcp URLs, verified state and what remains, without secret values.
```

## 常用只读操作

```text
调用 SolarOS 的 models_status，只检查配置，不调用任何生成模型。区分已配置和实际推理成功。
```

```text
更新我自己的 SolarOS，保留原 Worker 地址、数据库、加密主密钥及 API 设置，只应用缺失迁移并验证 /health、/ready 和工具列表。不要删除旧数据库、重新申请密钥或调用付费模型。
```

[项目首页](../README.md) · [Cloudflare部署](CLOUDFLARE.md) · [连接 ChatGPT](CHATGPT.md) · [豆包工作](DOUBAO-DESKTOP.md) · [Siri](SIRI.md)
