# 模型目录与 API 配置 / Model catalog

## SolarOS 1.0 完整迁移方案（44 条 / 6 家）

硅基流动优先模式合并 9 组同款，保留 44 个逻辑入口。以下表格由基础路由及公开的 `lib/aihubmix.mjs`、`lib/tacklekey.mjs` 同型号迁移映射整理，表示所有适用迁移均验证并获授权后的目标配置；**不是任何用户的实时状态**。未配置、未验证或未授权的部署保留原始路由；TackleKey 验证映射优先于 AIHubMix，媒体接口仍使用原授权传输。以 `models_status({include_disabled:true})` 为准。

| Route ID | 迁移后供应商 | 精确 API ID | 费用形式 |
| --- | --- | --- | --- |
| `sf_hunyuan_mt` | siliconflow | `tencent/Hunyuan-MT-7B` | 固定零价 |
| `sf_glm_z1` | siliconflow | `THUDM/GLM-Z1-9B-0414` | 固定零价 |
| `sf_deepseek_pro` | siliconflow | `deepseek-ai/DeepSeek-V4-Pro` | 按量付费 |
| `sf_hy_flash` | siliconflow | `tencent/Hy4.1-flash` | 按量付费 |
| `sf_longcat` | siliconflow | `meituan-longcat/LongCat-2.0` | 按量付费 |
| `sf_deepseek` | siliconflow | `deepseek-ai/DeepSeek-V4.1-Flash` | 按量付费 |
| `sf_glm` | siliconflow | `zai-org/GLM-5.3` | 按量付费 |
| `sf_glm_flash` | siliconflow | `zai-org/GLM-5.3-Flash` | 按量付费 |
| `sf_kimi_26` | siliconflow | `Pro/moonshotai/Kimi-K2.6` | 按量付费 |
| `sf_kimi_code` | siliconflow | `moonshotai/Kimi-K2.7-Code` | 按量付费 |
| `sf_qwen` | siliconflow | `Qwen/Qwen3.8-27B` | 按量付费 |
| `sf_qwen3_8b` | siliconflow | `Qwen/Qwen3-8B` | 固定零价 |
| `gemini` | aihubmix | `gemini-3.5-flash-lite` | 按量付费 |
| `glm_47_flash` | aihubmix | `glm-4.7-flash-free` | 固定零价 |
| `gpt_oss_120b` | aihubmix | `gpt-oss-120b` | 按量付费 |
| `flint_11` | aihubmix | `flint-v1.1-free` | 固定零价 |
| `nemotron_super_vl` | aihubmix | `nemotron-3.5-super-vl-free` | 固定零价 |
| `orca_deepseek` | aihubmix | `deepseek-v4.1-flash-1214` | 按量付费 |
| `doubao` | aihubmix | `coze-2-2-turbo` | 按量付费 |
| `cf_llama4` | aihubmix | `llama-4-scout` | 按量付费 |
| `gemini_helium` | aihubmix | `gemini-helium` | 按量付费 |
| `gemini_hydrogen` | aihubmix | `gemini-4-hydrogen` | 按量付费 |
| `nim_inkling_small` | aihubmix | `inkling-2-small` | 按量付费 |
| `nim_minimax_m31` | aihubmix | `minimax-m3.1-flash` | 按量付费 |
| `nim_nano_omni` | aihubmix | `nemotron-3-nano-omni-30b-a3b-reasoning-free` | 固定零价 |
| `nim_step5` | aihubmix | `step-5-preview` | 按量付费 |
| `cf_llama_33` | tacklekey | `meta-llama/llama-3.3-70b-instruct` | 按量付费 |
| `gpt_oss_20b` | tacklekey | `openai/gpt-oss-20b` | 按量付费 |
| `amd_mimo` | tacklekey | `xiaomi/mimo-v2.6-flash` | 按量付费 |
| `amd_qwen4` | tacklekey | `qwen/qwen4-35b-a3b` | 按量付费 |
| `gemma_4` | tacklekey | `google/gemma-4-31b-it` | 按量付费 |
| `cf_mistral_small` | tacklekey | `mistralai/mistral-small-3.1-24b-instruct` | 按量付费 |
| `cf_qwen_coder` | tacklekey | `qwen/qwen-2.5-coder-32b-instruct` | 按量付费 |
| `gemma_26` | tacklekey | `google/gemma-4-26b-a4b-it` | 按量付费 |
| `nim_lightning` | tacklekey | `nvidia/nemotron-3.5-lightning` | 按量付费 |
| `intellect_4` | tacklekey | `prime-intellect/intellect-4` | 按量付费 |
| `liquid_lfm3` | tacklekey | `liquid/lfm-3-1.7b` | 按量付费 |
| `nemotron_ultra` | tacklekey | `nvidia/nemotron-3-ultra-550b-a55b` | 按量付费 |
| `particle_1` | tacklekey | `particle-ai/particle-1` | 按量付费 |
| `amd_muse` | amd | `Muse-Glimmer-1.5-30B` | 免费开发 / 账户限制 |
| `amd_qwen_flash` | amd | `Qwen3.8-Flash-Next` | 免费开发 / 账户限制 |
| `nim_bolt` | nvidia | `nvidia/nemotron-3.5-bolt-e4b` | 免费开发 / 账户限制 |
| `nim_inkling_mini` | nvidia | `thinkingmachines/inkling-2-mini` | 免费开发 / 账户限制 |
| `cf_granite` | cloudflare | `@cf/ibm-granite/granite-4.0-h-micro` | 免费开发 / 账户限制 |

- 硅基流动 12、AIHubMix 14、TackleKey 13、AMD 2、NVIDIA 2、Cloudflare 1。32 个收费，7 个固定零价，另有 5 条免费直连。实际限额及价格以各平台官方为准。
- [AIHubMix](AIHUBMIX.md) 与 [TackleKey](TACKLEKEY.md) 均是用户独立选择的预付平台。Worker 通过自己的 /setup 录入授权密钥并进行同型号验证；不自动充值、不替换其他模型。零价 AIHubMix 路线发送前检查官方目录。
- [官方余额及额度快照](OFFICIAL-QUOTAS.md) 不等于本地用量。Worker 模板 `SOLAR_LOCAL_QUOTAS=off` 只计量，不执行本地上限；平台限额及冷却仍生效。

## 基础注册表与原始备用线路（53 条）

53 条固定 route_id（包含多个提供商的独立路线），不意味着全部已启用或永久免费。默认 MCP_ENABLED_TIERS=stable，MCP_LEGACY_PER_MODEL_TOOLS=false；分级不等于实时可用。

- **stable（6）**：默认主力候选，仍需自有密钥和免费确认。
- **flaky（21）**：共享额度或易限流，需要明确启用。
- **experimental（26）**：实验性、一次性或易变动路线，需审慎启用。

在 Web 面板「模型」页逐个启停，确认非主力路线时只授权该路由，不批量启用其他同级模型。所有路线仍需经过 Key、费用授权和冷却检查。关闭模型不删除密钥、记录或冷却状态。也可通过 MCP_ENABLED_TIERS=stable,flaky 或 all 设置初始分级；无效值拒绝全部路线。旧客户端确有需要时，在管理中心启用兼容开关，或设置 MCP_LEGACY_PER_MODEL_TOOLS=true，仅已允许路线暴露对应 *_ask 别名。

## 原始供应商 API 配置（未迁移的独立部署）

所有 API Key 自行申请；确认项默认 false。默认只使用核实后的免费账户与额度。硅基流动付费备用是独立可选项，须由所有者明确授权。
| 服务商 / 申请 API key | 环境变量 | 免费启用条件 |
|---|---|---|
| [Google AI Studio](https://aistudio.google.com/api-keys) | GEMINI_API_KEY | GEMINI_FREE_TIER_CONFIRMED=true（未绑定计费） |
| [火山方舟](https://console.volcengine.com/ark) | ARK_API_KEY | ARK_FREE_ONLY_CONFIRMED=true（真实安心体验模式）或 ARK_LIMIT_400000_CONFIRMED=true（真实累计 40万 Token 硬限额和足够免费额度） |
| [AMD Token Factory](https://developer.amd.com.cn/radeon/tokenfactory) | AMD_API_KEY | AMD_FREE_TIER_CONFIRMED=true；须确认仅本人非生产开发测试，禁止分享密钥/公开网关，不发送个人或机密信息；每日免费点数重置，无付费回退。 |
| [OrcaRouter](https://www.orcarouter.ai/console/token) | ORCAROUTER_API_KEY | ORCAROUTER_FREE_TIER_CONFIRMED=true；零美元余额且不绑定支付方式、仅允许固定 -free 型号，禁用付费工具，目录动态核实，并校验响应中官方 cost_usd 为零及正确模型。 |
| [OpenRouter](https://openrouter.ai/settings/keys) | OPENROUTER_API_KEY | OPENROUTER_EXPANDED_FREE_CONFIRMED=true，key 限额严格 $0；NVIDIA 另设 NVIDIA_TRIAL_TERMS_CONFIRMED=true（自行核实同意条款） |
| [NVIDIA NIM](https://build.nvidia.com/nvidia/nemotron-3.5-bolt-e4b) | NVIDIA_API_KEY | NVIDIA_DIRECT_FREE_CONFIRMED=true；免费的 Developer Program 会员仅本人非生产开发评估。使用官方免费端点，禁止付费、共享、敏感资料。 |
| [硅基流动 SiliconFlow](https://cloud.siliconflow.cn/me/account/ak) | SILICONFLOW_API_KEY | SILICONFLOW_FREE_CONFIRMED=true（确认 Qwen3 8B、GLM Z1 9B、混元翻译 7B 免费）；SILICONFLOW_PAID_CONFIRMED=false 默认关闭。点名付费需明确授权，MCP 点名不设本地金额上限。Worker 已配置 SOLAR_LOCAL_QUOTAS=off，Siri 备用和后台测试同样无本地消费上限；官方余额未知时不猜测。 |
| [Z.ai](https://z.ai/manage-apikey/apikey-list) | ZAI_API_KEY | ZAI_FREE_TIER_CONFIRMED=true（固定免费模型、关闭自动充值） |
| [Groq](https://console.groq.com/keys) | GROQ_API_KEY | GROQ_FREE_TIER_CONFIRMED=true（Free 计划，不升级） |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) | CLOUDFLARE_ACCOUNT_ID、CLOUDFLARE_API_TOKEN | CLOUDFLARE_FREE_TIER_CONFIRMED=true；确认 Workers Free 当前套餐为 $0，每日共享 10000 Neurons。只用限定账户的 Workers AI API token，不绑定卡、不开通付费计划。 |

直接 API 的免费确认依赖自己的账户真实免费保护，不是实时账单核验。上游价格和配额可能变化，不能确认则禁用。ChatGPT 客户端使用额度是独立问题。

## 基础模型与路由 ID（代码注册表，非实际迁移后线路）

| Route ID | Provider | Model API ID | Tier | 费用保护 |
| --- | --- | --- | --- | --- |
| cf_llama_33 | cloudflare | @cf/meta/llama-3.3-70b-instruct-fp8-fast | stable | 须核实免费条件 |
| gemini | gemini | gemini-3.5-flash-lite | stable | 须核实免费条件 |
| gpt_oss_20b | groq | openai/gpt-oss-20b | stable | 须核实免费条件 |
| qwen_38 | groq | qwen/qwen3.8-27b | stable | 须核实免费条件 |
| nim_bolt | nvidia | nvidia/nemotron-3.5-bolt-e4b | stable | 须核实免费条件 |
| amd_glm_53_flash | amd | GLM-5.3-Flash | flaky | 须核实免费条件 |
| amd_hy | amd | Hy4.1-flash | flaky | 须核实免费条件 |
| amd_mimo | amd | MiMo-V2.6-Flash | flaky | 须核实免费条件 |
| amd_muse | amd | Muse-Glimmer-1.5-30B | flaky | 须核实免费条件 |
| amd_qwen_flash | amd | Qwen3.8-Flash-Next | flaky | 须核实免费条件 |
| amd_qwen4 | amd | Qwen4-35B-A3B | flaky | 须核实免费条件 |
| deepseek | amd | DeepSeek-V4.1-Flash | flaky | 须核实免费条件 |
| gemma_4 | amd | Gemma-4-31B-IT | flaky | 须核实免费条件 |
| cf_mistral_small | cloudflare | @cf/mistralai/mistral-small-3.1-24b-instruct | flaky | 须核实免费条件 |
| cf_qwen_coder | cloudflare | @cf/qwen/qwen2.5-coder-32b-instruct | flaky | 须核实免费条件 |
| glm_47_flash | cloudflare | @cf/zai-org/glm-4.7-flash | flaky | 须核实免费条件 |
| gemma_26 | gemini | gemma-4-26b-a4b-it | flaky | 须核实免费条件 |
| gpt_oss_120b | groq | openai/gpt-oss-120b | flaky | 须核实免费条件 |
| nim_lightning | nvidia | nvidia/nemotron-3.5-lightning-30b-a3b | flaky | 须核实免费条件 |
| flint_11 | openrouter | recursive/flint-v1.1:free | flaky | 须核实免费条件 |
| intellect_4 | openrouter | prime-intellect/intellect-4:free | flaky | 须核实免费条件 |
| liquid_lfm3 | openrouter | liquid/lfm-3-1.7b:free | flaky | 须核实免费条件 |
| nemotron_lightning | openrouter | nvidia/nemotron-3.5-lightning:free | flaky | 须核实免费条件 |
| nemotron_nano_omni | openrouter | nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free | flaky | 须核实免费条件 |
| nemotron_super_vl | openrouter | nvidia/nemotron-3.5-super-vl:free | flaky | 须核实免费条件 |
| orca_deepseek | orcarouter | deepseek/deepseek-v4.1-flash-1214-free | flaky | 须核实免费条件 |
| doubao | ark | coze-2-2-turbo-261215 | experimental | 一次性免费额度 |
| cf_granite | cloudflare | @cf/ibm-granite/granite-4.0-h-micro | experimental | 须核实免费条件 |
| cf_llama4 | cloudflare | @cf/meta/llama-4-scout-17b-16e-instruct | experimental | 须核实免费条件 |
| gemini_helium | gemini | gemini-helium | experimental | 须核实免费条件 |
| gemini_hydrogen | gemini | gemini-4-hydrogen | experimental | 须核实免费条件 |
| nim_inkling_mini | nvidia | thinkingmachines/inkling-2-mini | experimental | 须核实免费条件 |
| nim_inkling_small | nvidia | thinkingmachines/inkling-2-small | experimental | 须核实免费条件 |
| nim_minimax_m31 | nvidia | minimaxai/minimax-m3.1-flash | experimental | 须核实免费条件 |
| nim_nano_omni | nvidia | nvidia/nemotron-3-nano-omni-30b-a3b-reasoning | experimental | 须核实免费条件 |
| nim_step5 | nvidia | stepfun-ai/step-5-preview | experimental | 须核实免费条件 |
| nim_super_vl | nvidia | nvidia/nemotron-3.5-super-vl-120b-a12b | experimental | 须核实免费条件 |
| nim_ultra | nvidia | nvidia/nemotron-3-ultra-550b-a55b | experimental | 须核实免费条件 |
| glm_53 | openrouter | z-ai/glm-5.3:free | experimental | 须核实免费条件 |
| nemotron_ultra | openrouter | nvidia/nemotron-3-ultra-550b-a55b:free | experimental | 须核实免费条件 |
| particle_1 | openrouter | particle-ai/particle-1:free | experimental | 须核实免费条件 |
| sf_hunyuan_mt | siliconflow | tencent/Hunyuan-MT-7B | experimental | 免费翻译，明确指定目标语言 |
| sf_glm_z1 | siliconflow | THUDM/GLM-Z1-9B-0414 | experimental | 免费推理 |
| sf_deepseek_pro | siliconflow | deepseek-ai/DeepSeek-V4-Pro | experimental | 点名付费 |
| sf_hy_flash | siliconflow | tencent/Hy4.1-flash | experimental | 点名付费 |
| sf_longcat | siliconflow | meituan-longcat/LongCat-2.0 | experimental | 点名付费 |
| sf_deepseek | siliconflow | deepseek-ai/DeepSeek-V4.1-Flash | experimental | 可选按量付费（默认停用） |
| sf_glm | siliconflow | zai-org/GLM-5.3 | experimental | 可选按量付费（默认停用） |
| sf_glm_flash | siliconflow | zai-org/GLM-5.3-Flash | experimental | 可选按量付费（默认停用） |
| sf_kimi_26 | siliconflow | Pro/moonshotai/Kimi-K2.6 | experimental | 可选按量付费（默认停用） |
| sf_kimi_code | siliconflow | moonshotai/Kimi-K2.7-Code | experimental | 可选按量付费（默认停用） |
| sf_qwen | siliconflow | Qwen/Qwen3.8-27B | experimental | 可选按量付费（默认停用） |
| sf_qwen3_8b | siliconflow | Qwen/Qwen3-8B | stable | 须核实免费条件 |

具体状态以 `models_status({include_disabled:true})`、自己的模型管理面板和上游官方信息为准。本接口只接收文本，即使路线所对应的模型具有多模态能力。GLM 5.3 Flash 是独立轻量版本，并非完整 GLM 5.3。官方 NVIDIA NIM 与 OpenRouter 路线使用各自独立授权，禁止自动切换；Z.ai 直连配置保留备用，目前无固定模型走该密钥。

## 免费额度与条款

- [AMD Token Factory 条款](https://amd-aim.github.io/radeon-cloud-docs/api/terms/) 与 [使用量文档](https://amd-aim.github.io/radeon-cloud-docs/api/usage/)：限本人非生产开发评估，禁止共享、转售、公开服务和个人/机密信息。每日额度是非货币点数而非 USD，目录及余量无法确认时不调用。
- [NVIDIA 免费开发计划](https://developer.nvidia.com/nim) 与 [API Catalog 条款](https://build.nvidia.com/api-catalog-terms)：个人原型开发评估，禁止共享、敏感信息及付费路线；须自己完成验证。
- [火山方舟免费额度](https://docs.volcengine.com/docs/ark/free-inference-quota?lang=zh)：一次性试用，不每日重置；[扣子 API](https://docs.coze.cn/developer_guides_coze_api_overview) 也不是无限免费。使用经本人核实的安心体验模式，或确认累计 400,000 Token 硬上限及真实剩余免费余额；网页配置要求核实累计硬上限。
- [Google AI Studio](https://aistudio.google.com/docs/pricing)、[Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) 与 [Groq](https://console.groq.com/keys)：仅自有免费账户；不开收费工具、AI Gateway 或自动充值。Cloudflare 每日 Neurons 限额由账号内模型共享。
- [硅基流动官方接口](https://docs.siliconflow.cn/docs/userguide/quickstart) 与 [限流规则](https://docs.siliconflow.cn/docs/userguide/faqs/rate-limit-and-upgradation)：使用中国站 API 地址；Qwen3 8B 须核实零价，九款可选按量付费备用默认停用。人民币本地预算并非官网余额，实际账单以供应商为准；429 按上游限速与冷却处理，不增加充值或轮换密钥绕行。
- OpenRouter：必须始终为 $0 Key 限额、固定免费模型及零价健康端点，NVIDIA 路线另外确认条款。不使用自动回退。

单个模型启用不增加账号总免费额度。直接模型的免费确认来自本人账户的官方配置，不是实时账单证明。上游政策、价格及路由状态会变化，无法确认则保持关闭。

## 自动冷却

SQLite/D1 保存各路由失败次数、状态和时间：429 冷却 10 分钟；401/403 冷却 6 小时；404 冷却 24 小时；5xx/网络错误连续三次冷却 30 分钟。429 尊重上游 Retry-After（更长窗口优先）；成功不能清除其他并发请求触发的有效冷却。冷却中完全拦截、不探针、不重试；持久化状态不可用时拒绝新推理。

[仓库首页](../README.md) · [安全说明](../SECURITY.md)

## 本地每日保护预算

每条模型路由独立配置，**本地预算不是提供商免费余额**。启用本地保护时默认 stable 20 次 / 50,000 Token、flaky 10 次 / 30,000 Token、experimental 5 次 / 20,000 Token；UTC 00:00 重置。登录监控 → 模型 → 点击模型详情 → 编辑每日保护预算。可调整调用数 1–1000、Token 1–2,000,000；仍须遵守上游实际免费条件与免费确认。每次发送前原子预留一次调用及保守估算 Token；并发不会绕过本地上限。未发起推理的预检查会退还预留，明确已经被上游拒绝、没有生成的请求保留尝试次数但释放预估 Token；已派发且用量未知保留预留，已报告实际用量按报告结算，包括服务商报告的思考 Token。未知真实计费或 Token 数不猜测；上游限制仍优先，禁止未经授权的付费回退。预算不足时拒绝新调用，模型详情和状态工具提供剩余预算及提醒。预算只存储路由 ID、UTC 日期和计数；历史保留约 7 天。

原始未迁移的 NVIDIA 官方免费开发接口：MiniMax M3.1 Flash、Step 5、Inkling 2 Small、Bolt E4B、Super VL 采用官方 SSE 参数，最多等待 85 秒；只提取最终回答，不记录推理内容，不重新提交请求。Bolt 官方直连请求使用文档指定的 `stg/nvidia/nemotron-3.5-bolt-e4b`（同一固定模型）。若上游模型 ID 与已确认身份不匹配，必须明确报错而非把另一款模型算作本型号成功。
