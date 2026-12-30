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

SolarOS 2.0 全供应商、全部模型文本与媒体推理不再设置 Solar 本地固定总等待时限，真实客户端取消会传递到支持的外部请求。硅基流动所有文本模型统一使用 SSE，兼容上游同一请求返回的 JSON；只读取最终正文、用量及明确结束状态。长任务持续刷新监控，网络断开、未完成流或未知计费结果不会自动重试。

普通已授权的 Claude 文本请求默认使用同一个 OpenAI 兼容流式请求，不施加本地固定总等待时限（也不额外用短空闲时限误断正常长推理）；默认输出 Token 上限保持不变；达到输出上限且无正文时明确失败。有正文但结束原因为 length 时返回部分正文、truncated=true 和警告，不计为完整成功；对于上游明确返回且型号正确的已完成响应，失败记录也保留实际上报的 Token，用量未知或货币计价未报告时保留未知值。服务不输出推理原文，不重发超时、不完整流或未知计费结果。上游返回非流式 JSON 时解析该同一个响应；若特定渠道不兼容，可由部署者在自己的私有配置中设置 `TACKLEKEY_CLAUDE_STREAM=false`，后续文本调用恢复非流式（同样无本地固定推理时限）。Siri、cross_check、媒体和管理端短测试同样不施加本地固定推理截止，保留原有非流式策略与输出预算。目录、额度、计费与媒体 Token 检查仍保留有限预检时间。上游供应商、ChatGPT/MCP 客户端、iOS/Siri 或 Cloudflare 平台自身的超时、连接关闭及其他限额仍然有效；服务不保证无限等待或上游成功。参考 [TackleKey API](https://tacklekey.com/examples/curl)、[流式 Chat Completions 协议](https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events)。

部署者如已独立确认对应 TackleKey 渠道允许更大的输出窗口，可仅在自己的 Worker 变量或本地环境中按型号设置 `TACKLEKEY_CLAUDE_SONNET_56_MAX_TOKENS`、`TACKLEKEY_CLAUDE_OPUS_56_MAX_TOKENS`、`TACKLEKEY_CLAUDE_FABLE_52_MAX_TOKENS` 或 `TACKLEKEY_CLAUDE_HAIKU_55_MAX_TOKENS`。默认 Sonnet 8192、Opus/Fable 12288、Haiku 4096；仅普通 TackleKey Claude 文本可扩展至本地软件接受的 32768，Siri、媒体、交叉验证、测试及其他供应商不会受影响。软件接受范围**不是上游承诺**；上下文容量不等于最大输出。未配置、非法数字或超出范围会保留原值。调整可能增大实际消费，不建议未经确认直接设为最大值；保持一次请求，无正文不再补发。无新增 MCP 参数。
