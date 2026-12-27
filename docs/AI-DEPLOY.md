# AI 一键部署提示词 / AI-assisted deployment

复制整段到拥有终端或网站部署权限的 AI。使用自己的 API 密钥；不要粘贴到公开对话、仓库或 issue。

```text
请克隆 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 并为我部署独立、私有的多模型 MCP 和太阳系实时监控网站。不得使用作者账号、密钥或数据库。
1. 阅读 README、SECURITY、.env.example；检查 Node.js 24 或 Docker、网络及持久化能力。优先现有授权环境和免费方案，不购买主机、充值、绑定卡或升级套餐。
2. 生成至少 32 字符随机 MCP_ACCESS_TOKEN，采用秘密管理器或权限 600 的 .env；仅配置我自己授权的 API Key，不展示、打印、提交或共享任何密钥。
3. 免费确认变量默认 false，实际核实免费账户、额度硬限额和条款后再启用。OpenRouter key 必须明确 $0 限额，NVIDIA 条款单独确认；火山方舟须确认安心体验模式或真实累计 40 万 Token 硬限制且有足够免费额度。Cloudflare 必须确认 Workers Free 为当前套餐，使用仅限 Workers AI 的账户 token 与账户 ID，每日 10000 Neurons 耗尽停止；不启用付费网关。AMD Token Factory 只允许自己的密钥和非生产开发测试，禁止公开网关、第三方或敏感信息；每日免费点数限额耗尽即停。不能确认则停用。禁止付费回退、自动重试和联网工具。
4. 执行 npm ci、npm run build、npm test、npm start，或 docker compose up -d --build。默认只监听 127.0.0.1。如用户选择 Cloudflare Workers，请阅读 docs/CLOUDFLARE.md，按免费方案创建单独 Worker、D1、OAuth KV，设置自己的 Secrets，测试 OAuth 与监控。远程访问必须使用授权的 HTTPS 私有部署并启用安全 cookie，不公开无鉴权 MCP，不把 token 放到 URL。
5. 测试 initialize、tools/list、models_status、拒绝匿名和伪造身份头、监控登录及模拟调用元数据。未经我批准不进行真实生成；真机/实际模型和模拟测试分开报告。
6. 私下交付我的 /monitor 和 /mcp 地址、适配客户端的接入配置（密钥占位符）、可用模型与免费额度说明。
7. 若我要求 ChatGPT 自定义 MCP，确认我的客户端、套餐及受支持的认证方式。独立版 Bearer 并非 OAuth。若具备 ChatGPT Sites 私有 MCP 构建权限，按官方工作流新建我自己的私人 Site，复用 lib/gemini-mcp.mjs、lib/mcp-monitor.mjs、drizzle SQL、web/solar.tsx 和 monitor.css；D1 绑定 DB，使用受信的平台身份并在服务端注入 x-solar-verified-owner（删除客户端传入值），使用平台秘密环境变量与原生 MCP 连接，确保 /mcp 和 /api/monitor 身份一致且拒绝未认证用户。不得继承作者的 Site ID。若不具备权限则说明阻塞，不假造部署成功。
```

English: Clone the repository, deploy one private instance using my own keys, verify free-tier protections, generate a strong access token, run npm ci/build/test, secure HTTPS if remote, and verify authenticated MCP and dashboard routes. Do not enable billing, make real inference requests without consent, or disclose keys. If the client requires OAuth, use a supported authentication integration, not an unauthenticated endpoint.
