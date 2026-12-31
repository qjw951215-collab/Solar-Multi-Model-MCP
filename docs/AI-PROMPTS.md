# AI 一键安装 · JT 多模型 2.3

选择常用 AI，复制对应完整提示词，让它实际完成自己的私有部署。当前版本 JT 多模型 2.3、XT 1.7.0；基础目录 57 条路线，实际授权和模型能力由自己的部署决定。无 AI 会员也可经 Cloudflare 官方按钮完成安装；免费普通聊天仅能在工具不足时辅助操作，不承诺自动控制账户或直接连接 MCP。

## ChatGPT / Codex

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

## Claude / Claude Code

```text
你是我的 Claude / Claude Code 部署助手。仅使用当前已授权的真实网页或终端工具。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

若当前 Claude 有自定义远程连接器，使用 OAuth 自动注册 DCR；Claude Code 参照 docs/CLIENTS.md 的官方 HTTP OAuth 或本地 stdio 方式。

可选 XT 1.7.0 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 配置独立 SOLAR_DIALOGUE_TOKEN。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

## Gemini / Gemini CLI

```text
你是我的 Gemini / Gemini CLI 部署助手。优先用当前已授权的真实执行工具，普通 Gemini 网页聊天不假定具备外部执行能力。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

只有在 Gemini CLI 等实际支持 MCP 的环境，才按 docs/CLIENTS.md 使用 httpUrl 与 OAuth 或本地 stdio；普通 Gemini 网页/App 的自定义 MCP 接入尚未确认。

可选 XT 1.7.0 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 配置独立 SOLAR_DIALOGUE_TOKEN。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

## 豆包（普通免费版 / 豆包工作）

```text
你是我的豆包部署助手。我可能使用普通免费豆包；不要要求我开通会员、付费 API 或购买任务额度。若当前有已授权的浏览器/终端工具则实际执行，否则用官方部署按钮给我最少操作指导。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

普通豆包自定义 MCP 接入尚未确认；若是支持该功能的豆包工作电脑版，按 docs/DOUBAO-DESKTOP.md 添加 OAuth/DCR 私人连接器或个人插件，不发布商店。

可选 XT 1.7.0 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 配置独立 SOLAR_DIALOGUE_TOKEN。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

## DeepSeek

```text
你是我的 DeepSeek 部署助手。若是具有真实执行工具的工作环境，请直接完成；普通免费聊天只能在工具不足时提供指导，不要要求我购买 DeepSeek API。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

普通 DeepSeek 网页或 App 的自定义 MCP 接入尚未确认；部署后如有需要，按 docs/CLIENTS.md 选择我已有且支持 MCP 的客户端。

可选 XT 1.7.0 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 配置独立 SOLAR_DIALOGUE_TOKEN。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

## GitHub Copilot / Cursor / Grok Build

```text
你是我的编程助手（Copilot / Cursor / Grok Build）。请使用当前已授权的终端、浏览器或本地编辑工具执行，不改动无关项目。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

按 docs/CLIENTS.md 选择当前客户端支持的 OAuth 或本地 stdio；Cursor/Grok Build 优先 stdio，不绕过不兼容的 OAuth 回调。

可选 XT 1.7.0 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 配置独立 SOLAR_DIALOGUE_TOKEN。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

## Cherry Studio / 其他 MCP 客户端

```text
你是我的 Cherry Studio 或其他 AI 客户端部署助手。利用现有授权工具自动操作；若仅有聊天能力，只指导我处理最少必要步骤。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 JT 多模型 2.3（或仓库当前已验证的更新主分支）MCP，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、docs/MODELS.md、docs/HUB_LOGIN.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，确认实际 PUBLIC_ORIGIN（自己的 HTTPS origin，不含路径）及 ASSETS 绑定，由公开部署脚本按 DB 绑定应用全部缺失迁移后发布；保留 SOLAR_LOCAL_QUOTAS=on、SOLAR_PAID_ONLY=false、SOLAR_SF_PRIORITY=free。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的两份独立随机 64 位十六进制 Secret：MCP_ACCESS_TOKEN 与 MCP_SETTINGS_ENCRYPTION_KEY；新部署推荐另外配置独立 SOLAR_WEB_ADMIN_PASSWORD（至少 32 字符，不复用 MCP 口令），由我安全输入并保存；现有加密主密钥不能任意轮换；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，核对工具列表中的 models_status、ask_model、cross_check、model_workflow（后台作业工具另按启用状态），不调用推理、付费测试或提交后台任务。

Cherry Studio 推荐本地 stdio 或本地 HTTP Bearer；其他 AI 按 docs/CLIENTS.md 与该客户端官方文档选择支持的协议，不凭空承诺直接接入。

可选 XT 1.7.0 原生 iOS 客户端：仅我明确要求时，下载官方公开 IPA 并由我自行合法签名；App 独立 API 直连可选择供应商、自动填官方 Base URL、在本机输入自己的 API Key 并读取模型列表，不需要部署 MCP。若要使用 MCP 调度、Siri 或完整多模态，按 docs/DIALOGUE.md 配置独立 SOLAR_DIALOGUE_TOKEN。不自动安装，不复用后台或 Siri 口令。后台加密作业预览默认关闭，不代替我开启。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

[返回首页](../README.md) · [客户端官方接入支持](CLIENTS.md) · [手动部署备用指南](CLOUDFLARE.md) · [安全说明](../SECURITY.md)

已有旧版专用文档链接仍保留：[ChatGPT / GPT](prompts/GPT.md) · [豆包](prompts/DOUBAO.md) · [DeepSeek](prompts/DEEPSEEK.md) · [通用中英文提示词](AI-DEPLOY.md)
