/**
 * 解析文书台 PDF 经 OCR 得到的文字（纯函数，可在 Node 里单测）。
 *
 * 实测依据（2026-12-29，真实导出的 QO-20261017-4007 单张 + 全套，300 DPI，
 * tesseract eng+chi_sim，置信度 88–90）：买方、卖方、日期、标题、贸易术语、
 * 金额大写都能认出来；单据编号里的字母 O 常被认成数字 0（Q0-…），用规则纠正；
 * 数字合计行 OCR 不稳，所以金额走“大写金额”解析，认不出就留空让人确认。
 * OCR 永远要过一遍人工确认再入库，绝不直接保存。
 */

export interface OcrPage {
  page: number;
  text: string;
}

export interface OcrDoc {
  docKey: string;
  docTitleCn: string;
  docNo: string;
  docDate: string;
  /** 从“有效期 N days”算出；没有就留空。 */
  validUntil: string;
  buyerName: string;
  sellerName: string;
  currency: string;
  tradeTerm: string;
  /** 大写金额解析出的合计；认不出为 0（确认表单里留空）。 */
  total: number;
  pages: number[];
}

/** 标题关键词 -> DOC_TYPES 的 key（先判长的，避免 PACKING LIST 抢了 INVOICE & PACKING LIST）。 */
const TITLE_RULES: { re: RegExp; key: string; cn: string }[] = [
  { re: /INVOICE\s*&\s*PACKING LIST/, key: 'invoice_packing_list', cn: '发票装箱单' },
  { re: /DDP\s+CUSTOMS DECLARATION/, key: 'ddp_clearance', cn: 'DDP 双清报关单' },
  { re: /CUSTOMS DECLARATION/, key: 'customs_declaration', cn: '报关单' },
  { re: /PRODUCT CATALOGUE/, key: 'product_catalogue', cn: '产品画册' },
  { re: /COSTING SHEET/, key: 'fob_sheet', cn: 'FOB 表单' },
  { re: /PROFORMA/, key: 'proforma_invoice', cn: '形式发票' },
  { re: /COMMERCIAL INVOICE/, key: 'commercial_invoice', cn: '商业发票' },
  { re: /PACKING LIST/, key: 'packing_list', cn: '装箱单' },
  { re: /BOOKING NOTE/, key: 'booking_note', cn: '订舱委托书' },
  { re: /SHIPPING ADVICE/, key: 'shipping_advice', cn: '装运通知' },
  { re: /OF ORIGIN/, key: 'certificate_origin', cn: '原产地证' },
  { re: /INSURANCE CERTIFICATE/, key: 'insurance_certificate', cn: '保险凭证' },
  { re: /INSPECTION CERTIFICATE/, key: 'inspection_certificate', cn: '检验证书' },
  { re: /FUMIGATION CERTIFICATE/, key: 'fumigation_certificate', cn: '熏蒸证书' },
  { re: /BILL OF EXCHANGE/, key: 'bill_of_exchange', cn: '汇票' },
  { re: /BENEFICIARY/, key: 'beneficiary_certificate', cn: '受益人证明' },
  { re: /SALES CONTRACT/, key: 'sales_contract', cn: '销售合同' },
  { re: /QUOTATION/, key: 'quotation', cn: '报价单' },
];

const CONTINUATION = /Continued|续\s*页/;

function findTitle(text: string) {
  const upper = text.toUpperCase();
  for (const r of TITLE_RULES) {
    if (r.re.test(upper)) return r;
  }
  return null;
}

/** 单据编号：QO-20261017-4007 这类；OCR 常把前缀字母 O 认成 0，纠正回来。 */
function parseDocNo(text: string): string {
  const counts = new Map<string, number>();
  const re = /([A-Za-z0-9]{2})-(\d{8})-(\d{4})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const prefix = m[1].toUpperCase().replace(/0/g, 'O');
    const no = `${prefix}-${m[2]}-${m[3]}`;
    counts.set(no, (counts.get(no) || 0) + 1);
  }
  let best = '';
  let bestN = 0;
  counts.forEach((n, no) => { if (n > bestN) { best = no; bestN = n; } });
  return best;
}

const ONES: Record<string, number> = {
  ZERO: 0, ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9,
  TEN: 10, ELEVEN: 11, TWELVE: 12, THIRTEEN: 13, FOURTEEN: 14, FIFTEEN: 15, SIXTEEN: 16,
  SEVENTEEN: 17, EIGHTEEN: 18, NINETEEN: 19,
};
const TENS: Record<string, number> = {
  TWENTY: 20, THIRTY: 30, FORTY: 40, FIFTY: 50, SIXTY: 60, SEVENTY: 70, EIGHTY: 80, NINETY: 90,
};

/** 英文大写金额 -> 数字，如 TWENTY THOUSAND TWO HUNDRED FORTY = 20240。 */
export function wordsToNumber(words: string): number {
  const parts = words.toUpperCase().replace(/-/g, ' ').split(/\s+/).filter((w) => w && w !== 'AND');
  let total = 0;
  let current = 0;
  for (const w of parts) {
    if (ONES[w] !== undefined) current += ONES[w];
    else if (TENS[w] !== undefined) current += TENS[w];
    else if (w === 'HUNDRED') current *= 100;
    else if (w === 'THOUSAND') { total += current * 1000; current = 0; }
    else if (w === 'MILLION') { total += current * 1000000; current = 0; }
    else return 0;
  }
  return total + current;
}

/** 从 "SAY US DOLLARS TWENTY THOUSAND TWO HUNDRED FORTY ONLY" 里解析金额。 */
function parseAmountInWords(text: string): number {
  const upper = text.toUpperCase().replace(/\n/g, ' ');
  const m = /SAY\s+(?:US\s+DOLLARS|U\.S\.\s+DOLLARS|[A-Z ]+?)\s+([A-Z][A-Z \-]+?)\s+ONLY/.exec(upper);
  if (!m) return 0;
  return wordsToNumber(m[1]);
}

/** 数字合计：先大写金额，再“合计 20,240.00”、再 "TOTAL AMOUNT 20,240.00"。 */
function parseTotal(text: string): number {
  const fromWords = parseAmountInWords(text);
  if (fromWords > 0) return fromWords;
  const flat = text.replace(/\n/g, ' ');
  let m = /合\s*计\s*([\d,]+\.\d{2})/.exec(flat);
  if (m) return parseFloat(m[1].replace(/,/g, ''));
  m = /TOTAL AMOUNT[^0-9]{0,40}?([\d,]+\.\d{2})/.exec(flat);
  if (m) return parseFloat(m[1].replace(/,/g, ''));
  return 0;
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * 按页切分单据并解析每张的字段。sellerName 传工作台设置里的公司名，
 * 用来从“卖方 买方”同一行里把买方剥出来；不知道就传 ''，买方留空让人填。
 */
export function parseOcrDocs(pages: OcrPage[], sellerName: string): OcrDoc[] {
  // 切分：含标题且不是续页的页，开一张新单证；续页并入当前单证。
  const groups: { title: { key: string; cn: string }; pages: OcrPage[] }[] = [];
  for (const p of pages) {
    const title = findTitle(p.text);
    if (title && !CONTINUATION.test(p.text)) {
      groups.push({ title, pages: [p] });
    } else if (groups.length) {
      groups[groups.length - 1].pages.push(p);
    }
  }

  return groups.map((g) => {
    const text = g.pages.map((p) => p.text).join('\n');
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const docNo = parseDocNo(text);
    const dateMatch = /20\d{2}-\d{2}-\d{2}/.exec(text);
    const docDate = dateMatch ? dateMatch[0] : '';
    const currencyMatch = /\b(USD|EUR|GBP|JPY|HKD|AUD|CAD|CNY)\b/.exec(text.toUpperCase());
    const termMatch = /\b(EXW|FOB|CIF|DDP|DAP)\s+([A-Za-z]+)/.exec(text);
    // 有效期在表头另一行（"Validity … 30 days" 中间隔着编号和日期），放宽到 120 字内。
    const validityMatch = /Validity[\s\S]{0,120}?(\d+)\s*days/i.exec(text);

    // 买方：先找“卖方 买方”同在一行的那行，去掉卖方剩下的就是买方；
    // 再找含 Buy 标签的行，下一行同样处理。卖方名从设置里来，不知道就留空让人填。
    // 余下文字必须是纯公司名（字母空格，无数字），否则是编号/地址行，不能当买方。
    const looksCompany = (s: string) =>
      s.length >= 4 && /^[A-Za-z][A-Za-z .,&'\-]*$/.test(s) && !/^(China|Germany|USA|UK|Shenzhen|Hamburg)\b/.test(s);
    let buyerName = '';
    const stripSeller = (line: string) => {
      if (!sellerName) return '';
      const idx = line.indexOf(sellerName);
      if (idx < 0) return '';
      return line.slice(idx + sellerName.length).replace(/^[^A-Za-z0-9]+/, '').trim();
    };
    for (const line of lines) {
      const rest = stripSeller(line);
      if (rest && looksCompany(rest)) { buyerName = rest; break; }
    }
    if (!buyerName) {
      for (let i = 0; i < lines.length; i++) {
        if (/buy/i.test(lines[i])) {
          const after = lines[i].replace(/.*buy/i, '').trim();
          const nameLine = after || lines[i + 1] || '';
          const rest = stripSeller(nameLine);
          if (rest && looksCompany(rest)) { buyerName = rest; break; }
        }
      }
    }

    return {
      docKey: g.title.key,
      docTitleCn: g.title.cn,
      docNo,
      docDate,
      validUntil: validityMatch && docDate ? addDays(docDate, parseInt(validityMatch[1], 10)) : '',
      buyerName,
      sellerName,
      currency: currencyMatch ? currencyMatch[1] : '',
      tradeTerm: termMatch ? `${termMatch[1]} ${termMatch[2]}` : '',
      total: parseTotal(text),
      pages: g.pages.map((p) => p.page),
    };
  });
}
