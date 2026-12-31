# AI 客户端兼容与连接指南

JT 多模型 是 MCP **服务端**，而 ChatGPT、Claude、Gemini CLI、Codex 等是可选择的 **客户端**。客户端本身的聊天模型与 JT 多模型 调用的上游 API 模型是两回事，客户端套餐、使用额度及地区政策也独立于模型 API 计费。

> **核对日期：2026-12-30。** 以下基于各客户端官方文档与 JT 多模型 2.3 源码。维护实例的 ChatGPT/Siri 已实际使用；其他客户端仅确认官方协议能力或支持路径，尚未对每个客户端进行 JT 多模型 端到端连接、OAuth 回调或真实推理测试。

## 0. 优先让 AI 自动安装

不要先手动配置客户端。打开 [README 的 AI 一键安装区](../README.md#ai-一键安装)，选择自己常用的 ChatGPT/Codex、Claude/Claude Code、Gemini/Gemini CLI、豆包普通免费版/工作版、DeepSeek、Copilot/Cursor/Grok Build 或 Cherry Studio，复制整段专用提示词给它。AI 应优先完成授权范围内的可执行动作，只在无浏览器/终端权限或需要本人登录、条款、账号授权、安全输入密钥时，停在准确的必要一步。

[查看全部可直接复制的专用提示词](AI-PROMPTS.md)。无 AI 会员也能使用 [Cloudflare 官方一键部署按钮](https://deploy.workers.cloudflare.com/?url=https://github.com/qjw951215-collab/Solar-Multi-Model-MCP)。普通免费聊天可指导部署，不代表拥有外部账户自动操作权限，也不保证原聊天应用支持 MCP。已授权的兼容客户端才能继续连接服务；不调用模型推理验证、不购买额外额度、不共享任何真实密钥。

以下是需要人工操作或排查时的参考，并非要求每个人自行完成全部步骤。

## 1. 先选部署方式

| 部署 | 接口 | 认证 |
| --- | --- | --- |
| Cloudflare Workers | 自己的 `https://YOUR-WORKER/mcp`（Streamable HTTP） | OAuth 2.1、DCR、PKCE，支持 refresh token |
| Node.js / Docker | `http://127.0.0.1:8787/mcp`（Streamable HTTP） | HTTP Authorization: Bearer 自己的访问口令，仅本机或受保护 HTTPS |
| Node.js 本地 stdio | `node --env-file=/absolute/path/Solar-Multi-Model-MCP/.env /absolute/path/Solar-Multi-Model-MCP/stdio.mjs` | 本机进程读取自己的 .env，桥接同一 HTTP 实例 |

Cloudflare 的 OAuth 服务只允许 HTTPS 或本机环回 HTTP 回调；不支持自定义 URI scheme 或 CIMD 注册。选择支持 DCR 的客户端。不要在云端端点改用固定访问口令、关闭 OAuth 或匿名公开服务来绕过授权失败。

本地服务需先按 [本地部署](LOCAL.md) 运行。远程云端客户端无法直接访问你本机的 localhost。Docker 版使用本地 HTTP 更直观；stdio 需要本机 Node 24+ 及项目文件。以下示例中的域名和本地目录都只是占位符，不是维护者的个人服务。

## 2. 常用聊天 AI

| 客户端 | 可选方式与限制 | 验证 |
| --- | --- | --- |
| ChatGPT 网页 | HTTPS + OAuth；官方当前明确完整自定义 MCP 向 Business、Enterprise/Edu 网页账户及获授权角色开放；其他账户以真实入口及权限为准。 | 维护实例已用，非所有套餐保证 |
| Claude 网页 / Desktop / Cowork | HTTPS + OAuth，OAuth 客户端选择 Automatic registration (DCR)；官方 Free 计划支持 1 个自定义连接器，付费及组织计划按权限。 | 官方协议匹配，待实测 |
| 豆包工作电脑版 | 远程 HTTP / OAuth 或个人标准协议插件；具体账号需支持连接器或插件安装和授权。 | 官方接入方式，完整实测待完成 |
| 普通豆包 App/网页 | 可通过截图或文字辅助部署；未确认普通免费聊天具有个人自定义 MCP 完整授权入口。 | 部署指导而非已支持直连 |
| DeepSeek 普通 App/网页、Gemini 普通网页/App | 未确认上述聊天产品的个人自定义 MCP 接入与 JT 多模型 兼容性；Gemini CLI 单独列示。 | 尚未确认 |

- **ChatGPT**：插件 → ＋ → 添加自定义 MCP 服务器 → 自己的 HTTPS /mcp → OAuth 授权。详见 [JT 多模型 教程](CHATGPT.md) 与 [OpenAI 官方说明](https://help.openai.com/zh-hans-cn/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)。
- **Claude**：设置 → Connectors → 添加自定义远程连接 → 输入自己的 HTTPS /mcp → OAuth → DCR。Claude 的远程连接由云端发起，需公网 HTTPS 443；Desktop 本地扩展是另一个机制。[Claude 官方自定义连接器说明](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [桌面与网页连接器区别](https://support.claude.com/en/articles/11725091-when-to-use-desktop-and-web-connectors)。
- **豆包工作**：若支持自定义连接器，选 Streamable HTTP 和 OAuth；否则根据官方个人插件路径配置已有独立服务，不需要发布商店。[JT 多模型 豆包工作教程](DOUBAO-DESKTOP.md) · [豆包官方个人插件文档](https://open.doubao.com/document/review-and-publish/personal-use)。
- **普通免费豆包**同样可指导三步部署；[Cloudflare 官方按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/) 自己克隆仓库和构建发布，不依赖豆包会员或终端权限。不能承诺普通免费聊天代替你登录并授权 GitHub/Cloudflare。

## 3. 编程助手及桌面客户端

以下有官方传输协议依据，但均不表示已对 JT 多模型 完成实机验证。

| 客户端 | 推荐接入 | 官方说明 |
| --- | --- | --- |
| Claude Code | HTTP OAuth 或 stdio | [官方 MCP 文档](https://code.claude.com/docs/en/mcp) |
| Codex CLI / IDE / ChatGPT 桌面本地运行环境 | OAuth/DCR、stdio、HTTP Bearer | [官方 MCP 配置](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) |
| Gemini CLI | `httpUrl` + OAuth 或 stdio / HTTP headers | [官方 MCP 文档](https://geminicli.com/docs/tools/mcp-server/) |
| VS Code + GitHub Copilot | HTTP 或 stdio；云端环境与认证需独立核对 | [官方新增服务器](https://code.visualstudio.com/docs/agent-customization/mcp-servers) |
| Cursor / Grok Build | 本地 stdio 优先；若用云端 OAuth，确认版本使用 HTTPS 或环回 HTTP 回调，不要尝试自定义 URI | [Cursor MCP 介绍](https://cursor.com/guides/coding-agent-mcp) · [当前 MCP 配置文档](https://docs.grok.com/build/agents-window/mcp) |
| Cherry Studio 桌面 | 设置 → MCP → 服务器 → 本地命令或本地 Streamable HTTP + Bearer 头 | [Cherry Studio 官方 MCP 教程](https://www.cherryai.com.cn/docs/zh-cn/advanced-basic/extensions/mcp/) |

具体入口可能因版本、地区、组织权限及客户端所选模型的 tool calling 能力而变化，客户端并不保证免费，接入权限也不等于无限使用。请遵守各自官方支持地区与使用条款。

### Claude Code：远程 HTTPS

```sh
claude mcp add --transport http --scope user solar https://YOUR-WORKER/mcp
claude mcp login solar
```

若登录命令未提供，按官方文档在客户端 `/mcp` 发起授权。浏览器打开自己的 JT 多模型 域名，输入访问口令并批准，再返回正确的客户端。保持本地项目配置不含凭证。

### Codex：远程 HTTP OAuth

```sh
codex mcp add solar --url https://YOUR-WORKER/mcp
codex mcp login solar
```

或在桌面/IDE 设置中使用 Streamable HTTP；若注册方式选项可用，选择 DCR。官方本地 stdio/Bearer 也可按 [本地指南](LOCAL.md) 配置。不要把本地设置理解为所有 ChatGPT 网页账户均已安装。

### Gemini CLI：远程 Streamable HTTP

在自己的 Gemini CLI 用户配置中合并以下配置（不要覆盖其他服务器）：

```json
{
  "mcpServers": {
    "solar": {
      "httpUrl": "https://YOUR-WORKER/mcp"
    }
  }
}
```

按官方 OAuth 说明完成登录；如客户端要求其他 OAuth 注册方式，停止并改走经过验证的本地 stdio / HTTP Bearer。

### 本地通用 stdio：支持的桌面/开发客户端

先运行 [本地服务](LOCAL.md)，在支持 mcpServers JSON 格式的客户端中添加：

```json
{
  "mcpServers": {
    "solar": {
      "command": "node",
      "args": [
        "--env-file=/absolute/path/Solar-Multi-Model-MCP/.env",
        "/absolute/path/Solar-Multi-Model-MCP/stdio.mjs"
      ]
    }
  }
}
```

根据客户端官方文档调整配置文件格式；VS Code/Codex 的原生配置不一定使用上述 JSON。Node 24+、实际绝对路径、运行目录与本地服务应可达。不得将含真实凭证的文件提交仓库，尤其不要直接分享会保留 HTTP 请求头的导出 JSON。

## 4. XT 原生 iOS 与旧 Siri 快捷指令（独立接口）

XT 1.7.0 的 App 独立 API 直连无需部署 MCP（见 [直连指南](../ios/README.md)）；MCP 联动与 Siri 使用自己的 `/api/dialogue` 与 `SOLAR_DIALOGUE_TOKEN`。连接后对 Siri 说「问问星语」，Siri 等待输入时可继续追问。需自行合法签名安装，详见 [XT 连接指南](DIALOGUE.md)。它不是 MCP 客户端，亦不依赖手动创建快捷指令。

Siri 通过 JT 多模型 自己的 `/api/siri` 语音 API（独立 Secret），不是 Apple 系统内置 Siri 模型更换或 ChatGPT 扩展，也不是普通 MCP 客户端。维护实例已使用语音快捷指令，图像/PDF 与新环境需分别验证。详见 [Siri 指南](SIRI.md)。

## 5. 零推理连接验收

1. 对自有服务检查 `/health`；所有者登录后检查 `/ready`。
2. 在客户端添加服务器、授权连接后查看工具列表，默认应有 `models_status`、`ask_model`、`cross_check`、`model_workflow`；后台作业工具仅在明确启用时存在。
3. 只调用 `models_status(include_disabled:true)`，核对配置与显示，不触发任何上游推理。
4. 只有明确允许费用及隐私条件后，才对指定模型发送一次非敏感合成问题，核实实际返回及监控元数据。不要用模拟测试冒充模型实时可用。

仅当用户本人拥有并授权的 API 配置才可调用。连接失败应核实认证、回调、网络、账户权限及客户端版本，不能关闭认证、更换无授权接口或使用维护者私有实例。

[返回项目主页](../README.md) · [自助部署](CLOUDFLARE.md) · [模型目录](MODELS.md)
