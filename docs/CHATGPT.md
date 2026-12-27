# 添加到 ChatGPT / GPT

本项目发布的是源码，不是作者的共享 MCP 服务。其他使用者部署独立实例并使用自己的 API Key。

## 路径 A：ChatGPT Sites 私有插件（推荐）

1. 在具备 Sites 和 Plugin Creator 权限的 ChatGPT 网页或桌面版中打开新会话，复制 [AI 一键部署提示词](AI-DEPLOY.md)，明确要求创建自己的「Sites 私有 MCP 插件」。
2. 让 AI 从本仓库提取模型核心、监控代码及网页，使用官方 Sites 构建和发布流程。确认创建的是自己的私有站点。按照官方界面，将自己的 API Key 存入私密 Secrets；核实每个免费保护项后启用。不要把密钥给仓库作者。
3. 按 Plugin Creator 的 Publish and install 流程完成发布并安装/连接；如需登录或权限验证，在官方界面完成。部署者应确认自己的站点及插件确实存在，不要只收取一份代码。
4. 在 ChatGPT 会话中选择刚安装的插件，先要求：「调用 Solar MCP 的 models_status 查看模型配置，不进行推理。」确认能找到工具；随后在允许的免费额度内，让 GPT 调用具体模型，例如「经我同意，把这个非敏感问题交给 Gemini 独立分析。」
5. 打开部署时生成的 /monitor 地址，可看实时模型行星和真实请求。站点与工具需要独立授权，不能读 ChatGPT 内部路由；ChatGPT 会话用量及 hosting allowance 与外部模型 API 免费额度各自独立。

若账户、地区或套餐不提供 Sites/Plugin Creator/MCP 安装功能，此路径不可用；请勿要求 AI 绕过访问限制，也不要错误共享作者的私人地址。

官方说明：[Model Context Protocol](https://learn.chatgpt.com/docs/extend/mcp) · [Sites](https://learn.chatgpt.com/docs/sites) · [Build plugins](https://learn.chatgpt.com/docs/build-plugins)。

## 路径 B：独立 Cloudflare Workers MCP

按 [Cloudflare 部署指南](CLOUDFLARE.md) 创建独立 HTTPS Worker。进入支持自定义 MCP 的 ChatGPT 客户端，添加自己的 /mcp 地址，选择 OAuth 认证。授权页核对客户端和回调域，用自己的访问口令批准，再点击「返回客户端」。安装后先调用 models_status。原始私人 Sites 与独立版互不共享密钥或历史。

## 路径 C：其他自托管远程 MCP

部署 Node/Docker 实例后，使用平台支持、安全的 HTTPS 与 MCP 认证方式。ChatGPT 可连接远程 MCP；本仓库独立版支持 HTTP Bearer 和本地 stdio，不包含 OAuth 授权服务器。若 ChatGPT 的自定义 MCP 流程需要 OAuth，使用正确的 OAuth 网关或上面的私有 Sites 路径；不要对外开放无认证端点。如果 ChatGPT 账户支持自定义 MCP，按 [官方连接指引](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) 添加并测试。实际支持功能以客户端和账户为准。

## English
Deploy a separate private Site with the AI deployment prompt, configure your own secrets, publish and install/connect the Sites MCP plugin, then select it in ChatGPT and invoke models_status first. Where unavailable, use a self-hosted server with a compatible MCP client and supported secure authentication; never expose an anonymous inference endpoint.
