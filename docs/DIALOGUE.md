# Solar 对话（Solar Dialogue）独立 App 接入

此方式连接你自己部署的 SolarOS（Cloudflare Worker / Node / Docker），不使用作者的个人实例。App 只获得问答权限，不是管理员或 Siri 客户端。

1. 生成独立的 32 随机字节（64 个十六进制字符）访问口令，例如在可信的本地终端执行 `openssl rand -hex 32`。不能和现有的 `SIRI_ACCESS_TOKEN`、`MCP_ACCESS_TOKEN` 相同。不要把生成结果发到公开仓库、聊天、日志或 URL。
2. 在自己的 Cloudflare Worker → Settings → Variables and Secrets 添加 Secret `SOLAR_DIALOGUE_TOKEN`，或在 Node / Docker 的私有环境变量配置中设置同名变量并重启。无需更换现有 Siri 密钥或 MCP OAuth 登录。
3. 在 Solar 对话 App 的服务器连接处填写自己的 HTTPS 服务 origin（例如 `https://YOUR-WORKER.workers.dev`），以及刚生成的 App 访问口令。App 不接收模型供应商 API Key。轮换或者删除该 Secret 可撤销 App 权限，不影响 Siri。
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

