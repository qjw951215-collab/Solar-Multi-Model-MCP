<div align="center">

# SolarOS 1.6 · 太阳系 AI 助手

**正式版 · 自托管多模型 MCP · 自带 API Key（BYOK）**

43 条付费模型路线 · 3 家供应商（完整迁移方案） · 实时监控 · Siri 智能调度 · 官方额度卡片

Self-hosted Model Context Protocol gateway · 57 model routes in the base registry · 43 paid routes · Cloudflare Workers / Node.js / Docker

[AI 一键部署](docs/AI-PROMPTS.md) · [Cloudflare 部署](docs/CLOUDFLARE.md) · [模型目录](docs/MODELS.md) · [Siri 配置](docs/SIRI.md) · [额度说明](docs/OFFICIAL-QUOTAS.md) · [设计规范](docs/SOLAR-UI-V1.md) · [English](#english)

[![CI](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

</div>

> **本项目仅提供源码和部署指南，不提供共享服务器、账户或 API Key。** 每位使用者独立部署，使用自己的密钥和额度。新部署的付费授权默认关闭；已授权付费线路可能产生真实费用，不自动充值。

## 公开自助部署 · 使用自己的 API（无需编程）

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP)

1. 点击按钮，登录自己的 Cloudflare Free 与 GitHub 账户，创建自己的 Worker、D1 和 KV。
2. 按向导填写两个独立随机密钥，保留默认部署命令，点击部署。
3. 打开属于自己的 `https://你的域名/monitor`，登录后在 `/setup` 添加自己的模型 API Key。

[三步图文式操作说明](docs/CLOUDFLARE.md) · [接入 ChatGPT](docs/CHATGPT.md) · [本地 Node/Docker](docs/LOCAL.md)

**公开版与个人私有实例是什么关系？**

| | 公开自助部署（新用户） | 已存在的独立维护实例（维护者） |
| --- | --- | --- |
| 源码 | 同一公开源码，按需自行部署 | 同一核心源码 |
| 服务器、网址、D1 / KV | 完全属于部署者自己的 Cloudflare 账户 | 单独的私有基础设施，不在本仓库分发 |
| 模型密钥、额度 | 部署者自己配置、自己承担费用 | 独立账户和私有密钥，不会供公开用户调用 |
| 部署方式 | 官方按钮 / `npm run deploy` | 现有自定义维护流程（`npm run deploy:worker`） |

本仓库只提供公共源码和部署工具。公开部署不会连接、访问或消费维护者的账户和额度。公共仓库中不提供任何个人服务 URL、密钥、资源 ID 或共享账户。

免费服务器不等于免费模型；没有第三方模型账户或授权时，仅可查看控制台，不保证所有模型可以调用。无需付费 AI 会员部署，具体 MCP 客户端功能以该客户端支持范围为准。

## 正式版亮点

- **真实模型路由**：独立部署可选原免费路线；三家付费模式按任务本地选模：硅基流动与 TackleKey 是主力，明确失败（401/402/404/429）时按顺序切换另一主力，最后才用 AIHubMix。每个供应商最多一次；超时、5xx 或无法确认扣费的异常不自动重复发送。点名模型只使用已验证的同版本备用，AIHubMix 独有型号仍可直接点名。旧 route_id 兼容，不将不同模型替代为同一型号。
- **SolarOS 1.6 控制台**：首页、模型、任务（含 Siri）、余额、历史五个底部菜单，右上角统一设置入口；移动端与桌面端自适应，跟随系统深浅模式；潮光剧场视觉系统（丁香暮色 / 墨海极光，潮线品牌图像）；首页点击「已启用」「已验证可用」「待处理」分别进入独立筛选页面，显示模型开发者、API 平台、原因与冷却状态，可直接查看详情；支持返回、深层链接及浏览器前进后退；已关闭模型不计入，不会触发推理；模型 Logo、真实调用关系与客户端标识，空闲不显示调用连线。
- **模型管理**：启用即显示在主力，关闭移回备选；配置权限、健康和冷却决定能否实际调用。分组不代表实时推理验证。
- **额度管理**：付费平台使用统一的紧凑余额卡，展开查看官方快照、核对时间与本地使用量；免费额度独立显示，各自重置倒计时位于卡片详情。未公开的官方剩余额度保持未知；AIHubMix、TackleKey 可选真实账户余额后台同步（默认关闭，需授权核验）；硅基流动保留每日官方快照，无需每天重新部署。
- **Siri 自适应语音**：网页设定自动或自选主模型与最多三位协同模型；简单问题直接回答，复杂问题可多模型交叉验证，仅输出一份成功回答。图片支持自动选择单条已验证媒体线路；Sonnet 5.6 图片输入需要对应平台独立验证。PDF/短媒体仍由 Gemini 处理；明确同意后才发送媒体，失败不复送。
- **登录与性能**：iPhone Safari 支持系统密码自动填充，Face ID 由系统负责；Worker 可记住登录 30 天。并行统计、轻量额度首屏、增量刷新、按需 Logo 缓存提升弱网体验。
- **私有安全**：Cloudflare OAuth 2.1 + D1/KV，或 Node.js 24+ / Docker + SQLite；不记录提问、回答或明文 API Key；限流冷却，明确拒绝时才允许上述有限备援。上游各自的内容处理条款仍适用。

<div align="center"><img src="docs/web-panel-preview.jpg" alt="历史网页管理面板示意" width="340"></div>

> 历史面板截图，合成测试数据，仅作调用可视化示意；当前 UI 以 SolarOS 1.6 为准。动态图不是 ChatGPT 内部路由。

## 模型与供应商

基础注册表包含 57 条路线。付费部署使用硅基流动 9 款、TackleKey 21 款、AIHubMix 13 款。四款 Claude 使用 AIHubMix 同版本备份，合并显示为四条路线。实际可用性取决于账户权限和测试结果。

开启三家付费模式后，自动文字选模以 Sonnet 5.6 为通用主力；普通编程优先 Kimi K2.7 Code、复杂编程及专业分析优先 Opus 5.6、智能体及复杂推理优先 Fable 5.2；数学、商业、长文分别优先 DeepSeek V4 Pro、GLM 5.3、Qwen3.8 27B。翻译先考虑 Qwen3.8，Hy4.1 Flash 恢复健康后优先；Siri 简单语音优先 Haiku 5.5。本文分类只使用本地轻量规则，不额外调用模型。自动选择跳过未验证目录、冷却及有失败记录的路线，保留明确点名、Siri 自定义和媒体授权设置。不同任务的选择不是能力或延迟保证。

[完整基础目录、当前迁移映射及设置](docs/MODELS.md) · [AIHubMix](docs/AIHUBMIX.md) · [TackleKey](docs/TACKLEKEY.md)

## 快速部署

### 可选：让 AI 协助搭建

有实际网页/终端权限的 AI 才能代为执行；普通聊天可逐步指导。只用自己的 GitHub 和 Cloudflare 账号。

| 选择 | 复制部署提示词 |
| --- | --- |
| ChatGPT / GPT | [GPT](docs/prompts/GPT.md) |
| 豆包工作电脑版 | [豆包](docs/prompts/DOUBAO.md) |
| DeepSeek | [DeepSeek](docs/prompts/DEEPSEEK.md) |

[三平台部署总入口](docs/AI-PROMPTS.md) · [通用中英文提示词](docs/AI-DEPLOY.md)

### 可选：手动或本地部署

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

## 接入与使用

以下是每个独立部署的地址模板，不是项目作者的服务地址：

| 用途 | 地址 |
| --- | --- |
| 私人 MCP | `https://YOUR-WORKER/mcp` |
| 调用监控 | `https://YOUR-WORKER/monitor` |
| 密钥管理 | `https://YOUR-WORKER/setup` |
| 可选 Siri 快捷指令 | `https://YOUR-WORKER/api/siri` |

本地默认 `http://127.0.0.1:8787`，支持 Bearer 或 stdio。远程 Worker 使用 OAuth；连接客户端须确认支持自定义 MCP。

**iPhone 与移动设备**：直接在 Safari 打开自己的 `/monitor`，使用部署时生成的访问口令安全登录。支持系统密码自动填充（Face ID 由系统负责）与自适应界面，无需安装额外客户端或重新部署。Siri 的配置请见 [快捷指令教程](docs/SIRI.md)。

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
4. 公开部署脚本默认保留本地保护，不开启仅付费路线。已有维护者自定义部署配置不变；其 `SOLAR_LOCAL_QUOTAS=off` 仅计量。任何付费授权都必须理解上游实际收费。免费托管不等同免费推理。
5. 余额卡使用官方 API 或本人授权的控制台快照；本地用量估算不等于官方余额。跨日旧快照标记待更新，无自动充值。
   - 可选账户余额同步（默认关闭）：实际模型请求结束后在后台读取该供应商官方余额，额度页完整读取时也可更新。每个供应商至少间隔 10 秒，突发调用合并为一次后续读取，失败保留旧快照，不调用额外模型、不自动充值。硅基流动现无确认的替代官方余额 API，继续保留原快照方案。
   - AIHubMix：仅在所有者明确授权并用官方控制台核对现有管理 Key 后，服务器配置 Secret `AIHUBMIX_MANAGEMENT_KEY` 和 `SOLAR_AIHUBMIX_BALANCE_SYNC=true`。管理 Key 权限超出余额查询；仅访问官方 [只读账户接口](https://docs.aihubmix.com/cn/api/Cli)，不用于创建、修改或删除密钥。不要用普通推理 Key 替代。
   - TackleKey：仅在已有 Key 开启「允许查询用户额度」且所有者授权时，配置 `SOLAR_TACKLEKEY_BALANCE_SYNC=true`。读取 [New API 账户额度](https://docs.newapi.pro/en/docs/api/management/token-management/usage-token-get) 的 `user_quota.total_available`，按 TackleKey 官方状态提供的额度单位和人民币显示汇率换算，不使用 Key 自身余额。未确认前不要停用每日官方余额核对。
   - 启用后核验：已登录的所有者打开「余额」，点击「刷新」触发原有认证保护的 GET /api/quotas 完整读取；仅查看返回的对应供应商官方快照 source=official_api、checkedAt 和账户余额。将金额与该供应商官方钱包核对，不能只核对 Key 余额。不需要模型测试。若失败或无法核对钱包，停用开关，保留原官方记录，继续每日核对。余额页打开且可见时每 10 秒只读服务器快照，不重复查询供应商；暂停或离开页面会停止快照轮询。


## 安全与维护

- 只使用自己的独立部署；不要公开实际服务地址及密钥。
- `npm run build`、`npm test`、`npm run test:worker` 为无真实推理的验证；不要把模拟测试当作实际模型调用成功。
- 保留原地址、访问口令、加密密钥、D1/KV 与 API 配置，升级只应用缺失迁移。
- [安全说明](SECURITY.md) · [部署与升级](docs/CLOUDFLARE.md) · [稳定性架构](docs/STABILITY.md) · [统一设计规范](docs/SOLAR-UI-V1.md)

## English

**SolarOS 1.6** is a private, self-hosted BYOK MCP gateway. The base registry has 57 model routes; a fully authorized consolidation profile has 43 paid routes across SiliconFlow, AIHubMix and TackleKey. Your deployment may differ. Choose your own accounts and credentials; no shared hosted endpoint is provided.

The responsive dashboard supports system light/dark mode, real call topology, model toggles, Siri routing, official balance snapshots with clear timestamps, and iPhone Safari password autofill. Paid inference requires owner authorization; the public deployment script enables local safeguards; existing custom installations may use usage-only accounting. No automatic top-ups. Unknown official limits remain unknown.

[Deployment](docs/AI-DEPLOY.md) · [Model catalog](docs/MODELS.md) · [Siri](docs/SIRI.md) · [Official quotas](docs/OFFICIAL-QUOTAS.md) · [MIT](LICENSE)
