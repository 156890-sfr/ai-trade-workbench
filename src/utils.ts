/** 前端工具：日期/CSV。 */

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function fmtDate(s?: string | null): string {
  if (!s) return '—';
  return s.slice(0, 10);
}

export function fmtDateTime(s?: string | null): string {
  if (!s) return '—';
  return s.slice(0, 16).replace('T', ' ');
}

export function csvEscape(v: unknown): string {
  const s = String(v ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

const CN_DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
const CN_GROUP_UNITS = ['', '万', '亿', '兆'];
const CN_CURRENCY_WORD: Record<string, string> = {
  USD: '美元', EUR: '欧元', GBP: '英镑', JPY: '日元', HKD: '港元', AUD: '澳元', CAD: '加元', CNY: '人民币',
};

/** 0–9999 一节转中文大写（节内），0 返回 ''。 */
function cnSection(n: number): string {
  const str = String(n);
  const len = str.length;
  let out = '';
  let zero = false;
  for (let i = 0; i < len; i++) {
    const d = Number(str[i]);
    const pos = len - 1 - i; // 0 个位 1 十位 2 百位 3 千位
    if (d === 0) {
      zero = true;
    } else {
      if (zero && out !== '') out += '零';
      zero = false;
      out += CN_DIGITS[d] + ['', '拾', '佰', '仟'][pos];
    }
  }
  return out;
}

/** 非负整数转中文大写（不带币种、不用“元/整”）。 */
function cnInteger(n: number): string {
  if (n === 0) return '零';
  const groups: number[] = [];
  let x = Math.floor(n);
  while (x > 0) {
    groups.push(x % 10000);
    x = Math.floor(x / 10000);
  }
  let out = '';
  let zeroPending = false; // 上一组是空组已补过“零”，下一组不再重复补
  for (let g = groups.length - 1; g >= 0; g--) {
    const v = groups[g];
    if (v === 0) {
      if (out !== '' && !zeroPending && groups.slice(0, g).some((vv) => vv > 0)) {
        out += '零';
        zeroPending = true;
      }
      continue;
    }
    if (out !== '' && v < 1000 && !zeroPending) out += '零';
    zeroPending = false;
    out += cnSection(v) + CN_GROUP_UNITS[g];
  }
  return out;
}

/**
 * 金额转中文大写，如 20240 USD → “美元贰万零贰佰肆拾整”。
 * 只对记录里的合计做纯算术转换，不补任何数据；角/分按实有小数算，无小数加“整”。
 */
export function amountToChineseUpper(total: number, currency: string): string {
  const prefix = CN_CURRENCY_WORD[(currency || 'USD').toUpperCase()] ?? (currency || 'USD');
  const cents = Math.round(Math.abs(total) * 100);
  const intPart = Math.floor(cents / 100);
  const jiao = Math.floor((cents % 100) / 10);
  const fen = cents % 10;
  let out = prefix + cnInteger(intPart);
  if (currency.toUpperCase() === 'CNY') out += '元';
  if (jiao === 0 && fen === 0) return out + '整';
  if (jiao > 0) out += `${CN_DIGITS[jiao]}角`;
  if (fen > 0) out += `${CN_DIGITS[fen]}分`;
  return out;
}

/** 两个 YYYY-MM-DD 日期之间相差的天数（纯日期算，无时区漂移）；算不出返回 null。 */
export function daysBetween(a: string, b: string): number | null {
  if (!a || !b) return null;
  const ta = Date.parse(`${a.slice(0, 10)}T00:00:00Z`);
  const tb = Date.parse(`${b.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return null;
  const d = Math.round((tb - ta) / 86400000);
  return d > 0 ? d : null;
}

export function downloadCsv(filename: string, header: string[], rows: unknown[][]): void {
  const csv = '\ufeff' + [header.join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** 从文本域粘贴的 CSV（首行表头含 name,email,company,country 可选列）解析为客户行。 */
export function parseClientsCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const cols = splitCsvLine(lines[0]).map((c) => c.toLowerCase().trim());
  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    const row: Record<string, string> = {};
    cols.forEach((c, i) => {
      if (['name', 'email', 'company', 'country', 'phone', 'product'].includes(c)) {
        row[c] = (values[i] || '').replace(/^"|"$/g, '');
      }
    });
    return row;
  });
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ',' && !inQuotes) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
