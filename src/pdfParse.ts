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

/**
 * 标题关键词 -> DOC_TYPES 的 key（先判长的，避免 PACKING LIST 抢了 INVOICE & PACKING LIST）。
 * 匹配是容错的：先把文字归一化（去空格标点、I/l/1、O/0、5/S、8/B、6/G 这类 OCR
 * 常见误读归一），再比对去掉空格标点后的关键词——标题错一两个字母也不会整页丢。
 * 关键词表本身的语义和顺序不变，不发明新的单证种类。
 */
const TITLE_RULES: { phrase: string; key: string; cn: string }[] = [
  { phrase: 'INVOICE & PACKING LIST', key: 'invoice_packing_list', cn: '发票装箱单' },
  { phrase: 'DDP CUSTOMS DECLARATION', key: 'ddp_clearance', cn: 'DDP 双清报关单' },
  { phrase: 'CUSTOMS DECLARATION', key: 'customs_declaration', cn: '报关单' },
  { phrase: 'PRODUCT CATALOGUE', key: 'product_catalogue', cn: '产品画册' },
  { phrase: 'COSTING SHEET', key: 'fob_sheet', cn: 'FOB 表单' },
  { phrase: 'PROFORMA', key: 'proforma_invoice', cn: '形式发票' },
  { phrase: 'COMMERCIAL INVOICE', key: 'commercial_invoice', cn: '商业发票' },
  { phrase: 'PACKING LIST', key: 'packing_list', cn: '装箱单' },
  { phrase: 'BOOKING NOTE', key: 'booking_note', cn: '订舱委托书' },
  { phrase: 'SHIPPING ADVICE', key: 'shipping_advice', cn: '装运通知' },
  { phrase: 'OF ORIGIN', key: 'certificate_origin', cn: '原产地证' },
  { phrase: 'INSURANCE CERTIFICATE', key: 'insurance_certificate', cn: '保险凭证' },
  { phrase: 'INSPECTION CERTIFICATE', key: 'inspection_certificate', cn: '检验证书' },
  { phrase: 'FUMIGATION CERTIFICATE', key: 'fumigation_certificate', cn: '熏蒸证书' },
  { phrase: 'BILL OF EXCHANGE', key: 'bill_of_exchange', cn: '汇票' },
  { phrase: 'BENEFICIARY', key: 'beneficiary_certificate', cn: '受益人证明' },
  { phrase: 'SALES CONTRACT', key: 'sales_contract', cn: '销售合同' },
  { phrase: 'QUOTATION', key: 'quotation', cn: '报价单' },
];

/** OCR 容错归一：大写；把易混淆的字符归一（0->O、1/l/|->I、5->S、8->B、6->G）；只留字母。 */
function normalizeForTitle(text: string): string {
  return text
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/[1IL|]/g, 'I')
    .replace(/5/g, 'S')
    .replace(/8/g, 'B')
    .replace(/6/g, 'G')
    .replace(/[^A-Z]/g, '');
}

const TITLE_NORMS = TITLE_RULES.map((r) => ({ ...r, norm: normalizeForTitle(r.phrase) }));

/**
 * 中文标题兜底：英文大标题是浅灰细字、字母间距大，OCR 常读错一两个字母
 * （如 PROFORMA 读成 PROFORNA），一错整张单证就丢了；中文大标题是粗黑大字，
 * OCR 读得稳得多。英文规则先判（已认出的结果不变），英文没对上时再用中文
 * 标题兜底——只增加识别，不改变已有行为。匹配前去空格（"FOB 表单" 和
 * "FOB表单" 都能对上）；长的先判，避免“发票装箱单”被“装箱单”抢走。
 * 中文词按文书台 PDF 上印的标题写（商业发票印的是“商业发票”，不是“正式发票”）。
 */
const TITLE_RULES_CN: { phrase: string; key: string; cn: string }[] = [
  { phrase: '发票装箱单', key: 'invoice_packing_list', cn: '发票装箱单' },
  { phrase: '双清报关单', key: 'ddp_clearance', cn: 'DDP 双清报关单' },
  { phrase: '订舱委托书', key: 'booking_note', cn: '订舱委托书' },
  { phrase: '受益人证明', key: 'beneficiary_certificate', cn: '受益人证明' },
  { phrase: '形式发票', key: 'proforma_invoice', cn: '形式发票' },
  { phrase: '商业发票', key: 'commercial_invoice', cn: '商业发票' },
  { phrase: '销售合同', key: 'sales_contract', cn: '销售合同' },
  { phrase: '装运通知', key: 'shipping_advice', cn: '装运通知' },
  { phrase: '保险凭证', key: 'insurance_certificate', cn: '保险凭证' },
  { phrase: '检验证书', key: 'inspection_certificate', cn: '检验证书' },
  { phrase: '熏蒸证书', key: 'fumigation_certificate', cn: '熏蒸证书' },
  { phrase: '产品画册', key: 'product_catalogue', cn: '产品画册' },
  { phrase: '原产地证', key: 'certificate_origin', cn: '原产地证' },
  { phrase: '报价单', key: 'quotation', cn: '报价单' },
  { phrase: '装箱单', key: 'packing_list', cn: '装箱单' },
  { phrase: '报关单', key: 'customs_declaration', cn: '报关单' },
  { phrase: 'FOB表单', key: 'fob_sheet', cn: 'FOB 表单' },
  { phrase: '汇票', key: 'bill_of_exchange', cn: '汇票' },
];

const CONTINUATION = /Continued|续\s*页/;

function findTitle(text: string) {
  const norm = normalizeForTitle(text);
  for (const r of TITLE_NORMS) {
    if (norm.includes(r.norm)) return r;
  }
  // 中文兜底：去空格后按中文标题匹配。
  const flat = text.replace(/\s+/g, '');
  for (const r of TITLE_RULES_CN) {
    if (flat.includes(r.phrase)) return r;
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
 * 按页切分单据并解析每张的字段。sellerName 是设置里的公司名，只在它是真实公司名
 * 且确实出现在行里时才用来剥离卖方；买方不依赖它（见买方提取逻辑）。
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

    // 买方：不再依赖设置里的卖方名——设置里还是占位符时，旧逻辑永远认不出买方，
    // 确认导入会把认出的单证全跳过。找含买方标签的行（BUYER / 买方 / Sender+To），
    // 先取标签后的余文；没有就往下几行找公司名。卖方买方并列在一行时，把卖方剥掉：
    // 卖方名只用设置里真实的公司名（占位符不用）；否则按公司后缀（Ltd./GmbH 等）切分两栏。
    // 余下文字必须是纯公司名（字母空格，无数字），否则是编号/地址行，不能当买方。
    const looksCompany = (s: string) =>
      s.length >= 4 && /^[A-Za-z][A-Za-z .,&'\-]*$/.test(s) && !/^(China|Germany|USA|UK|Shenzhen|Hamburg)\b/.test(s);
    // 标签词本身不能当公司名（如 "CONSIGNEE"、误读的 "Buye"）。
    // 只判单字余文：以 buy/sell 开头的单字都是标签残片，不是公司名。
    const isLabelWord = (s: string) => {
      const t = s.trim();
      if (!/^[A-Za-z]+$/.test(t)) return false;
      return /^(consignee|buyer|seller|sender|to|from|bill|ship|notify|applicant|buy\w*|sell\w*)$/i.test(t);
    };
    // 设置里的卖方名只有真实公司名才可用：占位符（Your Company / Your Name）不算。
    const isRealSellerName = (name: string) => {
      const n = (name || '').trim();
      return n.length >= 4 && !/your\s+(company|name)/i.test(n);
    };
    // 两栏并列的公司名行里切出买方：先用设置里的真实卖方名剥离，否则按公司后缀切分。
    const splitTwoColumnName = (line: string): string => {
      if (isRealSellerName(sellerName)) {
        const idx = line.indexOf(sellerName);
        if (idx >= 0) {
          const rest = line.slice(idx + sellerName.length).replace(/^[^A-Za-z]+/, '').trim();
          if (rest) return rest;
        }
      }
      // 后缀本身也可能被 OCR 误读（Ltd. -> Lid. / Ltdo），用容错写法；不区分大小写。
      const m = /\b(?:L[t1il]do?\.?|Inc\.?|LLC|GmbH|Co\.?|Corp\.?|S\.A\.?|B\.V\.?|Pte\.?|Ltda\.?)\s+(?=[A-Z])/i.exec(line);
      if (m) return line.slice(m.index + m[0].length).trim();
      return line.trim();
    };
    // 标签行：含 BUYER/买方 且带卖方侧标记（防正文 "buyer's cost" 误触），或 Sender+To 行。
    const isBuyerLabelLine = (line: string) =>
      (((/buy/i.test(line) || /买\s*方/.test(line)) &&
        (/seller/i.test(line) || /卖\s*方/.test(line) || /sender/i.test(line))) ||
      (/sender/i.test(line) && /\bto\b/i.test(line)));
    // 标签后的余文（如 "Buyer: Example Import GmbH" 里标签后面的部分）。
    const afterBuyerLabel = (line: string): string => {
      const m = /\bBUYER\b/i.exec(line) || /买\s*方/.exec(line);
      if (m) return line.slice(m.index + m[0].length).replace(/^[^A-Za-z]+/, '').trim();
      if (/sender/i.test(line)) {
        const t = /\bTO\b/i.exec(line);
        if (t) return line.slice(t.index + t[0].length).replace(/^[^A-Za-z]+/, '').trim();
      }
      return '';
    };
    let buyerName = '';
    for (let i = 0; i < lines.length && !buyerName; i++) {
      if (!isBuyerLabelLine(lines[i])) continue;
      const after = afterBuyerLabel(lines[i]);
      if (after && looksCompany(after) && !isLabelWord(after)) { buyerName = after; break; }
      // 往下几行找公司名（中间可能隔着一行英文标签行），跳过标签词和地址行。
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        const cand = splitTwoColumnName(lines[j]);
        if (cand && looksCompany(cand) && !isLabelWord(cand)) { buyerName = cand; break; }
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
