# Node.js / Docker 本地部署与 MCP 接入

## 1. 运行自己的本地服务

需要 Node.js 24+。默认只绑定 127.0.0.1，监控元数据保存在 SQLite。

```bash
git clone https://github.com/qjw951215-collab/Solar-Multi-Model-MCP.git
cd Solar-Multi-Model-MCP
cp .env.example .env
chmod 600 .env
openssl rand -hex 32
```

将独立随机值安全写入 `.env` 的 `MCP_ACCESS_TOKEN`。按 [模型目录及免费确认](MODELS.md) 配置自有 API Key；默认不确认任何免费账户。不要把 `.env` 发给他人或提交仓库。

```bash
npm ci
npm run build
npm test
npm start
```

Docker 用户也可配置好 .env 后运行：

```bash
docker compose up -d --build
docker compose ps
```

网页 `http://127.0.0.1:8787/monitor`；MCP `http://127.0.0.1:8787/mcp`。本地 API Key 通过 .env 管理，不提供 Cloudflare 独立版的网页加密密钥配置；可选 Siri 独立接口需按 [Siri 指南](SIRI.md) 设定独立口令并通过可信 HTTPS 使用。核心路由、模型额度和监控与云端共用。远程使用须配置 HTTPS 私有反向代理及 `COOKIE_SECURE=true`，不可把匿名端口暴露到公网。Cloudflare 的远程 OAuth 部署见 [指南](CLOUDFLARE.md)。

## 2. 客户端接入

支持 Streamable HTTP 且可设置 header 的客户端：使用自己的 `/mcp` 地址，配置 `Authorization: Bearer <自己的访问口令>`；不在聊天或公共配置中暴露口令。

支持 stdio 的客户端（调整为实际绝对路径）：

```json
{
  "mcpServers": {
    "solar-mcp": {
      "command": "node",
      "args": ["--env-file=/absolute/path/Solar-Multi-Model-MCP/.env", "/absolute/path/Solar-Multi-Model-MCP/stdio.mjs"]
    }
  }
}
```

保持 HTTP 服务运行，stdio 桥接同一实例，使网页同步记录。独立请求可并行处理；每个桥接进程最多同时转发 8 条请求，另外暂存 16 条（并受传输字节容量约束），资源满时明确拒绝，绝不重试。客户端发送标准 `notifications/cancelled` 可取消排队或在途请求；在途取消会断开 HTTP 请求，传递到 Node 服务及支持取消的上游调用。已产生的上游用量不能撤回。桥接不设固定推理时限、不追随 HTTP 重定向，也不会重复转发在途或最近 4096 个已完成的请求 ID。客户端应始终使用唯一请求 ID。ChatGPT 无法直接访问本机端口；按 [ChatGPT 指南](CHATGPT.md) 使用受保护的远程 HTTPS OAuth 服务。

## 3. 测试和维护

```bash
npm run build
npm test
npm run test:worker
```

默认测试使用模拟请求，不消耗推理额度。仅维护者在本人明确授权后，可执行：

```bash
npm run smoke:live -- --confirm-live
```

该命令仅对已允许、已配置且不处于冷却中的 stable 路由各请求一次，输出上限 8 tokens。报告状态及延迟；不打印答案、提示词或密钥。不纳入 CI。

[返回仓库首页](../README.md)
