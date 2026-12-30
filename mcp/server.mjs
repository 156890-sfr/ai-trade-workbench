#!/usr/bin/env node
/**
 * AI-Trade-Workbench MCP Server（stdio，本地 AI 助手直连）
 * 工具定义见 ./tools.mjs；启动：npm run mcp
 * 让学员自己的 AI 助手（Claude Desktop / Cursor / CodeX 等 MCP 客户端）直连本地工作台数据。
 * 纪律：只读工具直接执行；写工具调用前必须取得用户确认。
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createWorkbenchMcpServer } from './tools.mjs';

const server = createWorkbenchMcpServer();
const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[mcp] ai-trade-workbench MCP server ready (stdio)');
