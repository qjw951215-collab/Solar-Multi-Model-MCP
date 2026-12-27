# 三平台 AI 一键部署 · Solar Multi-Model MCP

没有服务器？任选一种你目前可使用的 AI，让它帮助部署 **你自己的** Cloudflare Workers Free 服务器。已经部署过？直接登录自己的 iOS App，不需要重新部署。

## 选择你的 AI（点开后复制整段）

| AI | 专用提示词 | 适用环境 |
| --- | --- | --- |
| **ChatGPT / GPT** | [复制 GPT 部署提示词](prompts/GPT.md) | 支持浏览器、代码/终端和连接账号的环境；普通对话提供指导 |
| **豆包** | [复制豆包工作部署提示词](prompts/DOUBAO.md) | 有网页/终端/电脑操作权限的豆包工作任务模式 |
| **DeepSeek** | [复制 DeepSeek 部署提示词](prompts/DEEPSEEK.md) | DeepSeek Harness 或具有实际执行工具的客户端；普通对话提供指导 |

三个提示词的目标一致：部署自己的私有 Worker、太阳系监控和加密 API 管理；没有作者公用服务，也不借用作者的账号或密钥。仅配置可核实的免费模型，不能承诺任何 AI 服务的工作模式或第三方模型永久免费。

## 搭好后怎样使用？

1. 让 AI 交付自己的 HTTPS **/mcp** 地址，并在受保护的位置保存自己设定的访问口令。
2. [安装 Solar iOS App（测试版）并登录已有服务器](IOS-USER-GUIDE.md)。iOS 16+；IPA 未签名，需要自己的有效签名方式。
3. 选择已启用的免费模型；在 App 的 API 管理或自己服务器的 /setup 管理自有 Key。

可选：若你还想把同一台服务器加入原来的 AI 客户端，参考 [ChatGPT 连接](CHATGPT.md) 或 [豆包个人连接器](DOUBAO-DESKTOP.md)。这不是 iOS App 的必需步骤。DeepSeek 普通对话未验证可直接连接自定义远程 MCP；不要假定支持。

## 完整参考

- [Cloudflare 自己部署](CLOUDFLARE.md)
- [通用中英文 AI 部署规范](AI-DEPLOY.md)
- [MCP 地址怎么找、iOS 安装及部署](IOS-USER-GUIDE.md)
- [官方 DeepSeek Computer Use 要求](https://api-docs.deepseek.com/guides/computer_use/)
- [安全说明](../SECURITY.md)

> 能否真实执行取决于当前 AI 客户端、授权和环境；普通聊天可能只给建议。登录、验证码、付费或条款等需要本人确认；三套提示词未经对应 AI 完整端到端实测，不承诺一键必然成功。

[返回仓库首页](../README.md)
