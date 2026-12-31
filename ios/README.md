# XT · JT 多模型 原生 iPhone 客户端 1.7.0

正式版，构建 14。原 Solar 改名为 XT，保留原图标、Bundle ID、钥匙串和聊天数据格式。升级时用同一团队签名并覆盖安装。本版支持 Siri 会话内追问。

## 1.8.0 构建 15 · 双模式 Siri、快捷接入与原生工作台（候选）

当前正式下载仍为 1.7.0；本节描述待验收版本。

- MCP 模式：从自己已部署的 JT 多模型控制台底部「XT 接入」生成 XT 专用连接码，粘贴到 XT 的「连接设置」即可验证并安全保存。原手动 HTTPS 地址与独立密钥填写仍可用；连接码仅对应独立 APP 对话权限，不能管理服务，不应公开。MCP 模型仍在控制台选择。
- API 直连模式：在 APP 内「切换模型」选择已保存的供应商和模型、主动读取模型目录或手动输入 ID，选中后开始新对话，不自动调用模型。旧聊天保留，未发送文字保留，附件不自动转送。
- 两种模式均支持原生 Siri「问问星语」连续问答。Siri 使用 APP 已明确选中的模式和当前模型；连接变更后终止本次会话而非向不同服务转发旧的上下文。API 模式不依赖 MCP；不自动重试或回退，不在后台写入 APP 聊天历史。
- Siri 唤醒和真实模型推理以设备、网络、签名与用户账户权限为准。
- 原生三栏：首页（最近实际任务摘要、项目、历史与任务入口）、XT（原有对话）、工作台。模型连接、浏览器、GitHub 仓库、代码开发、构建任务和设置按需加载。普通对话和工具任务彼此独立，切换入口不自动推理。首页任务摘要只在本机保存任务种类、实际状态和时间；未完成任务重启标记中断，不自动恢复或重发。
- 工作台任务使用当前明确选择的 MCP 或 API 模型进行具名工具规划；模型必须遵守结构化协议，失败时停止，不虚构成功、不自动重发。实际工具结果区别于模型总结。工具授权、网站/仓库范围、公开内容分享及代码写入均独立确认。
- 浏览器为原生 APP 中的独立 WebKit 模块（不是聊天网页壳）：默认手动动态浏览，受限 AI 模式另建非持久会话。AI 模式适用于公开网页的可见内容、普通链接和文本框；不读取密码或 Cookie，不代替用户提交敏感表单。复杂脚本站点需要人工模式；不保证每个站点可自动化，也不提供完全网络隔离或关闭 APP 后持续网页操作。
- GitHub 工作台使用用户自己的细粒度访问令牌，针对指定仓库配置权限、本机钥匙串存储。默认只读；公开且非敏感源码须独立同意才发给所选模型。独立补丁改变先展示完整差异，明确批准后在专用分支创建草稿 PR，不自动合并、删除或发布。已有 GitHub Actions 可在手机关闭后远端执行，但 XT 不能在 iOS 上运行任意 shell 或任意云部署。
- GitHub 细粒度令牌：请参考 [官方令牌指南](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) 和 [API 权限清单](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)，只授权自己的指定仓库。查看可使用 Contents / Pull requests / Actions 的读取权限，写入补丁或草稿 PR 需要相应写权限；触发已有工作流需要 Actions 写权限及可用 workflow_dispatch。可单独撤销，不共享账号或开发者令牌。
- 不需要购买专属 VPS 来使用 APP 的上述本机工具与现有 GitHub Actions。GitHub Actions 是否可用及费用取决于自己的账号、仓库和工作流，模型调用仍可能按供应商计费。

## 1.7.0 构建 14 · API 直连与聊天流畅度

通过 GitHub Actions 核心协议模拟、iOS 模拟器交互及无签名设备构建测试；实际真机和各供应商真实推理取决于系统、网络与账户授权。

### 独立 API 直连：不需要 MCP

1. 打开 XT，进入「连接设置 → API 直连 → 添加 API 供应商」。
2. 选择供应商预设，自动填好对应的 **API Base URL 和通信协议**；然后去该供应商官方开发者控制台的「API Keys / 密钥管理」创建并复制自己的 API Key。Key 属于你自己的账号，不要发给别人。用户只要填写 Key；需要自有网关、独立工作空间或不同区域时，可以修改 Base URL 或选择自定义供应商。
3. Base URL 是供应商官方 API 文档的**接口根地址**，不是供应商官网、登录地址或完整请求路径。不包括 `/chat/completions`、`/models` 或查询参数。例如百炼中国站是 `https://dashscope.aliyuncs.com/compatible-mode/v1`；百炼推荐的业务空间专属域名也可填写。Key 必须对应相同地域和计费方案。
4. 点击「读取模型列表（不调用模型）」，从返回目录选择模型。目录只代表供应商返回的型号，不等于实际推理权限、费用或图片能力已验证。若供应商没有兼容模型目录（例如某些百炼、火山方舟账户），从该供应商控制台或 API 文档复制模型 ID / 接入点 ID，使用手动未验证入口。不会自动试用或重发推理。
5. 保存并启用，开始聊天。支持保存多个供应商及切换；选择新的供应商会开始新会话，手动打开旧会话继续提问会将其已完成的文字历史发送给当前供应商。用户使用自己的余额，不依赖本项目作者的账户或服务器。

**预设的获取地址与 Key 指南**（官方文档，不等于已经进行了付费真机推理）：

| 供应商 | 官方 API / Key 说明 |
| --- | --- |
| 硅基流动 | [快速开始](https://docs.siliconflow.cn/docs/userguide/quickstart) |
| TackleKey | [兼容 SDK 配置](https://tacklekey.com/integrations/openai-sdk-base-url) |
| AIHubMix | [开发者入口](https://aihubmix.com/developers) |
| 阿里百炼（北京、新加坡、香港、美国） | [Base URL 与计费方案](https://help.aliyun.com/zh/model-studio/base-url) |
| DeepSeek | [API 文档](https://api-docs.deepseek.com/) |
| Kimi 中国 / 国际 | [中国站](https://platform.kimi.com/docs/get-api-key) / [国际站](https://platform.kimi.ai/docs/get-your-api-key) |
| 智谱 GLM | [官方 API 文档](https://docs.bigmodel.cn/cn/best-practice/case/ai-search-engine) |
| 火山方舟 / 豆包 | [OpenAI 兼容](https://docs.volcengine.com/docs/ark/compatible-with-openai-sdk?lang=zh) |
| MiniMax | [模型调用](https://platform.minimax.io/docs/guides/text-generation) |
| OpenAI | [模型接口](https://developers.openai.com/api/reference/resources/models/methods/list) |
| Anthropic Claude | [模型接口](https://platform.claude.com/docs/en/api/models/list) |
| Google Gemini | [模型接口](https://aistudio.google.com/api-reference/models) |
| OpenRouter | [快速开始](https://openrouter.ai/docs/quickstart) |
| Groq | [兼容说明](https://console.groq.com/docs/openai) |
| Mistral AI | [Chat Completions](https://docs.mistral.ai/inference/conversations/chat-completion) |
| NVIDIA NIM | [推理接口](https://docs.api.nvidia.com/nim/reference/llm-apis) |

- 直连实现 OpenAI 兼容 Chat Completions、Claude 原生 Messages 和 Gemini 原生 GenerateContent 三种协议。其他兼容服务可使用自定义协议与 Base URL。Claude 原生接口必须传入 `max_tokens`，采用模型目录公布或用户按官方文档填写的真实上限，不设置额外推理额度。Claude SSE 完整接收后展示，不宣称全协议逐字流式输出。
- 直连密钥独立于 MCP 和 Siri 的凭据，使用设备本机 Keychain；不向维护者服务器、其他供应商或日志发送密钥。HTTP 重定向拒绝；不自动重试或充值。
- 直连支持文字和经用户确认兼容模型的图片。PDF、音频、视频及 MCP 调度功能仍使用 MCP 模式。1.7.0 Siri 原生 App Intent 使用原有 MCP 服务设置；1.8.0 候选新增按当前模式直连 Siri。
- 对话点击发送即显示待发送问题，读取凭据、请求编码、上下文与 JSON 解析不阻塞界面；派发前仍安全保存 pending 记录，答复经验证后立即展示并异步保存完整历史。取消不会自动重发。长文本显示与滚动优化不截断答案、不限制模型思考或推理时间。真实性能以 iPhone 真机为准。

## 1.6.3 构建 13 · Siri 注册修订

本版配置纯中文提问短语「问问星语」，避免单独的应用名或打开应用式措辞，保留 XT 应用名称、原 Bundle ID 和后台连续问答，并在打开 APP 时刷新系统原生快捷指令注册。覆盖安装后打开 APP 一次，再测试 Siri 和原生快捷指令。实际 Siri 对应用别名的识别受系统语言与签名注册状态影响。若无法识别，先查看系统是否已列出 XT 的原生操作；可用「问问 XT」判断是否仅别名识别异常。

## 1.6.2 构建 10 · Siri 延迟优化

- 1.6.2 的 Siri 原生界面、连续追问和 APP 身份不变。已知支持轻量协商的同一连接可短期复用传输能力元数据；冷启动仅执行认证后的轻量能力查询；旧服务忽略新提示头、保持原状态协商。
- 同一 Siri 会话内复用临时推理 HTTPS 会话，仍逐请求认证、限制解压体、拒绝重定向并独立取消，不缓存回答、不自动重发。APP 手动选模优先，普通 APP 及旧 Siri 入口不变。
- 仅明确简单的独立语音问题优先健康的混元 Flash / GLM Flash，复杂或含历史的追问保留原任务分流；无额外推理时间、Token、次数、金额限制。兼容旧服务器且不新增付费探测。
- 通过 Server-Timing 区分认证/请求准入、设置和完整派发耗时，真机日志只含阶段名与毫秒；派发时间不等于模型首字或 Siri 开始朗读。需同网络、相同模型对照冷/热/追问，真实计时以真机为准。

## 让 Siri 问 XT

1. 已在 Solar 中验证连接的设备可直接试用。首次使用或更换密钥时，在 XT 的「连接设置」里验证一次。
2. 返回主屏幕，说「嘿 Siri，问问星语」。繁体中文可说「問問星語」，英文可说 “Hey Siri, ask XT a question”。等 Siri 询问后说出问题。实际识别取决于系统语言及 Siri 对 App 名的识别。iOS 27.3 的新版 Siri AI 支持繁体中文，简体中文注册词供支持它的系统环境使用。
3. XT 通过系统注册的 App Shortcut 执行后台 App Intent。无需导入、编辑或打开「快捷指令」，无需让 XT 常驻。锁屏时系统可能要求身份验证。Siri 控制文字显示、朗读和等待时长。
4. 听完回答，在 Siri 仍等待输入时直接追问，无需重复「问问星语」。回答本身作为下一轮的输入提示。说「结束」或「退出 Siri」、取消或关闭 Siri 均可结束。若系统主动超时、取消或不允许继续输入，需重新唤起。系统不保证无限等待。连续两次完全相同的输入会结束本次会话，以免系统重复返回旧值造成重复计费。
5. 追问会携带本次调用中已完成的问答，在服务接入容量内保留最近的上下文。会话仅存在本次调用的内存里，结束后不恢复。更换连接或密钥会中止追问。沿用独立 App 密钥及服务端自动路由，可能产生模型费用。XT 不取用 App 历史或附件，不将 Siri 问答写入本地聊天列表，也不在后台启动录音或 App 朗读。系统的 Siri 历史及服务端数据处理另受各自设置约束。

每次唤起先执行一次只读连接检查，每个新问题最多提交一次模型请求。连接未配置或授权失效时提示检查设置。网络错误或回复不完整时不提供技术报错给 Siri 朗读。超时后服务端仍可能计费，客户端不自动重试。XT 聊天页保留原文和表情，App 朗读与发送给 Siri 的提示均过滤表情。

真机验收时请分别测试主屏幕、其他 App 前台、锁屏与断网。检查是否保持当前界面、Siri 是否仅回答一次、后台调用记录是否符合预期、断网恢复后是否无重发，并确认原有对话仍在。另试「我叫小明」→「我叫什么」→「结束」，确认结束词不发起推理，重新唤起不带上次上下文。模拟器验证不包含真实语音唤起。

[下载 XT 1.7.0（未签名 IPA）](https://github.com/qjw951215-collab/Solar-Multi-Model-MCP/releases/tag/solar-ios-v1.7.0) · [服务器部署及连接](../docs/DIALOGUE.md) · [项目 MIT 许可](../LICENSE)。

下载文件 `XT-1.7.0.ipa` 共 2,317,259 字节。签名前请核对 SHA-256。

```text
cbba9c612b97ee54b3c8a81c524e0d0fb36549f2cf129de26a80eee87fc7d162
```

## 一次性 MCP 连接（App 内）
- **从 1.1 升级**：使用原来的同一开发团队、签名和 Bundle ID `org.solar.dialogue` 覆盖安装，不要卸载原 App；正常升级保留本机历史。旧版 Siri 凭据不读取、不自动迁移或删除；1.2 需使用独立 APP 密钥配置一次。签名或团队变化可能导致原本机数据或凭据不可读，请勿卸载原 App。
- 配置过独立 APP 密钥即可直接聊天。未配置时，从首页「连接设置」或右上角菜单进入；聊天未连接时也可直接点击提示。没有独立登录页。
- 输入自己的完整 HTTPS `https://YOUR-SERVER/api/dialogue` 地址和服务端独立 64 位十六进制 APP 访问密钥（`SOLAR_DIALOGUE_TOKEN`）（允许用户粘贴带 Bearer 前缀或空白的内容）。只在设备上粘贴自己的 APP 密钥，不要发给他人或截图。
- 点击「验证并保存」，使用 Face ID 或系统设备密码认证后，仅向同一 HTTPS 地址发送 `{"mode":"status"}` 只读检查；成功才写入本机 Keychain。失败时保留原有连接、不会自动重试或调用模型。之后可在同一设置更新密钥，或从菜单移除本机连接（不撤销服务器端 APP 密钥、不删历史）。要求自己的 Solar 服务支持 `/api/dialogue`；原 Siri 快捷指令不需改动。

APP 身份信息只写入独立本机 Keychain 项（与原 Siri 项完全分离），且只保存在本机私有 Keychain（`AfterFirstUnlockThisDeviceOnly`、不同步、无共享访问组）；配置仅初次或口令变化时验证，不每轮认证、不自动重发。任何非 HTTPS、非精确 /api/dialogue 路径、userinfo、查询、片段、其他端口和重定向均拒绝。不记录 Bearer、Cookie 或 HTTP 缓存。

## 本地对话
- 打开即进入按日期分组的「对话」，可以搜索问题/回答、新建会话，左滑或长按删除指定会话，右上角有清空确认。没有虚构的正式版对话。
- 输入或麦克风听写（仅本机中文识别；不支持时可以使用系统键盘听写），只在点击发送后调用自己的接口。不自动发问题。
- 对话和历史搜索使用 iOS 标准 SwiftUI 文本输入框，不限制系统已启用的第三方键盘（例如搜狗、百度、讯飞）。支持键盘切换及候选词输入；第三方输入法的数据权限由 iOS 和该输入法管理。上真机后需验证中文联想、候选词确认、换行和发送，不在验收前声称所有第三方输入法已实测。
- 每次正常文字请求使用 `{"mode":"ask","model":"auto","prompt":"..."}`。发送前以只读 status 获取真实接入能力（`X-Solar-Dialogue-Protocol: 2`）。同一会话复用全部已完成的文字问答（包括先前附件产生的文字，不复用原附件）；仅在服务实际接入空间不足时省略较早轮次并明确提示。连接旧协议服务时保留其实际 2000 UTF-16 / 12000 bytes 接入限制。不会伪造模型或提供商；只展示真实返回的字段。
- 每次只进行一次请求。关闭等待、取消或网络故障不能保证服务器尚未处理；已经派发而结果未知的记录标记「可能已产生费用」，未发送的取消单独标记。不自动重试或切换认证/模型，不宣称服务器端幂等。服务器可能执行既有、所有者已授权的路由或付费备用策略；App 不修改该策略。
- 回答支持复制、系统语音朗读、暂停、继续、停止；可选自动朗读。1.3 本机朗读按实际安装的高级/增强中文女声优先，并放慢语速、按句段停顿；英文等内容尽量用对应语言音色。朗读时不逐字符念 Markdown 标记、链接地址或代码围栏，屏幕原回答与历史文字保持不变。历史右上角或会话菜单「朗读声音」中可选系统声音或自动优选，并试听。更自然的声音取决于 iOS 安装的音色；如没有增强/高级声音，可自行在 iOS 辅助功能的朗读/语音设置下载，不自动下载、不调用网络 TTS 或模型。触发另一音频操作会停止当前音频。
- **附件**：相机/照片/文件，仅在发送时明确确认当前选择的一份非敏感附件。图片去除原始元数据，尽可能保留分辨率和质量；协议 2 按服务器发布的字节与像素限制发送 JPEG/PNG、PDF、MP3/M4A/WAV、MP4，由 `model:auto` 匹配实际支持的模型。旧协议服务仍受其 512 KiB/2048 像素与 Gemini 文件路由限制。不能确认匹配格式则拒绝；媒体路径可依部署中的服务条件返回不可用，不会自动重试。照片原始文件/录音内容/媒体 Base64 不写入历史或日志，只有本机文字和媒体类型。非敏感内容仍可能由上游服务处理并计费。

## iPhone 系统朗读

- APP 仅使用 Apple 的 AVSpeechSynthesizer 和设备已安装的系统音色。可选自动优选高级/增强中文女声、手动系统音色；台湾国语、普通话等由实际系统音色决定。没有额外语音模型、固定试听录音、下载器、第三方推理运行库或 API TTS。
- 试听与聊天均真实使用所选系统语音；答复按自然停顿队列连续朗读，不等待全文另行生成 PCM。长回复的文字清理及规划在后台执行，系统语音队列仅保留最多四条待朗读片段；保持原文、顺序、暂停/继续/停止及其他音频操作的互斥。系统声音的质量及启动延时依设备可用音色和系统资源而异。
- 曾选择旧额外语音包的用户更新后自动优选系统音色；旧的选择参数不复用，**不主动访问或删除以前下载的模型文件**。原历史、Keychain 及独立服务连接保留；既有手动系统音色仍优先使用。需要更多系统音色时请在 iOS 设置 → 辅助功能中的朗读/语音设置自行管理，APP 不下载；系统下载可能使用网络。
- 朗读本身不调用 Solar、上游 AI 或其他 TTS 服务，不消耗 AI API 额度；问答生成仍按用户自己的供应商实际计费。设备音频中断时停止，用户可重新发起。
- 「版本更新」仅在点击时通过现有只读已授权 status 查看管理员发布的可选版本信息；不调用模型。检查严格的 GitHub IPA HTTPS 链接、版本、大小与 SHA-256，用户确认后跳转 Safari/GitHub，APP 访问密钥绝不发送给 GitHub。不会自动下载、安装或绕过系统签名，仍需合法签名并同 Bundle ID 覆盖。

## 历史范围
只保存在 XT 界面内发起的聊天。旧版「配置 Solar 对话」及「保存 Solar Siri 对话」快捷指令动作已移除；原有 Siri 快捷指令独立运行，与本 App 无关。升级不会清除以前已保存的历史。

历史使用 Application Support 私有目录；原子写入、文件保护 `CompleteUntilFirstUserAuthentication`、排除设备备份。无 iCloud 同步、无 App Group、无遥测。删除立即移除本机文字；保留仅会话 UUID 的本机保护标记，防止迟到结果恢复已删对话。不保证 SSD 物理擦除；卸载/设备状态改变仍遵守系统数据策略。服务器仍按自己的元数据与供应商政策处理调用。

## 从源代码验证与构建
- 从仓库根目录执行 \`cd ios\`，需要 Mac、Xcode 26 或更高（iOS 26 SDK，部署目标 iOS 17）。不需下载额外语音模型、第三方运行库或其他依赖。
- `python3 tools/generate-project.py` 重现已提交的 Xcode 工程，`python3 tools/check-source.py` 校验项目文件、plist 与基本隐私规则。
- `swift test` 运行本机 Core XCTest（模拟 URLSession 传输，绝不调用真实模型）。
- 在 Xcode 打开 `SolarDialogue.xcodeproj`，选择模拟器或自己签名的设备。
- `xcodebuild -project SolarDialogue.xcodeproj -scheme SolarDialogue -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build`
- 仓库的标准 macOS CI 流程（从 `ios/` 为工作目录）会运行单元测试、模拟器/设备编译、原生启动与深浅色截图，并生成 unsigned IPA + SHA-256。未签名 IPA 不是 App Store 发布物，需要用户自己的合法签名途径；CI 也不证明真机相机、听写、Siri 或供应商可用性。未得到实际 Xcode 构建与设备签名前，请将本项目视作源码候选，而非安装包。

Apple 本机认证：[LocalAuthentication](https://developer.apple.com/documentation/localauthentication)。

### 1.5.1 稳定性修订

- 1.5.0 的旧请求时限和响应缓冲已由 1.5.1 协议修订替代。推理采用系统 URLSession 资源等待默认值（七天），实际由服务器、上游及系统状态决定；只读状态请求 30 秒。推理响应设置 64 MiB 本机解析安全保护（非模型输出 Token 限制），不再拒绝超过 3600 字符的有效答案；明确标记旧协议及供应商不完整回答。拒绝跳转、不会自动重发请求。取消等待时若服务器结果未知，明确提示可能产生费用；若已经收到有效回答则安全保存，不自动朗读。
- 本机图片选择先检查文件体积（128 MiB 原始文件资源保护），只在实际传输限制需要时缩小或压缩，切换/取消不会将旧附件带入新会话。
- 保留本地历史和密钥；搜索数据投影在后台完成，历史按原有原子存储方式写入。系统语音规划移出 UI 线程，遍历原始 grapheme 字符而不是复制全量字符数组；待朗读系统 utterance 队列有界，停止及替换取消旧规划、丢弃过期回调。
- CI 保留两份原始合成测试文本，真实 AVSpeechSynthesizer 的 didStart 与首个 willSpeakRange 回调均严格小于 20 秒，并验证所有片段自然完成及真实停止交互。回调仅说明系统朗读开始和词范围进展，不是 PCM、扬声器声学或真机延时测量。CI 同时验证项目、模拟器、无签名设备编译及仅系统语音资源，实际 iPhone 安装、音色和可听效果需另行验证。
