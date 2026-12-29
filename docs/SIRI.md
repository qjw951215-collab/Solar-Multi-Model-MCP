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
- 不使用 AMD/NVIDIA 官方开发试用进行日常 Siri；Google 直连接口有地区限制；经验证的同型号聚合路线独立授权。新部署不默认授权任何付费服务，已明确授权的付费线路可参与语音，按量计费；本地预算是否生效由部署配置决定。当前 Worker 模板只计量，不设本地上限。媒体模式保持原始独立接口，不走文本聚合迁移或付费备用。

旧兼容模式：`{"mode":"ask","model":"gemini","prompt":"非敏感问题"}` 固定单模型；关闭 voice 开关时 `cross_check` 保留两个不同 stable 提供商的原输出，不影响普通 MCP 三个工具规则。可通过 `SIRI_CROSS_CHECK_TARGETS` 配置旧版默认两条 stable 路线。 `{"mode":"status"}` 只读查询，不调用推理。

## 新建图片 / PDF / 短媒体分析快捷指令

**不会自动读取相册、屏幕、录音或文件。** 只有你选择文件、明确同意传给指定提供商才发送，输入必须不含个人、机密信息。Gemini 免费层可能使用内容改善产品，见 [官方条款](https://aistudio.google.com/docs/terms)。本项目仅保存调用元数据，不存媒体、问题或回答；供应商数据政策另行适用。

在快捷指令编辑器启用「在共享表单中显示」，输入类型选择图像、PDF 或媒体。也可另加选择照片 / 选择文件动作。图片使用「调整图像大小」（最长边建议 1024 像素）及「转换图像」为 JPEG，调整质量至文件小于 512 KiB；其他文件应提前裁剪到同一限制。用「Base64 编码」动作，关闭换行；再用「听写文本」或者「询问输入」收集问题。
复用现有语音接口 URL、POST、Authorization 和 Content-Type，JSON 字典字段：

```json
{
  "mode": "media",
  "model": "cf_llama4",
  "prompt": "描述这张图片",
  "media": {
    "mime_type": "image/jpeg",
    "data": "Base64 编码动作的输出变量"
  },
  "consent": true
}
```

- 图片：JPEG 或 PNG，最长边不超过 2048 像素，默认 `cf_llama4`（Cloudflare Llama 4 Scout），也可明确选 `gemini`。
- PDF：`model: "gemini"`、`mime_type: "application/pdf"`，选择 PDF 文件后 Base64 编码；默认分析完整可传输的小 PDF，不把 PDF 假装成文本。
- 短音频：`audio/mpeg`、`audio/mp4` 或 `audio/wav`；短视频：`video/mp4`；都用 `gemini`。媒体最多一个 512 KiB 文件，仅内联数据，不接受远程链接或持久化上传。较大 PDF 可先拆分、图片可先压缩；长媒体应另行设计分段流程。
- `consent: true` 必须由用户实际选择同意后设置。不得在共享快捷指令硬编码私人口令。后续同样读取 reply 并朗读。
- Gemini 先用官方免费 [countTokens](https://aistudio.google.com/docs/tokens) 预估输入（非推理），预留余量、再原子检查本地预算；失败不发推理。Cloudflare 图片使用保守预留；所有媒体请求共享既有路线预算/冷却，不开启付费，不自动换供应商。官方模型支持情况：[Gemini Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)、[Llama 4 Scout](https://developers.cloudflare.com/workers-ai/models/llama-4-scout-17b-16e-instruct/)。

验证：Node 与 Workers 的模拟集成测试覆盖单模型 / 多模型、媒体传输、Token 预检、权限、边界和元数据脱敏。部署后需在自己的 iPhone 用无敏感信息的图片和 PDF 真机测试；模拟通过不等同于上游媒体接口实时可用。
