/**
 * 询盘自动化：自动分级 + 回信草稿（规则版，不是 LLM）。
 * 规则透明，理由写进询盘里，用户随时可以在界面上改级。
 * 分级只看四样：数量、目标市场、产品是否明确、是不是公司邮箱。
 */

const TARGET_MARKETS = [
  'united states', 'usa', 'u.s.', 'us', 'united kingdom', 'uk', 'u.k.',
  'canada', 'australia', 'england',
];
const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'qq.com', '163.com',
  '126.com', 'foxmail.com', 'sina.com', 'protonmail.com', 'icloud.com', 'live.com',
]);

export function parseQty(text) {
  const m = String(text || '').match(/(\d[\d,]*)\s*(sets?|pcs|pieces|units|件|套)/i);
  if (!m) return 0;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function isTargetMarket(country, text) {
  const hay = `${country || ''} ${text || ''}`.toLowerCase();
  return TARGET_MARKETS.some((k) => hay.includes(k));
}

function isClearProduct(product, text) {
  if (String(product || '').trim()) return true;
  return /\b(jersey|kit|uniform|football|soccer|training|shirt)\b/i.test(String(text || ''));
}

function isCompanyEmail(email) {
  const domain = String(email || '').split('@')[1]?.toLowerCase() || '';
  return Boolean(domain) && !FREE_EMAIL_DOMAINS.has(domain);
}

/**
 * 自动分级。返回 { grade, reason, signal, qty }。
 * A：量 ≥300 + 目标市场 + 产品明确
 * B：(量 ≥100 + 目标市场) 或 量 ≥300 或 (目标市场 + 产品明确 + 公司邮箱)
 * C：产品明确 或 有数量 或 目标市场（三者有一）
 * D：以上全无（没产品、没数量、没公司信息）
 */
export function autoGrade(inq) {
  const text = `${inq.product || ''} ${inq.message || ''}`;
  const qty = parseQty(text);
  const target = isTargetMarket(inq.country, text);
  const clear = isClearProduct(inq.product, inq.message);
  const company = isCompanyEmail(inq.email);
  const asksTerms = /\b(price|quote|lead time|cif|fob|moq)\b/i.test(String(inq.message || ''));

  const bits = [];
  if (qty > 0) bits.push(`${qty} 套`);
  if (target) bits.push(inq.country || '目标市场');
  if (clear) bits.push('产品明确');
  if (company) bits.push('公司邮箱');
  if (asksTerms) bits.push('问价+交期');
  const reason = bits.join(' · ') || '信息太少：没产品、没数量、没公司信息';

  let grade = 'D';
  if (qty >= 300 && target && clear) grade = 'A';
  else if ((qty >= 100 && target) || qty >= 300 || (target && clear && company)) grade = 'B';
  else if (clear || qty > 0 || target) grade = 'C';

  const signal = [
    qty > 0 ? `${qty} sets` : '',
    /cif\s+[a-z ]+/i.exec(String(inq.message || ''))?.[0] || '',
    asksTerms ? '询价+交期' : '',
  ].filter(Boolean).join(' · ');

  return { grade, reason, signal, qty };
}

/** 回信草稿（英文模板，按询盘里的名字/产品/数量填空；不是 AI 写的，是模板草稿）。 */
export function buildReplyDraft(inq, profile = {}) {
  const name = (inq.name || '').split(' ')[0] || 'there';
  const product = inq.product || 'football jerseys';
  const qty = parseQty(`${inq.product || ''} ${inq.message || ''}`);
  const seller = profile.yourName || 'Sales Team';
  const company = profile.company || '';
  return [
    `Hi ${name},`,
    '',
    `Thanks for reaching out about ${product}${qty > 0 ? ` (${qty} sets)` : ''}. Yes — we can supply this in bulk for your market.`,
    '',
    'To quote you accurately, could you please confirm:',
    '1) Sizes breakdown (S–4XL), 2) target price per set, 3) delivery port and date?',
    '',
    'Looking forward to your reply.',
    '',
    'Best regards,',
    `${seller}${company ? ` · ${company}` : ''}`,
  ].join('\n');
}
