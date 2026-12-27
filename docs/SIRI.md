# Jarvis / Siri 快捷指令（可选）

仅部署者本人使用；无需改动现有 /mcp、OAuth、网页访问口令、API Key、加密密钥或数据库。默认关闭。不会申请计费、重试或回退至其他模型。

## 启用

1. 在原有 Worker 的 Settings → Variables and Secrets 中新增 Secret `SIRI_ACCESS_TOKEN`。
2. 使用密码管理器生成独立随机 64 位十六进制口令（32 字节熵），与 MCP_ACCESS_TOKEN 及加密密钥不同。不要提交到仓库、聊天或共享快捷指令。不要替换已有 Secrets。
3. 保存到本人的 iPhone；撤销时删除该 Secret，轮换只修改该 Secret 即可。

## iPhone 快捷指令

创建名为 Jarvis 的快捷指令：
- 听写文本（中文），仅输入非敏感问题。
- 获取 URL 内容：自己的 HTTPS Worker 地址 + `/api/siri`。方法 POST。
- 请求头：Authorization = Bearer 加空格再接自己的 Siri 专用口令；Content-Type = application/json。
- 请求体 JSON：mode 为 ask，model 为 gemini，prompt 为上一步的听写文本变量。
- 获取字典值：reply。
- 朗读文本：上一步的值。

说“嘿 Siri，Jarvis”。运行前确认快捷指令网络访问授权。不要公开或共享内含口令的快捷指令。Siri 是快捷指令入口，不替换系统默认 AI。原有 MCP 客户端不变。

其他请求：
- `{"mode":"status"}` 仅查询路由配置状态，不消耗模型推理额度。
- 单模型模式的 `model` 可填写 `orca_deepseek`，须在模型面板单独启用并核实免费专用密钥；该共享免费线路暂列 flaky，不自动加入 stable 交叉验证。
- `{"mode":"cross_check","prompt":"非敏感问题"}` 通过真正的 MCP cross_check 并发选择两个不同提供商的就绪 stable 路由，分别朗读结果，不额外进行总结模型调用；部分失败会明确提示。可选：Worker 的普通 Text 环境变量 `SIRI_CROSS_CHECK_TARGETS` 填两个逗号分隔的 stable route_id（不同提供商），仅更改 Siri 默认组合，不影响 MCP 或其他客户端。留空恢复自动选择，参数不合法或路线不可用时停止，不会自动改用其他路线。需要时可在快捷指令 JSON 增加 `"targets":["gemini","cf_llama_33"]` 显式指定一对已就绪的模型，仍须遵守各提供商地区和免费条款。status 响应包含 `cross_check_targets`（未设置为 null）。
- 单模型可把 model 改为已启用的 route_id。默认固定 gemini，不成功不切换。

HTTP 成功返回 `{"ok":true,"reply":"..."}`，失败返回 `{"ok":false,"reply":"..."}` 与相应状态码；快捷指令的网络动作可能对非 2xx 直接报错。所有调用复用现有认证后内部 MCP 调用、日预算、冷却、免费确认与监控。监控只记录现有模型调用元数据，不记录听写问题或模型回答；第三方供应商数据政策另行适用。

上线检查：先用无口令请求验证 401（未启用时 503），配置专用 Secret 后在 iPhone 运行 status 路径，确认不产生推理请求。再由本人主动发起一条非敏感问题测试。不要进行自动付费或重试。

诊断：Gemini 上游失败时，Siri 的 reply 会包含 HTTP 状态码和经白名单验证的 Google 错误类别；已识别的地区限制会单独标注。不会直接输出上游原始错误正文、密钥或提示词，不增加调用、重试、记录或改变配额。其他供应商仍保留原有通用错误提示。

## 可选自然语音交叉验证

设置 Worker 普通 Text 变量 `SIRI_VOICE_ASSISTANT=true`，原有 cross_check 快捷指令不必修改。也可明确使用 `{"mode":"voice","prompt":"非敏感问题"}`。最多三家不同免费提供商：两个独立答案并发，第三家独立审阅并整合；仅朗读成功答案。若仅一家可用，直接回答；全部失败，仅返回一句温和提示，故障状态保留后台，不重试、不付费、不伪造结果。自动候选来自当前已启用且健康的 OrcaRouter、Groq、Cloudflare、非 NVIDIA OpenRouter 免费路由，跳过开发测试专用、一次性试用、地域受限及预算/冷却不可用入口；只选择三条，不耗尽所有模型。每条候选阶段约 6.5 秒、第三家约 7 秒的外部请求期限。禁止敏感内容，供应商数据条款另行适用。

日常 Siri 自适应语音：优先采用健康且验证成功的 Cloudflare Llama 3.3 70B 主回答模型；最多两条其他合规免费路线独立核对，再由主模型综合。主模型不可用时重新选择当前健康路线（不重试已失败请求）。仅有一家时直接回答；主模型失败但其他模型有有效结果时朗读有效答案。NVIDIA 官方开发试用与 AMD 开发评估保留为显式 MCP 开发测试，不加入日常 Siri。
