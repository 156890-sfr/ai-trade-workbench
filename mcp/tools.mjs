/**
 * AI-Trade-Workbench MCP 工具定义（供 stdio 与 HTTP 两种接入共用）。
 *
 * 工具共 16 个：13 只读 + 3 写（写操作调用前必须取得用户确认，见下方系统说明）。
 * 数据与网页版同源 data/*.json；报价编号沿用网页版规则 QT-YYYYMMDD-NN。
 * 价格、MOQ、交期一律以用户给的为准，绝不编造；单价 0 表示“待定”。
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { load, save, newId } from '../server/store.js';

const GRADE_CADENCE_DAYS = { A: 7, B: 14, C: 30, D: 45 };

function today() {
  return new Date().toISOString().slice(0, 10);
}
function cadenceNextFollowUp(grade, fromDate) {
  const days = GRADE_CADENCE_DAYS[grade] ?? 30;
  const d = new Date(fromDate || Date.now());
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
function addDaysIso(iso, n) {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 与网页版 /api/clients/:id/events 同款：记跟进 + 按等级节奏推导 nextFollowUp + 同步跟进任务 */
function syncFollowUpTask(client) {
  const tasks = load('tasks', []);
  const canonicalId = `fu-${client.id}`;
  const due = client.nextFollowUp;
  if (!due) return;
  const existing = tasks.find((t) => t.id === canonicalId);
  const entry = {
    id: canonicalId,
    title: `跟进 ${client.name}（${client.grade} 级 · ${due} 到期）`,
    clientId: client.id,
    due,
    execState: 'pending',
    done: false,
    createdAt: new Date().toISOString(),
  };
  if (existing) {
    if (existing.done && existing.due === due) return;
    Object.assign(existing, entry, { done: false });
  } else {
    tasks.push(entry);
  }
  save('tasks', tasks);
}
function fillPromptVars(body) {
  const profile = load('settings', {}).profile || {};
  return String(body || '')
    .replace(/\{\{\s*your_?name\s*\}\}/gi, profile.yourName || '')
    .replace(/\{\{\s*company\s*\}\}/gi, profile.company || '')
    .replace(/\{\{\s*products\s*\}\}/gi, profile.products || '')
    .replace(/\{\{\s*market\s*\}\}/gi, profile.market || '');
}
function compactClient(c) {
  return {
    id: c.id, name: c.name, country: c.country, grade: c.grade, stage: c.stage,
    contact: c.contact, email: c.email, product: c.product,
    lastFollowUp: c.lastFollowUp || null, nextFollowUp: c.nextFollowUp || null,
  };
}
function quoteTotal(q) {
  return (q.items || []).reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
}
function compactQuote(q, clients) {
  const c = clients.find((x) => x.id === q.clientId);
  return {
    id: q.id, client: c ? c.name : '', clientId: q.clientId,
    total: quoteTotal(q), currency: q.items?.[0]?.currency || 'USD',
    status: q.status, docs: q.docs || [], validUntil: q.validUntil || '',
    source: q.source || '', createdAt: q.createdAt || '',
  };
}

export function createWorkbenchMcpServer() {
  const server = new McpServer(
    { name: 'ai-trade-workbench', version: '0.1.0' },
    {
      instructions: [
        '# AI Trade Workbench 系统说明（常驻）',
        '',
        '本工具连接用户本地的外贸工作台：客户四层台账（potential/intent/won/dormant）、询盘池、报价、订单、任务看板、12 条场景提示词。数据文件在本地 data/ 目录，与网页版同源。',
        '',
        '## 操作原则',
        '1. 先用只读工具弄清现状，再给判断；分级/跟进建议要给一句依据。',
        '2. 客户分级节奏（A+7/B+14/C+30/D+45 天）由系统自动推导，不要手动计算下次跟进日。',
        '3. 写工具（grade_inquiry / log_followup / add_todo / create_quote / create_client）执行前必须把将要写入的内容向用户复述并取得确认；未确认不得调用。',
        '4. 只操作工作台内的数据；不伪造联系方式、不虚构跟进结果；询盘分级必须给理由。批量自动分级用 auto_grade_inquiries，规则与工作台内置自动分级一致（数量/目标市场/产品明确度/公司邮箱）。',
        '5. 生成报价单：单价、MOQ、交期、贸易术语一律以用户给的为准；用户没给价格就问他，不要编造。单价 0 表示“待定”，生成后要告诉用户去确认价格。默认只开报价单一种（docs=["quotation"]），用户要别的单证再加。生成报价前先用 list_products 查产品目录，目录里有的产品和批发价直接拿来用，不要另编价格。',
        '6. 导入产品：用户让你把外面（GitHub、表格、聊天记录）的产品内容导进目录时，先读来源内容，用 import_products 批量导入；分类按数据里的联赛，没有的按队名归类（英超/西甲/意甲/德甲/法甲/国家队/南美俱乐部/其他俱乐部）；价格没给就是 0（待定），绝不编造；已在目录里的按品名+规格跳过。导入后告诉用户进了多少、跳过多少。',
        '7. 报价单生成后，在网页版「单证」页能看到同一条记录（编号 QT- 开头），点进去可继续改、打印、发给客户。',
      ].join('\n'),
    }
  );

  /* ---------- 只读工具 ---------- */

  server.registerTool('list_clients', {
    title: '客户台账列表',
    description: '列出客户（可按等级 grade=A–D、阶段 stage、关键词 keyword 过滤），返回紧凑档案。',
    inputSchema: { grade: z.string().optional(), stage: z.string().optional(), keyword: z.string().optional(), limit: z.number().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ grade, stage, keyword, limit = 50 }) => {
    let list = load('clients', []);
    if (grade) list = list.filter((c) => c.grade === grade);
    if (stage) list = list.filter((c) => c.stage === stage);
    if (keyword) {
      const k = keyword.toLowerCase();
      list = list.filter((c) => [c.name, c.country, c.contact, c.email, c.product, (c.tags || []).join(' ')].join(' ').toLowerCase().includes(k));
    }
    return { content: [{ type: 'text', text: JSON.stringify(list.slice(0, limit).map(compactClient), null, 2) }] };
  });

  server.registerTool('get_client', {
    title: '客户详情（含跟进时间线）',
    description: '按 id 取客户完整档案与最近跟进时间线（默认最近 20 条）。',
    inputSchema: { id: z.string(), timelineLimit: z.number().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ id, timelineLimit = 20 }) => {
    const c = load('clients', []).find((x) => x.id === id);
    if (!c) return { content: [{ type: 'text', text: `未找到客户 ${id}` }], isError: true };
    const timeline = (c.timeline || []).slice(-timelineLimit);
    return { content: [{ type: 'text', text: JSON.stringify({ ...compactClient(c), notes: c.notes || '', timeline }, null, 2) }] };
  });

  server.registerTool('list_inquiries', {
    title: '询盘池列表',
    description: '列出询盘（可按状态 status=new/graded/replied/quoted/closed、等级 grade、国家 country 过滤）。',
    inputSchema: { status: z.string().optional(), grade: z.string().optional(), country: z.string().optional(), limit: z.number().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ status, grade, country, limit = 50 }) => {
    let list = load('inquiries', []);
    if (status) list = list.filter((i) => i.status === status);
    if (grade) list = list.filter((i) => i.grade === grade);
    if (country) list = list.filter((i) => (i.country || '').toLowerCase().includes(country.toLowerCase()));
    return { content: [{ type: 'text', text: JSON.stringify(list.slice(0, limit), null, 2) }] };
  });

  server.registerTool('get_inquiry', {
    title: '询盘详情',
    description: '按 id 取询盘完整内容（含正文、来源、当前分级与状态）。',
    inputSchema: { id: z.string() },
    annotations: { readOnlyHint: true },
  }, async ({ id }) => {
    const item = load('inquiries', []).find((x) => x.id === id);
    if (!item) return { content: [{ type: 'text', text: `未找到询盘 ${id}` }], isError: true };
    return { content: [{ type: 'text', text: JSON.stringify(item, null, 2) }] };
  });

  server.registerTool('list_quotes', {
    title: '报价/单证记录列表',
    description: '列出报价单与单证记录（可按状态 status=draft/sent/confirmed、客户关键词 keyword 过滤），含编号、客户、合计金额、单证种类、有效期。',
    inputSchema: { status: z.string().optional(), keyword: z.string().optional(), limit: z.number().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ status, keyword, limit = 50 }) => {
    const clients = load('clients', []);
    let list = load('quotes', []);
    if (status) list = list.filter((q) => q.status === status);
    if (keyword) {
      const k = keyword.toLowerCase();
      list = list.filter((q) => {
        const c = clients.find((x) => x.id === q.clientId);
        return [q.id, c ? c.name : '', (q.docs || []).join(' ')].join(' ').toLowerCase().includes(k);
      });
    }
    return { content: [{ type: 'text', text: JSON.stringify(list.slice(0, limit).map((q) => compactQuote(q, clients)), null, 2) }] };
  });

  server.registerTool('get_quote', {
    title: '报价单详情',
    description: '按编号（如 QT-20261229-01）取报价单完整内容：客户、货物行、金额、单证种类、单证字段、状态、来源。',
    inputSchema: { id: z.string() },
    annotations: { readOnlyHint: true },
  }, async ({ id }) => {
    const clients = load('clients', []);
    const q = load('quotes', []).find((x) => x.id === id);
    if (!q) return { content: [{ type: 'text', text: `未找到报价单 ${id}` }], isError: true };
    const c = clients.find((x) => x.id === q.clientId);
    return { content: [{ type: 'text', text: JSON.stringify({ ...q, clientName: c ? c.name : '', total: quoteTotal(q) }, null, 2) }] };
  });

  server.registerTool('list_products', {
    title: '产品目录列表',
    description: '列出产品目录（用户的产品库：品名、规格、分类、单位、批发价、起订量）。生成报价单前先查这里，目录里有的产品和价格直接拿来用。单价 0 表示待定。',
    inputSchema: { keyword: z.string().optional(), category: z.string().optional(), limit: z.number().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ keyword, category, limit = 100 }) => {
    let list = load('products', []);
    if (category) list = list.filter((p) => p.category === category);
    if (keyword) {
      const k = keyword.toLowerCase();
      list = list.filter((p) => [p.name, p.spec, p.category, p.notes || ''].join(' ').toLowerCase().includes(k));
    }
    return { content: [{ type: 'text', text: JSON.stringify(list.slice(0, limit), null, 2) }] };
  });

  server.registerTool('auto_grade_inquiries', {
    title: '批量自动分级（须用户确认）',
    description: '把所有还没分级的询盘按工作台内置规则自动分级（数量/目标市场/产品明确度/公司邮箱），每条都写一句分级理由。⚠️ 写操作：调用前必须向用户复述将要分级的条数并取得确认。',
    inputSchema: {},
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async () => {
    const { autoGrade } = await import('../server/autoGrade.js');
    const inquiries = load('inquiries', []);
    const done = [];
    for (const inq of inquiries) {
      if (inq.grade) continue;
      const g = autoGrade(inq);
      inq.grade = g.grade;
      inq.gradeReason = g.reason;
      inq.autoGraded = true;
      if (g.signal) inq.signal = g.signal;
      if (inq.status === 'new') inq.status = 'graded';
      done.push(`${inq.id} → ${g.grade} 级（${g.reason}）`);
    }
    if (done.length) save('inquiries', inquiries);
    return { content: [{ type: 'text', text: done.length ? `自动分级完成，共 ${done.length} 条：\n${done.join('\n')}` : '没有未分级的询盘。' }] };
  });

  server.registerTool('today_todos', {
    title: '今日待办',
    description: '今日及逾期未完成的任务（含系统按跟进节奏自动生成的跟进任务）。',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => {
    const t = today();
    const list = load('tasks', []).filter((x) => !x.done && x.due && x.due <= t);
    list.sort((a, b) => a.due.localeCompare(b.due));
    return { content: [{ type: 'text', text: JSON.stringify(list, null, 2) }] };
  });

  server.registerTool('due_followups', {
    title: '跟进节奏到期客户',
    description: '下次跟进日（nextFollowUp）在 N 天内到期/已逾期的客户，按到期先后排序。',
    inputSchema: { within_days: z.number().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ within_days = 7 }) => {
    const t = today();
    const until = addDaysIso(t, within_days);
    const list = load('clients', [])
      .filter((c) => c.nextFollowUp && c.nextFollowUp <= until)
      .sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp))
      .map((c) => ({ ...compactClient(c), overdue: c.nextFollowUp < t }));
    return { content: [{ type: 'text', text: JSON.stringify(list, null, 2) }] };
  });

  server.registerTool('list_prompts', {
    title: '内置提示词清单',
    description: '工作台内置的 12 条外贸场景提示词清单（可按 category 过滤：outreach/followup/reply/negotiate/payment/research/market/grading/review/wake/sample/quote）。',
    inputSchema: { category: z.string().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ category }) => {
    let list = load('prompts', []);
    if (category) list = list.filter((p) => p.category === category);
    return { content: [{ type: 'text', text: JSON.stringify(list.map((p) => ({ id: p.id, title: p.title, category: p.category, scene: p.scene })), null, 2) }] };
  });

  server.registerTool('get_prompt', {
    title: '取提示词全文（变量已填充）',
    description: '按 id 取提示词正文，{{yourName}}/{{company}} 等变量已用「设置-个人信息」填充，可直接交给 AI 使用。',
    inputSchema: { id: z.string() },
    annotations: { readOnlyHint: true },
  }, async ({ id }) => {
    const p = load('prompts', []).find((x) => x.id === id);
    if (!p) return { content: [{ type: 'text', text: `未找到提示词 ${id}` }], isError: true };
    return { content: [{ type: 'text', text: `# ${p.title}\n场景：${p.scene}\n\n${fillPromptVars(p.body)}` }] };
  });

  server.registerTool('weekly_stats', {
    title: '本周经营数据',
    description: '本周询盘数、报价数、跟进动作数、逾期跟进数与待办存量。',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => {
    const weekAgo = addDaysIso(today(), -7);
    const inquiries = load('inquiries', []).filter((i) => (i.receivedAt || '').slice(0, 10) >= weekAgo);
    const quotes = load('quotes', []).filter((q) => (q.createdAt || '').slice(0, 10) >= weekAgo);
    const clients = load('clients', []);
    const followups = clients.flatMap((c) => c.timeline || []).filter((e) => (e.date || '') >= weekAgo);
    const t = today();
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          weekStart: weekAgo,
          newInquiries: inquiries.length,
          newQuotes: quotes.length,
          followUpActions: followups.length,
          overdueFollowUps: clients.filter((c) => c.nextFollowUp && c.nextFollowUp < t).length,
          openTasks: load('tasks', []).filter((x) => !x.done).length,
        }, null, 2),
      }],
    };
  });

  /* ---------- 写工具（调用前必须取得用户确认） ---------- */

  server.registerTool('grade_inquiry', {
    title: '询盘分级（须用户确认）',
    description: '给询盘写入 A–D 分级。⚠️ 写操作：调用前必须向用户复述「询盘 + 拟分级 + 理由」并取得确认。reason 必填一句分级依据（判断留痕）。',
    inputSchema: { id: z.string(), grade: z.enum(['A', 'B', 'C', 'D']), reason: z.string().min(4) },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ id, grade, reason }) => {
    const inquiries = load('inquiries', []);
    const item = inquiries.find((x) => x.id === id);
    if (!item) return { content: [{ type: 'text', text: `未找到询盘 ${id}` }], isError: true };
    const prev = item.grade;
    item.grade = grade;
    item.gradeReason = reason;
    item.gradedAt = new Date().toISOString();
    if (item.status === 'new') item.status = 'graded';
    save('inquiries', inquiries);
    return { content: [{ type: 'text', text: `已分级 ${id}：${prev || '未分级'} → ${grade}（理由：${reason}）。A 级建议 48h 内回复，可在网页版询盘池一键转客户。` }] };
  });

  server.registerTool('log_followup', {
    title: '回写跟进记录（须用户确认）',
    description: '为客户记一条跟进事件并自动按等级节奏（A+7/B+14/C+30/D+45）排下次跟进、同步跟进任务。⚠️ 写操作：调用前必须向用户复述内容并取得确认。',
    inputSchema: {
      clientId: z.string(),
      content: z.string().min(2),
      method: z.string().optional(),
      result: z.string().optional(),
      nextStep: z.string().optional(),
      nextFollowUp: z.string().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ clientId, content, method = 'email', result = '', nextStep = '', nextFollowUp }) => {
    const clients = load('clients', []);
    const c = clients.find((x) => x.id === clientId);
    if (!c) return { content: [{ type: 'text', text: `未找到客户 ${clientId}` }], isError: true };
    const date = today();
    c.timeline = c.timeline || [];
    c.timeline.push({ date, content, method, result, nextStep });
    c.lastFollowUp = date;
    c.nextFollowUp = nextFollowUp || cadenceNextFollowUp(c.grade, date);
    save('clients', clients);
    syncFollowUpTask(c);
    return { content: [{ type: 'text', text: `已回写 ${c.name} 的跟进（${date}），下次跟进自动排在 ${c.nextFollowUp}（${c.grade} 级节奏）}` }] };
  });

  server.registerTool('add_todo', {
    title: '新增待办（须用户确认）',
    description: '向任务看板新增一条待办。⚠️ 写操作：调用前必须向用户复述标题与截止日并取得确认。',
    inputSchema: { title: z.string().min(2), clientId: z.string().optional(), due: z.string().optional() },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ title, clientId, due }) => {
    const tasks = load('tasks', []);
    const entry = {
      id: newId('t'),
      title,
      clientId: clientId || null,
      due: due || today(),
      execState: 'pending',
      done: false,
      createdAt: new Date().toISOString(),
    };
    tasks.push(entry);
    save('tasks', tasks);
    return { content: [{ type: 'text', text: `已新增待办「${title}」（${entry.due} 到期，id ${entry.id}）` }] };
  });

  server.registerTool('create_client', {
    title: '新建客户（须用户确认）',
    description: '在客户台账新建一位客户，默认 C 级、潜在阶段。⚠️ 写操作：调用前必须向用户复述姓名与关键信息并取得确认；不要编造联系方式，不知道的字段留空。',
    inputSchema: {
      name: z.string().min(2),
      country: z.string().optional(),
      contact: z.string().optional(),
      email: z.string().optional(),
      phone: z.string().optional(),
      product: z.string().optional(),
      grade: z.enum(['A', 'B', 'C', 'D']).optional(),
      stage: z.enum(['potential', 'intent', 'won', 'dormant']).optional(),
      notes: z.string().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ name, country, contact, email, phone, product, grade = 'C', stage = 'potential', notes }) => {
    const clients = load('clients', []);
    const entry = {
      id: newId('cl'),
      name, country: country || '', contact: contact || '', email: email || '', phone: phone || '',
      product: product || '', grade, stage, source: 'mcp', tags: ['MCP'],
      timeline: [], notes: notes || '', createdAt: new Date().toISOString(),
      nextFollowUp: cadenceNextFollowUp(grade, today()),
    };
    clients.push(entry);
    save('clients', clients);
    return { content: [{ type: 'text', text: `已新建客户「${name}」（id ${entry.id}，${grade} 级，下次跟进 ${entry.nextFollowUp}）` }] };
  });

  server.registerTool('create_quote', {
    title: '生成报价单（须用户确认）',
    description: '给客户生成一张报价单（默认只开报价单一种，docs 可另加其他单证种类）。⚠️ 写操作：调用前必须向用户复述客户、货物、数量、单价、贸易术语并取得确认。单价、MOQ、交期、贸易术语一律以用户给的为准；用户没给价格就问他，不要编造；unitPrice 为 0 表示价格待定，生成后要提醒用户去确认价格。',
    inputSchema: {
      clientId: z.string().optional(),
      clientName: z.string().optional(),
      items: z.array(z.object({
        name: z.string().min(1),
        spec: z.string().optional(),
        qty: z.number().positive(),
        unit: z.string().optional(),
        unitPrice: z.number().nonnegative().optional(),
        currency: z.string().optional(),
      })).min(1),
      docs: z.array(z.string()).optional(),
      docLang: z.string().optional(),
      validUntil: z.string().optional(),
      tradeTerm: z.string().optional(),
      payment: z.string().optional(),
      leadTime: z.string().optional(),
      note: z.string().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ clientId, clientName, items, docs, docLang = 'zh', validUntil, tradeTerm, payment, leadTime, note }) => {
    const clients = load('clients', []);
    let client = clientId ? clients.find((x) => x.id === clientId) : null;
    if (!client && clientName) client = clients.find((x) => x.name === clientName);
    if (!client && clientName) {
      client = {
        id: newId('cl'), name: clientName, country: '', contact: '', email: '', phone: '',
        product: '', grade: 'C', stage: 'potential', source: 'mcp', tags: ['MCP'],
        timeline: [], notes: 'AI 助手建单时自动登记', createdAt: new Date().toISOString(),
        nextFollowUp: cadenceNextFollowUp('C', today()),
      };
      clients.push(client);
      save('clients', clients);
    }
    if (!client) return { content: [{ type: 'text', text: '没找到客户：请传 clientId，或传 clientName（不存在时自动登记为 C 级客户）。' }], isError: true };
    const quotes = load('quotes', []);
    const d = new Date();
    const profile = load('settings', {}).profile || {};
    const cleanItems = items.map((it) => ({
      name: it.name, spec: it.spec || '', qty: it.qty, unit: it.unit || 'pcs',
      unitPrice: it.unitPrice ?? 0, currency: it.currency || 'USD',
    }));
    const docKey = (docs && docs.length ? docs : ['quotation'])[0];
    const quote = {
      id: `QT-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${String(quotes.length + 1).padStart(2, '0')}`,
      clientId: client.id,
      items: cleanItems,
      validUntil: validUntil || '',
      status: 'draft',
      note: note || `AI 助手生成（${docKey === 'quotation' ? '报价单' : docKey}）`,
      docs: docs && docs.length ? docs : ['quotation'],
      docData: {
        [docKey]: {
          docNo: '', docDate: today(),
          sellerName: profile.company || '', sellerContact: profile.yourName || '',
          buyerName: client.name, buyerContact: client.contact || '', buyerPhone: client.phone || '', buyerEmail: client.email || '',
          tradeTerm: tradeTerm || '', payment: payment || '', leadTime: leadTime || '',
          currency: cleanItems[0]?.currency || 'USD',
        },
      },
      docLang,
      sentAt: null,
      source: 'mcp',
      importedAt: null,
      createdAt: new Date().toISOString(),
    };
    quote.docData[docKey].docNo = quote.id;
    quotes.push(quote);
    save('quotes', quotes);
    const total = quoteTotal(quote);
    const pricePending = cleanItems.some((it) => it.unitPrice === 0);
    return { content: [{ type: 'text', text: `已生成报价单 ${quote.id}：客户 ${client.name}，${cleanItems.length} 行货物，合计 ${total.toLocaleString()} ${cleanItems[0]?.currency || 'USD'}，状态草稿。${pricePending ? '注意：有货物单价为 0（待定），请确认价格后再发给客户。' : ''}网页版「单证」页可打开这条记录继续改、打印、发送。` }] };
  });

  server.registerTool('create_product', {
    title: '新建产品（须用户确认）',
    description: '在产品目录新建一个产品。⚠️ 写操作：调用前必须向用户复述品名与关键信息并取得确认；单价没给就是 0（待定），不要编造价格。',
    inputSchema: {
      name: z.string().min(1),
      spec: z.string().optional(),
      category: z.string().optional(),
      unit: z.string().optional(),
      unitPrice: z.number().nonnegative().optional(),
      currency: z.string().optional(),
      moq: z.number().nonnegative().optional(),
      notes: z.string().optional(),
      hsCode: z.string().optional(),
      leadTime: z.string().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ name, spec, category, unit, unitPrice, currency, moq, notes, hsCode, leadTime }) => {
    const products = load('products', []);
    const entry = {
      id: newId('pd'),
      name, spec: spec || '', category: category || '', unit: unit || 'sets',
      unitPrice: unitPrice ?? 0, currency: currency || 'USD', moq: moq ?? 0,
      notes: notes || '', hsCode: hsCode || '', leadTime: leadTime || '',
      createdAt: new Date().toISOString(),
    };
    products.push(entry);
    save('products', products);
    return { content: [{ type: 'text', text: `已新建产品「${name}」（id ${entry.id}，${entry.category || '未分类'}，单价 ${entry.unitPrice > 0 ? `${entry.unitPrice} ${entry.currency}` : '待定'}）` }] };
  });

  server.registerTool('import_products', {
    title: '批量导入产品（须用户确认）',
    description: '把一批产品一次性导进产品目录（AI 导入：先读用户给的来源——GitHub 文件、表格、聊天记录里的产品内容——整理成行再调这个工具）。按品名+规格去重，已在目录里的跳过；价格没给就是 0（待定），绝不编造。⚠️ 写操作：调用前必须向用户复述来源与数量并取得确认。',
    inputSchema: {
      products: z.array(z.object({
        name: z.string().min(1),
        spec: z.string().optional(),
        category: z.string().optional(),
        unit: z.string().optional(),
        unitPrice: z.number().nonnegative().optional(),
        currency: z.string().optional(),
        moq: z.number().nonnegative().optional(),
        notes: z.string().optional(),
        hsCode: z.string().optional(),
        leadTime: z.string().optional(),
      })).min(1).max(1000),
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ products: list }) => {
    const products = load('products', []);
    const key = (p) => `${String(p.name || '').trim().toLowerCase()}|${String(p.spec || '').trim().toLowerCase()}`;
    const seen = new Set(products.map(key));
    let added = 0;
    let skipped = 0;
    for (const b of list) {
      if (!b.name?.trim()) { skipped++; continue; }
      if (seen.has(key(b))) { skipped++; continue; }
      seen.add(key(b));
      products.push({
        id: newId('pd'),
        name: b.name.trim(), spec: b.spec || '', category: b.category || '', unit: b.unit || 'sets',
        unitPrice: b.unitPrice ?? 0, currency: b.currency || 'USD', moq: b.moq ?? 0,
        notes: b.notes || '', hsCode: b.hsCode || '', leadTime: b.leadTime || '',
        createdAt: new Date().toISOString(),
      });
      added++;
    }
    save('products', products);
    return { content: [{ type: 'text', text: `导入完成：进了 ${added} 个，跳过 ${skipped} 个（已在目录里或没品名）。目录现在共 ${products.length} 个产品。` }] };
  });

  return server;
}
