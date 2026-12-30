# 将 Solar MCP 添加到 ChatGPT（独立版）

本仓库仅提供源码，**不是作者的共享 MCP 服务**。每人独立部署、使用自有密钥和访问口令。推荐 Cloudflare Workers HTTPS + OAuth，此版不依赖 ChatGPT Sites 托管。

## 1. 先部署并配置自己的模型

- 按 [Cloudflare 部署教程](CLOUDFLARE.md) 或复制 [AI 一键部署提示词](AI-DEPLOY.md)。
- 得到自己的 HTTPS 地址后，打开 `/setup` 配置需要的 API Key，核实免费保护；未配置的模型保持关闭。
- `/monitor` 是监控网页；`/mcp` 才是连接 ChatGPT 的 MCP 端点。不要混用。

## 2. 在 ChatGPT 网页端连接

最新官方流程见 [OpenAI：连接自定义 MCP 服务器](https://help.openai.com/zh-hans-cn/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)（功能根据账户和工作空间权限提供）。

1. 在 ChatGPT 网页版打开「插件」，点击「＋」，选择添加自定义 MCP 服务器。
2. 名称填 `Solar 多模型助手`，描述可写「私人多模型 MCP，按授权调用本人免费 API」。
3. 填自己的 HTTPS MCP 地址：`https://<你的-worker-domain>/mcp`，认证方式选 OAuth。不要选无认证，也不要把口令放在 URL。
4. 阅读风险提示，创建插件，启动授权；核对客户端和回调域，输入自己的 MCP 访问口令，同意后点击页面「返回客户端」。授权持久化使用 OAuth 的 refresh token，不需将口令交给聊天内容。
5. 检查发现的工具默认为 3 个核心工具（ask_model、cross_check、models_status）。创建、安装或连接后开启新对话，以 @ 选取自己的 Solar 插件；先运行状态检查。

官方文档指出完整自定义 MCP 接入适用于符合条件的 Business/Enterprise/Edu 网页端及相关授权角色。个人账户可能有不同阶段的插件创建能力；以实际界面为准。移动端不能直接新建自定义 MCP；已有插件能否在移动端调用取决于账号/客户端支持。没有相关权限时不要绕过限制，可用兼容 OAuth/HTTP/stdio 的其他 MCP 客户端。不要将个人服务发布到公共插件目录或向其他人开放私有 API。

## 3. 使用与验证

```text
调用我已安装的 Solar MCP 的 models_status(include_disabled:true) 查看当前模型配置，不发起生成请求。
```

```text
经我授权，在「模型」页明确启用 DeepSeek 后调用 ask_model（model: deepseek），仅用一句非敏感的个人开发测试问题，输出 MCP_OK，并报告模型与用量。不要自动回退或调用收费模型。
```

监控网页显示真实的外部模型调用，不是 ChatGPT 内部模型路由。网站仅保存最近 7 天调用元数据；上游供应商另有各自的数据政策。不要发送密钥、个人信息、机密数据。ChatGPT 消耗与外部 API 免费额度是不同的；不承诺零 ChatGPT 用量。

## 4. 已有旧版连接如何升级

若旧版是私人 Sites 托管或其他旧地址：先配置自己的独立版并在新连接中验证工具和一次授权的免费调用，再断开旧连接。不要删除其他仓库或旧账户数据。
若已使用同一独立 Worker：仅更新源码、迁移及必要的工具元数据，保留 Worker、访问口令、加密密钥、D1、KV 和 API Keys。若工具缓存仍显示旧提供商，在账号提供的管理界面执行「刷新工具」，或按官方授权流程重新连接；不要把已保存密钥复制到聊天中。

## 5. 其他客户端

Node/Docker 仅提供 HTTP Bearer 与 stdio（见 README）；Cloudflare Worker 提供 OAuth 2.1。ChatGPT 无法直接连接本机端口，使用受支持的安全远程部署或 OpenAI 官方安全隧道；不能用匿名公网接口代替认证。

English: Deploy your own Cloudflare Worker and configure your own keys at /setup. In an eligible ChatGPT web account, open Plugins, add a custom MCP server with your own HTTPS /mcp endpoint and OAuth, complete owner authorization and discover the tools. Test models_status first. Do not share your private endpoint or credentials. Account eligibility and client support vary; use a compatible client if custom MCP is unavailable.

[Cloudflare 教程](CLOUDFLARE.md) · [AI 一键部署](AI-DEPLOY.md) · [返回首页](../README.md)

### 全供应商模型推理等待与 TackleKey 长文本

SolarOS 2.3 全供应商、全部模型文本与媒体推理不再设置 Solar 本地固定总等待时限，真实客户端取消会传递到支持的外部请求。硅基流动所有文本模型统一使用 SSE，兼容上游同一请求返回的 JSON；只读取最终正文、用量及明确结束状态。长任务持续刷新监控，网络断开、未完成流或未知计费结果不会自动重试。控制台前台轮询实时检测模型健康状态变化并刷新「待处理」，不发起额外模型调用，不删除历史。

在部署者明确设置 `SOLAR_LOCAL_QUOTAS=off` 后，普通的已授权文本、媒体、Siri、MCP 和交叉验证请求不再使用原有统一 1024 Token 或按渠道 4096/8192/12288 Token 的人为输出预算。具体模型的已公布输出容量优先；Claude 四款均采用 128,000 Token，Gemini 3.5 Flash Lite 采用 65,536 Token；硅基流动 Kimi 按其官方模型上下文容量预留输入/推理/系统空间，其他已证实的模型最大输出遵循开发商规格。渠道上限未公布时不发送人为输出上限，由提供商决定。不为不支持的模型强制设置推理参数；在原生模式中不强行关闭支持思考的模型。旧的 TackleKey Claude 每型号环境变量在 quota-off 原生模式不再限制输出；启用本地保护的部署仍保留旧默认与显式配置。官方渠道实际接受的参数以服务端为准；不会在拒绝或未知计费后盲目重发。

内部明确授权的小型健康检查仍使用 8/128 Token（已有视觉/特殊短验使用专用测试值），避免为探测无意产生高额费用；不影响实际正常任务。上游目录、零价、计费、防重试、请求取消、官方额度与日志隐私保护不变。响应仅使用真正正文，结构化的 reasoning_content 等不返回、不记录；硅基流动原生模式下 length 结束视为未完成，避免错误返回未标记的推理草稿。真正断开的流和超过资源安全界限的响应明确报错，不静默截断、不重试；已确认计费的实际 Token 仍保留。没有本地固定推理等待时限，但平台、上游及客户端的真实限制仍存在。Claude 原生模式默认使用流式，兼容同一请求返回 JSON；TackleKey 私有部署仍可用既有 `TACKLEKEY_CLAUDE_STREAM=false` 关闭流式。上游可能提前拒绝不支持的长请求，不保证所有聚合通道都接受开发商最大容量。

规格依据：[硅基流动 Chat Completions](https://docs.siliconflow.cn/docs/api/chat-completions-post)、[硅基流动模型问题排查](https://docs.siliconflow.cn/docs/userguide/faqs/misc)、[Anthropic 思考与输出规格](https://platform.claude.com/docs/en/build-with-claude/thinking/reference/configuration)、[DeepSeek Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/)、[LongCat Chat API](https://longcat.chat/platform/docs/api/chat.html)、[GLM-5.3-Flash](https://docs.bigmodel.cn/cn/guide/models/vlm/glm-5.3-flash)、[Qwen3.8-27B](https://help.aliyun.com/en/model-studio/qwen3-8-27b)。


### 长上下文、跨模型与媒体

- `ask_model` 的文本输入不再限制为 12,000 字符。默认文本传输防护为 2,000,000 UTF-16 代码单元 / 8 MiB，部署者可按实际宿主内存调整；不等同于每个模型都拥有该上下文。上游不支持时明确返回错误，不截断原文、重放付费请求或自动续费。
- `cross_check` 仍默认优先两个不同 API 供应商。如果使用者明确授权多路推理，可用 `targets` 指定多个不同已启用 model route（同一供应商的不同模型也可用），或设置 `max_models` 申请更多，执行以有界并发分批进行。重复模型及未启用线路不发起调用。
- 支持媒体的客户端可提交 `ask_model({model:"...",prompt:"...",media:{mime_type:"image/png",data:"<BASE64>"},allow_media:true})`。仅发送使用者明确授权的非敏感附件；支持格式以模型状态所示能力及上游实际返回为准。旧客户端如缓存旧工具参数，需要刷新工具列表；现有文本调用无需更改。硅基流动官方文档确认的图片路线可显式选择、不会自动选中；账号实际能力仍需验证。详见 [硅基流动媒体能力](SILICONFLOW_MEDIA.md)。
- 媒体默认解码 8 MiB，图像最大边长 4096 像素且总像素不超过约 16M；可配置的安全传输边界仍受 Cloudflare Workers 128 MiB 内存及提供商更小限制约束，文本和媒体合并请求最大 20 MiB。不能承诺所有模型均能处理大文件，不发送个人、秘密或 API 密钥。

### 显式指定实际供应商与未完整回答
不填 provider 时，旧版逻辑 route_id 可以按已验证的同款模型迁移或自动选用。显式填写 provider 即为**实际供应商固定要求**：如果旧路由已迁移至另一供应商，不发送请求，使用 `models_status` 返回的 provider_id 重新选择。可以明确固定已授权、已验证的同型号 AIHubMix 付费备用线路，不会在该固定请求中自动切换供应商。不同型号、未授权线路、身份矛盾均禁止替代。
模型真实结束于输出长度上限时，存在正文则标记 `truncated: true` 和可见警告；无正文、明确过滤或未完成时不假称成功。可核实的实际 Token 用量保留，即使请求未完整成功；未知费用保留未知，不自动补发。Google Gemini 官方 GenerateContent finishReason / modelVersion、火山方舟 Responses status / incomplete_details 以及 OpenAI-compatible finish_reason 分别按供应商响应协议解释，旧兼容响应未提供该字段时不捏造信息。
