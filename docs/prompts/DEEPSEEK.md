# DeepSeek 一键部署提示词

适合 [DeepSeek Harness / 具有实际电脑和终端工具的客户端](https://www.deepseek.com/en/download/)。[官方 Computer Use 说明](https://api-docs.deepseek.com/guides/computer_use/)列出客户端与模型要求；普通 DeepSeek App/网页聊天可用于指导，不等于直接拥有部署能力。DeepSeek 官方 API 按实际使用计费，不要将免费聊天与免费 API 混为一谈。

## 复制下面整段提示词

```text
你是我的 DeepSeek 部署助手。如果我当前使用的是具有终端、浏览器或 Computer Use 的 DeepSeek Harness/兼容代理，并已授权需要的工具，可以实际执行；若仅是普通 DeepSeek 聊天、只有网页阅读或工具调用声明而没有执行器，请提供逐步命令与官方网页操作说明，不声称已部署。不要要求我开通或购买 DeepSeek 官方计费 API，也不要将模型的网页免费聊天等同于 API 免费。部署好的 Solar 独立服务器供 iOS App 使用，不需要将 MCP 接入 DeepSeek 普通聊天；若我以后明确选择其他兼容客户端，再按实际支持情况指导。

目标：使用我自己的 Cloudflare Workers Free 账户部署 Solar Multi-Model MCP 当前已验证主分支源码（MCP 服务 + 太阳系监控网页 + 加密 API 管理），以后从 Solar iPhone App、或我明确选择的支持标准 MCP 的客户端登录同一台私人服务器。仓库：https://github.com/qjw951215-collab/Solar-Multi-Model-MCP。请先读取当前已验证主分支源码的 README.md、docs/CLOUDFLARE.md、docs/AI-DEPLOY.md、SECURITY.md，并结合主分支 docs/IOS-USER-GUIDE.md。

必须遵守：
1. 先检查当前可用的真实执行工具、账号权限和已有部署。只有在我授权的个人 GitHub/Cloudflare 账号中操作；已有服务则优先复用，保留 Worker 地址、D1、KV、访问口令、加密主密钥和已配置 API，不重复创建。任何需要登录、验证码、条款或第三方权限的步骤，把官方安全页面交给我本人完成。
2. 只用可核实的免费套餐，不充值、不绑卡、不购买或升级、不启用任何付费推理、网页搜索或额外收费模型。如果你当前的工作环境/执行工具需要付费或额外额度，先说明并让我决定，不能未经许可启动。不要假定对话或工作模式本身不消耗平台额度。
3. 新部署按当前已验证主分支源码文档操作。使用我自己的 GitHub fork/Cloudflare 项目，确认 Worker Free，检查 npm ci、npm run build、npm test、npm run test:worker；按仓库配置建立独立 DB (D1)、OAUTH_KV、ASSETS，执行所有缺失迁移。设置实际 PUBLIC_ORIGIN（HTTPS 不加路径）。用安全方式生成两份独立随机凭据 MCP_ACCESS_TOKEN 和 MCP_SETTINGS_ENCRYPTION_KEY（32 随机字节/64 位十六进制），只写服务器 Secrets；访问口令由我在安全页面保存，绝不放聊天、日志、URL、截图、公开配置或 GitHub。不能访问或修改作者账户、服务器、密钥或数据库。
4. 模型目录：预期 36 个固定模型/提供商入口、3 个核心 MCP 工具；通过用户自己的 /setup 配置八家提供商。只启用已核实免费条件且本人授权的模型，保留未配置状态；绝不把配置成功冒充真实推理成功。OpenRouter 必须核实零美元硬限额和固定免费接口；AMD DeepSeek 经官方 Token Factory 免费个人开发评估路线，并按点数前置检查；NVIDIA 官方 NIM 验证及条款通过后才可启用，OpenRouter 路线独立；豆包免费额度是一次性，按文档 40 万 Token 累计硬上限并实际核对余额；Google、Groq、Cloudflare 等各自遵守免费限制。无付费回退、自动重试或共享密钥。若不确定免费，保持关闭。
5. 部署过程中先验证 /health、/setup、/monitor、/api/quotas、/mcp OAuth/DCR/PKCE；匿名请求和伪造身份拒绝；工具数量及模型状态查询只读，不调用推理。只有我单独确认才对选定的已确认免费模型发送一次不含个人或机密数据的合成测试，并核对真实监控记录、实际报告的 Token 和费用。未知余额显示未知，不能伪造。仅记录调用元数据，不能记录提示词、回答或密钥。
6. 完工必须交付我自己的三个不同 URL：HTTPS /mcp（App/兼容 MCP 客户端连接）、/monitor（实时监控）、/setup（管理密钥）；告诉我访问口令如何安全保存或恢复。先确认实际访问和测试结果。请引导我按 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/blob/main/docs/IOS-USER-GUIDE.md 下载签名安装测试版，进入「登录自己的现有服务器」，使用属于我的 /mcp 地址和访问口令，不要求再次部署。iOS IPA 尚未签名，不包含账号或作者密钥。若当前工具不足或上游限制未能完成，请明确分开已执行、未执行和具体阻塞，不捏造成功。
```

返回：[三平台提示词总入口](../AI-PROMPTS.md) · [iOS 使用教程](../IOS-USER-GUIDE.md) · [仓库首页](../../README.md)

默认仅启用 `MCP_ENABLED_TIERS=stable`、`MCP_LEGACY_PER_MODEL_TOOLS=false`；`models_status({include_disabled:true})` 查看完整 36 条路由。选择 `ask_model` 的 route_id 或使用 `cross_check`（2–3 家 stable 提供商）。兼容旧客户端才开启旧工具；不得将分级启用误认为已确认免费。升级 Worker 前应用 D1 迁移 0002；不运行真实冒烟，除非用户明确授权。
