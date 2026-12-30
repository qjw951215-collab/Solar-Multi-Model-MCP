# 可选后台任务（开发者预览，默认关闭）

普通同步 MCP 工具不变。需要用户明确同意加密短期暂存；当前仅文本。

1. `submit_model_job` 输入 `{request_id,model,prompt,provider?,accept_ephemeral_storage:true}`，唯一随机 request_id，提交结果不明必须复用同一 ID。`accepted` 只指调度确认。
2. `model_job_status({job_id})` 查询真实 queued/running/completed/failed/cancelled/unknown/expired；不调用模型，建议5–15秒轮询至终态。
3. `model_job_result({job_id})` 查询原 MCP tool result；结果有效一小时。
4. `cancel_model_job({job_id})` 原子取消排队；已发出的仅标记取消意愿，可能已付费，不能保证撤销。失败/未知不自动重发、不充值。

工作流与数据库原子 claim 防止重复执行。原有精确供应商、授权、健康与安全回退规则不变。幂等墓碑保留至少七天。密钥轮换使旧任务不可领取/未开始不可执行。`SOLAR_ASYNC_JOBS=true` 及独立秘密 `SOLAR_ASYNC_ENCRYPTION_KEY`（随机64hex，不能等于现有密钥）启用。Node 后台在服务器进程内执行；进程重启不重发已运行任务，排队任务只能用相同 request_id 重投。服务器断线不取消。维护部署使用仓库中的 Workflows 与清理 cron 绑定；公开自助部署的生成配置仍默认不启用、不会替用户开启作业。自托管需本人 Free Workflows 绑定。手动安全配置片段（保留已有DB/KV/变量与cron）：

```jsonc
"workflows":[{"name":"solar-model-jobs","binding":"SOLAR_MODEL_JOBS","class_name":"SolarModelJob"}],
"triggers":{"crons":["0 * * * *"]}
```

Workflows 单步骤最长30分钟是 Cloudflare 平台边界；免费额度、平台储存/资源限制仍适用，不能保证无限后台。HTTP waitUntil 断线仅30秒，不可替代后台。参考 [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) 与 [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/)。

独立 `solar_async_payloads` 加密保存，按任务/类型/块绑定 AES-GCM；不进入监控日志。请求领取即删除，排队最多24小时；结果1小时、过期读取/周期清理删除。D1备份、SQLite WAL可能暂存密文，不能声称即刻物理擦除。数据库不存明文密钥、提示词、回答；原监控仍仅元数据。关闭新任务后保留清理 cron。不要发送私人、机密数据。

## 可选多模型长协作

先普通 `model_workflow` mode=plan（零推理），用户明确批准 exact steps 与付费/共享后，调用 `submit_workflow_job` 输入 `{request_id,prompt,steps,authorize:true,allow_paid:true/false,allow_share:true/false,accept_ephemeral_storage:true}`；执行前重新核对，不重新规划或替换模型。与单模型共用 ID/查询/结果/取消。新增0017进度元数据，`total_steps`、`admitted_steps`（已获派发许可，不代表收费或已响应）、`settled_steps`（已完成/失败/未派发）。取消运行中的仅原子禁止后续尚未获准派发的步骤，不撤销在飞请求及费用；部分结果按原协作语义返回，不伪造综合。整个协作仍在一个最长30分钟的 Workflows step 内，未实现跨step持久恢复，不自动重发。
