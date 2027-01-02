# 可选后台任务（开发者预览，默认关闭）

普通同步 MCP 工具不变。需要用户明确同意加密短期暂存；支持文本、多模型协作及明确授权的生图。

1. `submit_model_job` 输入 `{request_id,model,prompt,provider?,accept_ephemeral_storage:true}`，唯一随机 request_id，提交结果不明先按原 request_id 只读查询，无需再次提交提示词。`accepted` 只指调度确认。
2. `model_job_status({job_id}) 或 model_job_status({request_id})` 查询真实 queued/running/completed/failed/cancelled/unknown/expired；不调用模型，建议5–15秒轮询至终态。
3. `model_job_result({job_id}) 或 model_job_result({request_id})` 查询原 MCP tool result；结果最长保留一小时；生图 URL 不超过供应商有效期。
4. `cancel_model_job({job_id})` 原子取消排队；已发出的仅标记取消意愿，可能已付费，不能保证撤销。失败/未知不自动重发、不充值。

在调用之前先用只读 `models_status({include_tools:true})` 核对服务实际工具目录；若客户端缓存缺少已公开工具，刷新工具列表再使用，不能因此重复推理。历史同步调用超时不能恢复为新的后台调用，未知结果或计费时先核对调用历史及供应商。

工作流与数据库原子 claim 防止重复执行。原有精确供应商、授权、健康与安全回退规则不变。幂等墓碑保留至少七天。密钥轮换使旧任务不可领取/未开始不可执行。`SOLAR_ASYNC_JOBS=true` 及独立秘密 `SOLAR_ASYNC_ENCRYPTION_KEY`（随机64hex，不能等于现有密钥）启用。Node 后台在服务器进程内执行；进程重启不重发已运行任务，排队任务只能用相同 request_id 重投。服务器断线不取消。维护部署使用仓库中的 Workflows 与清理 cron 绑定；公开自助部署的生成配置仍默认不启用、不会替用户开启作业。自托管需本人 Free Workflows 绑定。手动安全配置片段（保留已有DB/KV/变量与cron）：

```jsonc
"workflows":[{"name":"solar-model-jobs","binding":"SOLAR_MODEL_JOBS","class_name":"SolarModelJob"}],
"triggers":{"crons":["0 * * * *"]}
```

Workflows 单步骤最长30分钟是 Cloudflare 平台边界；免费额度、平台储存/资源限制仍适用，不能保证无限后台。HTTP waitUntil 断线仅30秒，不可替代后台。参考 [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) 与 [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/)。

独立 `solar_async_payloads` 加密保存，按任务/类型/块绑定 AES-GCM；不进入监控日志。请求领取即删除，排队最多24小时；结果1小时、过期读取/周期清理删除。D1备份、SQLite WAL可能暂存密文，不能声称即刻物理擦除。数据库不存明文密钥、提示词、回答；原监控仍仅元数据。关闭新任务后保留清理 cron。不要发送私人、机密数据。

## 可选多模型长协作

先普通 `model_workflow` mode=plan（零推理），用户明确批准 exact steps 与付费/共享后，调用 `submit_workflow_job` 输入 `{request_id,prompt,steps,authorize:true,allow_paid:true/false,allow_share:true/false,accept_ephemeral_storage:true}`；执行前重新核对，不重新规划或替换模型。与单模型共用 ID/查询/结果/取消。新增0017进度元数据，`total_steps`、`admitted_steps`（已获派发许可，不代表收费或已响应）、`settled_steps`（已完成/失败/未派发）。取消运行中的仅原子禁止后续尚未获准派发的步骤，不撤销在飞请求及费用；部分结果按原协作语义返回，不伪造综合。整个协作仍在一个最长30分钟的 Workflows step 内，未实现跨step持久恢复，不自动重发。


## 可选异步生图 / 图生图

同步 `generate_image` 原有能力不变。仅在部署者已启用后台任务与硅基流动付费生图、且本地配置允许时，工具清单才增加 `submit_image_job`。它复用原生图参数、模型及尺寸限制，另外需要唯一随机 `request_id`、严格 `allow_paid:true` 与独立 `accept_ephemeral_storage:true`；用户提供非敏感参考图还须 `allow_media:true`。此授权仅限这一任务，不自动续费或重发。

- 提交返回 `job_id` 和调度状态，不等待图片，也不等于模型已收费或已生成。
- 使用 `model_job_status` 查询，终态 completed 后使用 `model_job_result` 取临时 URL。若提交响应不明，使用原 request_id 查询状态、结果；勿用新 ID 或重复提交补发。
- 在飞请求被取消、连接中断、HTTP 或响应格式错误时，费用可能未知：任务变为 unknown，既不重试，也不返回错误 URL。排队或派发前取消不会发出请求。
- 参考图、提示与结果 URL 只在单独 AES-GCM 加密作业存储中短期存在；排队最长24小时，领取后删除请求，结果有效期从派发时计算最多一小时并限制于可识别的签名 URL 过期点。过期后不可取回，周期清理删除密文；不声称即时物理删除备份或 WAL。监控仅元数据。禁止发送个人、机密资料。
- 仍通过同一个官方硅基流动单次生图 HTTP 请求，无新供应商接口或自动重试。后台 Workflows 不是供应商异步任务 API，不能保证上游实际完成，无法恢复过去同步调用中未返回的 URL。本地模拟 Worker 测试通过不代表真实 Free CPU 成功；Cloudflare [当前限制](https://developers.cloudflare.com/workflows/reference/limits/) 每个 Free Workflow 步骤主动 CPU 10ms，网络等待不计，现有步骤配置为30分钟且零重试。大尺寸参考附件可能触发 CPU/内存/传输限制，不升级付费方案，也不擅自缩短模型思考或生成。

## Why a connection timeout does not prove inference failure
Cloudflare Workers requests can stop when the MCP client disconnects; even a healthy HTTP endpoint cannot guarantee a final model result. NO_FINAL_EVENT and connection loss are unknown completion/billing, not provider refusal. Check status/history and the official provider account before any new paid task. For long or multi-model tasks, choose an explicitly authorized background job before dispatch; the platform's Workflow step wall-time/CPU boundaries remain external infrastructure limits, not model thinking limits. A queued job with unconfirmed scheduling can only be resumed by explicitly reusing the identical request ID and submitted parameters; a running, terminal, or unknown job is never replayed.

### Long-running inference: client transport recovery

Choose the background tool before dispatch, only with the owner's explicit fee and short-lived encrypted-storage consent. Keep the original request ID before submission. A lost acknowledgment is not evidence of a failed or free request; query that same ID without creating a new job. A background job may end as `partial` (some genuine output is incomplete) or `unknown` (an attempt was admitted but its outcome could not be established). The owner may retrieve an available retained encrypted result even when the text/workflow outcome was partial or unknown; unavailable results never trigger a replay. Settled steps count only admitted steps that returned locally, not skipped steps and not proof of a provider charge. A Cloudflare Workflow step has the documented 30-minute maximum configurable timeout; the client must not impose an additional generation deadline. Upstream provider limits and transport errors are independent. Never automatically retry uncertain paid dispatches. Run `npm run test:async:long` for the synthetic-provider real 65-second recovery regression (no external inference or fees).
