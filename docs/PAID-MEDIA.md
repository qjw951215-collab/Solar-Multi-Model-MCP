# Solar 付费媒体和自动选模

沿用 Siri 快捷指令的 POST /api/siri，使用独立 Siri Bearer 凭证。只发送用户确认可交给目标供应商的非敏感文件。请求格式如下。

```json
{
  "mode": "media",
  "consent": true,
  "model": "gemini",
  "prompt": "概括要点",
  "media": {"mime_type": "application/pdf", "data": "<纯 Base64，无前缀或换行>"}
}
```

- 图片默认由 TackleKey 的 nemotron_super_vl 处理，也可指定 AIHubMix 的 cf_llama4 或 gemini。
- PDF、音频和视频默认由 AIHubMix 的 gemini 处理。支持 JPEG、PNG、PDF、MP3、M4A、WAV 和 MP4。一次一个附件，解码后最大 512 KiB，图片最长边 2048 像素。
- 缺少授权、模型停用或类型错误时不会发送文件。失败后不会自动重传或跨平台转发。models_status 的 siriMediaTypes 描述路由能力，实际权限以账户为准。
- 文本 ask_model 选 auto 时，优先按翻译、编程、推理、商业分析、长文选择健康的硅基流动付费模型。收到明确 HTTP 429 时可改用另一条硅基流动付费线路一次。点名模型、媒体、交叉验证和测试不会触发这种跨型号切换。
