# MCP 图片直传

客户端可以直接通过 MCP 将用户明确授权的非敏感附件作为 Base64 原始内容发送给指定模型，不必打开供应商的体验网页，也不必上传到公开图床。

## 理解图片

在 `models_status` 中查看所需线路的媒体能力，使用现有 `ask_model` 工具，明确指定模型与供应商，传入 `media: {mime_type, data}` 和 `allow_media: true`。只有所选线路支持该格式才发起请求。不发送个人、机密资料或密钥。

## 生图及参考图编辑

可选工具 `generate_image` 仅在部署者已配置并确认硅基流动付费 API、且明确关闭本地配额时出现。免费一键部署保持原来的默认安全设置；无需为公开部署开启付费功能。此工具仅调用指定供应商和模型，不根据失败自动重发或切换模型。

| 官方 API 模型 ID | 参考图数量 |
| --- | ---: |
| `sensenova/SenseNova-U1.6-8B-MoT` | 0–4 |
| `Qwen/Qwen-Image-Edit-2509` | 1–3 |
| `Qwen/Qwen-Image-Edit` | 1 |
| `Kwai-Kolors/Kolors` | 0–1 |

示例参数（客户端须填写实际 Base64 原始内容）：

```json
{
  "provider": "siliconflow",
  "model": "Qwen/Qwen-Image-Edit-2509",
  "prompt": "调整示例插画的背景颜色",
  "references": [{"mime_type": "image/png", "data": "<BASE64>"}],
  "allow_media": true,
  "allow_paid": true
}
```

默认启用供应商水印；请求及参考图不写入日志或持久化，历史只记录实际调用元数据。生成结果包含供应商的临时 HTTPS 图片地址，有效期一小时，客户端应及时保存。请求体与参考图数量受部署传输容量和供应商实际支持能力约束，不是推理时间或 Token 额度限制。每次调用可能按量付费，错误不代表一定未计费。没有自动充值功能。

参考：[硅基流动官方生图 API 说明](https://api-docs.siliconflow.cn/docs/api/images-generations-post)。上述型号来自官方接口说明。Qwen-Image-Edit-2509 已以合成参考图进行一次真实 API 验证并收到有效 PNG；其他型号及部署者自身账户的可用性仍需独立验证。
