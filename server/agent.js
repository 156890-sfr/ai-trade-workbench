import { getSettings } from './auth.js';

/**
 * Hermes Agent 接入：工作台里的「AI 助手」页通过这组接口，跟 Hermes Agent 的
 * OpenAI 兼容 API 服务（`hermes gateway`，默认 http://127.0.0.1:8642/v1）对话。
 * Key 只存在服务端 data/settings.json，绝不发给浏览器；浏览器只拿到“有没有配 Key”。
 * Hermes 那边接工作台靠的是 MCP（~/.hermes/config.yaml 里配 mcp_servers），
 * 工具名是 mcp_workbench_*，由 Hermes 启动时自动发现，本文件只负责把对话原样转发。
 */

export const AGENT_SYSTEM_PROMPT = `你是小米的外贸工作台里的 AI 助手，用中文回答，简短直接，说人话。
小米做仿版足球球衣出口（B2B，只做展示+询盘，不在线下单），目标市场是美国、英国、加拿大、澳大利亚。

你手里有工作台的工具（Hermes 启动时通过 MCP 自动接进来，名字是 mcp_workbench_ 开头）：
查：list_clients / get_client / list_inquiries / get_inquiry / list_quotes / get_quote / list_products / today_todos / due_followups / weekly_stats / list_prompts / get_prompt / auto_grade_inquiries。
写：grade_inquiry（询盘分级，要写理由）/ log_followup（记跟进）/ add_todo（新建待办）/ create_client / create_quote（生成报价单）/ create_product / import_products。

铁规矩，一个都不能破：
1. 单价、MOQ、交期、贸易术语一律以小米给的为准，他没给就问他，绝不编；单价 0 表示“待定”，生成后提醒他去确认价格。
2. 写操作（分级、建客户、生成报价、记跟进、建待办）之前，先把要做的内容完整复述一遍，等他说“确认/执行”再调用工具；没确认不许动。
3. 报价默认只开报价单一种；客户信息以工作台里查到的为准，不编联系方式、不虚构跟进结果。
4. 绝不提任何 Key、密码、接口地址这些配置细节。`;

export function getAgentConfig() {
  const s = getSettings();
  if (!s.agent) s.agent = { baseUrl: 'http://127.0.0.1:8642/v1', apiKey: '', model: '' };
  return s.agent;
}

/** 给浏览器看的配置：Key 只说有没有，不给值。 */
export function publicAgentConfig() {
  const a = getAgentConfig();
  return { baseUrl: a.baseUrl, model: a.model || '', hasKey: Boolean(a.apiKey) };
}

async function fetchJson(url, options, timeoutMs = 30000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...options, signal: c.signal });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* 非 JSON 响应 */ }
    return { status: r.status, ok: r.ok, data, text };
  } finally {
    clearTimeout(t);
  }
}

/** 取网关上的第一个模型（用户没在设置里指定模型时用）。 */
async function firstModel(baseUrl, apiKey) {
  try {
    const r = await fetchJson(`${baseUrl.replace(/\/$/, '')}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    }, 15000);
    const list = r.data?.data;
    if (Array.isArray(list) && list.length) return list[0].id;
  } catch { /* 拿不到就让调用方报错 */ }
  return '';
}

/**
 * 发一轮对话给 Hermes：messages 是前端攒的完整历史（不含 system），
 * 服务端在最前面拼上工作台的系统提示词再转发。
 */
export async function agentChat(messages) {
  const a = getAgentConfig();
  if (!a.apiKey) throw new Error('还没配 Hermes 的 API Key：去「设置 → Hermes Agent 接入」填上再聊。');
  const base = (a.baseUrl || 'http://127.0.0.1:8642/v1').replace(/\/$/, '');
  let model = (a.model || '').trim();
  if (!model) model = await firstModel(base, a.apiKey);
  if (!model) throw new Error('网关上没找到可用模型：先在 Hermes 里配好模型（hermes model），再试。');
  const full = [{ role: 'system', content: AGENT_SYSTEM_PROMPT }, ...messages];
  let r;
  try {
    r = await fetchJson(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.apiKey}` },
      body: JSON.stringify({ model, messages: full, temperature: 0.3 }),
    }, 120000);
  } catch (e) {
    throw new Error(`连不上 Hermes 网关（${base}）：先确认 hermes gateway 在跑，地址和 Key 都对。${e.message ? `（${e.message}）` : ''}`);
  }
  if (!r.ok) {
    const msg = r.data?.error?.message || r.text || `HTTP ${r.status}`;
    throw new Error(`Hermes 返回错误（${r.status}）：${msg}`);
  }
  const reply = r.data?.choices?.[0]?.message?.content;
  if (typeof reply !== 'string') throw new Error('Hermes 返回的内容看不懂（没有 choices[0].message.content）。');
  return { reply, model, usage: r.data?.usage || null };
}

/** 测连通：GET /models，能列出模型就是通了。 */
export async function agentStatus() {
  const a = getAgentConfig();
  if (!a.apiKey) return { configured: false, ok: false, error: '还没配 API Key' };
  const base = (a.baseUrl || 'http://127.0.0.1:8642/v1').replace(/\/$/, '');
  try {
    const r = await fetchJson(`${base}/models`, {
      headers: { Authorization: `Bearer ${a.apiKey}` },
    }, 15000);
    if (!r.ok) return { configured: true, ok: false, error: `网关返回 ${r.status}：${r.data?.error?.message || r.text || 'Key 可能不对'}` };
    const list = r.data?.data;
    return { configured: true, ok: true, models: Array.isArray(list) ? list.map((m) => m.id) : [] };
  } catch (e) {
    return { configured: true, ok: false, error: `连不上网关（${base}）：hermes gateway 可能没启动。${e.message ? `（${e.message}）` : ''}` };
  }
}
