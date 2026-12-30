# Solar 原生 iOS App 接入

[下载 Solar 1.5.0 未签名 IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/tag/solar-ios-v1.5.0) · [iOS 源码、功能及构建说明](../ios/README.md)

首次安装需使用自己的合法签名方式；升级请保留同一团队/签名及 Bundle ID `org.solar.dialogue` 覆盖安装，不要卸载原 App。

此方式连接你自己部署的 SolarOS（Cloudflare Worker / Node / Docker），不使用作者的个人实例。App 只获得问答权限，不是管理员或 Siri 客户端。

1. 生成独立的 32 随机字节（64 个十六进制字符）访问口令，例如在可信的本地终端执行 `openssl rand -hex 32`。不能和现有的 `SIRI_ACCESS_TOKEN`、`MCP_ACCESS_TOKEN` 相同。不要把生成结果发到公开仓库、聊天、日志或 URL。
2. 在自己的 Cloudflare Worker → Settings → Variables and Secrets 添加 Secret `SOLAR_DIALOGUE_TOKEN`，或在 Node / Docker 的私有环境变量配置中设置同名变量并重启。无需更换现有 Siri 密钥或 MCP OAuth 登录。
3. 在 Solar 对话 App 的服务器连接处填写自己的完整 HTTPS 接口地址（例如 `https://YOUR-WORKER.workers.dev/api/dialogue`），以及刚生成的 App 访问口令。App 不接收模型供应商 API Key。轮换或者删除该 Secret 可撤销 App 权限，不影响 Siri。
4. 测试连接仅发送 `{"mode":"status"}`，只读状态、不调用模型。实际推理沿用当前已选、已启用和已授权的路由与计费规则；付费调用可能产生费用，不自动充值。无需额外配置模型 API。测试应使用非敏感内容。

## API 合约

- `POST /api/dialogue`，`Content-Type: application/json`，请求头 `Authorization: Bearer <SOLAR_DIALOGUE_TOKEN>`。
- `{"mode":"status"}`：只读，不消耗推理额度。
- `{"mode":"ask","model":"auto","prompt":"你好"}`：现有单模型 / 自动路由问答（1–2000 字）。
- `{"mode":"media","model":"auto","prompt":"描述图片","media":{"mime_type":"image/png","data":"BASE64"},"consent":true}`：现有媒体限制和显式同意要求保持不变，支持已配置且有能力的模型；单文件 512 KiB，图片最长边 2048 像素，其他模式/媒体限制见 [Siri 媒体](SIRI.md)。不要发送敏感文件。
- JSON 返回 `{ok,reply,client:"Solar Dialogue",model?,provider?,media?}`。缺失或与已有口令冲突时返回 503，口令错误 401；禁止其他操作与未知字段，未授权不发推理。无任何 Siri 口令或管理员口令回退。
- `/api/siri`、`/mcp`、管理页面以及原授权 Cookie 不接受独立 App 口令。停用 App 配置不会影响这些原有功能。
- 服务端调用历史仅保存模型、客户端类型、供应商、时间、状态、用量和已知费用等元数据，不保存问题、回答、附件内容、明文口令或原始客户端信息。App 可在本地保存自己的对话。
- 开发者测试均使用合成数据和模拟上游；部署后可在自己的设备进行只读连接测试。


## 在网页上独立管理 APP 模型

管理员登录自己的 SolarOS 控制台，打开「任务 → APP 对话 → 管理」。默认「智能调度」不改变现有 App 和 MCP 调用规则。选择「指定模型」后，APP 的下一次问答（包括旧版发送的 `model:"auto"`）使用已保存的独立模型选项，无须重装 APP；不改变 Siri 设置和 MCP 请求。

- 只允许选取已授权、启用、当前健康且具备相应能力的线路，开发试用线路不作为日常 APP 主力。
- 「不可用时改用智能调度」默认关闭；开启时只在发请求前检查并选择适合文字或附件的健康模型。固定模式不重复派发失败请求。关闭模型仍不可使用。
- 付费线路的授权、现有额度及计费遵循原配置，本开关不授权新供应商、不充值、不增加额度。
- APP token 仅可查看自己的选择和提问，不能修改此设置。网页 owner 会话与同源校验保护 `POST /api/dialogue-settings`。配置只保存模型编号、模式和回退开关；未保存任何对话或附件。升级需应用 `drizzle/0014_dialogue_preferences.sql`（默认自动模式，原 Siri 配置保持不变）。

## APP 更新检查（不自动安装）

在自己的 Worker Secret 或私有 Node 环境变量内配置 `SOLAR_APP_RELEASE_REPOSITORY=qjw951215-collab/Solar-Multi-Model-MCP` 以使用项目公开发行版；自定义发行版时改成自己授权的 `owner/repo`。这只指定公开下载仓库，不会连接维护者的推理服务器。升级服务先应用 `drizzle/0015_app_release_manifest.sql`。在控制台「设置 → APP 更新」中，确认自己的构建 CI 完成、实际已发布的 IPA 文件、SHA-256 和字节数，然后保存版本号、正整数构建号、指定仓库的 HTTPS 发行包下载地址及纯文本更新说明。未核实不得填写；默认没有可下载版本。服务只保存经管理员确认的元数据，不下载或执行发行包、不保存 GitHub 凭据。撤下更新信息不删除 GitHub 发行包。

APP 的独立认证状态查询可选返回 `app_update`，包括 `version`、`build`、`download_url`、`sha256`、`size_bytes`、`release_notes`；未设置时为 null。旧版 APP 可忽略新增字段。APP 只读，不可修改发布信息。公开发行版无需 GitHub 登录；如使用自建私有发行仓库则须本人有访问权限。下载后核验 SHA-256，并依法自行签名安装；服务不会绕过设备签名或静默安装。不要贴出私人下载链接或访问口令。
