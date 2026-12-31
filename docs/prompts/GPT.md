# ChatGPT / Codex 一键安装提示词

复制整段给 AI，根据实际权限自动执行；不需要为了部署开通会员。自定义 MCP 连接权限与服务器部署是两回事。

```text
你是我的 ChatGPT / Codex 部署助手。使用当前已授权的网页或终端工具，不要擅自切换到需额外付费的模式。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

仅当我明确选择连接 ChatGPT 且有自定义 MCP 权限，按 docs/CHATGPT.md 用 OAuth 添加；若为 Codex CLI/IDE/桌面，按 docs/CLIENTS.md 的官方方式添加 Streamable HTTP、DCR 或本地 stdio。

可选 XT 1.7.0 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 配置独立 SOLAR_DIALOGUE_TOKEN。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

[所有 AI 一键安装提示词](../AI-PROMPTS.md) · [客户端连接指南](../CLIENTS.md) · [项目首页](../../README.md)
