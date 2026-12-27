# 模型目录与 API 配置 / Model catalog

42 条固定 route_id（包含多个提供商的独立路线），不意味着全部已启用或永久免费。默认 MCP_ENABLED_TIERS=stable，MCP_LEGACY_PER_MODEL_TOOLS=false；分级不等于实时可用。

- **stable（5）**：默认主力候选，仍需自有密钥和免费确认。
- **flaky（20）**：共享额度或易限流，需要明确启用。
- **experimental（11）**：实验性、一次性或易变动路线，需审慎启用。

在 Web 面板「模型」页逐个启停，确认非主力路线时只授权该路由，不批量启用其他同级模型。所有路线仍需经过 Key、免费保护和冷却检查。关闭模型不删除密钥、记录或冷却状态。也可通过 MCP_ENABLED_TIERS=stable,flaky 或 all 设置初始分级；无效值拒绝全部路线。旧客户端确有需要时，在管理中心启用兼容开关，或设置 MCP_LEGACY_PER_MODEL_TOOLS=true，仅已允许路线暴露对应 *_ask 别名。

## API 配置

所有 API Key 自行申请；确认项默认 false。核实服务商免费账户及额度后才启用。
| 服务商 / 申请 API key | 环境变量 | 免费启用条件 |
|---|---|---|
| [Google AI Studio](https://aistudio.google.com/api-keys) | GEMINI_API_KEY | GEMINI_FREE_TIER_CONFIRMED=true（未绑定计费） |
| [火山方舟](https://console.volcengine.com/ark) | ARK_API_KEY | ARK_FREE_ONLY_CONFIRMED=true（真实安心体验模式）或 ARK_LIMIT_400000_CONFIRMED=true（真实累计 40万 Token 硬限额和足够免费额度） |
| [AMD Token Factory](https://developer.amd.com.cn/radeon/tokenfactory) | AMD_API_KEY | AMD_FREE_TIER_CONFIRMED=true；须确认仅本人非生产开发测试，禁止分享密钥/公开网关，不发送个人或机密信息；每日免费点数重置，无付费回退。 |
| [OrcaRouter](https://www.orcarouter.ai/console/token) | ORCAROUTER_API_KEY | ORCAROUTER_FREE_TIER_CONFIRMED=true；零美元余额且不绑定支付方式、仅允许固定 -free 型号，禁用付费工具，目录动态核实，并校验响应中官方 cost_usd 为零及正确模型。 |
| [OpenRouter](https://openrouter.ai/settings/keys) | OPENROUTER_API_KEY | OPENROUTER_EXPANDED_FREE_CONFIRMED=true，key 限额严格 $0；NVIDIA 另设 NVIDIA_TRIAL_TERMS_CONFIRMED=true（自行核实同意条款） |
| [NVIDIA NIM](https://build.nvidia.com/nvidia/nemotron-3.5-bolt-e4b) | NVIDIA_API_KEY | NVIDIA_DIRECT_FREE_CONFIRMED=true；免费的 Developer Program 会员仅本人非生产开发评估。使用官方免费端点，禁止付费、共享、敏感资料。 |
| [Z.ai](https://z.ai/manage-apikey/apikey-list) | ZAI_API_KEY | ZAI_FREE_TIER_CONFIRMED=true（固定免费模型、关闭自动充值） |
| [Groq](https://console.groq.com/keys) | GROQ_API_KEY | GROQ_FREE_TIER_CONFIRMED=true（Free 计划，不升级） |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) | CLOUDFLARE_ACCOUNT_ID、CLOUDFLARE_API_TOKEN | CLOUDFLARE_FREE_TIER_CONFIRMED=true；确认 Workers Free 当前套餐为 $0，每日共享 10000 Neurons。只用限定账户的 Workers AI API token，不绑定卡、不开通付费计划。 |

直接 API 的免费确认依赖自己的账户真实免费保护，不是实时账单核验。上游价格和配额可能变化，不能确认则禁用。ChatGPT 客户端使用额度是独立问题。

## 模型与路由 ID

| Route ID | Provider | Model API ID | Tier |
| --- | --- | --- | --- |
| cf_llama_33 | cloudflare | @cf/meta/llama-3.3-70b-instruct-fp8-fast | stable |
| gemini | gemini | gemini-3.5-flash-lite | stable |
| gpt_oss_20b | groq | openai/gpt-oss-20b | stable |
| qwen_38 | groq | qwen/qwen3.8-27b | stable |
| nim_bolt | nvidia | nvidia/nemotron-3.5-bolt-e4b | stable |
| amd_glm_53_flash | amd | GLM-5.3-Flash | flaky |
| amd_hy | amd | Hy4.1-flash | flaky |
| amd_mimo | amd | MiMo-V2.6-Flash | flaky |
| amd_muse | amd | Muse-Glimmer-1.5-30B | flaky |
| amd_qwen_flash | amd | Qwen3.8-Flash-Next | flaky |
| amd_qwen4 | amd | Qwen4-35B-A3B | flaky |
| deepseek | amd | DeepSeek-V4.1-Flash | flaky |
| gemma_4 | amd | Gemma-4-31B-IT | flaky |
| cf_mistral_small | cloudflare | @cf/mistralai/mistral-small-3.1-24b-instruct | flaky |
| cf_qwen_coder | cloudflare | @cf/qwen/qwen2.5-coder-32b-instruct | flaky |
| glm_47_flash | cloudflare | @cf/zai-org/glm-4.7-flash | flaky |
| gemma_26 | gemini | gemma-4-26b-a4b-it | flaky |
| gpt_oss_120b | groq | openai/gpt-oss-120b | flaky |
| nim_lightning | nvidia | nvidia/nemotron-3.5-lightning-30b-a3b | flaky |
| orca_deepseek | orcarouter | deepseek/deepseek-v4.1-flash-1214-free | flaky |
| flint_11 | openrouter | recursive/flint-v1.1:free | flaky |
| intellect_4 | openrouter | prime-intellect/intellect-4:free | flaky |
| liquid_lfm3 | openrouter | liquid/lfm-3-1.7b:free | flaky |
| nemotron_lightning | openrouter | nvidia/nemotron-3.5-lightning:free | flaky |
| nemotron_nano_omni | openrouter | nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free | flaky |
| nemotron_super_vl | openrouter | nvidia/nemotron-3.5-super-vl:free | flaky |
| doubao | ark | coze-2-2-turbo-261215 | experimental |
| cf_granite | cloudflare | @cf/ibm-granite/granite-4.0-h-micro | experimental |
| cf_llama4 | cloudflare | @cf/meta/llama-4-scout-17b-16e-instruct | experimental |
| gemini_helium | gemini | gemini-helium | experimental |
| gemini_hydrogen | gemini | gemini-4-hydrogen | experimental |
| nim_kimi_k31 | nvidia | moonshotai/kimi-k3.1-pro | experimental |
| nim_minimax_m31 | nvidia | minimaxai/minimax-m3.1-flash | experimental |
| nim_step5 | nvidia | stepfun-ai/step-5-preview | experimental |
| nim_inkling_small | nvidia | thinkingmachines/inkling-2-small | experimental |
| nim_inkling_mini | nvidia | thinkingmachines/inkling-2-mini | experimental |
| nim_nano_omni | nvidia | nvidia/nemotron-3-nano-omni-30b-a3b-reasoning | experimental |
| nim_super_vl | nvidia | nvidia/nemotron-3.5-super-vl-120b-a12b | experimental |
| nim_ultra | nvidia | nvidia/nemotron-3-ultra-550b-a55b | experimental |
| glm_53 | openrouter | z-ai/glm-5.3:free | experimental |
| nemotron_ultra | openrouter | nvidia/nemotron-3-ultra-550b-a55b:free | experimental |
| particle_1 | openrouter | particle-ai/particle-1:free | experimental |

具体状态以 `models_status({include_disabled:true})`、自己的模型管理面板和上游官方信息为准。本接口只接收文本，即使路线所对应的模型具有多模态能力。GLM 5.3 Flash 是独立轻量版本，并非完整 GLM 5.3。官方 NVIDIA NIM 与 OpenRouter 路线使用各自独立授权，禁止自动切换；Z.ai 直连配置保留备用，目前无固定模型走该密钥。

## 免费额度与条款

- [AMD Token Factory 条款](https://amd-aim.github.io/radeon-cloud-docs/api/terms/) 与 [使用量文档](https://amd-aim.github.io/radeon-cloud-docs/api/usage/)：限本人非生产开发评估，禁止共享、转售、公开服务和个人/机密信息。每日额度是非货币点数而非 USD，目录及余量无法确认时不调用。
- [NVIDIA 免费开发计划](https://developer.nvidia.com/nim) 与 [API Catalog 条款](https://build.nvidia.com/api-catalog-terms)：个人原型开发评估，禁止共享、敏感信息及付费路线；须自己完成验证。
- [火山方舟免费额度](https://docs.volcengine.com/docs/ark/free-inference-quota?lang=zh)：一次性试用，不每日重置；[扣子 API](https://docs.coze.cn/developer_guides_coze_api_overview) 也不是无限免费。使用经本人核实的安心体验模式，或确认累计 400,000 Token 硬上限及真实剩余免费余额；网页配置要求核实累计硬上限。
- [Google AI Studio](https://aistudio.google.com/docs/pricing)、[Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) 与 [Groq](https://console.groq.com/keys)：仅自有免费账户；不开收费工具、AI Gateway 或自动充值。Cloudflare 每日 Neurons 限额由账号内模型共享。
- OpenRouter：必须始终为 $0 Key 限额、固定免费模型及零价健康端点，NVIDIA 路线另外确认条款。不使用自动回退。

单个模型启用不增加账号总免费额度。直接模型的免费确认来自本人账户的官方配置，不是实时账单证明。上游政策、价格及路由状态会变化，无法确认则保持关闭。

## 自动冷却

SQLite/D1 保存各路由失败次数、状态和时间：429 冷却 10 分钟；401/403 冷却 6 小时；404 冷却 24 小时；5xx/网络错误连续三次冷却 30 分钟。成功清零；冷却中完全拦截、不探针、不重试；持久化状态不可用时拒绝新推理。

[仓库首页](../README.md) · [安全说明](../SECURITY.md)

## 本地每日保护预算

每条模型路由独立配置，**本地预算不是提供商免费余额**。默认 stable 20 次 / 50,000 Token、flaky 10 次 / 30,000 Token、experimental 5 次 / 20,000 Token；UTC 00:00 重置。登录监控 → 模型 → 点击模型详情 → 编辑每日保护预算。可调整调用数 1–1000、Token 1–2,000,000；仍须遵守上游实际免费条件与免费确认。每次发送前原子预留一次调用及保守估算 Token；并发不会绕过本地上限。未发起推理的预检查会退还预留，已派发且用量未知保留预留，已报告输入、输出用量时按报告结算。未知真实计费或 Token 数不猜测；上游限制仍优先，绝无自动付费回退。预算不足时拒绝新调用，模型详情和状态工具提供剩余预算及提醒。预算只存储路由 ID、UTC 日期和计数；历史保留约 7 天。

NVIDIA 官方免费开发接口：Kimi K3.1 Pro、MiniMax M3.1 Flash、Step 5、Inkling 2 Small、Bolt E4B、Super VL 采用官方 SSE 参数，最多等待 85 秒；只提取最终回答，不记录推理内容，不重新提交请求。Bolt 官方直连请求使用文档指定的 `stg/nvidia/nemotron-3.5-bolt-e4b`（同一固定模型）。其他 NVIDIA 路由和所有非 NVIDIA 路由不变。
