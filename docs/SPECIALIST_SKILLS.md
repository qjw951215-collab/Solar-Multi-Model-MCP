# 可选硅基流动独立技能（默认关闭）

这些是独立 MCP 工具，而不是普通聊天模型。现有模型、模型路由、Siri、思考和输出设置不受影响。工具不从邮箱、文件中心、工作台或远程 URL 主动读取数据；调用者只能提交用户本次明确同意外发的非敏感合成测试数据。不得自动串联调用、自动付费回退、自动充值或在未知结果后重发。使用独立的固定模型 ID：

| 工具 | 模型 ID | 官方 API | 输入和输出 |
|---|---|---|---|
| `sf_ocr` | `PaddlePaddle/PaddleOCR-VL-1.5` | /v1/chat/completions | 单张 JPEG/PNG 原始 Base64 → 文字，固定 OCR 提示；暂不保证整页复杂排版 |
| `sf_transcribe` | `FunAudioLLM/SenseVoiceSmall` | /v1/audio/transcriptions | MP3/M4A/WAV 原始 Base64 → 文字；不保证说话人分离 |
| `sf_embed` | `BAAI/bge-m3` | /v1/embeddings | 非敏感文本数组 → 完整 1024 维向量 |
| `sf_rerank` | `BAAI/bge-reranker-v2-m3` | /v1/rerank | 非敏感查询和候选文本 → 相关度和原始输入索引 |

MCP transport 仍使用既有的请求体/附件容量限制；新向量和重排工具单次最多 64 条以避免 JSON 返回体无限增长。这不改变现有模型上下文、输出、思考时间和供应商用量规则。

## 部署者确认和恢复（不在网页自动启用）

既有 `SILICONFLOW_FREE_CONFIRMED=true` 和合法格式的已配置硅基流动密钥仍为前提。新技能另外要求三个默认未配置的运行环境值：

- `SOLAR_SF_SKILLS_CONFIRMED_MODELS`：部署者确认价格为零且当前账号允许的准确模型 ID，以逗号分隔；不使用通配、Pro 别名或其它供应商。
- `SOLAR_SF_SKILLS_KEY_SHA256`：部署者对核查时有效的密钥（去除首尾空白）在服务端内部生成的 SHA-256 十六进制摘要。不可逆，仅用于内部恒时比对；不提供给网页、MCP 响应或日志。缺失、错误、有效密钥变更时自动关闭四项技能。
- `SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT`：上述同一批模型的官方价格和实际账号目录核查 UTC 时间（ISO 8601，形如 `2027-01-01T00:00:00Z`，例子并非实际核验）。仅过去 24 小时内有效。过期或未来时间时，仅四项技能隐藏并拒绝直接调用，原模型不受影响。密钥轮换时旧确认自动失效，待重新核查；可将三个值一并删除以关闭仅以环境确认启用的技能。若已有独立网页确认，应通过网页的「停用全部独立技能」按钮撤销，确保旧页面不能重新启用。

更新确认时间只需部署者在自己的运行环境更新此值，不应要求最终用户每天重填账户或密钥。未增加自动配置写入或扩展权限；生产如何刷新确认须明确批准。运营可定期使用官方只读目录检查（已有总控制台的硅基流动配置 → 只读检查密钥与模型目录）以及官方价目核对。目录接口只含模型 ID 等元数据，不含价格字段，不证明零价、推理权限或余额。未发现官方支持的机器可读价格接口，不能自动把目录当作价格证明。仅在确实通过官方价格和当前账号核查后才更新确认时间。价格变化或未知时暂停新技能，不能声称底层技术保证永不收费。

每次 MCP 调用须包含 `provider:"siliconflow"`、准确 `model`、以及 `allow_external_data:true`（必须依据用户本次真实授权）。输入限制和错误说明以 `tools/list` 实际发现的 schema 为准。MCP 断线、上游非2xx或响应错误均不得自动重试；可向所有者提供本次随机 trace ID 和 HTTP 状态，不转发原始上游错误文字、API Key、文件内容或请求日志。新工具不写入输入、输出或附件数据到数据库。

官方接口：[模型目录](https://docs.siliconflow.cn/docs/api/models-get)、[视觉输入](https://docs.siliconflow.cn/docs/userguide/capabilities/vision)、[转录](https://docs.siliconflow.cn/docs/api/audio-transcriptions-post)、[向量](https://docs.siliconflow.cn/docs/api/embeddings-post)、[重排](https://docs.siliconflow.cn/docs/api/rerank-post)。

Cloudflare 部署额外提供独立 owner 确认流程：硅基流动配置 → 只读检查密钥与模型目录 → 勾选本次目录可见且已核对当前官方零价的模型 → 单独确认。该 POST 使用短效、绑定有效密钥的签名挑战，由后端再次只读核对精确目录；只保存四项技能的许可与核验时间，不保存或显示密钥、内部摘要、提示词或附件。密钥变更或旧确认重放均不能续用。仅在完成此候选的数据库迁移后才可保存确认；其它模型、价格、配置均不变。24 小时有效期只约束价格/账户授权的鲜度，运营人员可使用此入口更新确认，无需用户重复填密钥。未实现自动刷新。
