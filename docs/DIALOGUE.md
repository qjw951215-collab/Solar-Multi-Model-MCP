# XT 独立 App 接入

[下载 XT 1.7.0 未签名 IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/tag/solar-ios-v1.7.0) · [原生 iOS 源码、功能及构建说明](../ios/README.md)

1.7.0 新增纯 App API 直连：无需 MCP 或独立 App 口令，选择供应商预设、填写自己的 API Key 并读取模型目录，详见 [独立 API 直连](../ios/README.md)；直连仅限 App 内文字及兼容图片。以下是 MCP/Siri 连接方式。

## 1.8.0 候选 · 控制台快捷接入

待正式验收的新版本支持从自己的 HTTPS JT 多模型控制台底部「XT 接入」创建独立连接码。设置自定义名称，默认生成 256 位随机密钥；高级用户可输入由可信随机源生成的 64 位十六进制密钥。无需提前配置旧版 APP 口令。复制一次完整 XT1 连接码进入新 XT，确认服务器、完成设备认证后发出只读连接验证。连接码包含 APP 访问密钥，必须私下保管，不放在 URL、仓库、截图或日志中。后台仅存密钥哈希，已发出的连接码不可重新显示，可撤销单条连接；所有使用同一代码的设备同时失去访问权限。已有独立 `SOLAR_DIALOGUE_TOKEN` 保持兼容，不会自动撤销。

MCP 模式的普通 APP 对话由控制台「XT 接入」的 APP 模型设置控制；Siri 语音问答、复杂问题设置独立配置。新 Siri 设置保存后按问题类型生效；未保存的对应原生语音场景保持原有 APP 路由。直接 API 模式的模型由 APP 选定，不经过 MCP。两个模式均使用同一「问问星语」入口，不自动回退或转送到其他连接。

以下是 1.7.0 正式版和兼容手动接入方式。

此方式连接你自己部署的 JT 多模型（Cloudflare Worker / Node / Docker），不使用作者的个人实例。XT 使用独立问答权限。通过 Siri 唤起 XT 时也使用此连接，无需管理员权限或旧版 Siri 口令。

1. 生成独立的 32 随机字节（64 个十六进制字符）访问口令，例如在可信的本地终端执行 `openssl rand -hex 32`。不能和现有的 `SIRI_ACCESS_TOKEN`、`MCP_ACCESS_TOKEN` 相同。不要把生成结果发到公开仓库、聊天、日志或 URL。
2. 在自己的 Cloudflare Worker → Settings → Variables and Secrets 添加 Secret `SOLAR_DIALOGUE_TOKEN`，或在 Node / Docker 的私有环境变量配置中设置同名变量并重启。无需更换现有 Siri 密钥或 MCP OAuth 登录。
3. 在 XT 的「连接设置」中填写自己的**完整 HTTPS 接口地址**（例如 `https://YOUR-WORKER.workers.dev/api/dialogue`，不是网页地址或仅域名），以及刚生成的 App 访问口令。此 MCP 连接表单不接收模型供应商 API Key；独立直连另有专用安全输入框。应用需使用自己的合法签名方式安装；升级使用同一开发团队、证书和 Bundle ID 覆盖，不要卸载原 App。轮换或者删除该 Secret 可撤销 App 权限，不影响独立配置的旧版 Siri 快捷指令。
4. 测试连接仅发送 `{"mode":"status"}`，只读状态、不调用模型。实际推理沿用当前已选、已启用和已授权的路由与计费规则；付费调用可能产生费用，不自动充值。无需额外配置模型 API。测试应使用非敏感内容。

## Siri 语音提问

对 Siri 说「问问星语」，听到提示后提出问题。在 Siri 等待下一次输入时可直接追问。说「结束」或关闭 Siri 可退出。后续请求携带本次会话的问答，不读取 App 的本地聊天记录。系统超时后需重新唤起。XT 1.8 候选版在正常结束时向 Siri 提交本次完整语义结果；系统历史是否显示每轮由 iOS 决定，不承诺写入苹果 Siri APP。需要完整可回看记录时，可在 XT 工作台 → 设置 → Siri 记录（仅本机）明确启用（默认关闭），独立保存成功生成的完整问答、可删除、不上传或备份，也不额外调用模型。

## API 合约（协议 2）

- `POST /api/dialogue`，`Content-Type: application/json`，请求头 `Authorization: Bearer <SOLAR_DIALOGUE_TOKEN>`。XT 1.7.0 请求统一声明 `X-Solar-Dialogue-Protocol: 2`。
- `{"mode":"status"}`：只读，不消耗推理额度。认证成功后返回 `capabilities`（协议与实际文字/媒体/像素/总请求限额）、独立 APP 模型选择及可选更新信息；客户端按实际能力校验，不需要额外供应商口令。
- `{"mode":"ask","model":"auto","prompt":"你好"}`：当前单模型 / 自动路由问答。服务默认文字最多 2,000,000 UTF-16 代码单元，纯文字序列化 JSON 请求最多 8 MiB；服务所有者可配置 `SOLAR_TEXT_MAX_CHARS`（至 4,000,000）、`SOLAR_TEXT_BODY_MAX_BYTES`（至 16 MiB）。实际模型、供应商及客户端上下文限制仍适用；这不是模型 Token 配额。
- `{"mode":"media","model":"auto","prompt":"描述图片","media":{"mime_type":"image/png","data":"BASE64"},"consent":true}`：明确同意后只提交一份非敏感附件，自动匹配有实际媒体能力的已配置模型（图片/PDF/MP3/M4A/WAV/MP4）。默认解码附件 ≤8 MiB、图片最长边 ≤4096 像素、总像素 ≤16,777,216；所有者可配置 `SOLAR_MEDIA_MAX_BYTES`（至 12 MiB）、`SOLAR_IMAGE_MAX_DIMENSION`（至 8192）、`SOLAR_IMAGE_MAX_PIXELS`（至 40,000,000）。JSON 总请求受 `max_request_bytes` 安全边界限制（最高 20 MiB）；具体以上述 status 和上游实际能力为准，非法格式或超限未派发模型请求。不要发送敏感文件。
- JSON 返回 `{ok,reply,client:"Solar Dialogue",model?,provider?,usage?,truncated?,transport_truncated?,media?,capabilities?,app_update?}`（字段因请求模式而异）。协议 2 不套用旧 App 的 3600 字输出截断；上游返回不完整时 `truncated:true`，旧协议兼容截断时同时带 `transport_truncated:true` 和明确升级提示，不把部分答案当完整答案。缺失或与已有口令冲突时返回 503，口令错误 401；禁止其他操作与未知字段，未授权不发推理。无任何 Siri 口令或管理员口令回退。
- `/api/siri`、`/mcp`、管理页面以及原授权 Cookie 不接受独立 App 口令。停用 App 配置不会影响这些原有功能。
- 服务端调用历史仅保存模型、客户端类型、供应商、时间、状态、用量和已知费用等元数据，不保存问题、回答、附件内容、明文口令或原始客户端信息。App 可在本地保存自己的对话。
- 开发者测试均使用合成数据和模拟上游；部署后可在自己的设备进行只读连接测试。


## 本机语音与数据

App 内朗读使用 iPhone 已安装的系统音色，不再包含额外语音包、下载器或第三方推理运行库；不调用网络 TTS 或消耗 AI API 语音额度。过去下载的语音模型文件不主动删除，原系统语音选择与历史、Keychain 保留，旧额外语音选择自动回到系统优选。AI 问答本身仍按自有供应商实际用量计费。

## 在网页上独立管理 APP 模型

管理员登录自己的 JT 多模型 控制台，打开「任务 → APP 对话 → 管理」。默认「智能调度」不改变现有 App 和 MCP 调用规则。选择「指定模型」后，APP 的下一次问答（包括旧版发送的 `model:"auto"`）使用已保存的独立模型选项，无须重装 APP；不改变 Siri 设置和 MCP 请求。

- 只允许选取已授权、启用、当前健康且具备相应能力的线路，开发试用线路不作为日常 APP 主力。
- 「不可用时改用智能调度」默认关闭；开启时只在发请求前检查并选择适合文字或附件的健康模型。固定模式不重复派发失败请求。关闭模型仍不可使用。
- 付费线路的授权、现有额度及计费遵循原配置，本开关不授权新供应商、不充值、不增加额度。
- APP token 仅可查看自己的选择和提问，不能修改此设置。网页 owner 会话与同源校验保护 `POST /api/dialogue-settings`。配置只保存模型编号、模式和回退开关；未保存任何对话或附件。升级需应用 `drizzle/0014_dialogue_preferences.sql`（默认自动模式，原 Siri 配置保持不变）。

## APP 更新检查（不自动安装）

在自己的 Worker Secret 或私有 Node 环境变量内配置 `SOLAR_APP_RELEASE_REPOSITORY=qjw951215-collab/Solar-Multi-Model-MCP` 使用项目公开发行版；自定义发行版时改成自己授权的 `owner/repo`。这只指定公开下载仓库，不会连接维护者的推理服务器。升级服务先应用 `drizzle/0015_app_release_manifest.sql`。在控制台「设置 → APP 更新」中，确认自己的构建 CI 完成、实际已发布的 IPA 文件、SHA-256 和字节数，然后保存版本号、正整数构建号、指定仓库的 HTTPS 发行包下载地址及纯文本更新说明。未核实不得填写；默认没有可下载版本。服务只保存经管理员确认的元数据，不下载或执行发行包、不保存 GitHub 凭据。撤下更新信息不删除 GitHub 发行包。

APP 的独立认证状态查询可选返回 `app_update`，包括 `version`、`build`、`download_url`、`sha256`、`size_bytes`、`release_notes`；未设置时为 null。旧版 APP 可忽略新增字段。APP 只读，不可修改发布信息。下载需使用本人授权的 GitHub 登录（私有仓库需有访问权限）、核验 SHA-256，并依法自行签名安装；服务不会绕过设备签名或静默安装。不要贴出私人下载链接或访问口令。
