# Solar MCP iPhone 使用教程

**Developer Preview，iOS 16+，需要自行签名。** 所有用户使用自己的 Cloudflare 账户、私人服务器和已确认免费的 API Key；项目没有共享服务器或密钥。

## 1. 下载并安装

- [直接下载 IPA](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/latest/download/SolarMCP-iOS-beta-unsigned.ipa)
- [SHA256 校验文件](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/latest/download/SolarMCP-iOS-beta-unsigned.ipa.sha256)
- 使用自己的合法签名证书、有效签名安装工具或 Xcode 安装。IPA 未签名，不是 App Store 发行版，不能承诺所有设备和签名工具均可安装。
- [原生 iOS 源码及构建说明](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/tree/bbc24ca49c4c2900b4a27ce6f42353191bef6a21/ios)。

## 2. 已有服务器：直接登录

1. 打开自己部署的监控网页，进入「管理」复制 MCP 连接地址；也可在 Cloudflare Workers 控制台复制自己的域名，末尾加 `/mcp`。
2. App 选择「登录自己的现有服务器」，填写 **自己的 HTTPS /mcp 地址** 与部署时设定的 **MCP 访问口令**。

   ```text
   https://my-solar.example-subdomain.workers.dev/mcp
   ```

   以上仅是假设地址。口令不是 Cloudflare 登录密码、模型 Key 或临时部署 API Token。
3. 确认这是自己的服务器，授权 App 通过 MCP 使用已确认免费的模型，然后连接。已有云端 API 配置与记录保留，不要重新部署或重置密钥。

如仍使用旧版 App，连接新版三工具服务前在网页「管理」按需开启旧版独立模型工具兼容开关；不要因此启用未经核实的模型。

## 3. 没有服务器：选择一种部署方式

### AI 辅助部署

[复制 GPT、豆包工作或 DeepSeek 部署提示词](AI-PROMPTS.md)，让具备网页/终端权限的 AI 在自己的账户部署 Cloudflare Workers Free。普通 AI 聊天只能指导。部署完成后按第 2 节连接即可，无需先添加到 ChatGPT 或豆包。

### App 内自动部署

1. 在 [Cloudflare 官网](https://dash.cloudflare.com/sign-up) 注册自己的账户，核实 Workers Free，不绑卡、不升级。
2. 在 App 打开官方临时令牌创建页，创建临时 API Token；如模板未带出权限，在 [API Tokens](https://dash.cloudflare.com/profile/api-tokens) → Create Token → Custom Token 中设置：

   | Account permissions | 访问 |
   | --- | --- |
   | Account Settings | Read |
   | Billing | Read |
   | Workers Scripts | Edit |
   | Workers KV Storage | Edit |
   | D1 | Edit |

   仅授权自己的单一账号，建议有效期 1 天。不要使用 Global API Key、Billing Edit 或其他无关权限。
3. 将临时 Token 仅输入 App 的安全输入框，验证账户和免费条件，选择自己的 Cloudflare 账户。
4. 确认免费部署。App 尝试创建独立 Worker、D1、KV、随机凭据和 HTTPS 连接地址；无法验证或部署失败会停止，不能绕过保护。
5. 完成后在 App「服务器」保存 MCP 地址与访问口令，撤销临时部署令牌。

Cloudflare Workers AI 六条模型路线可使用自己的 Workers Free 账号内置绑定；它们共享每日 Neurons 免费额度。是否可调用取决于初始分级、个人授权、当前免费账户状态和上游可用性，并不是所有模型都自动启用。

## 4. 日常管理

- **会话**：使用已配置及允许的模型，手动选择，不自动回退收费。
- **额度及星系监控**：查看实际调用、延迟和已报告 Token；未知余额不推算。自己的监控地址为 `https://<自己的Worker域名>/monitor`。
- **模型启停**：在自己服务器监控「模型」页搜索并逐个开关；非主力路线明确确认，不影响其他模型。
- **API 密钥**：在自己的服务器 `/setup` 或 App 提供的安全配置入口录入。对应 [提供商官方入口与免费条件](MODELS.md)；不在聊天、日志、截图或仓库中发送 Key。更新 API 不重置整体部署。

若要从 ChatGPT 调用模型，按 [ChatGPT 接入](CHATGPT.md) 使用同一个私人的 `/mcp` 地址；iOS App 不依赖 ChatGPT 或作者 API。

## 5. 常见问题与验证范围

- 未签名 IPA：先使用自己的有效签名方式安装。
- 不能连接：核对私人的 HTTPS `/mcp` 地址、口令、服务器是否正常；不能用 `/monitor` 或别人的地址。
- 403/Billing 检查失败：核实临时 Token 的账户范围和五项权限；不跳过验证。
- 429、冷却、额度耗尽：查看上游免费额度与面板状态，必要时手动选择另一个合规免费模型，不自动重试、不充值。
- 换手机：安全保存地址和口令，在新 App 登录已有服务；不需要重建云服务器。

这是开发预览版；模拟器/设备目标编译不等于实体 iPhone 安装、全新 Cloudflare 账户真实部署或所有提供商注册都成功。上游实际可用性及免费余额以各自账户为准。

[返回仓库首页](../README.md) · [Cloudflare 完整部署](CLOUDFLARE.md)
