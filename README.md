<div align="center">

# 🪐 Solar Multi-Model MCP
**v2.2.0-dev 源码 · 稳定性重构 · 多模型 MCP 聚合助手 · 太阳系实时调用监控**

Bring your own API keys · Cloudflare Workers Free · Self-hosted MCP · Native iOS Developer Preview · Real-time quota dashboard

**一个私人 AI 星系，统一管理 36 个模型入口；免费额度优先，自己的服务器与密钥，手机也能使用。**

**Own your AI gateway. Connect 36 model/provider routes with BYOK, free-tier safeguards and real-time usage monitoring.**

## [⬇️ 直接下载 iPhone IPA / Download IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/download/v2.1.0/SolarMCP-iOS-beta-unsigned.ipa)

**v2.1.0 · iOS 16+ · Developer Preview（需自行签名）**

[![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=node.js)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/MCP-Model%20Context%20Protocol-171c2c)](https://modelcontextprotocol.io/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker)](https://www.docker.com/)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Tests](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/actions/workflows/ci.yml)

[iOS 使用教程](docs/IOS-USER-GUIDE.md) · [AI 一键部署](docs/AI-PROMPTS.md) · [MCP 接入 GPT](docs/CHATGPT.md) · [Cloudflare 部署](docs/CLOUDFLARE.md) · [English](#english)

</div>

![精简太阳系监控界面实测预览](docs/web-panel-preview.jpg)

> 新版网页为 390px 手机视口实际浏览器截图，使用合成测试数据，不含任何用户真实调用记录；正式网页首次使用没有调用记录，不生成虚假数据。监控的是本 MCP 的外部模型调用，不是 GPT 内部模型路由。

### 原生 iPhone 客户端 · Native iOS Developer Preview

![iPhone 17 Pro 实际模拟器截图：原生会话和太阳系监控的浅色、深色模式](docs/ios-appearance-preview.jpg)

以上为 iPhone 17 Pro / iOS 26.5 实际模拟器截图，模型为无网络调用的预览样例；iOS 16+ Developer Preview 无签名测试包需自行签名，暂无真机及全新账户真实部署验证。36 个模型入口，六款 Cloudflare Workers Free 可在 App 新部署后自动绑定；其他模型须使用自己的合规免费密钥。

## 🚀 三平台一键部署（不会搭服务器也可以）

打开你常用的 AI，复制对应提示词。AI 在已有执行工具与授权的情况下为你部署自己的 Cloudflare Workers Free；只有普通聊天能力时按步骤指导。

| 平台 | 点击打开并一键复制 |
| --- | --- |
| ChatGPT / GPT | [GPT 专用提示词](docs/prompts/GPT.md) |
| 豆包工作 | [豆包专用提示词](docs/prompts/DOUBAO.md) |
| DeepSeek | [DeepSeek 专用提示词](docs/prompts/DEEPSEEK.md) |

[三平台教程总入口](docs/AI-PROMPTS.md) · [通用中英文部署规范](docs/AI-DEPLOY.md)

部署成功后，直接用自己的 MCP 地址和访问口令登录 Solar iOS App，或者按需接入 GPT/豆包等支持的客户端。不需要使用作者的服务器。

## iOS 客户端怎么登录？先找到自己的 MCP 地址

[下载、签名安装、登录和自动部署完整中文教程](docs/IOS-USER-GUIDE.md)。

如果已有自己的 Solar MCP 服务器，在 Cloudflare Workers 控制台复制自己 Worker 的 HTTPS 地址，末尾加上 `/mcp`。也可以将自己原监控网页末尾的 `/monitor` 改成 `/mcp`。

```text
https://<你的 Worker 名称>.<你的 Workers 子域>.workers.dev/mcp
```

在 App 中输入实际地址和部署时设置的 MCP 访问口令。**还没有服务器的用户请先使用 App 的自动部署功能**，完成后直接从「服务器」页复制专属 MCP 地址。不使用作者的服务器或密钥。

## 功能 / Features

用自己的 API Key，将 Gemini、DeepSeek、NVIDIA Nemotron、Groq、智谱、豆包、Gemma、Qwen、GPT-OSS 等接入同一个 MCP，选择模型进行独立分析和交叉验证。
- 8 家提供商可管理（智谱直连密钥保留备用）、36 个固定模型/提供商路由，默认仅 3 个核心工具、5 条 stable 候选路由（仍须免费确认）。
- 官方直连优先；OpenRouter 固定免费模型，检查零美元限额、免费目录和端点健康。无付费回退、自动重试或联网搜索。
- 精简太阳系视图，默认显示 5 个主力模型及实时活动，概要只展示最新一条调用；其他模型和记录在独立标签页，查看耗时、Token、费用与最近 7 天历史。每 2.5 秒刷新。
- 免费额度面板：AMD 实时日点数及已用 Token、OpenRouter 实时日请求余额；豆包 40 万累计硬上限（非剩余余额）、Cloudflare 10,000 Neurons 日上限；Google、Groq 等提供官方额度入口。未报告的余额显示未知，不拿本地统计冒充账户余额。每 2 分钟只读刷新，也可手动刷新，不发起推理。
- 单用户独立实例；Worker D1 / 本机 SQLite 记录元数据，不记录问题、答案或密钥。Worker 网页提供独立加密密钥管理。
- HTTP MCP 与 stdio 桥接，Node.js 24 / Docker 自托管。未附送任何密钥，也不承诺第三方永久免费。

## 首装推荐：3 个核心工具 + stable

默认 `MCP_ENABLED_TIERS=stable`，`MCP_LEGACY_PER_MODEL_TOOLS=false`。36 条路由仍保留，只有以下 5 条 stable 候选可调用；并不表示已配置或保证长期免费：

| route_id | 提供商 | 模型 |
|---|---|---|
| gemini | gemini | Gemini Flash-Lite |
| nim_bolt | nvidia | NVIDIA NIM Bolt E4B（需开发者账号验证） |
| qwen_38 | groq | Qwen 3.8 |
| gpt_oss_20b | groq | GPT-OSS 20B |
| cf_llama_33 | cloudflare | Llama 3.3 70B |

- `models_status({include_disabled:true})`：查看全部路由、tier、免费确认、冷却及配额说明，不发起推理或额外上游探针。
- `ask_model({model:"gemini",provider:"gemini",prompt:"非敏感测试问题"})`：单次指定路由；model 可用 route_id 或无歧义的官方模型 ID，provider 使用 provider_id。
- `cross_check({prompt:"非敏感问题",targets:["gemini","qwen_38"],max_models:2})`：并发仅 2–3 家各不相同且可用的 stable 提供商，不足两家则拒绝，绝不重试或回退。

如需其他模型，明确将 `MCP_ENABLED_TIERS` 改为 `stable,flaky` 或 `all`（无效值拒绝全部路由）；flaky 包含共享点数/易限流路由，experimental 包含一次性或实验入口。修改 Node .env 后重启，Worker 在 Settings → Variables 中设置同名变量。网页对未允许路由显示 disabled_by_tier 对应的「分级未启用」。其他路由不会因 tier 启用而自动授权付费。旧客户端需要 `MCP_LEGACY_PER_MODEL_TOOLS=true`，旧 36 个 *_ask 按启用分级曝光；历史两种状态方法也可兼容直接调用。设为 all 且打开兼容开关时工具列表为 39 项（3+36）。

**iOS Developer Preview**：上方 IPA 是已发布 v2.1.0 的无签名预览，尚非新版三工具客户端。连接新版服务器时若需旧模型调用，请开启上述兼容开关，只启用自己允许的 tier。App 内嵌部署包仍是 v2.1.0；建议按本 README 用最新版源码部署服务器，再用预览 App 连接。

### Web 管理面板
首页以 GPT/MCP 为太阳，仅显示主力行星、真实活动模型和上一实际调用模型（最多 8 颗）；实时调用亮起动态实线，空闲时显示清晰标注的历史虚线（非 GPT 内部路由），额度、模型和记录分开查看。模型页可搜索，并逐个启停；关闭模型不删除密钥、历史或冷却状态。启用默认分级之外的单个模型需要确认，**仅该路由**被明确加入允许范围，其他同级模型仍保持原状态。任何模型仍须通过原有 Key、免费条件及冷却检查。管理中心提供专属 MCP 地址复制、API 密钥管理入口、旧版工具兼容开关和退出登录。Cloudflare 的密钥继续加密保存在 D1；本地版从自己的 .env 管理密钥。网页操作需登录和同源校验，路由及兼容开关保存在 SQLite/D1，重启不丢失。升级 Worker 时先应用 `drizzle/0003_route_preferences.sql`。

### 自动冷却与手动冒烟

SQLite 与 D1 共用 route_health，仅保存路由 ID、失败次数、HTTP 状态和时间。429 冷却 10 分钟；401/403 冷却 6 小时；404 冷却 24 小时；5xx/网络错误连续三次冷却 30 分钟。成功清零，冷却期完全拦截，不自动探针或重试。D1 原有实例升级前应用 `drizzle/0002_route_health.sql`（SQLite 启动自动迁移）。数据库不可用时拒绝新的推理，以免绕过冷却。

可选真实冒烟（仅维护者手工执行，使用自身已确认免费额度）：

```bash
npm run smoke:live -- --confirm-live
```

脚本仅调用已配置、允许且不在冷却中的 stable 路由，每条一次，输出上限 8 tokens；报告状态、延迟，不输出答案、提示词或密钥。不进入 CI。

## 快速部署

### AI 一键部署（推荐）

将下面的提示词复制给可操作部署平台的 AI，稍后按提示在自己的安全页面填入密钥：

```text
请读取 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/blob/main/docs/AI-DEPLOY.md 的最新版完整部署提示词，按其要求实际部署我的私人 Cloudflare Workers Free 版 Solar MCP，包含 OAuth MCP、太阳系监控、免费额度面板和加密 API 管理。只用我自己的账户、API Key、数据库，不绑卡、不充值、不升级；完成测试后交付我自己的 /mcp、/monitor、/setup 地址。需要我验证或密钥录入时再让我操作，不泄露密钥，不用作者的私人服务。
```

[完整中英文一键部署提示词与常用测试/升级提示词](docs/AI-DEPLOY.md)

### 豆包工作电脑版（私人连接器）

使用自己的 HTTPS /mcp 地址，通过标准 OAuth 连接；也可用官方个人插件流程。客户端实际兼容性需验收，不保证手机端支持。[安装教程和一键安装提示词](docs/DOUBAO-DESKTOP.md)。

### 本机 Node.js 24+（不需要远程接入时）

```bash
git clone https://github.com/qjw951215-collab/Solar-Multi-Model-MCP.git
cd Solar-Multi-Model-MCP
cp .env.example .env
chmod 600 .env
# 生成自己的访问口令，在私密 .env 中设置 MCP_ACCESS_TOKEN
openssl rand -hex 32
# 使用安全编辑器填写自己的 API Key 和已验证的确认变量
npm ci
npm run build
npm test
npm start
```

监控： http://127.0.0.1:8787/monitor （输入自己的 MCP_ACCESS_TOKEN）
MCP： http://127.0.0.1:8787/mcp

### Docker Compose
配置好 .env 后：

```bash
docker compose up -d --build
docker compose ps
```

默认只绑定本机；命名卷保存记录。远程部署须配置 HTTPS 私有反向代理，COOKIE_SECURE=true。Docker 配方已附，未宣称已在每种主机验证。

### Cloudflare Workers 独立免费部署（推荐远程接入）

使用自有 Cloudflare 账号，结合 GitHub 自动部署、D1 持久数据库、KV OAuth 状态和私有密钥。提供独立 HTTPS 网站、网页内 API 管理（写入加密密钥、提供商启用/停用、恢复原部署密钥）以及 OAuth 2.1 认证的 MCP 入口。详见 [完整部署指南](docs/CLOUDFLARE.md)。

## API 配置

所有 API Key 自行申请；确认项默认 false。核实服务商免费账户及额度后才启用。
| 服务商 / 申请 API key | 环境变量 | 免费启用条件 |
|---|---|---|
| [Google AI Studio](https://aistudio.google.com/api-keys) | GEMINI_API_KEY | GEMINI_FREE_TIER_CONFIRMED=true（未绑定计费） |
| [火山方舟](https://console.volcengine.com/ark) | ARK_API_KEY | ARK_FREE_ONLY_CONFIRMED=true（真实安心体验模式）或 ARK_LIMIT_400000_CONFIRMED=true（真实累计 40万 Token 硬限额和足够免费额度） |
| [AMD Token Factory](https://developer.amd.com.cn/radeon/tokenfactory) | AMD_API_KEY | AMD_FREE_TIER_CONFIRMED=true；须确认仅本人非生产开发测试，禁止分享密钥/公开网关，不发送个人或机密信息；每日免费点数重置，无付费回退。 |
| [OpenRouter](https://openrouter.ai/settings/keys) | OPENROUTER_API_KEY | OPENROUTER_EXPANDED_FREE_CONFIRMED=true，key 限额严格 $0；NVIDIA 另设 NVIDIA_TRIAL_TERMS_CONFIRMED=true（自行核实同意条款） |
| [NVIDIA NIM](https://build.nvidia.com/nvidia/nemotron-3.5-bolt-e4b) | NVIDIA_API_KEY | NVIDIA_DIRECT_FREE_CONFIRMED=true；免费的 Developer Program 会员仅本人非生产开发评估。使用官方免费端点，禁止付费、共享、敏感资料。 |
| [Z.ai](https://z.ai/manage-apikey/apikey-list) | ZAI_API_KEY | ZAI_FREE_TIER_CONFIRMED=true（固定免费模型、关闭自动充值） |
| [Groq](https://console.groq.com/keys) | GROQ_API_KEY | GROQ_FREE_TIER_CONFIRMED=true（Free 计划，不升级） |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) | CLOUDFLARE_ACCOUNT_ID、CLOUDFLARE_API_TOKEN | CLOUDFLARE_FREE_TIER_CONFIRMED=true；确认 Workers Free 当前套餐为 $0，每日共享 10000 Neurons。只用限定账户的 Workers AI API token，不绑定卡、不开通付费计划。 |

直接 API 的免费确认依赖自己的账户真实免费保护，不是实时账单核验。上游价格和配额可能变化，不能确认则禁用。ChatGPT 客户端使用额度是独立问题。

### 模型入口（括号内为旧工具名称；新版使用去掉 _ask 的 route_id）
| 路径 | 模型 / 工具 |
|---|---|
| Google | Gemini 3.5 Flash-Lite (gemini_ask)、Gemma 4 26B (gemma_26_ask)、Gemini Helium (gemini_helium_ask)、Gemini Hydrogen (gemini_hydrogen_ask) |
| 火山方舟 | Coze 2.2 Turbo 豆包系列 (doubao_ask) |
| Z.ai | 原直连密钥保留备用，当前无模型使用 |
| Groq | Qwen 3.8 27B (qwen_38_ask)、GPT-OSS 120B (gpt_oss_120b_ask)、GPT-OSS 20B (gpt_oss_20b_ask) |
| Cloudflare Workers AI | Llama 3.3 70B (cf_llama_33_ask)、Mistral Small 3.1 24B (cf_mistral_small_ask)、Qwen 2.5 Coder 32B (cf_qwen_coder_ask)、GLM 4.7 Flash (glm_47_flash_ask)、Llama 4 Scout (cf_llama4_ask)、IBM Granite 4.0 H Micro (cf_granite_ask) |
| AMD Radeon Cloud | DeepSeek V4.1 Flash (deepseek_ask)、Gemma 4 31B (gemma_4_ask)、GLM 5.3 Flash (amd_glm_53_flash_ask)、Qwen4 35B (amd_qwen4_ask)、Qwen3.8 Flash Next (amd_qwen_flash_ask)、MiMo V2.6 Flash (amd_mimo_ask)、Hy4.1 Flash (amd_hy_ask)、Muse Glimmer 1.5 30B (amd_muse_ask) |
| NVIDIA NIM 官方直连 | Bolt E4B (nim_bolt_ask)、Ultra (nim_ultra_ask)、Lightning (nim_lightning_ask)、Super VL (nim_super_vl_ask)、Nano Omni (nim_nano_omni_ask) |
| OpenRouter | Nemotron Ultra (nemotron_ultra_ask)、Lightning (nemotron_lightning_ask)、Super VL (nemotron_super_vl_ask)、Nano Omni (nemotron_nano_omni_ask)、GLM 5.3 (glm_53_ask)、INTELLECT-4 (intellect_4_ask)、Particle-1 (particle_1_ask)、Flint 1.1 (flint_11_ask)、LFM3 (liquid_lfm3_ask) |

AMD [Token Factory 条款](https://amd-aim.github.io/radeon-cloud-docs/api/terms/)：一人一密钥、禁止转售或向第三方开放，私人开发测试专用，非生产服务；提供方可能短期记录请求与生成内容。公共仓库仅提供 BYOK 源码，不共享任何密钥。

GLM 5.3 Flash 是独立轻快版本，非 GLM 5.3 完整模型；后者目前仍仅允许经过 OpenRouter 零价检查的固定端点。NVIDIA NIM 官方新版提供 5 个独立免费开发入口，Bolt E4B 是新增模型；Ultra、Lightning、Super VL、Nano Omni 是已有模型的直接替代线路，保留原 OpenRouter 工具且不自动切换。NVIDIA [开发者计划](https://developer.nvidia.com/nim) 允许会员在开发测试中使用官方免费端点，并不保证每款模型永久可用或不限流；[条款](https://build.nvidia.com/api-catalog-terms)。

豆包方舟[免费推理额度](https://docs.volcengine.com/docs/ark/free-inference-quota?lang=zh)是一次性试用，不是每日重置；[扣子 API](https://docs.coze.cn/developer_guides_coze_api_overview)个人免费版也只有累计 500 次。保留原账户的真实免费额度保护，不购买、不共享调用数据换额度，不重置累计上限。

新增 9 个模型复用已有三个免费账户：[AMD Token Factory](https://amd-aim.github.io/radeon-cloud-docs/models/overview/) 共享每日免费点数，新入口每次请求先核对官方模型目录与免费日点数硬限额；[Google AI Studio 免费层](https://aistudio.google.com/docs/pricing)提供 Helium、Hydrogen，严禁开启收费工具；[Cloudflare Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/)共享每日 10,000 Neurons。不同入口不会增加账户的免费额度。AMD 官方 [使用量文档](https://amd-aim.github.io/radeon-cloud-docs/api/usage/) 明确 _usd 字段实际为非货币点数，目录 free=false 并不改变 Token Factory [免费条款](https://amd-aim.github.io/radeon-cloud-docs/api/terms/)；新线路同时核验目录、点数计价和每日余额，未知或不足即停止。

入口不代表始终可用。上游下架、限流或非免费均直接停止，AMD Token Factory 模型属实验性，可能下架或限流。模型接口仅接收文本。

## MCP 客户端接入

支持 Streamable HTTP 且支持设置 header 的客户端：连接自己的 /mcp URL，Authorization: Bearer <自己的访问口令>。不要公开口令。

支持 stdio 的客户（示例，按客户端和项目实际绝对路径调整）：

```json
{
  "mcpServers": {
    "solar-mcp": {
      "command": "node",
      "args": ["--env-file=/absolute/path/Solar-Multi-Model-MCP/.env", "/absolute/path/Solar-Multi-Model-MCP/stdio.mjs"]
    }
  }
}
```

保持 HTTP 服务运行，stdio 桥接同一实例，使网页同步记录。本地 Node/Docker 版仅支持 Bearer 和 stdio；Cloudflare Workers 独立版支持 OAuth 2.1；若 ChatGPT 账号有自定义 MCP 权限，直接通过 [ChatGPT 连接教程](docs/CHATGPT.md) 使用自己的 HTTPS /mcp 端点。不要把无鉴权端点公开，不保证各套餐均支持自定义 MCP。

先调用 `models_status`（不访问外部 API），然后经用户同意使用 `ask_model` / `cross_check`。

## 测试与维护

```bash
npm run build
npm test
npm run test:worker
```

当前源码（2.2.0-dev）含 116 项路由分级、参数校验、熔断和安全回归自动化测试与 Worker 集成测试；模拟测试不消耗模型额度，涵盖免费拦截、授权、SQLite/D1、监控、密钥隔离及 stdio。维护者已真实验证 AMD DeepSeek 返回 MCP_OK，单次测试报告 $0；其他账号和模型仍需自己验证。源代码：lib/gemini-mcp.mjs 适配模型，lib/mcp-monitor.mjs 记录元数据，server.mjs 鉴权和 HTTP，stdio.mjs 桥接，web/ 响应式 React/SVG 网页。密钥及数据库不提交。

上游改价或下架时请重新核实再启用。欢迎 Star / Fork 和不含私人信息的兼容反馈。

## English

**Solar Multi-Model MCP** is a bring-your-own-key MCP server with a solar-system visualization of real external model invocations. Current source recommends a private Cloudflare Worker with OAuth and encrypted write-only web key setup. Use your own Google AI Studio, Volcengine Ark, OpenRouter, NVIDIA NIM, Z.ai, Groq, AMD Radeon Cloud or Cloudflare Workers AI free-tier credentials. No billing enablement, paid fallback or auto-retries. There are 36 model/provider entry points (32 distinct models) and 3 default tools; upstream availability and prices change, so no perpetual-free guarantee. The owner-only quota panel reads live AMD points and OpenRouter daily requests; other providers show verified limits or links instead of invented balances. It does not inspect GPT internal routing.

Quick start: clone, copy .env.example to private .env, set a strong MCP_ACCESS_TOKEN and verified free-tier flags, run npm ci, npm run build, npm test and npm start. Dashboard: http://127.0.0.1:8787/monitor. MCP: http://127.0.0.1:8787/mcp with Bearer authentication. A stdio bridge, Docker Compose and OAuth-protected Cloudflare Workers deployment are included. Keep localhost by default; require authenticated HTTPS for remote hosting. Clients requiring OAuth need a supported authentication integration. Read [AI deployment prompt](docs/AI-DEPLOY.md) and [security](SECURITY.md). No prompts or answers in monitoring logs; Cloudflare web-managed API credentials are separately encrypted at rest in a dedicated D1 settings table and never returned to the browser or MCP clients.

**Keywords:** Model Context Protocol, MCP server, AI agent, multi-model AI assistant, free API, BYOK, Gemini, DeepSeek, NVIDIA Nemotron, NVIDIA NIM, AMD Radeon Cloud, Token Factory, OpenRouter, Groq, Zhipu GLM, Doubao, Volcengine Ark, Qwen, Gemma, GPT-OSS, LLM observability, solar dashboard, real-time monitoring, self-hosted, Docker, 多模型聚合, 免费大模型 API, AI 一键部署, MCP 实时监控, 太阳系可视化.
