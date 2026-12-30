<div align="center">

# SolarOS 2.3

**一个属于你的 AI 多模型调度中心**

让支持 MCP 的 AI 应用调用你自己配置的模型 API；通过统一控制台管理模型、额度、任务和真实调用记录。

Self-hosted Model Context Protocol gateway · 57 model routes in the base registry · 43 paid routes

[![CI](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[立即部署](#三步自助部署) · [支持的 AI 客户端](#支持的-ai-客户端) · [模型目录](docs/MODELS.md) · [使用指南](#使用指南) · [English](#english)

</div>

---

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

## XT 原生 iOS 客户端

**XT 1.6.1（构建 9，原名 Solar）** 是 SolarOS 的原生 SwiftUI 客户端，支持 iOS 17 及以上版本。可在 App 内进行多模型对话、管理本机历史、分析图片和文件。系统朗读会跳过表情，聊天页保留原文。

验证连接后，对 Siri 说「启用 XT」。听完回答后，在 Siri 等待输入时可直接追问，说「结束」即可退出。无需手动创建快捷指令。系统可能要求解锁，语音识别、朗读与等待时长受设备和语言设置影响。

[下载 XT 1.6.1 安装包（未签名 IPA）](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/tag/solar-ios-v1.6.1) · [连接教程](docs/DIALOGUE.md) · [完整 iOS 源码与构建说明](ios/README.md)

1. 先按上方教程部署自己的 SolarOS 服务并配置自己的模型 API。
2. 用合法的自有签名方式安装 IPA，或在 Mac 上使用 Xcode 从源码构建。升级时使用原团队/证书及 Bundle ID，覆盖安装，避免卸载导致数据丢失。
3. 在 App 内输入自己部署服务的完整 HTTPS `/api/dialogue` 地址（例 `https://YOUR-WORKER.workers.dev/api/dialogue`）与独立 APP 口令 `SOLAR_DIALOGUE_TOKEN`。不使用维护者的服务器、API 密钥或额度。
4. 先执行只读连接验证，再发起非敏感问题；网页「任务 → APP 对话 → 管理」可独立选择 APP 模型，XT 的语音入口使用同一 APP 路由，旧版 Siri 快捷指令与 MCP 设置保持独立。

系统朗读不消耗 TTS API 额度，不再由 APP 下载额外语音模型；AI 文本与媒体问答仍由自有服务器按实际供应商计费。下载后请核对发行版提供的 SHA-256；iOS 安装需使用自己的合法签名，IPA 不包含作者私有服务地址或密钥。

## 为什么使用 SolarOS？

| 一处管理 | 灵活调度 |
| --- | --- |
| 统一模型、启停、健康与冷却状态；区分模型开发者和 API 供应商。 | 按任务选择已授权模型，指定单模型或多模型交叉验证。 |
| **真实额度** | **语音与媒体** |
| 官方余额快照与本地计量分开，免费额度重置倒计时清晰可见。 | Siri 自适应问答、经授权的图片/PDF/短媒体分析。 |
| **跨设备控制台** | **自主掌控数据** |
| SolarOS 2.3 潮光剧场设计，适配桌面与手机，自动跟随深色/浅色；iPhone Safari 可由系统 Face ID 解锁密码自动填充。 | 自托管、独立身份验证，不记录提问、回答或明文 API Key；上游模型供应商另有数据处理政策。 |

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
请调用 SolarOS 的 models_status(include_disabled: true)，
只检查模型配置与状态，不发起任何推理。
```

| 核心工具 | 用途 |
| --- | --- |
| `models_status` | 只读查看配置、启用、健康及本地计量 |
| `ask_model` | 使用指定已授权模型回答；支持用户明确授权的单一非敏感媒体附件 |
| `cross_check` | 默认优先两个不同供应商；可明确选多个不同模型（包括同一 API 供应商），每条独立执行与计量 |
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

**当前源码版本 SolarOS 2.3 / 2.3.0**。控制台实时同步模型健康状态，验证恢复后自动移出「待处理」，保留调用历史；仅配置就绪及结果未知不会被误判为验证成功或新失败。升级时保留原域名、访问口令、加密密钥、数据库与 API 设置，只应用缺失迁移。[版本变更](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/commits/main/) · [MIT License](LICENSE)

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

**SolarOS 2.3** is a self-hosted BYOK MCP gateway, with 57 model routes in its base registry and an optional 43-route paid consolidation profile. Deploy your own Cloudflare Worker or local Node/Docker instance; use your own API accounts and credentials. The dashboard supports real call telemetry, model routing, balances and optional Siri shortcuts. No shared endpoint, automatic top-ups or paid inference by default.

Deploy with Cloudflare without an AI subscription. Connecting an AI client may require separate plan permissions; protocol compatibility is not an end-to-end test result.

[Deployment](docs/CLOUDFLARE.md) · [Compatible AI clients](docs/CLIENTS.md) · [Models](docs/MODELS.md) · [Security](SECURITY.md) · [MIT](LICENSE)

**XT 1.6.1 for iOS** (formerly Solar) runs on iOS 17 and later. After setup, say “Hey Siri, activate XT” and ask follow-up questions while Siri is listening. No manual shortcut setup is needed. [Unsigned IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/tag/solar-ios-v1.6.1) · [Source and build guide](ios/README.md) · [Self-hosted connection](docs/DIALOGUE.md). Self-sign with your own legitimate credentials and configure your own server/API accounts and separate app credential. Speech uses installed iPhone system voices. AI inference may incur provider charges.

### 可选后台长任务（开发者预览）

默认关闭，原同步工具不变。见 [后台任务配置与加密暂存授权](docs/BACKGROUND-JOBS.md)。

### 私人管理后台统一登录（可选）
参见 [MCP Hub 统一登录与应急口令](docs/HUB_LOGIN.md)。新部署建议设置独立后台口令或 Hub；现有 MCP、Siri、App 和供应商密钥不共享给网页或 Hub。
