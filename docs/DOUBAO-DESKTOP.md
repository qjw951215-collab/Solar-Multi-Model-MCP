# 豆包工作电脑版安装 Solar MCP / Doubao Work Desktop

适用于自己的 Windows / macOS 豆包工作客户端、私人 Solar MCP v2.2.0-dev。服务器端 OAuth/DCR、PKCE、工具列表和监控已实测；豆包客户端的完整授权与推理流程尚未实机验证。普通 iPhone 豆包 App 暂无经确认的个人自定义 MCP 地址接入入口，不承诺电脑版连接器同步到手机。

## 只想在 Solar iOS App 聊天？先让豆包工作帮你搭服务器

**无需把 MCP 插件安装到豆包，也不必先添加到 ChatGPT。** 若你的豆包工作模式具备浏览器/终端或实际电脑操作权限，可以让它按下面提示词部署自己的 Cloudflare Worker；部署完成后，iPhone 上的 Solar App 直接登录自己的服务器。电脑不需要一直开机。

1. 打开 [豆包工作电脑版](https://www.doubao.com/work)，新建工作任务，选可执行浏览器/终端的环境（具体权限、免费任务额度以豆包客户端为准）。
2. 复制下面整段提示词。登录、验证码、服务条款或 OAuth 授权由本人在官方安全页面完成；不要把密码和 API Key 发给 AI。
3. 部署完成后确认自己的 HTTPS `/mcp` 地址，自己安全保存访问口令。安装及签名 Solar iOS 测试包，点「登录自己的现有服务器」，填写此地址和口令。

### 豆包工作一键部署服务器提示词（仅用于 Solar iOS App）

~~~text
请帮我按 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/blob/main/docs/AI-DEPLOY.md 从当前已验证主分支源码部署我自己的私人 Solar Multi-Model MCP（含服务器、监控网页、API 密钥管理）。请执行并验证，而不只是给我教程。

仅使用我自己的 GitHub 和 Cloudflare Workers Free 账户，保留所有免费校验；不绑卡、不购买、不充值、不升级，不使用仓库作者的服务器、数据库、密钥或 GPT API。登录、验证码、条款和权限审批需要我完成时，请打开官方安全页面交由我本人处理。若不能执行终端或网页操作，请说明具体限制，不声称部署完成，不绕过安全措施。

验证 Worker、D1、KV、迁移、独立随机访问口令、OAuth、/health、/setup、/monitor 和 /mcp；核对 36 个模型/提供商入口、3 个核心 MCP 工具；配置仅我本人已确认免费的模型，不自动测试收费 API，不在聊天、日志或 GitHub 中暴露任何真实口令和密钥。未启用和未实测的模型请如实标注。请让我在自己的 /setup 页面安全填写提供商 API Key。

最终我只需要在 Solar iOS App 直接登录，不需要给豆包或 ChatGPT 安装 MCP 插件。请交付我自己的 HTTPS /mcp、/monitor、/setup 地址，告诉我如何安全保存访问口令，并打开 iOS 使用教程 https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/blob/main/docs/IOS-USER-GUIDE.md ，引导我选择「登录自己的现有服务器」。
~~~

说明：这是部署辅助流程，不依赖豆包能否作为 MCP 客户端连接该服务器。豆包工作模式实机端到端搭建尚未验证；能否执行取决于用户账户、版本、权限与任务环境。服务器部署好后，iOS App 使用自己独立的 HTTPS/MCP 认证方式。

## 1. 准备自己的私人服务

- 没有部署：[完整 AI 一键部署提示词](AI-DEPLOY.md)，使用自己的 Cloudflare Workers Free 账户。
- 已部署：继续使用自己的 HTTPS MCP 地址，例如 https://your-solar.example/mcp，不重新部署、不重置口令、密钥或数据库。
- /monitor 是私人监控，/setup 是加密 API 管理，/mcp 才是 MCP 地址；/health 应返回 OK。
- API Key 仅在自己的 /setup 安全录入。访问口令仅在自己服务器的 OAuth 页面输入；不要把任何真实凭证提交到豆包聊天、插件文件或 GitHub。

## 2. 豆包工作电脑版添加连接器

1. 安装[官方豆包电脑版](https://www.doubao.com/)，切换豆包工作，登录自己的账号。
2. 进入「插件 · 技能 · 伙伴」或对应的连接器管理页，选择「添加」→「新建自定义连接器」。若当前版本仅支持本地电脑任务，选择相应任务模式。
3. 名称 Solar MCP，传输 HTTP / Streamable HTTP，URL 填自己的 HTTPS /mcp。Headers 留空，不硬编码 API Key 或固定 Bearer Token。
4. 保存后如有授权提示，选标准 OAuth，检查授权页是自己的 Solar 域名、客户端和回调正确，在安全网页输入自己的访问口令并批准，仅授权 MCP 调用，返回客户端。
5. 如果自定义连接器入口不可用或不支持 OAuth/DCR，使用官方的个人标准协议插件创建方式（见下），不要关闭服务器认证、公开实例或共享口令。

## 3. AI 一键安装提示词（复制整段）

~~~text
请为我在豆包工作电脑版（Windows/macOS）安装私人 Solar Multi-Model MCP v2.2.0-dev。官方网站/仓库：https://github.com/qjw951215-collab/Solar-Multi-Model-MCP 。请读取 docs/DOUBAO-DESKTOP.md 和 docs/AI-DEPLOY.md。
如果已部署，复用我自己的 HTTPS /mcp 地址，不重置密钥、口令或数据库，不重部署；如果未部署，按照 AI-DEPLOY.md 为我在自己的 Cloudflare Workers Free 账户完成独立服务和监控网页。不绑卡、不充值、不升级、不使用作者实例、不调用付费 OpenAI API。
在豆包工作「连接器」添加仅本人使用的远程 Streamable HTTP MCP，名称 Solar MCP，服务器 URL 为 https://your-solar.example/mcp（请先让我核对真实地址）。优先标准 MCP OAuth + DCR + PKCE，不在配置或聊天里硬编码任何真实凭证，不发布到商店。如果当前自定义连接器不支持 OAuth，按豆包开放平台的个人标准协议插件文档，使用「创建插件与工作台」或官方 Doubao Dev CLI dbx，创建个人 personal 标准 MCP 插件并安装到当前账号，不创建小程序 App。保留其他连接器。需要我登录、输入访问口令或批准 OAuth 时，请打开正确域名的安全页面交我操作。
先验证 tools/list、models_status （只读，无模型推理）；应发现 3 个核心工具、36 个固定模型/提供商入口。不能把未配置模型冒充可用。仅在我明确同意后，对我指定的已确认免费模型发起一次非敏感合成测试（例如 2+2 只答数字），在自己的 /monitor 核对真实记录，报告精确模型、提供商、调用结果及可获知费用。不自动重试、回退付费或共享密钥。
如果豆包当前版本不支持该远程 OAuth 授权方式，报告实际失败步骤及限制；不要关闭鉴权或改用别人的账户。最后交付连接状态、实际验收结果和我的 /monitor、/setup 链接。不要承诺手机端支持，除非确实完成实机验证。
~~~

## 4. 官方个人插件备选（不公开）

豆包开放平台支持仅本人使用的标准协议插件，不需商店审核或企业资质。优先用[创建插件与工作台](https://open.doubao.com/document/plugin-docs-center/getting-started/quick-start-doubao-work)对话搭建。CLI 用户按[官方环境准备](https://open.doubao.com/document/plugin-docs-center/build/prepare-dev-env-dbx-cli)安装 dbx，再按[个人使用文档](https://open.doubao.com/document/review-and-publish/personal-use)：

~~~sh
dbx auth login
dbx auth status
dbx init solar-mcp --source personal
cd solar-mcp
# 参照 dbx 生成模板填 plugin.json、mcp.json: 自己的 HTTPS Streamable HTTP /mcp
# 对受保护服务，按官方 MCP OAuth/DCR 配置，不写真实密钥
dbx upload
~~~

个人工程不执行 dbx audit、dbx share 或创建小程序 App，不提交商店版。文件格式以[官方 MCP 配置示例](https://open.doubao.com/document/plugin-docs-center/02-mcp/01-mcp-server/configuration-and-examples)及 dbx 当前模板为准。dbx upload 安装连接器配置，不负责部署远程服务器。

## 5. 验收与排查

| 检查项 | 预期结果 |
| --- | --- |
| /health | OK |
| OAuth | 自己部署的域名，无需在聊天发送密钥 |
| tools/list | 3 个核心工具（ask_model、cross_check、models_status） |
| models_status | 配置/启用状态；非真实推理可用性 |
| models_status(include_disabled:true) | 全部 36 条路由，含分级、冷却和配置状态 |
| 真实调用（明确授权后） | 指定模型返回；/monitor 记录真实提供商、耗时和已报告 Token |
| /monitor 的免费额度 | AMD 实际点数、OpenRouter 剩余次数；其他显示已核实上限或官方额度入口，未知不猜测 |

401：完成 OAuth，确认 /mcp 地址，不禁用认证。404：确认自己的服务已部署，不能把 /monitor 或 /setup 当 MCP。429：上游限流，不自动切换付费或重试。未配置模型在自己的 /setup 启用并确认免费条件。NVIDIA 直连需要自己独立免费开发者账户和 API Key。手机端兼容性尚未实测。

## English

Use Doubao Work desktop with your own private HTTPS /mcp endpoint, standard Streamable HTTP and OAuth/DCR/PKCE. Leave credentials out of headers and chat. If direct OAuth binding is unavailable, follow Doubao's official personal standard-protocol plugin workflow. Do not publish your private connection or change authentication. Verify the three read-only status/list tools before an authorized synthetic inference. Server-side tests passed; desktop/mobile client compatibility is not yet independently tested.

- [官方 MCP Server 接入](https://open.doubao.com/document/plugin-docs-center/02-mcp/01-mcp-server)
- [个人插件](https://open.doubao.com/document/review-and-publish/personal-use)
- [dbx 命令参考](https://open.doubao.com/document/plugin-docs-center/reference/dbx-command-reference)

默认仅启用 `MCP_ENABLED_TIERS=stable`、`MCP_LEGACY_PER_MODEL_TOOLS=false`；`models_status({include_disabled:true})` 查看完整 36 条路由。选择 `ask_model` 的 route_id 或使用 `cross_check`（2–3 家 stable 提供商）。兼容旧客户端才开启旧工具；不得将分级启用误认为已确认免费。升级 Worker 前应用 D1 迁移 0002；不运行真实冒烟，除非用户明确授权。
