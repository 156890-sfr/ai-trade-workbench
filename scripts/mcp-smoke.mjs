#!/usr/bin/env node
/**
 * MCP 冒烟测试：以 SDK 客户端拉起 stdio server，列工具 → 只读调用 → 写工具（临时数据上）。
 * 用法：node scripts/mcp-smoke.mjs   （在仓库根目录）
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const transport = new StdioClientTransport({ command: process.execPath, args: ['mcp/server.mjs'] });
const client = new Client({ name: 'smoke-test', version: '0.0.1' });
await client.connect(transport);

const { tools } = await client.listTools();
console.log(`✓ 工具 ${tools.length} 个：${tools.map((t) => t.name).join(', ')}`);
if (tools.length !== 20) { console.error('✗ 应为 20 个工具'); process.exit(1); }

let r = await client.callTool({ name: 'list_clients', arguments: {} });
const clients = JSON.parse(r.content[0].text);
console.log(`✓ list_clients：${clients.length} 位客户`);

r = await client.callTool({ name: 'due_followups', arguments: { within_days: 30 } });
console.log(`✓ due_followups：${JSON.parse(r.content[0].text).length} 位到期/将到期`);

r = await client.callTool({ name: 'list_prompts', arguments: {} });
console.log(`✓ list_prompts：${JSON.parse(r.content[0].text).length} 条`);

r = await client.callTool({ name: 'get_prompt', arguments: { id: 'p-first-email' } });
console.log(`✓ get_prompt：${r.content[0].text.slice(0, 60).replace(/\n/g, ' ')}…`);

r = await client.callTool({ name: 'today_todos', arguments: {} });
console.log(`✓ today_todos：${JSON.parse(r.content[0].text).length} 条待办`);

r = await client.callTool({ name: 'weekly_stats', arguments: {} });
console.log(`✓ weekly_stats：${r.content[0].text.replace(/\n/g, ' ').slice(0, 80)}…`);

/* 写工具在真实数据上验证一次（用待办，随后删除，不动客户/询盘数据） */
r = await client.callTool({ name: 'add_todo', arguments: { title: 'MCP 冒烟测试-自动清理', due: new Date().toISOString().slice(0, 10) } });
console.log(`✓ add_todo：${r.content[0].text}`);
const m = r.content[0].text.match(/id (\S+?)）/);
if (m) {
  const fs = await import('node:fs');
  const tasks = JSON.parse(fs.readFileSync('data/tasks.json', 'utf-8')).filter((t) => t.id !== m[1]);
  fs.writeFileSync('data/tasks.json', JSON.stringify(tasks, null, 2));
  console.log('✓ 冒烟待办已清理');
}

r = await client.callTool({ name: 'list_quotes', arguments: {} });
console.log(`✓ list_quotes：${JSON.parse(r.content[0].text).length} 条报价/单证`);

r = await client.callTool({ name: 'list_products', arguments: {} });
const products = JSON.parse(r.content[0].text);
console.log(`✓ list_products：${products.length} 个产品（${products.map((p) => p.name.slice(0, 30)).join(' / ') || '空'}）`);

r = await client.callTool({ name: 'import_products', arguments: { products: [
  { name: 'MCP 冒烟测试球衣 A', spec: '测试款 A', category: '英超', unitPrice: 0 },
  { name: 'MCP 冒烟测试球衣 B', spec: '测试款 B', category: '西甲', unitPrice: 9.9, currency: 'USD' },
] } });
console.log(`✓ import_products：${r.content[0].text}`);
r = await client.callTool({ name: 'list_products', arguments: { keyword: 'MCP 冒烟测试球衣' } });
const testProducts = JSON.parse(r.content[0].text);
if (testProducts.length !== 2) { console.error('✗ import_products 导入数量不对', testProducts.length); process.exit(1); }
console.log(`✓ list_products 查到测试产品 ${testProducts.length} 个`);
{
  const fs = await import('node:fs');
  const products = JSON.parse(fs.readFileSync('data/products.json', 'utf-8')).filter((x) => !x.name.startsWith('MCP 冒烟测试球衣'));
  fs.writeFileSync('data/products.json', JSON.stringify(products, null, 2));
  console.log('✓ 冒烟测试产品已清理');
}

r = await client.callTool({ name: 'auto_grade_inquiries', arguments: {} });
console.log(`✓ auto_grade_inquiries：${r.content[0].text.split('\n')[0]}`);

/* 报价工具在真实数据上验证一次（测试客户 + 测试报价，随后删除） */
r = await client.callTool({ name: 'create_client', arguments: { name: 'MCP 冒烟测试客户', country: 'Testland' } });
console.log(`✓ create_client：${r.content[0].text}`);
const cm = r.content[0].text.match(/id (\S+?)，/);
if (!cm) { console.error('✗ create_client 没返回 id'); process.exit(1); }
const testClientId = cm[1];
r = await client.callTool({
  name: 'create_quote',
  arguments: {
    clientId: testClientId,
    items: [{ name: '测试球衣', spec: '2026/27 主场球迷版', qty: 100, unit: 'sets', unitPrice: 12, currency: 'USD' }],
    tradeTerm: 'CIF Testport', note: 'MCP 冒烟测试-自动清理',
  },
});
console.log(`✓ create_quote：${r.content[0].text}`);
const qm = r.content[0].text.match(/报价单 (QT-\S+?)：/);
if (!qm) { console.error('✗ create_quote 没返回编号'); process.exit(1); }
const testQuoteId = qm[1];
r = await client.callTool({ name: 'get_quote', arguments: { id: testQuoteId } });
const q = JSON.parse(r.content[0].text);
if (q.total !== 1200 || q.clientName !== 'MCP 冒烟测试客户') { console.error('✗ get_quote 内容不对', q.total, q.clientName); process.exit(1); }
console.log(`✓ get_quote：${testQuoteId} 合计 ${q.total} USD，客户对得上`);
{
  const fs = await import('node:fs');
  const quotes = JSON.parse(fs.readFileSync('data/quotes.json', 'utf-8')).filter((x) => x.id !== testQuoteId);
  fs.writeFileSync('data/quotes.json', JSON.stringify(quotes, null, 2));
  const clients = JSON.parse(fs.readFileSync('data/clients.json', 'utf-8')).filter((x) => x.id !== testClientId);
  fs.writeFileSync('data/clients.json', JSON.stringify(clients, null, 2));
  console.log('✓ 冒烟测试客户与报价已清理');
}

await client.close();
console.log('✓ MCP 冒烟测试全部通过');
