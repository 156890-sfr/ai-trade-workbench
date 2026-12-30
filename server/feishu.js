import { getSettings } from './auth.js';

/**
 * 飞书机器人接出：工作台有新询盘时，把一条文字消息推到他飞书群里的自定义机器人。
 * 飞书自定义机器人就是一个 incoming webhook：往 webhook 地址 POST
 * { msg_type: "text", content: { text } }，消息就出现在群里。
 * 只推新询盘（手动登记、WhatsApp 自动登记、独立站同步进来的都算），失败只记日志、绝不卡主流程。
 */

export function getFeishuConfig() {
  const s = getSettings();
  if (!s.feishu) s.feishu = { webhookUrl: '', notifyNewInquiry: true };
  return s.feishu;
}

export function publicFeishuConfig() {
  const f = getFeishuConfig();
  const u = f.webhookUrl || '';
  return {
    webhookUrl: u ? `${u.slice(0, 24)}…${u.slice(-4)}` : '',
    hasWebhook: Boolean(u),
    notifyNewInquiry: f.notifyNewInquiry !== false,
  };
}

export async function sendFeishuText(text) {
  const f = getFeishuConfig();
  const url = (f.webhookUrl || '').trim();
  if (!url) return { ok: false, error: '还没配飞书机器人 webhook 地址' };
  if (!url.startsWith('https://open.feishu.cn/open-apis/bot/v2/hook/')) {
    return { ok: false, error: 'webhook 地址不对：飞书自定义机器人的地址以 https://open.feishu.cn/open-apis/bot/v2/hook/ 开头' };
  }
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 10000);
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msg_type: 'text', content: { text } }),
        signal: c.signal,
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.code !== 0) return { ok: false, error: `飞书返回 ${r.status}：${data.msg || '发送失败'}` };
      return { ok: true };
    } finally {
      clearTimeout(t);
    }
  } catch (e) {
    return { ok: false, error: `连不上飞书：${e.message || e}` };
  }
}

/** 新询盘通知（fire-and-forget，调用方不用 await，出错只记日志）。 */
export async function notifyNewInquiry(inq) {
  const f = getFeishuConfig();
  if (!f.webhookUrl || f.notifyNewInquiry === false) return;
  const grade = inq.grade ? `${inq.grade} 级` : '未分级';
  const lines = [
    '【外贸工作台】新询盘',
    `客户：${inq.name || '未留名'}${inq.company ? `（${inq.company}）` : ''}`,
    `国家：${inq.country || '未注明'}　产品：${inq.product || '未注明'}`,
    `等级：${grade}　来源：${inq.sourceDetail || inq.source || ''}`,
  ];
  if (inq.message) lines.push(`内容：${String(inq.message).slice(0, 120)}`);
  lines.push('去工作台「询盘池」查看并回复。');
  const r = await sendFeishuText(lines.join('\n'));
  if (!r.ok) console.error('[feishu] 新询盘推送失败：', r.error);
}
