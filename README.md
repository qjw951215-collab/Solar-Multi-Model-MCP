<div align="center">

# SolarOS 1.6

**一个属于你的 AI 多模型调度中心**

让支持 MCP 的 AI 应用调用你自己配置的模型 API；通过统一控制台管理模型、额度、任务和真实调用记录。

Self-hosted Model Context Protocol gateway · 57 model routes in the base registry · 43 paid routes

[![CI](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[AI 一键安装](#ai-一键安装) · [直接部署](#三步自助部署) · [支持的 AI 客户端](#支持的-ai-客户端) · [模型目录](docs/MODELS.md) · [使用指南](#使用指南) · [English](#english)

</div>

---

## AI 一键安装

**优先使用 AI 自动安装，不需要你自己研究代码。** 选择你常用的 AI，展开并复制对应完整提示词，让它在实际权限范围内执行部署、验证，支持 MCP 时再自动帮你连接。

不需要为了部署购买 AI 会员。普通免费聊天没有网页/终端权限时，只需按 AI 提示点击官方按钮及完成本人授权；其他部分由有执行能力的 AI 或 Cloudflare 自动完成。账号、密钥和模型费用均由你自己管理。

<details>
<summary><strong>ChatGPT / Codex · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 ChatGPT / Codex 部署助手。使用当前已授权的网页或终端工具，不要擅自切换到需额外付费的模式。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。

若我选择 ChatGPT 且有自定义 MCP 权限，按 docs/CHATGPT.md 用 OAuth 添加；若为 Codex CLI/IDE/桌面，按 docs/CLIENTS.md 的官方方式添加 Streamable HTTP、DCR 或本地 stdio。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>Claude / Claude Code · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 Claude / Claude Code 部署助手。仅使用当前已授权的真实网页或终端工具。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。

若当前 Claude 有自定义远程连接器，使用 OAuth 自动注册 DCR；Claude Code 参照 docs/CLIENTS.md 的官方 HTTP OAuth 或本地 stdio 方式。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>Gemini / Gemini CLI · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 Gemini / Gemini CLI 部署助手。优先用当前已授权的真实执行工具，普通 Gemini 网页聊天不假定具备外部执行能力。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。

只有在 Gemini CLI 等实际支持 MCP 的环境，才按 docs/CLIENTS.md 使用 httpUrl 与 OAuth 或本地 stdio；普通 Gemini 网页/App 的自定义 MCP 接入尚未确认。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>豆包（普通免费版 / 豆包工作） · 点击展开，复制完整提示词</strong></summary>

```text
你是我的豆包部署助手。我可能使用普通免费豆包；不要要求我开通会员、付费 API 或购买任务额度。若当前有已授权的浏览器/终端工具则实际执行，否则用官方部署按钮给我最少操作指导。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。

普通豆包自定义 MCP 接入尚未确认；若是支持该功能的豆包工作电脑版，按 docs/DOUBAO-DESKTOP.md 添加 OAuth/DCR 私人连接器或个人插件，不发布商店。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>DeepSeek · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 DeepSeek 部署助手。若是具有真实执行工具的工作环境，请直接完成；普通免费聊天只能在工具不足时提供指导，不要要求我购买 DeepSeek API。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。

普通 DeepSeek 网页或 App 的自定义 MCP 接入尚未确认；部署后如有需要，按 docs/CLIENTS.md 选择我已有且支持 MCP 的客户端。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>GitHub Copilot / Cursor / Grok Build · 点击展开，复制完整提示词</strong></summary>

```text
你是我的编程助手（Copilot / Cursor / Grok Build）。请使用当前已授权的终端、浏览器或本地编辑工具执行，不改动无关项目。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。

按 docs/CLIENTS.md 选择当前客户端支持的 OAuth 或本地 stdio；Cursor/Grok Build 优先 stdio，不绕过不兼容的 OAuth 回调。

如果当前客户端不支持 MCP 或账户没有连接权限，请先完成服务器安装并交付可访问的控制台，说明未能连接的真实原因和可用替代客户端，不假装已连接。最终交付我自己的 HTTPS /monitor、/setup、/mcp 地址、已验证的部署/授权状态及仍需我处理的最少步骤；不展示任何密钥，不把模拟测试当实际推理成功。
```

</details>

<details>
<summary><strong>Cherry Studio / 其他 MCP 客户端 · 点击展开，复制完整提示词</strong></summary>

```text
你是我的 Cherry Studio 或其他 AI 客户端部署助手。利用现有授权工具自动操作；若仅有聊天能力，只指导我处理最少必要步骤。

请直接从公开仓库 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 为我安装 SolarOS MCP 最新已验证主分支，交付我自己的独立服务器，不要只给我操作教程。先读 README.md、docs/CLOUDFLARE.md、docs/CLIENTS.md、SECURITY.md，检查我已有的服务和工具权限。已有部署就保留原 Worker、D1、KV、Secrets 与模型配置，不重复创建。
首次安装优先使用官方一键部署入口 https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP ，只在我自己的 GitHub 和 Cloudflare Workers Free 账号内创建 Worker、D1/KV，保留默认 npm run build / npm run deploy，由公开脚本按 DB 绑定迁移后发布。若需终端方式，只按仓库官方文档和脚本配置我自己的资源 ID。不能使用作者的私人实例、域名、资源 ID、密钥或余额。
所有登录、验证码、条款同意及账户授权由我在官方安全页面亲自完成；没有浏览器/终端权限才给我当前最少必要的操作和官方链接，之后继续可执行部分。使用我自己的独立随机 MCP_ACCESS_TOKEN 与 64 位十六进制 MCP_SETTINGS_ENCRYPTION_KEY，由我安全输入并保存；不向聊天索取或展示口令、密钥、验证码，也不写入日志、截图、URL 或公开仓库。
不绑卡、不充值、不订购、不升级、不启用付费模型或额外收费工具。仅在自己的 /setup 输入我自有供应商 API Key；未配置或未确认免费条件的模型保持关闭。先只读验证 /health、我的 /ready 和客户端 tools/list、models_status(include_disabled:true)，不调用 ask_model、cross_check 或任何模型推理。

Cherry Studio 推荐本地 stdio 或本地 HTTP Bearer；其他 AI 按 docs/CLIENTS.md 与该客户端官方文档选择支持的协议，不凭空承诺直接接入。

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
| **02 · 部署** | 设置两组独立随机密钥，保留默认构建和部署命令，等待 Cloudflare 显示成功。 |
| **03 · 开始使用** | 打开自己的 `/monitor` 登录，在 `/setup` 配置自己的 API Key，按需选择 AI 客户端连接 `/mcp`。 |

[新手完整部署教程](docs/CLOUDFLARE.md) · [本地 Node / Docker 部署](docs/LOCAL.md) · [让 AI 协助部署](docs/AI-PROMPTS.md)

> 部署服务器不需要 ChatGPT 或豆包会员。Cloudflare 免费托管受其套餐限制，API 调用、AI 客户端可能另行收费。部署按钮已通过代码及模拟测试；独立 Free 账户完整线上自助验收尚待完成。账号登录、授权、密钥设置由本人完成。

## 支持的 AI 客户端

SolarOS 是标准 MCP 服务，不是新的聊天模型。**下面是连接 MCP 的 AI 应用；能被调用的模型另外见 [模型目录](docs/MODELS.md)。**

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

**Apple Siri 快捷指令**也可调用 SolarOS 的专用 HTTPS 接口（不是 MCP 客户端），维护实例已使用；按需开通 [Siri 功能](docs/SIRI.md)。

[完整兼容性与各客户端官方操作指南](docs/CLIENTS.md) · [ChatGPT 接入教程](docs/CHATGPT.md) · [豆包工作教程](docs/DOUBAO-DESKTOP.md)

## 为什么使用 SolarOS？

| 一处管理 | 灵活调度 |
| --- | --- |
| 统一模型、启停、健康与冷却状态；区分模型开发者和 API 供应商。 | 按任务选择已授权模型，指定单模型或多模型交叉验证。 |
| **真实额度** | **语音与媒体** |
| 官方余额快照与本地计量分开，免费额度重置倒计时清晰可见。 | Siri 自适应问答、经授权的图片/PDF/短媒体分析。 |
| **跨设备控制台** | **自主掌控数据** |
| SolarOS 1.6 潮光剧场设计，适配桌面与手机，自动跟随深色/浅色；iPhone Safari 可由系统 Face ID 解锁密码自动填充。 | 自托管、独立身份验证，不记录提问、回答或明文 API Key；上游模型供应商另有数据处理政策。 |

基础注册表包含 **57 条固定路线**；三家聚合付费迁移方案覆盖 **43 条路线**，其中硅基流动 9、TackleKey 21、AIHubMix 13。实际可用性以账号、配置及测试结果为准；并非所有模型均免费或已启用。

三家付费模式中，硅基流动和 TackleKey 为主力，只有明确拒绝才尝试另一主力，最后选择 AIHubMix；不重复发送超时或无法确认扣费的请求。点名模型不偷偷替换为其他型号。具体任务分工、媒体限制、模型停用与预算见 [模型及路由说明](docs/MODELS.md) 和 [稳定性架构](docs/STABILITY.md)。

## 使用指南

发布后请使用你自己的部署地址：

| 功能 | 路径 |
| --- | --- |
| 私人控制台 | `https://YOUR-WORKER/monitor` |
| API 密钥设置 | `https://YOUR-WORKER/setup` |
| AI 客户端 MCP | `https://YOUR-WORKER/mcp` |
| 可选 Siri 快捷指令 | `https://YOUR-WORKER/api/siri` |

本地部署默认仅监听 `127.0.0.1:8787`，供兼容客户端使用 HTTP Bearer 或 stdio。详见 [本地部署](docs/LOCAL.md)。

连接后，先尝试不调用模型的状态检查：

```text
请调用 SolarOS 的 models_status(include_disabled: true)，
只检查模型配置与状态，不发起任何推理。
```

| 核心工具 | 用途 |
| --- | --- |
| `models_status` | 只读查看配置、启用、健康及本地计量 |
| `ask_model` | 使用指定的已授权模型作答 |
| `cross_check` | 多个适当模型独立校验同一问题 |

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

**当前源码版本 SolarOS 1.6 / 1.6.0**。升级时保留原域名、访问口令、加密密钥、数据库与 API 设置，只应用缺失迁移。[版本变更](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/commits/main/) · [MIT License](LICENSE)

开发者验证：`npm ci`、`npm run build`、`npm test`、`npm run test:worker`。CI 使用模拟请求，不消耗真实模型余额；模拟通过不是线上推理可用性的保证。

## 支持项目

SolarOS 的源码与核心功能始终开放。如果它为你节省了时间、让多模型调用更简单，欢迎随心支持开发者。你的支持有助于持续维护项目、完善客户端兼容性测试与使用体验。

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

**SolarOS 1.6** is a self-hosted BYOK MCP gateway, with 57 model routes in its base registry and an optional 43-route paid consolidation profile. Deploy your own Cloudflare Worker or local Node/Docker instance; use your own API accounts and credentials. The dashboard supports real call telemetry, model routing, balances and optional Siri shortcuts. No shared endpoint, automatic top-ups or paid inference by default.

Deploy with Cloudflare without an AI subscription. Connecting an AI client may require separate plan permissions; protocol compatibility is not an end-to-end test result.

[Deployment](docs/CLOUDFLARE.md) · [Compatible AI clients](docs/CLIENTS.md) · [Models](docs/MODELS.md) · [Security](SECURITY.md) · [MIT](LICENSE)
