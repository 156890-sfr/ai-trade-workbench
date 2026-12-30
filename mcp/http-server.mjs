#!/usr/bin/env node
/**
 * AI-Trade-Workbench MCP Server（Streamable HTTP，给远程 AI 用）
 * 启动：npm run mcp:http（默认端口 5192）
 *
 * 远程 AI（ChatGPT、别的云端 Agent 等）通过 https://你的域名:5192/mcp 接入。
 * 鉴权：请求头 x-api-key 必须等于 .env 里的 MCP_API_KEY；没配 key 服务拒绝启动。
 * 默认只监听本机（127.0.0.1）：要给外网 AI 用，需由用户决定暴露方式
 * （自己的服务器/VPS 上跑，或反向代理加 HTTPS），不要直接把端口暴露到公网。
 * 无状态模式：每个请求新建一个 MCP 服务实例，工具直接读写本地 data/*.json。
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createWorkbenchMcpServer } from './tools.mjs';

// .env 极简装载（与 server/index.js 同款，不引入 dotenv 依赖）
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf-8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const API_KEY = process.env.MCP_API_KEY || '';
if (!API_KEY) {
  console.error('[mcp:http] 未配置 MCP_API_KEY，拒绝启动。请在 .env 里加 MCP_API_KEY=一串随机字符。');
  process.exit(1);
}
const PORT = Number(process.env.MCP_HTTP_PORT || 5192);

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/health', (req, res) => res.json({ ok: true, service: 'ai-trade-workbench-mcp' }));

app.post('/mcp', async (req, res) => {
  const key = req.header('x-api-key') || '';
  if (key !== API_KEY) return res.status(401).json({ error: 'API key 无效' });
  try {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    const server = createWorkbenchMcpServer();
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on('close', () => { transport.close(); server.close(); });
  } catch (e) {
    console.error('[mcp:http]', e);
    if (!res.headersSent) res.status(500).json({ error: 'MCP 处理失败' });
  }
});

// 无状态模式不支持 GET /mcp（SSE 会话）
app.get('/mcp', (req, res) => res.status(405).json({ error: '请用 POST /mcp 接入（Streamable HTTP，无状态）' }));

app.listen(PORT, '127.0.0.1', () => {
  console.error(`[mcp:http] listening on http://127.0.0.1:${PORT}/mcp （仅本机；远程接入需另行暴露 + HTTPS）`);
});
