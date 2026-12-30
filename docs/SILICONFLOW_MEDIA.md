# 硅基流动多模态能力说明

以下是官方文档/目录中确认具有图片理解能力的当前精确型号，不等同于当前账户、密钥或具体供应商通道的真实图像调用验证：

| Solar 线路 | 硅基流动模型 ID | 官方文档能力 |
| --- | --- | --- |
| sf_kimi_code | moonshotai/Kimi-K2.7-Code | 图片；模型目录亦描述视频理解 |
| sf_kimi_26 | Pro/moonshotai/Kimi-K2.6 | 图片；模型目录亦描述视频理解 |
| sf_qwen | Qwen/Qwen3.8-27B | 图片；模型目录亦描述视频理解 |
| sf_glm_flash | zai-org/GLM-5.3-Flash | 图片 |
| sf_deepseek | deepseek-ai/DeepSeek-V4.1-Flash | 图片 |
| sf_hy_flash | tencent/Hy4.1-flash | 图片 |

- 图片传输采用固定 `https://api.siliconflow.cn/v1/chat/completions`，以 OpenAI 兼容 `image_url.url` 的内联 Base64（`data:image/png;base64,...` 或 `data:image/jpeg;base64,...`）随一次请求发送。文本与图像分开，不使用第三方文件托管、不将 Base64 写入调用历史。
- 文档证据只能支持明确选择精确模型和供应商、并确认发送媒体的请求。没有实际图像验证的线路不可因为文本测试成功而加入自动视觉路由；可在获得适当授权后进行单次独立合成图像验证。
- 硅基流动通用多模态文档介绍 `video_url`、Base64、`fps` 与 `max_frames`，建议视频在 30 秒内、采样约 8–16 帧。但本次没有得到上述精确 Kimi 渠道内联视频编码格式与明确字节限制的官方证据，因此不发送视频、不声称已经支持该调用。音频/PDF 同样不能因图片支持而自动推定支持。
- 供应商公告（2026-12-28）：计划在 **2027-01-08** 停止 `Pro/moonshotai/Kimi-K2.6` 型号，并把该请求映射到标准版 `moonshotai/Kimi-K2.6`。应在新型号实际上线后核实精确标识与计费，再迁移配置。当前不提前更改型号，不静默放宽返回型号校验。

参考官方资料：

- [硅基流动 Chat Completions API](https://docs.siliconflow.cn/docs/api/chat-completions-post)（精确 Kimi K2.7 图片示例）
- [硅基流动 OpenManus 使用指南](https://docs.siliconflow.cn/docs/usercases/use-siliconcloud-in-openmanus)（Pro K2.6 视觉型号）
- [硅基流动模型目录](https://cloud.siliconflow.cn/open/models?types=chat)
- [硅基流动视觉语言模型](https://docs.siliconflow.cn/docs/userguide/capabilities/vision)（Base64 图片格式）
- [硅基流动多模态输入指南](https://docs.siliconflow.cn/docs/userguide/capabilities/multimodal-vision)
- [硅基流动更新公告](https://docs.siliconflow.cn/docs/release-notes/overview)
