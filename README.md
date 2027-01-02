<div align="center">

# JT 多模型 2.3

原显示名称为 SolarOS 2.3；仅更新展示名称，原仓库、访问地址、登录账户、模型路由和 MCP 服务标识均保持不变。

**一个属于你的 AI 多模型调度中心**

让支持 MCP 的 AI 应用调用你自己配置的模型 API；通过统一控制台管理模型、额度、任务和真实调用记录。

Self-hosted Model Context Protocol gateway · 57 model routes in the base registry · 43 paid routes

[![CI](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/qjw951215-collab/solar-multi-model-mcp)
[![M8ven Score](https://m8ven.ai/badge/mcp/qjw951215-collab-solar-multi-model-mcp-aqq9qd?v=3c8a673ede105fb8a57bc47a9059dd37)](https://m8ven.ai/mcp/qjw951215-collab-solar-multi-model-mcp-aqq9qd?s=readme)

[三步自助部署](#三步自助部署) · [AI 一键安装](#ai-一键安装) · [XT 原生 iOS](#xt-原生-ios-客户端) · [支持的 AI 客户端](#支持的-ai-客户端) · [模型目录](docs/MODELS.md) · [使用指南](#使用指南) · [自愿赞赏](#支持项目) · [English](#english)

如果这个 MIT 开源项目帮你节省了时间，欢迎点亮 Star，或通过[支付宝与微信自愿赞赏](#支持项目)支持持续维护。下载、部署及核心功能不以赞赏为条件。

</div>

---

## AI 一键安装

**单独安装多模型**可直接复制下方提示词，无需总控制面板或其他 MCP。

**[全套一键部署提示词](https://github.com/qjw951215-collab/JT-MCP-Hub/blob/main/DEPLOY.md)** 只需复制一次，即可让 AI 协助部署总控制面板和四个 MCP。已有多模型实例会优先复用。

**优先使用 AI 自动安装，不需要你自己研究代码。** 选择你常用的 AI，展开并复制对应完整提示词，让它在实际权限范围内执行部署、验证，仅当你选定且客户端实际支持 MCP 时再协助连接。

不需要为了部署购买 AI 会员。普通免费聊天没有网页/终端权限时，只需按 AI 提示点击官方按钮及完成本人授权；其他部分由有执行能力的 AI 或 Cloudflare 自动完成。账号、密钥和模型费用均由你自己管理。

<details>
<summary><strong>ChatGPT / Codex · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 ChatGPT / Codex 部署助手。使用当前已授权的网页或终端工具，不要擅自切换到需额外付费的模式。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

仅当我明确选择连接 ChatGPT 且有自定义 MCP 权限，按 docs/CHATGPT.md 用 OAuth 添加；若为 Codex CLI/IDE/桌面，按 docs/CLIENTS.md 的官方方式添加 Streamable HTTP、DCR 或本地 stdio。

可选 XT 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 在控制台生成独立 XT2 连接码。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>Claude / Claude Code · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 Claude / Claude Code 部署助手。仅使用当前已授权的真实网页或终端工具。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

若当前 Claude 有自定义远程连接器，使用 OAuth 自动注册 DCR；Claude Code 参照 docs/CLIENTS.md 的官方 HTTP OAuth 或本地 stdio 方式。

可选 XT 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 在控制台生成独立 XT2 连接码。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>Gemini / Gemini CLI · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 Gemini / Gemini CLI 部署助手。优先用当前已授权的真实执行工具，普通 Gemini 网页聊天不假定具备外部执行能力。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

只有在 Gemini CLI 等实际支持 MCP 的环境，才按 docs/CLIENTS.md 使用 httpUrl 与 OAuth 或本地 stdio；普通 Gemini 网页/App 的自定义 MCP 接入尚未确认。

可选 XT 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 在控制台生成独立 XT2 连接码。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>豆包（普通免费版 / 豆包工作） · 点击展开，复制完整提示词</strong></summary>

```text
你是我的豆包部署助手。我可能使用普通免费豆包；不要要求我开通会员、付费 API 或购买任务额度。若当前有已授权的浏览器/终端工具则实际执行，否则用官方部署按钮给我最少操作指导。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

普通豆包自定义 MCP 接入尚未确认；若是支持该功能的豆包工作电脑版，按 docs/DOUBAO-DESKTOP.md 添加 OAuth/DCR 私人连接器或个人插件，不发布商店。

可选 XT 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 在控制台生成独立 XT2 连接码。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>DeepSeek · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 DeepSeek 部署助手。若是具有真实执行工具的工作环境，请直接完成；普通免费聊天只能在工具不足时提供指导，不要要求我购买 DeepSeek API。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

普通 DeepSeek 网页或 App 的自定义 MCP 接入尚未确认；部署后如有需要，按 docs/CLIENTS.md 选择我已有且支持 MCP 的客户端。

可选 XT 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 在控制台生成独立 XT2 连接码。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>GitHub Copilot / Cursor / Grok Build · 点击展开，复制完整提示词</strong></summary>

```text
你是我的编程助手（Copilot / Cursor / Grok Build）。请使用当前已授权的终端、浏览器或本地编辑工具执行，不改动无关项目。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

按 docs/CLIENTS.md 选择当前客户端支持的 OAuth 或本地 stdio；Cursor/Grok Build 优先 stdio，不绕过不兼容的 OAuth 回调。

可选 XT 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 在控制台生成独立 XT2 连接码。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>Cherry Studio / 其他 MCP 客户端 · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 Cherry Studio 或其他 AI 客户端部署助手。利用现有授权工具自动操作；若仅有聊天能力，只指导我处理最少必要步骤。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

Cherry Studio 推荐本地 stdio 或本地 HTTP Bearer；其他 AI 按 docs/CLIENTS.md 与该客户端官方文档选择支持的协议，不凭空承诺直接接入。

可选 XT 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 在控制台生成独立 XT2 连接码。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

[全部专用提示词与安装说明](docs/AI-PROMPTS.md) · [客户端兼容性](docs/CLIENTS.md)

## 三步自助部署

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP)

**无需编程、无需 AI 会员、无需常开的电脑。** 使用自己的 Cloudflare Workers Free 与 GitHub 账户。

| 步骤 | 操作 |
| :--- | :--- |
| **01 · 创建** | 点击部署按钮，登录 GitHub 与 Cloudflare，授权自己的新仓库，创建自有 Worker、D1 和 KV。 |
| **02 · 部署** | 设置两组独立随机密钥（推荐另设独立网页管理口令），保留默认构建和部署命令，等待 Cloudflare 显示成功。 |
| **03 · 开始使用** | 打开自己的 `/monitor` 登录，在 `/setup` 配置自己的 API Key，按需选择 AI 客户端连接 `/mcp`。 |

[新手完整部署教程](docs/CLOUDFLARE.md) · [本地 Node / Docker 部署](docs/LOCAL.md) · [让 AI 协助部署](docs/AI-PROMPTS.md)

> 部署服务器不需要 ChatGPT 或豆包会员。Cloudflare 免费托管受其套餐限制，API 调用、AI 客户端可能另行收费。部署按钮已通过代码及模拟测试；独立 Free 账户完整线上自助验收尚待完成。账号登录、授权、密钥设置由本人完成。

## 支持的 AI 客户端

JT 多模型 是标准 MCP 服务，不是新的聊天模型。**下面是连接 MCP 的 AI 应用；能被调用的模型另外见 [模型目录](docs/MODELS.md)。**

| AI / 客户端 | 推荐接入方式 | 验证状态 |
| --- | --- | --- |
| **ChatGPT** | 云端 HTTPS / OAuth | 维护实例已使用；账户权限因套餐而异 |
| **Claude 网页 / Desktop / Cowork** | 云端 HTTPS / OAuth DCR | 官方支持，自助端到端待验证 |
| **Claude Code** | 云端 OAuth / 本地 stdio | 官方协议匹配，待实测 |
| **Codex CLI / IDE / 桌面端** | 云端 OAuth / 本地 stdio | 官方协议匹配，待实测 |
| **Gemini CLI** | 云端 OAuth / 本地 stdio | 官方协议匹配，待实测 |
| **VS Code + GitHub Copilot** | 云端 OAuth / 本地 stdio | 官方协议匹配，待实测 |
| **Cursor / Grok Build** | 本地 stdio 优先 | 官方协议匹配，OAuth 回调待验证 |
| **Cherry Studio** | 本地 stdio / HTTP Bearer | 官方协议匹配，待实测 |
| **豆包工作电脑版** | 远程 MCP / 个人插件 | 官方能力确认，实际连接待验证 |
| **普通豆包 / DeepSeek 网页或 App** | 部署指导 | 个人自定义 MCP 入口未确认 |

**Apple Siri 快捷指令**也可调用 JT 多模型 的专用 HTTPS 接口（不是 MCP 客户端），维护实例已使用；按需开通 [Siri 功能](docs/SIRI.md)。

[完整兼容性与各客户端官方操作指南](docs/CLIENTS.md) · [ChatGPT 接入教程](docs/CHATGPT.md) · [豆包工作教程](docs/DOUBAO-DESKTOP.md)

## XT 原生 iOS 客户端

XT 1.0.1（构建 18）已正式发布；安装包与每个版本的具体修复见 GitHub Releases。Siri 原生 App 历史稳定性仍待真机验收。

**XT（原名 Solar）** 是 JT 多模型 的原生 SwiftUI 客户端，支持 iOS 17 及以上版本。可在 App 内进行多模型对话、管理本机历史、分析图片和文件。支持独立 API 直连，20 个供应商/地域预设、三种协议，选择供应商即可自动填地址、填写自己的 Key 并获取模型目录，无需部署 MCP；优化发送和长回答的界面流畅度。系统朗读会跳过表情，聊天页保留原文。

验证连接后，对 Siri 说「问问星语」。听完回答后，在 Siri 等待输入时可直接追问，说「结束」即可退出。无需手动创建快捷指令。系统可能要求解锁，语音识别、朗读与等待时长受设备和语言设置影响。

[下载 XT 安装包（未签名 IPA）](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases) · [连接教程](docs/DIALOGUE.md) · [完整 iOS 源码与构建说明](ios/README.md)

**独立使用：** 合法签名安装后，进入「连接设置 → API 直连」，选供应商、填自己的 API Key、读取模型列表并选择模型；目录返回不等于实际推理权限。具体 API 地址、模型 ID 获取及协议见 [直连配置指南](ios/README.md#独立-api-直连不需要-mcp)。直连支持文字及兼容图片；原生 Siri 跟随已选择的连接模式，实际取决于合法签名、设备及系统；MCP 专用工具仍走 MCP 模式。

**MCP 联动：**
1. 先按上方教程部署自己的 JT 多模型 服务并配置自己的模型 API。
2. 用合法的自有签名方式安装 IPA，或在 Mac 上使用 Xcode 从源码构建。升级时使用原团队/证书及 Bundle ID，覆盖安装，避免卸载导致数据丢失。
3. 在自己的控制台「XT 接入」创建新版 XT2 独立连接码后粘贴到 App；支持自定义内容，由服务自动生成独立安全凭据。不使用维护者的服务器、API 密钥或额度。
4. 先执行只读连接验证，再发起非敏感问题；网页「XT 接入」可独立选择 APP 模型，Siri 设置可按语音场景配置，旧版 Siri 快捷指令与 MCP 设置保持独立。

系统朗读不消耗 TTS API 额度，不再由 APP 下载额外语音模型；AI 文本与媒体问答仍由自有服务器按实际供应商计费。下载后请核对发行版提供的 SHA-256；iOS 安装需使用自己的合法签名，IPA 不包含作者私有服务地址或密钥。

## 为什么使用 JT 多模型？

| 一处管理 | 灵活调度 |
| --- | --- |
| 统一模型、启停、健康与冷却状态；区分模型开发者和 API 供应商。 | 按任务选择已授权模型，指定单模型或多模型交叉验证。 |
| **真实额度** | **语音与媒体** |
| 官方余额快照与本地计量分开，免费额度重置倒计时清晰可见。 | Siri 自适应问答、经授权的图片/PDF/短媒体分析。 |
| **跨设备控制台** | **自主掌控数据** |
| JT 多模型 2.3 潮光剧场设计，适配桌面与手机，自动跟随深色/浅色；iPhone Safari 可由系统 Face ID 解锁密码自动填充。 | 自托管、独立身份验证，不记录提问、回答或明文 API Key；上游模型供应商另有数据处理政策。 |

基础注册表包含 **57 条固定路线**；三家聚合付费迁移方案覆盖 **43 条路线**，其中硅基流动 9、TackleKey 21、AIHubMix 13。实际可用性以账号、配置及测试结果为准；并非所有模型均免费或已启用。

三家付费模式中，硅基流动和 TackleKey 为主力，只有明确拒绝才尝试另一主力，最后选择 AIHubMix；不重复发送超时或无法确认扣费的请求。点名模型不偷偷替换为其他型号。模型推理不设 Solar 自己的固定总等待时限；在所有者主动启用用量记录模式（SOLAR_LOCAL_QUOTAS=off）后，使用模型/供应商原生输出与思考能力，不再使用统一的低输出 Token 上限。实际客户端取消、上游上下文和输出容量、托管平台内存及传输边界、身份验证和计量保护仍然有效。所有硅基流动文本模型使用流式返回，断流不自动重发。具体任务分工、媒体限制、模型停用与预算见 [模型及路由说明](docs/MODELS.md) 和 [稳定性架构](docs/STABILITY.md)。

## 使用指南

发布后请使用你自己的部署地址：

| 功能 | 路径 |
| --- | --- |
| 私人控制台 | `https://YOUR-WORKER/monitor` |
| API 密钥设置 | `https://YOUR-WORKER/setup` |
| AI 客户端 MCP | `https://YOUR-WORKER/mcp` |
| 可选 Siri 快捷指令 | `https://YOUR-WORKER/api/siri` |
| XT iOS App 专用接口 | `https://YOUR-WORKER/api/dialogue` |

本地部署默认仅监听 `127.0.0.1:8787`，供兼容客户端使用 HTTP Bearer 或 stdio。详见 [本地部署](docs/LOCAL.md)。

连接后，先尝试不调用模型的状态检查：

```text
请调用 JT 多模型 的 models_status(include_disabled: true)，
只检查模型配置与状态，不发起任何推理。
```

| 核心工具 | 用途 |
| --- | --- |
| `models_status` | 只读查看配置、启用、健康及本地计量 |
| `ask_model` | 使用指定已授权模型回答；支持用户明确授权的单一非敏感媒体附件 |
| `cross_check` | 默认优先两个不同供应商；可明确选多个不同模型（包括同一 API 供应商），每条独立执行与计量 |
| `generate_image`（可选） | [图片直传与生成/编辑](docs/IMAGE-INPUT.md)：硅基流动指定模型，部署者已确认付费授权才启用；默认不增加免费部署费用。 |
| `model_workflow` | [多模型协同工作流](docs/MODEL_WORKFLOW.md)：免费规划，明确批准后精确线路分工、核对、综合；不自动重发 |

### 2.3 更新内容

- 精确模型/供应商身份、调用结果及真实健康状态；提供可针对单一路线验证的管理操作。
- 标准多模型工作流与可选加密后台作业，适用于宿主连接等待时间有限的长任务；不会自动重发扣费状态不明的请求。后台作业须由所有者单独启用并遵守 Cloudflare/真实供应商限制。
- 统一 Tide 品牌视觉和可选独立 Hub 登录；每个服务保持独立会话与密钥。

## 私有部署与安全

**每个人独立部署，使用自己的 API Key、余额和服务器。** 本公共仓库只共享源码及工具，不提供任何维护者私有服务地址、密钥、资源 ID 或共享账户。

| 公开自助部署（新用户） | 已存在的独立维护实例 |
| --- | --- |
| 自有 GitHub、Cloudflare、Worker、D1/KV、独立口令；使用官方按钮 / `npm run deploy`。 | 私有基础设施与授权配置独立保存；原自定义维护命令 `npm run deploy:worker` 不变。 |
| 默认开启本地保护，付费授权关闭；只有自己明确授权的模型才能调用。 | 不参与公开部署，公开用户不会消耗维护实例的额度。 |

请勿公开 API Key、OAuth Token 或访问口令。付费推理需明确授权，不自动充值；免费额度可能变化，本地保护不等于上游账单硬上限。官方余额同步为可选功能，见 [额度说明](docs/OFFICIAL-QUOTAS.md)。

## 文档导航与版本

| 入门 | 进阶 |
| --- | --- |
| [Cloudflare 自助部署](docs/CLOUDFLARE.md) | [完整模型及供应商](docs/MODELS.md) |
| [AI 客户端兼容指南](docs/CLIENTS.md) | [官方额度及余额同步](docs/OFFICIAL-QUOTAS.md) |
| [本地 Node / Docker](docs/LOCAL.md) | [稳定性架构](docs/STABILITY.md) |
| [Siri 快捷指令](docs/SIRI.md) | [统一视觉规范](docs/SOLAR-UI-V1.md) |
| [AI 辅助部署提示词](docs/AI-PROMPTS.md) | [安全政策](SECURITY.md) |

**当前源码版本 JT 多模型 2.3 / 2.3.0**。控制台实时同步模型健康状态，验证恢复后自动移出「待处理」，保留调用历史；仅配置就绪及结果未知不会被误判为验证成功或新失败。升级时保留原域名、访问口令、加密密钥、数据库与 API 设置，只应用缺失迁移。[版本变更](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/commits/main/) · [MIT License](LICENSE)

开发者验证：`npm ci`、`npm run build`、`npm test`、`npm run test:worker`。CI 使用模拟请求，不消耗真实模型余额；模拟通过不是线上推理可用性的保证。

## 支持项目

JT 多模型 的源码与核心功能始终开放。如果它为你节省了时间、让多模型调用更简单，欢迎随心支持开发者。你的支持有助于持续维护项目、完善客户端兼容性测试与使用体验。

<table align="center">
  <tr>
    <th align="center">支付宝</th>
    <th align="center">微信支付</th>
  </tr>
  <tr>
    <td align="center"><a href="docs/assets/support/alipay.jpg"><img src="docs/assets/support/alipay.jpg" alt="支付宝自愿支持收款码" width="210"></a></td>
    <td align="center"><a href="docs/assets/support/wechat.jpg"><img src="docs/assets/support/wechat.jpg" alt="微信支付自愿支持收款码" width="210"></a></td>
  </tr>
</table>

<p align="center"><sub>点击二维码可查看原图。支持完全自愿，不是下载、部署或使用的条件，也不构成付费售后承诺。</sub></p>

## English

**JT 多模型 2.3** is a self-hosted BYOK MCP gateway, with 57 model routes in its base registry and an optional 43-route paid consolidation profile. Deploy your own Cloudflare Worker or local Node/Docker instance; use your own API accounts and credentials. The dashboard supports real call telemetry, model routing, balances and optional Siri shortcuts. No shared endpoint, automatic top-ups or paid inference by default.

Deploy with Cloudflare without an AI subscription. Connecting an AI client may require separate plan permissions; protocol compatibility is not an end-to-end test result.

[Deployment](docs/CLOUDFLARE.md) · [Compatible AI clients](docs/CLIENTS.md) · [Models](docs/MODELS.md) · [Security](SECURITY.md) · [MIT](LICENSE)

**XT for iOS** (formerly Solar) runs on iOS 17 and later. Direct API mode offers 20 provider/region presets, automatic endpoint configuration, model discovery and local keys; no MCP deployment is needed for direct chat. For native Siri, after setting up the selected connection mode, say “Hey Siri, ask XT a question” and ask follow-up questions while Siri is listening. No manual shortcut setup is needed. [Unsigned IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases) · [Source and build guide](ios/README.md) · [Self-hosted connection](docs/DIALOGUE.md). Self-sign with your own legitimate credentials; for direct chat use your own API keys, or configure your own server and separate app credential for MCP/Siri. Speech uses installed iPhone system voices. AI inference may incur provider charges.

### 可选后台长任务（开发者预览）

默认关闭，原同步工具不变。见 [后台任务配置与加密暂存授权](docs/BACKGROUND-JOBS.md)。

### 私人管理后台统一登录（可选）
参见 [MCP Hub 统一登录与应急口令](docs/HUB_LOGIN.md)。新部署建议设置独立后台口令或 Hub；现有 MCP、Siri、App 和供应商密钥不共享给网页或 Hub。


### 可选：个人统一控制台嵌入

默认保留独立控制台及原有认证与安全策略。部署者若同时运行自己的统一管理台，可显式设置 `MCP_HUB_EMBED_ENABLED=true`，并将 `MCP_HUB_ISSUER`、`MCP_HUB_PUBLIC_URL` 配置为同一 Cloudflare Workers 账户中各自精确的 HTTPS 默认端口来源；仅对应的已认证管理页面可以被该指定管理台框入。非管理页面、未登录页面、OAuth 接口和 MCP/API 均保持原策略；不得共享管理员口令、Cookie 或 API 密钥。此模式不开放公共注册，不替代各服务独立权限。

多模型面板保留真实拓扑、模型管理、任务/Siri 设置、余额、历史及 XT 专用连接入口，支持系统深浅色与手机布局。后台生图仍是明确付费授权和短期加密存储同意后才启用的可选工具，详见 [后台任务](docs/BACKGROUND-JOBS.md)。

#### 可选：统一控制台的原生模型管理
默认关闭的精确线路启停意图需要模型服务独立所有者会话、同源 CSRF 和人工确认；不会自动执行付费推理、修改密钥或扩大通用写权限。固定功能入口和 XT 聚合元数据、部署前迁移及回归步骤详见 [原生模型管理](docs/NATIVE-MODEL-ADMIN.md)。
 
#### 可选：统一控制台的原生只读模型详情

仅供同一所有者的私有 Worker 服务绑定使用，保持默认关闭。已有 `JTNativeModelAdmin.models(proof)` 接口不变；`details(proof)` 需要相同的精确目标、所有者及 `models:read` 短期签名证明，且需要另行启用 `JT_NATIVE_MODEL_DETAILS_ENABLED=true`（仍须启用原有 `JT_NATIVE_MODEL_ADMIN_ENABLED`）。这不是公共 HTTP/MCP 接口，也不是写权限。

详情仅从本地保存的配置及数据库读取：

- 供应商的配置、启用、受管及损坏状态，不返回密钥、账户 ID、任意 URL 或密文。
- XT 模型默认选择与 Siri 普通/复杂设置；有效路线与可选路线仅依据当前配置及已有本地状态，不代表实时推理验证。
- 已保存的官方数值额度快照，显示来源、核对时间与是否过时。空值或无法识别的格式不推断为零或不足，不主动刷新官方 API、不调用模型。
- 最近 7 天最多 25 条本地调用元数据，以及本地保留的最多 25 条异步任务进度元数据；无请求内容、回答、任务 ID 或原始错误，读取不调度、不对账、不重试、不清理。未知费用不是零，过时的任务状态不表示任务仍在运行。

缺失数据的区段单独标明不可读。真实模型、路由、XT/Siri 管理继续通过现有 `/monitor` 服务自有页面；供应商密钥管理仍通过 `/setup`，保存时保留独立所有者会话、同源及管理口令再次验证。统一控制台不接管该身份校验，不获取秘密，不创建任意代理或写入 RPC，不更改计费、模型保护、配额、推理或原始界面。
