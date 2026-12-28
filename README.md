<div align="center">

# Solar Multi-Model MCP · 太阳系 AI 助手

**SolarOS 1.0 正式版 · 自己部署、自己管理、默认只走已确认的免费 API。**

Private self-hosted Model Context Protocol server · 53 model routes · BYOK · Cloudflare Workers · iOS

## [⬇️ 直接下载 iPhone IPA / Download IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/latest/download/SolarMCP-iOS-beta-unsigned.ipa)

iOS 16+ · Developer Preview · 未签名，需自行签名安装

[安装教程](docs/IOS-USER-GUIDE.md) · [AI 一键部署](docs/AI-PROMPTS.md) · [Cloudflare 部署](docs/CLOUDFLARE.md) · [模型目录](docs/MODELS.md) · [Solar UI V1.0 设计规范](docs/SOLAR-UI-V1.md) · [English](#english)

[![CI](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

</div>

<div align="center"><img src="docs/web-panel-preview.jpg" alt="Solar MCP 网页管理面板" width="340"></div>

> 实际手机尺寸浏览器截图，使用合成测试数据；动态连线代表本 MCP 的外部模型调用，不是 ChatGPT 内部模型路由。正式实例不会生成虚假记录。视觉参考 [NASA Eyes](https://science.nasa.gov/eyes/) 与 [Apple Liquid Glass](https://developer.apple.com/design/human-interface-guidelines/materials)，保留原创 Web 实现。

## 能做什么？

- **53 条模型/提供商路由，3 个默认 MCP 工具**。接入 Gemini、DeepSeek、NVIDIA Nemotron、AMD、硅基流动、豆包、Qwen、GLM、Groq GPT-OSS 等。
- **完整私人 Web 面板**：太阳系实时调用、按模型独立启停、免费额度、用量记录、API 密钥管理、连接地址一键复制与旧客户端兼容设置。采用 SolarOS 1.0 统一界面、跟随系统深浅模式及真实发光传输隧道，空闲无连线。中心自动显示当前或最近连接的 MCP 客户端（如 GPT、Gemini、Claude）；无法识别时显示 Solar MCP，可在管理页手动标记。
- **免费护栏**：固定免费路线、免费账户确认、零美元检查、限流冷却、记录各模型请求和 Token 用量；不自动重试；此 Worker 已启用硅基流动优先。自动选模、同款映射、交叉验证和 Siri 可自动付费。硅基流动付费默认关闭。本仓库 Worker 配置取消所有本地配额，已启用的硅基流动付费模型在 MCP 点名、后台测试和 Siri 语音备用时都可能产生费用，没有本地消费上限。
- **数据与密钥属于你**：Cloudflare Workers Free + OAuth 2.1 + D1/KV，或本地 Node.js 24+ / Docker + SQLite；监控仅保存最近 7 天调用元数据，不保存提问、回答或明文 API Key。
- **原生 iOS 客户端**：登录自己的服务器，聊天、模型选择及用量查看。未签名 Developer Preview，不是 App Store 应用。

> 项目源码免费，但不提供共享服务器或 API Key，也不保证任何第三方永久免费。须核实自己账号的免费状态及限制；上游未知余额显示未知。不同模型可能共享同一供应商额度。

## 快速部署

### 方式一：AI 帮你搭建（推荐）

有实际网页/终端权限的 AI 才能代为执行；普通聊天可逐步指导。只用自己的 GitHub 和 Cloudflare 账号。

| 选择 | 复制部署提示词 |
| --- | --- |
| ChatGPT / GPT | [GPT](docs/prompts/GPT.md) |
| 豆包工作电脑版 | [豆包](docs/prompts/DOUBAO.md) |
| DeepSeek | [DeepSeek](docs/prompts/DEEPSEEK.md) |

[三平台部署总入口](docs/AI-PROMPTS.md) · [通用中英文提示词](docs/AI-DEPLOY.md)

### 方式二：自己部署

- **远程免费服务器**：[Cloudflare Workers 完整指南](docs/CLOUDFLARE.md)（需要自有 Free 账户，不绑卡、不升级）。
- **本地开发**：Node.js 24+，在自己电脑运行：

```bash
git clone https://github.com/qjw951215-collab/Solar-Multi-Model-MCP.git
cd Solar-Multi-Model-MCP
cp .env.example .env
chmod 600 .env
openssl rand -hex 32  # 安全写入 .env 的 MCP_ACCESS_TOKEN
npm ci
npm run build
npm start
```

默认仅监听本机。Docker 用户配置好 `.env` 后运行 `docker compose up -d --build`。远程自托管必须使用经过认证的 HTTPS 反向代理。

### 方式三：iPhone

<div align="center"><img src="docs/ios-appearance-preview.jpg" alt="iOS 原生客户端模拟器预览" width="500"></div>

1. 下载上方 IPA，使用自己的有效签名方式安装。
2. 已有服务器：App 选择「登录自己的现有服务器」，输入自己的 HTTPS `/mcp` 地址和访问口令，无须重新部署。
3. 没有服务器：按 [iOS 使用教程](docs/IOS-USER-GUIDE.md) 在自己的 Cloudflare 免费账户部署，或用上方 AI 提示词完成部署，再登录。

新版 iOS 0.2.0 已通过未签名设备编译、Swift 单元测试、模拟器明暗模式及当时的服务端测试；尚未进行真机签名安装或全新账户部署验证。App 连接旧/新版服务的要求见 [iOS 教程](docs/IOS-USER-GUIDE.md)。

## 接入与使用

每个部署都有三个常用独立地址，以下 `YOUR-WORKER` 是示例，不可直接使用：

| 用途 | 地址 |
| --- | --- |
| 私人 MCP | `https://YOUR-WORKER/mcp` |
| 调用监控 | `https://YOUR-WORKER/monitor` |
| 密钥管理 | `https://YOUR-WORKER/setup` |

本地默认地址为 `http://127.0.0.1:8787`。Cloudflare 使用 OAuth；本地使用 HTTP Bearer 或 stdio。连接 ChatGPT 或豆包前须确认当前账号、版本支持对应的自定义 MCP。

[ChatGPT 接入](docs/CHATGPT.md) · [豆包工作电脑版接入](docs/DOUBAO-DESKTOP.md) · [本地与 stdio 配置](docs/LOCAL.md)

默认有 6 条主力候选路由；还未确认免费授权或未配置密钥的路由不能调用。首次使用先检查状态：

| 工具 | 用途和示例参数 |
| --- | --- |
| `models_status` | `{"include_disabled":true}`：查看完整模型、启用、冷却与本地预算信息，不调用推理 |
| `ask_model` | `{"model":"gemini","prompt":"请简要解释太阳系"}`：指定单条已授权免费路由 |
| `ask_model` | `{"model":"sf_qwen3_8b","prompt":"你好"}` 使用已确认免费的硅基流动线路 |
| `ask_model` | `{"model":"paid:sf_deepseek","prompt":"你好"}` 仅在用户明确要求付费时使用。必须已启用付费，按量计费，无本地金额上限 |
| `cross_check` | `{"prompt":"非敏感问题","targets":["gemini","qwen_38"],"max_models":2}`：仅 2–3 个不同提供商的可用主力模型，比较回答 |

## 硅基流动优先
Worker 的 `SOLAR_SF_PRIORITY=paid` 仅在已确认硅基流动免费和付费授权时生效。普通请求按同款映射，未覆盖的型号仍走原供应商。9 个旧入口从模型目录、监控、供应商设置和自动选模中移除，共保留 44 个入口。旧编号即使携带原 provider 也会转到下列保留的入口，其中前 5 个由硅基流动按量计费。已关闭或冷却的线路不会绕过保护，失败不重试。默认交叉验证只选一个硅基流动模型，其余来自其他供应商。
- deepseek → sf_deepseek
- amd_hy → sf_hy_flash
- amd_glm_53_flash → sf_glm_flash
- glm_53 → sf_glm
- qwen_38 → sf_qwen
- nim_ultra → nemotron_ultra（OpenRouter）
- nim_super_vl → nemotron_super_vl（OpenRouter）
- nemotron_lightning → nim_lightning（NIM）
- nemotron_nano_omni → nim_nano_omni（NIM）

## API 配置

Worker 的 `SOLAR_LOCAL_QUOTAS=off` 对所有供应商只记录调用、每日 Token 和费用。历史配额保留但不生效。其他部署可在环境中设置同一变量。移除该变量可恢复已保存的逐模型预算和语音、后台测试的金额保护。平台限流和冷却仍有效，明确拒绝的请求不再占用本地次数。

打开自己的 `/monitor` → 管理 → API 密钥管理，使用提供商官方页面申请自己的 Key，核实免费条件后启用。然后在「模型」页逐个启停；非主力路由需要明确确认，关闭模型不会删除密钥、历史或冷却状态。启用本地预算时可在模型详情调整配额。前台自动刷新真实调用和最近记录，重型统计独立低频刷新；监控不发起模型推理。本地通过 `.env` 配置。

[10 家提供商官方入口、免费条件、53 条 route_id 与分级说明](docs/MODELS.md)

### 安全与维护

- [稳定性架构与验收](docs/STABILITY.md) · [安全说明](SECURITY.md) · [Cloudflare 升级与迁移](docs/CLOUDFLARE.md#5-版本更新而不是重新部署)
- 运行 `npm run build`、`npm test`、`npm run test:worker`。这些测试不调用真实模型、不消耗推理额度。
- 更新自己的服务器时保留原地址、访问口令、加密主密钥、D1/KV 及 API 配置；只应用缺失迁移。
- 不公开实例、密钥或访问口令。提供商可能另行记录请求，不能把敏感信息发给免费开发模型。

## English

**Solar Multi-Model MCP** is a private, bring-your-own-key MCP gateway. It supports 53 pinned routes through three default tools: `models_status`, `ask_model`, and `cross_check`. A mobile-friendly solar-system dashboard visualizes real external calls, not ChatGPT internal routing. Use per-route switches, quota information, encrypted write-only Cloudflare key management and call metadata.

Deploy your own Workers Free instance ([guide](docs/CLOUDFLARE.md)) or use [Node.js/Docker/stdio](docs/LOCAL.md). Check your own free-tier eligibility; pricing and model availability change. Free by default; no unauthorized paid fallback or automatic retries. Optional SiliconFlow paid standby requires explicit owner authorization and a shared capped budget; new installations leave it off. The unsigned iOS Developer Preview supports iOS 16+ and requires your own signing.

[AI deployment prompts](docs/AI-DEPLOY.md) · [Model catalog and provider keys](docs/MODELS.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

**Keywords:** MCP server, Model Context Protocol, AI agent, free API, BYOK, Cloudflare Workers, Gemini, DeepSeek, NVIDIA NIM, AMD Token Factory, OpenRouter, Groq, Doubao, Qwen, GLM, LLM monitoring, iOS, 多模型聚合, 免费大模型 API, MCP 实时监控.


### Siri 自适应语音和多模态（可选）

保留原有 Siri 快捷指令，日常一主多专家、复杂任务最多四个免费模型协作；图片、PDF 和短媒体需要单独选择文件及确认发送。Node/Docker 与 Cloudflare Worker 使用同一私有接口，不影响三个普通 MCP 工具。见 [Siri 配置及图片/PDF 快捷指令](docs/SIRI.md)。


### 主力 / 备选及 Siri 管理

监控模型页按实际开关分组：启用的全部进入主力，关闭的移到备选；硅基流动排在前面。分组与星球分页仅用于显示，不等同于已实测健康或修改 MCP 分级。私有管理中心可以设置 Siri 自动调度或自选一个主模型与最多三个协同模型，不影响其他客户端。

首页硅基流动额度卡显示官方控制台余额快照与独立的本 MCP 今日/月费用预估。硅基流动已经停用 `/user/info`，未公布替代接口；必须由本人或获授权的只读控制台检查录入余额，保留显示精度和核对时间。跨北京日期自动标记待更新，不以本地估算冒充官方账户余额。不会自动充值。
