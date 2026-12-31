# Jarvis / Siri 快捷指令（可选）

这是私有 Solar MCP 的快捷指令入口，不替换 Apple 系统原生 Siri 的 ChatGPT 扩展。Workers 与 Node/Docker 复用同一个认证、路由、预算和监控实现。

## 一次配置，语音无需反复修改

1. 在自己的 Worker **Settings → Variables and Secrets** 或 Node/Docker 的 `.env` 加入独立的 `SIRI_ACCESS_TOKEN`（64 个随机十六进制字符，不能和 MCP 口令相同）。可随时撤销。不要提交、公开或分享口令。
2. iPhone 快捷指令依次使用 **听写文本** → **获取 URL 内容** → **获取字典值 reply** → **朗读文本**。
3. URL 为自己的 HTTPS Worker 地址加 `/api/siri`（本地 Node/Docker 同一路径，仅通过可信 HTTPS 对外提供）。POST，Content-Type: application/json，Authorization: Bearer 加空格再接自己的 Siri 口令。
4. JSON：`{"mode":"voice","prompt":"听写文本变量"}`。若已经使用 cross_check 且 `SIRI_VOICE_ASSISTANT=true`，不需要重新创建旧快捷指令。单模型 ask 保持原有行为。

### 网页管理 Siri（无需修改快捷指令）

登录 /monitor，进入「管理中心 → Siri 模型管理」。自动模式保留自适应调度；开启硅基流动付费优先后优先使用其健康路线。自选模式设定一个主模型及最多三个协同模型；简单问答使用主模型，复杂问题从已选模型协同，主模型不健康时仅在选定的健康模型中接力。保存后下次语音请求生效。关闭全局模型开关后，它自动从主力移回备选，Siri 也不会再使用；恢复开关后选中的模型再次具备调度资格。此设置不影响普通 MCP、显式旧版 ask/targets 或媒体请求。AMD 和官方 NVIDIA 开发试用线路不用于日常 Siri。已授权的硅基流动、AIHubMix、TackleKey 付费线路可参与语音调度，按各平台官方规则计费；聚合线路须经过同型号迁移验证。

### 自适应语音

- 简单问答通常只调用一个健康的主模型。开启硅基流动付费优先后优先符合条件的硅基流动路线；否则优先符合条件的已迁移付费模型，再按健康度与任务类型调度可用路线。未迁移的部署原有 Cloudflare Llama 3.3 70B、Groq GPT-OSS 20B/120B 等仍可作为候选。代码、复杂推理、翻译和中文分析分别优先从 Qwen Coder、GPT-OSS 120B、Mistral、GLM 4.7 Flash 等健康专家中选择。
- 复杂问题最多 4 个不同模型：至多 3 个独立候选并发，最后由主模型综合；优先不同供应商，必要时选择同供应商的不同模型。根据健康、每日余额、确认项和启用状态裁减，不凑数。
- 可选 `"depth":"quick"` 仅用一个模型，`"depth":"deep"` 启用最多四个；不填即自适应。旧 `cross_check` 在语音模式下也自适应；明确指定两个 targets 时保留其范围。
- 模型只发一次推理请求；没有自动重试。候选阶段单次上游约 6.5 秒，主模型约 7 秒，实际还包含网络、存储与调度时间。过滤失败结果，只朗读一份答案；全部失败时只返回一句自然提示，细节留在后台元数据。
- 不使用 AMD/NVIDIA 官方开发试用进行日常 Siri；Google 直连接口有地区限制；经验证的同型号聚合路线独立授权。新部署不默认授权任何付费服务，已明确授权的付费线路可参与语音，按量计费；本地预算是否生效由部署配置决定。当前 Worker 模板只计量，不设本地上限。媒体模式只接受明确同意的文件，自动图片选择在发送前确定一个符合媒体能力的接口；失败不重发、不换供应商。

旧兼容模式：`{"mode":"ask","model":"gemini","prompt":"非敏感问题"}` 固定单模型；关闭 voice 开关时 `cross_check` 保留两个不同 stable 提供商的原输出，不影响普通 MCP 三个工具规则。可通过 `SIRI_CROSS_CHECK_TARGETS` 配置旧版默认两条 stable 路线。 `{"mode":"status"}` 只读查询，不调用推理。

## 新建图片 / PDF / 短媒体分析快捷指令

**不会自动读取相册、屏幕、录音或文件。** 只有你选择文件、明确同意传给指定提供商才发送，输入必须不含个人、机密信息。Gemini 免费层可能使用内容改善产品，见 [官方条款](https://aistudio.google.com/docs/terms)。本项目仅保存调用元数据，不存媒体、问题或回答；供应商数据政策另行适用。

在快捷指令编辑器启用「在共享表单中显示」，输入类型选择图像、PDF 或媒体。也可另加选择照片 / 选择文件动作。图片可使用原始 JPEG 或 PNG；仅超过实际传输限制时按系统/模型提示调整大小或压缩，不默认缩小图片。用「Base64 编码」动作，关闭换行；再用「听写文本」或者「询问输入」收集问题。
复用现有语音接口 URL、POST、Authorization 和 Content-Type，JSON 字典字段：

```json
{
  "mode": "media",
  "model": "auto",
  "prompt": "描述这张图片",
  "media": {
    "mime_type": "image/jpeg",
    "data": "Base64 编码动作的输出变量"
  },
  "consent": true
}
```

- 图片：JPEG 或 PNG，默认最长边不超过 4096 像素、总像素不超过 16,777,216，使用 `model: "auto"` 或省略 model，发送前按健康、已验证媒体能力和预算选一个模型。付费模式优先 TackleKey 的已验证 Sonnet 5.6、Nemotron Super VL，再考虑 AIHubMix 的已验证 Sonnet、Gemini、Llama；独立免费部署保留 Llama Scout 与 Gemini。明确点名时不会自动切换不同模型。
- PDF：`model: "gemini"`、`mime_type: "application/pdf"`，选择 PDF 文件后 Base64 编码；默认分析完整可传输的小 PDF，不把 PDF 假装成文本。
- 短音频：`audio/mpeg`、`audio/mp4` 或 `audio/wav`；短视频：`video/mp4`；都用 `gemini`。媒体目前单个文件默认最大 8 MiB（部署者可调整至 12 MiB），只接受内联数据，不接受远程链接或持久化上传。整个 JSON 请求还受共同 20 MiB 内存安全边界及上游真实媒体限制约束；超过这些边界应明确提示，而非静默截断。较大的文件可先裁剪或另行设计分段流程。
- `consent: true` 必须由用户实际选择同意后设置。不得在共享快捷指令硬编码私人口令。后续同样读取 reply 并朗读。
- 独立免费 Gemini 先用官方免费 [countTokens](https://aistudio.google.com/docs/tokens) 预估输入（非推理），预留余量、再原子检查本地预算；失败不发推理。Cloudflare 图片使用保守预留；付费媒体使用本地保守预留，不额外发送文件到 Token 预检接口；所有媒体请求共享既有路线预算/冷却，已授权的付费调用可能扣费且绝不自动换供应商。官方模型支持情况：[Gemini Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)、[Llama 4 Scout](https://developers.cloudflare.com/workers-ai/models/llama-4-scout-17b-16e-instruct/)。

验证：Node 与 Workers 的模拟集成测试覆盖单模型 / 多模型、媒体传输、Token 预检、权限、边界和元数据脱敏。部署后需在自己的 iPhone 用无敏感信息的图片和 PDF 真机测试；模拟通过不等同于上游媒体接口实时可用。

### Claude Sonnet 5.6 图片能力独立验证（仅已授权付费部署）

[Anthropic 官方](https://platform.claude.com/docs/en/models/sonnet-5-6/overview)说明模型可输入文字和图片；[AIHubMix 的发布说明](https://aihubmix.com/blog/claude-sonnet-5-6-is-live-what-changed-and-who-should-upgrade)提供其平台能力资料。模型声明不证明当前账户的精确代理线路已通过图片测试。

只有已有同款文字验证、且该提供商独立图片测试成功后，才启用 Sonnet 图片输入。登录私有设置页 `/setup`，展开对应平台的「同型号测试与迁移」，点按「同意付费 · 测试 Sonnet 图片」；管理端沿用已登录的同源 POST（`/setup/tackle-test` 或 `/setup/aihub-test`，表单字段 `models=claude_sonnet_56&test_mode=vision&consent=yes`）。每次需所有者明确同意，固定合成双色图片、一次请求、1024 输出 Token 上限，可能扣费；不发送用户文件、不记录回答、没有自动重试。正确识别图片内容和精确型号后，在加密供应商配置中保存该能力；更换密钥或图片复测失败会撤销。环境变量自部署方案仅在自行真实验证之后设置 `TACKLEKEY_SONNET_VISION_VERIFIED=true` 或 `AIHUBMIX_SONNET_VISION_VERIFIED=true`，同时保留该模型文字验证 ID。不应将密钥或真实图片贴到公开 issue、README 或聊天中。

### 传输与多模型输出
Siri 和支持协议 2 的 App 不再将完整正文截为 1,800/3,600 字。新版 App 请求头 `X-Solar-Dialogue-Protocol: 2`，通过已认证 status 获取真实传输能力 `capabilities`；旧版 App 请求未声明协议 2 时，如果答复超过其 3,600 字兼容范围，会明确标记 `transport_truncated: true` 并展示更新提示，不假称部分正文为完整回答。默认允许纯文本最多 2,000,000 字符，同时受 8 MiB 文本 JSON 字节限制；部署者可配置至 4,000,000 字符 / 16 MiB。这是服务器有限内存与传输安全边界，不是每日或每次推理 Token 配额；上游模型和客户端仍可有各自上下文限制。图片像素、文件总量也可按环境调整。非法格式、超出字节或像素限制将明确拒绝。默认快速语音仍建议简短回答；指定深度与完整内容不受旧字数截断。
`mode: "cross_check"` 可显式提供 2–64 个不同已授权模型 route_id，默认自动仍保持少量调用。相同 API 供应商的不同模型可分别分析，但不能将其宣传为不同供应商的独立验证。显式目标中不允许重复型号或不可用线路；有界并发不静默减少所选模型。每条已派发的付费请求可能消耗余额，不自动重发不确定结果。


## 1.8.0 候选 · 独立语音设置

控制台「任务 → Siri 语音助手」的语音问答、复杂问题可分别设置自动或自定义。日常语音只选择一个模型；复杂问题可设置主力与多个不同协同模型。保存某个选项不覆盖另一选项。原配置兼容迁移；明确保存对应选项后也应用到 MCP 模式的 XT 原生 Siri，未保存场景保持原语音行为。XT 的直接 API 模式继续使用 APP 内选中的供应商与模型，不依赖本控制台。所有调用仍受所有者授权、模型实际能力与计费规则约束。

XT 原生问答候选版在正常结束时通过 App Intents 返回完整本次问答语义结果，保持直接连续追问，不重复调用或主动重读整段。苹果 Siri APP 的历史展示与保留由 iOS 决定，需实际签名设备验证；直接关闭 Siri 不保证系统接收最终结果。XT 可在工作台 → 设置 → Siri 记录（仅本机）明确启用独立逐轮存档（默认关闭），不上传、不备份、不访问普通历史、不额外调用模型，可关闭、删除或清空。
