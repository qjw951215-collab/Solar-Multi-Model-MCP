# Solar MCP iOS 原生客户端使用教程（中文）

> 当前下载为 v2.1.0 Developer Preview（需自行签名），内嵌部署包为旧版。连接三工具新版源码服务器时，旧客户端需明确设置 `MCP_LEGACY_PER_MODEL_TOOLS=true`，按需设置分级（默认 stable）；推荐先部署最新版服务器，再连接 App。

> **当前为 iOS Developer Preview（需自行签名），不是 App Store 发行版。** 适用 iOS 16 及以上。已有独立版 Solar v2.1.0 的用户不用重新部署。所有新用户使用自己的 Cloudflare 账户、自己的 API Key；作者没有提供公用服务器或密钥。

## 先看这里：MCP 地址和口令是什么？

**没有一个通用的 MCP 地址可以给所有人使用。** 每个人先部署自己的 Solar MCP，Cloudflare 分配的 HTTPS 地址就是自己服务器的地址；在末尾加上 `/mcp` 即可。

### 已经有自己的服务器，怎样找到地址？

- **从 Cloudflare 查找**：登录 [Cloudflare 控制台](https://dash.cloudflare.com/)，进入计算/Workers & Pages → 点击你自己部署的 Solar Worker → 查看其 `workers.dev` 域名（或点 Visit/访问）。复制 HTTPS 地址，在末尾加 `/mcp`。
- **从原监控网页查找**：如果浏览器打开的是自己的 `https://…/monitor`，把末尾的 `/monitor` 改成 `/mcp`。这是同一台服务器。
- **从 Solar App 查找**：在部署完成后的「服务器」页选择 **复制 MCP 连接地址**，无需自己拼接。

### 看一个具体例子（以下是假设地址，不能直接使用）

| 用途 | 示例 |
| --- | --- |
| Worker 服务器地址 | `https://my-solar.example-subdomain.workers.dev` |
| **App 登录及 ChatGPT MCP 连接地址** | `https://my-solar.example-subdomain.workers.dev/mcp` |
| 监控网页 | `https://my-solar.example-subdomain.workers.dev/monitor` |
| API 密钥管理网页 | `https://my-solar.example-subdomain.workers.dev/setup` |

在 App 的登录界面，填写自己实际的 **/mcp 地址** 和部署时设置的 **MCP 访问口令**。口令不是 Cloudflare 登录密码、模型 API Key、临时部署 API Token 或 GitHub 密码；忘记口令时请在自己控制的部署环境中安全恢复/配置，勿发送给他人。

**还没有自己的服务器？** 不要填示例地址，直接阅读下方「从未部署过」部分，先在自己的免费 Cloudflare 账户自动部署。部署完成后 App 会显示你的专属地址与访问口令。

## 1. 下载并安装

- **[直接下载 Solar MCP iOS 未签名测试 IPA（免登录）](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/download/v2.1.0/SolarMCP-iOS-beta-unsigned.ipa)**。下载原始 IPA 文件，不需要解压 GitHub Actions ZIP。[SHA256 校验文件](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/download/v2.1.0/SolarMCP-iOS-beta-unsigned.ipa.sha256)。
- 用自己的合法签名证书、可用的签名安装工具或 Xcode 签名并安装到 iPhone。该 IPA 本身未签名，不能直接当 App Store 应用安装；并不附送证书。已持有证书的用户无需另买证书。
- [原生 iOS 源码与构建说明](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/tree/ios-auto-deploy/ios) · [iPhone 17 Pro 深浅色真实模拟器截图](ios-appearance-preview.jpg)
- IPA 与 SHA256 已附在仓库唯一公开发行版 v2.1.0（服务端稳定版）下，明确标注 iOS Developer Preview（需自行签名）。旧 Actions 临时构建链接可能 404，不再作为下载入口。

## 2. 已经部署了 Solar MCP（推荐直接登录）

适合已有自己的 Cloudflare Workers 独立版 v2.1.0、网页监控和模型已配置的用户。

1. 打开 Solar MCP App 首页，点击 **登录自己的现有服务器**。
2. 在「自己的服务器」里，填写你自己的 HTTPS MCP 地址。例如：

   ```text
   https://你的-worker.你的-workers-子域.workers.dev/mcp
   ```

   必须是自己的服务器域名，带 `/mcp`。不要填写作者的地址、`/monitor` 监控页或服务商 API 地址。
3. 填写部署时创建的 **服务器访问口令**，不是 Google/Cloudflare 登录密码，也不是 API Key。
4. 勾选「确认这是我的服务器，并授权此 App 通过 MCP 使用我已确认免费的模型」，再点 **安全连接现有服务**。
5. 登录成功后显示「会话」「额度」「服务器」三个原生页面。已有模型、调用记录和网页继续使用；**不重新部署，不改变原 Cloudflare 资源**。如果原密钥已正确配置，无需重新填写密钥。

## 3. 从未部署过（在自己的账号中自动新建）

**部署方式任选其一：**

- 不熟悉 Cloudflare 时，可以从 [GPT、豆包、DeepSeek 三平台一键部署提示词](AI-PROMPTS.md) 中选择一个有实际操作权限的 AI，帮你搭好私人服务，再按第 2 节直接登录。

- 推荐不会操作 Cloudflare 的用户：使用具有网页/终端操作能力的豆包工作电脑版，复制 [只搭服务器、供 iOS App 登录的一键提示词](DOUBAO-DESKTOP.md#只想在-solar-ios-app-聊天先让豆包工作帮你搭服务器)。部署完成，按第 2 节登录自己的 HTTPS `/mcp` 地址即可；无需在豆包或 ChatGPT 中安装 MCP 插件。该部署辅助流程取决于豆包工作权限，尚未实机端到端验证。
- 或直接按以下步骤用 iOS App 完成自动部署。

1. 在 [Cloudflare 官网](https://dash.cloudflare.com/sign-up) 注册自己的免费账户。保持 Workers Free，**不要绑卡、升级或开通付费产品**。
2. 在 App 首页「1 授权 Cloudflare」点击 **打开官方临时令牌创建页**，登录你的 Cloudflare 账户。
3. 创建临时 API Token。若页面没有带出预选项，可在 [API Tokens](https://dash.cloudflare.com/profile/api-tokens) → Create Token → Custom Token，配置下面五项账户权限（英文名称以控制台为准）：

   | 权限 | 范围 |
   | --- | --- |
   | Account Settings | Read |
   | Billing | Read |
   | Workers Scripts | Edit |
   | Workers KV Storage | Edit |
   | D1 | Edit |

   账户资源只选择你自己的一个账户；建议有效期 1 天。**不要使用 Global API Key，也不要授予 Billing Edit、所有账户或无关权限。**
4. 将临时 Token 复制到 App 的「临时部署 API Token」安全输入框，点击 **验证并读取自己的账户**，选择自己的部署账户。
5. 确认该账户确为 Workers Free，勾选免费部署声明；点击 **自动部署私人服务器**，再点「确认免费部署」。
6. App 会尝试核实账单、自动创建独立 Worker、D1、KV、随机访问口令和 HTTPS 连接地址，并完成模型目录检查。若任何步骤失败，会停止；不要反复点击或在状态未知时删除本机记录。
7. 部署成功后打开「服务器」。复制自己的 MCP 连接地址和访问口令，安全保存口令；部署令牌不会留在 App，请回 Cloudflare 撤销该临时令牌。

### 立即使用六款免费模型

新部署的 Workers Free 实例会自动绑定 Cloudflare Workers AI，无需额外填写 API Key：Llama 4 Scout、Granite 4.0 H Micro、Llama 3.3 70B、Mistral Small 3.1 24B、Qwen 2.5 Coder 32B、GLM 4.7 Flash。它们共享每日 10,000 Neurons 免费额度，额度用完即停止；不启用付费 AI Gateway。实际模型可用性及额度以 Cloudflare 为准。

## 4. 如何启用其他模型

服务包含 **36 个模型/提供商入口**。不是 36 个全部自动拿到密钥，也不是缩减成六个。其余入口需要对应服务商本人的账号、免费权限与 API Key。

打开 App → **服务器 → API 密钥管理** → 选择提供商 → 「打开官方 API Key 页面」；本人完成登录、验证并申请自己的免费密钥，在 App 的安全输入框填写，不要发到聊天或 GitHub。

| 提供商 | 官网与免费条件 |
| --- | --- |
| Gemini / Gemma | [Google AI Studio](https://aistudio.google.com/api-keys)：使用免费项目，不开计费 |
| AMD / DeepSeek 等 | [AMD Token Factory](https://developer.amd.com.cn/radeon/tokenfactory)：个人免费开发评估额度，以后台显示为准 |
| OpenRouter / NVIDIA 免费路线等 | [OpenRouter Keys](https://openrouter.ai/settings/keys)：密钥必须为 **0 USD 消费上限**；仅固定免费端点；如启用 NVIDIA 路线还须确认相应条款 |
| 豆包 | [火山方舟](https://console.volcengine.com/ark)：仅已有免费额度及 40 万 Token 累计硬上限，不充值、不启用收费联网 |
| Groq | [Groq Console](https://console.groq.com/keys)：确认免费账户 |
| Cloudflare Workers AI | 新 App 部署已自动绑定；已有其他实例可按[官方文档](https://developers.cloudflare.com/workers-ai/get-started/rest-api/)使用自己的受限 AI Token 与 Account ID |
| NVIDIA NIM 官方 | [NVIDIA Build](https://build.nvidia.com)：账号验证通过、确认免费开发计划；验证未完成时保持关闭 |
| Z.ai | [官方密钥页](https://z.ai/manage-apikey/apikey-list)：当前预留备用配置，不宣称额外直连模型已启用 |

勾选「我已核实该账户免费额度及使用条款」，点击 **保存并启用** → 确认。连接既有服务器时需重新确认服务器访问口令。返回额度页刷新。可按需禁用单个提供商，不影响其他提供商。上游验证未完成、额度用尽或接口错误时不自动转付费模型；不同提供商的免费政策可能改变。

## 5. 日常使用

- **会话**：点击顶部「选择免费模型」→ 选择已配置的模型 → 输入问题 → 确认调用。只向选中的模型发送必要问题；同模型会话上下文可在本次 App 使用中复用。当前聊天记录保留于内存，不承诺跨设备同步。
- **额度**：查看太阳系模型、实际调用状态、耗时、Token、已知额度。上游未公开的余额显示未知/上限，不把累计本地统计当作真实可用余额。
- **服务器**：复制 MCP 地址、打开模型 API 密钥管理、网页监控和备用设置。不要将自己的访问口令公开。
- 深色/浅色自动跟随 iPhone 的系统外观。iOS 26 及更新系统使用原生 Liquid Glass 控件；旧版使用系统半透明材质。
- 若要从 ChatGPT 调用这些模型，复制自己的 MCP 地址，按 [ChatGPT 连接教程](CHATGPT.md) 配置 OAuth。独立 App 自身不需要从 ChatGPT 发消息或调用 ChatGPT 的模型；ChatGPT 内部使用额度另算。

## 6. 常见问题

- **不能安装 IPA**：它是未签名测试包，先使用你拥有的有效签名方式签名安装。若签名工具不支持当前 iOS，不能保证安装成功。
- **无法连接服务器**：确认 HTTPS、`/mcp`、访问口令、服务器版本，以及浏览器能打开自己的 `/monitor`；不要填写旧 Sites 地址或错误的主机。
- **无法确认免费/403 权限**：核实临时 Token 的五项权限和账户范围。必须保留 Billing Read。拒绝部署是为了防止意外付费；不要绕过免费保护。
- **模型未配置/超时/429/503**：先看对应提供商的免费额度、验证与服务状态，其他可用模型可继续手动选择；不自动改为收费路线。
- **重装或换设备**：先保存自己的 MCP 连接地址与访问口令，再从「登录自己的现有服务器」连接。移除本机配置不会删除云端 Worker。
- **为何不是完全自动注册所有服务？** 不同 API 平台要求用户亲自接受条款、登录及验证，且不都提供公开自动签发接口。Cloudflare 公共 OAuth 当前未见核实账单必需的 Billing Read 权限，故保留官方最小权限临时令牌方案。不会为了自动化而跳过安全、改用作者密钥或付费接口。

**验证范围**：Worker 集成、Swift 单元测试、iOS 模拟器与设备目标编译、未签名 IPA SHA256、iPhone 17 Pro（iOS 26.5）两种外观的四张模拟器截图已核实。尚未验证用户的实体 iPhone 签名安装、全新 Cloudflare 账户真实部署与所有供应商注册流程。因此当前为测试版。

[返回仓库首页](../README.md)
