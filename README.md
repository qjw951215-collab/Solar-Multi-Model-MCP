<div align="center">

# SolarOS 1.0 · 太阳系 AI 助手

**正式版 · 自托管多模型 MCP · 自带 API Key（BYOK）**

44 条去重模型路线 · 6 家供应商（完整迁移方案） · 实时监控 · Siri 智能调度 · 官方额度卡片

Self-hosted Model Context Protocol gateway · 53 model routes in the base registry · 44 consolidated routes · Cloudflare Workers / Node.js / Docker

[AI 一键部署](docs/AI-PROMPTS.md) · [Cloudflare 部署](docs/CLOUDFLARE.md) · [模型目录](docs/MODELS.md) · [Siri 配置](docs/SIRI.md) · [额度说明](docs/OFFICIAL-QUOTAS.md) · [设计规范](docs/SOLAR-UI-V1.md) · [English](#english)

[![CI](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

</div>

> **本项目仅提供源码和部署指南，不提供共享服务器、账户或 API Key。** 每位使用者独立部署，使用自己的密钥和额度。新部署的付费授权默认关闭；已授权付费线路可能产生真实费用，不自动充值。

## 正式版亮点

- **真实模型路由**：硅基流动优先，同型号可在验证成功后迁移到 AIHubMix、TackleKey；保留必要的 AMD、NVIDIA、Cloudflare 免费线路。旧 route_id 兼容，不将不同模型替代为同一型号。
- **SolarOS 1.0 控制台**：概览、模型、Siri、额度、记录、设置六个模块；移动端与桌面端自适应，跟随系统深浅模式；模型 Logo、真实调用关系与客户端标识，空闲不显示调用连线。
- **模型管理**：启用即显示在主力，关闭移回备选；配置权限、健康和冷却决定能否实际调用。分组不代表实时推理验证。
- **额度管理**：付费平台使用统一的紧凑余额卡，展开查看官方快照、核对时间与本地使用量；免费额度独立显示，各自重置倒计时位于卡片详情。未公开的官方剩余额度保持未知；可由授权的每日同步更新快照，无需重新部署。
- **Siri 自适应语音**：网页设定自动或自选主模型与最多三位协同模型；简单问题直接回答，复杂问题可多模型交叉验证，仅输出一份成功回答。可选图片/PDF/短媒体接口需要独立授权、原始供应商配置及确认。
- **登录与性能**：iPhone Safari 支持系统密码自动填充，Face ID 由系统负责；Worker 可记住登录 30 天。并行统计、轻量额度首屏、增量刷新、按需 Logo 缓存提升弱网体验。
- **私有安全**：Cloudflare OAuth 2.1 + D1/KV，或 Node.js 24+ / Docker + SQLite；不记录提问、回答或明文 API Key；限流冷却，不自动重试。上游各自的内容处理条款仍适用。

<div align="center"><img src="docs/web-panel-preview.jpg" alt="历史网页管理面板示意" width="340"></div>

> 历史面板截图，合成测试数据，仅作调用可视化示意；当前 UI 以 SolarOS 1.0 为准。动态图不是 ChatGPT 内部路由。

## 模型与供应商

完整去重、同型号迁移方案如下。53 条基础注册路线保留兼容及独立部署选项；硅基流动优先模式合并 9 组后为 44 条，实际可用数取决于用户授权、密钥、迁移验证与健康状态。

| 供应商 | 去重迁移后路线数 | 类型 |
| --- | ---: | --- |
| 硅基流动 SiliconFlow | 12 | 9 按量计费 + 3 固定零价 |
| AIHubMix | 14 | 10 按量计费 + 4 固定零价 |
| TackleKey | 13 | 人民币预付、按量计费 |
| AMD Radeon Cloud | 2 | 个人开发测试共享每日点数 |
| NVIDIA NIM | 2 | 个人免费开发评估，账户限流 |
| Cloudflare Workers AI | 1 | Workers Free 每日共享 Neurons |
| **合计** | **44** | **32 收费 / 7 零价 / 5 免费直连** |

零价仍受供应商规则约束，不承诺永久可用。原始免费供应商可用于尚未完成迁移的独立部署；不会自动启用或替换已验证线路。

[完整基础目录、当前迁移映射及设置](docs/MODELS.md) · [AIHubMix](docs/AIHUBMIX.md) · [TackleKey](docs/TACKLEKEY.md)

## iOS Developer Preview（历史独立客户端）

[⬇️ 下载既有未签名 IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/latest/download/SolarMCP-iOS-beta-unsigned.ipa) · [安装教程](docs/IOS-USER-GUIDE.md)

iOS 16+，需要自行签名。此 IPA 来自原有 Developer Preview 发布，**不是 SolarOS 1.0 新编译的原生正式版**；当前正式版是服务端与 Web 控制台。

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

历史 iOS 0.2.0 Developer Preview（发布页保留原版 IPA） 已通过未签名设备编译、Swift 单元测试、模拟器明暗模式及当时的服务端测试；尚未进行真机签名安装或全新账户部署验证。App 连接旧/新版服务的要求见 [iOS 教程](docs/IOS-USER-GUIDE.md)。

## 接入与使用

以下是每个独立部署的地址模板，不是项目作者的服务地址：

| 用途 | 地址 |
| --- | --- |
| 私人 MCP | `https://YOUR-WORKER/mcp` |
| 调用监控 | `https://YOUR-WORKER/monitor` |
| 密钥管理 | `https://YOUR-WORKER/setup` |
| 可选 Siri 快捷指令 | `https://YOUR-WORKER/api/siri` |

本地默认 `http://127.0.0.1:8787`，支持 Bearer 或 stdio。远程 Worker 使用 OAuth；连接客户端须确认支持自定义 MCP。

[ChatGPT 接入](docs/CHATGPT.md) · [豆包工作电脑版](docs/DOUBAO-DESKTOP.md) · [本地配置](docs/LOCAL.md)

| 默认工具 | 示例 |
| --- | --- |
| `models_status` | `{"include_disabled":true}`：只读查看配置、启用、健康和本地计量 |
| `ask_model` | `{"model":"sf_qwen3_8b","prompt":"你好"}`：指定单条已授权路线 |
| `cross_check` | `{"prompt":"非敏感问题","max_models":2}`：2–3 个合适模型交叉验证 |

调用前检查实际状态。显式选择或已授权自动路由至付费模型可能扣费，免费型号也可能限流。

## API 配置与费用保护

1. 使用自己的 Cloudflare / 本地环境，生成独立的 MCP 访问口令、加密密钥，以及可选 Siri 口令。
2. Worker 在 `/setup` 管理 API 密钥；本地通过 `.env`。先核实官方条款、余额、免费条件和费用授权，再启用模型。
3. 如需完整优化方案，启用 `SOLAR_SF_PRIORITY=paid` 并明确确认硅基流动付费；AIHubMix、TackleKey 必须逐组验证准确同型号后迁移，不能默认信任目录。
4. Worker 当前模板 `SOLAR_LOCAL_QUOTAS=off` 仅计量，没有本地限额；移除该变量恢复本地保护。任何付费授权都必须理解上游实际收费。免费托管不等同免费推理。
5. 余额卡使用官方 API 或本人授权的控制台快照；本地用量估算不等于官方余额。跨日旧快照标记待更新，无自动充值。

## 安全与维护

- 只使用自己的独立部署；不要公开实际服务地址及密钥。
- `npm run build`、`npm test`、`npm run test:worker` 为无真实推理的验证；不要把模拟测试当作实际模型调用成功。
- 保留原地址、访问口令、加密密钥、D1/KV 与 API 配置，升级只应用缺失迁移。
- [安全说明](SECURITY.md) · [部署与升级](docs/CLOUDFLARE.md) · [稳定性架构](docs/STABILITY.md) · [统一设计规范](docs/SOLAR-UI-V1.md)

## English

**SolarOS 1.0** is a private, self-hosted BYOK MCP gateway. The base registry has 53 model routes; a fully authorized consolidation profile has 44 routes across six providers (SiliconFlow, AIHubMix, TackleKey, AMD, NVIDIA and Cloudflare). Your deployment may differ. Choose your own accounts and credentials; no shared hosted endpoint is provided.

The responsive dashboard supports system light/dark mode, real call topology, model toggles, Siri routing, official balance snapshots with clear timestamps, and native iPhone password autofill. Paid inference requires owner authorization; the shipped Worker template uses usage-only local accounting, not a spending cap. No automatic top-ups. Unknown official limits remain unknown. The existing unsigned iOS Developer Preview is a separate historical release, not a new 1.0 app.

[Deployment](docs/AI-DEPLOY.md) · [Model catalog](docs/MODELS.md) · [Siri](docs/SIRI.md) · [Official quotas](docs/OFFICIAL-QUOTAS.md) · [MIT](LICENSE)
