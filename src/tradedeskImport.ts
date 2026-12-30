import * as XLSX from 'xlsx';
import type { QuoteDoc, QuoteItem } from './types';
import { EMPTY_DOC } from './docFields';

/**
 * 解析外贸文书台（TradeDesk）导出的 Excel 单证。
 * 实测结构（2026-12-28，报价单导出 QO-20261017-4007-export.xlsx）：
 * 3 张表：单据资料 / 货物明细 / 备注，全部是真实单元格文字（不是图片），可程序读取。
 * 一个文件 = 一张单证；单据编号、日期、买卖双方、币种、贸易术语、货物行、合计都有。
 * 注意：Excel 里没有有效期，导进来的记录有效期至留空，发送前再填。
 */

/** Excel 标题里的中文名单证名 -> DOC_TYPES 的 key（商业发票是站内正式发票的显示名）。 */
export const TRADEDESK_TITLE_MAP: Record<string, string> = {
  '产品画册': 'product_catalogue',
  'FOB 表单': 'fob_sheet',
  '报价单': 'quotation',
  '形式发票': 'proforma_invoice',
  '销售合同': 'sales_contract',
  '正式发票': 'commercial_invoice',
  '商业发票': 'commercial_invoice',
  '装箱单': 'packing_list',
  '发票装箱单': 'invoice_packing_list',
  '订舱委托书': 'booking_note',
  '装运通知': 'shipping_advice',
  '报关单': 'customs_declaration',
  'DDP 双清报关单': 'ddp_clearance',
  '原产地证': 'certificate_origin',
  '保险凭证': 'insurance_certificate',
  '检验证书': 'inspection_certificate',
  '熏蒸证书': 'fumigation_certificate',
  '汇票': 'bill_of_exchange',
  '受益人证明': 'beneficiary_certificate',
};

export interface TradedeskParsed {
  docKey: string;
  docTitleCn: string;
  docNo: string;
  docDate: string;
  sellerName: string;
  buyerName: string;
  currency: string;
  tradeTerm: string;
  payment: string;
  leadTime: string;
  portLoading: string;
  portDischarge: string;
  items: QuoteItem[];
  total: number;
  shippingMarks: string;
  remarks: string;
}

const cell = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** 取某张表按行读出的二维数组（空行已略过）。 */
function sheetRows(wb: XLSX.WorkBook, name: string): unknown[][] {
  const ws = wb.Sheets[name];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as unknown[][];
}

/** 在“单据资料”表里按左侧标签找值，例如 label '单据编号 / Document No.'。 */
function findByLabel(rows: unknown[][], labelStart: string): string {
  for (const r of rows) {
    for (let i = 0; i < r.length - 1; i++) {
      if (cell(r[i]).startsWith(labelStart)) return cell(r[i + 1]);
    }
  }
  return '';
}

export function parseTradedeskExcel(buf: ArrayBuffer): TradedeskParsed {
  const wb = XLSX.read(buf, { type: 'array' });
  const info = sheetRows(wb, '单据资料');
  const goods = sheetRows(wb, '货物明细');
  const notes = sheetRows(wb, '备注');

  // 第一行是标题，如“报价单 / QUOTATION”。
  const title = cell(info[0]?.[0]);
  const titleCn = title.split('/')[0].trim();
  const docKey = TRADEDESK_TITLE_MAP[titleCn] ?? 'quotation';

  const docNo = findByLabel(info, '单据编号') || cell(info[1]?.[0]);
  const docDate = findByLabel(info, '日期');

  const items: QuoteItem[] = [];
  let total = 0;
  const currency = findByLabel(info, '币种');
  for (const r of goods) {
    const first = cell(r[0]);
    // 合计行不在第一列（第一格为空，“合计 / TOTAL”在第二格），按整行找。
    if (r.some((c) => cell(c).startsWith('合计'))) { total = num(r[6]); continue; }
    if (!/^\d+$/.test(first)) continue;
    items.push({
      name: cell(r[1]),
      spec: cell(r[2]),
      qty: num(r[3]),
      unit: cell(r[4]) || 'pcs',
      unitPrice: num(r[5]),
      currency,
    });
  }
  if (!total) total = items.reduce((s, it) => s + it.qty * it.unitPrice, 0);

  const doc: TradedeskParsed = {
    docKey,
    docTitleCn: titleCn,
    docNo,
    docDate,
    sellerName: findByLabel(info, '卖方'),
    buyerName: findByLabel(info, '买方'),
    currency: findByLabel(info, '币种'),
    tradeTerm: findByLabel(info, '贸易术语'),
    payment: findByLabel(info, '付款方式'),
    leadTime: findByLabel(info, '交期'),
    portLoading: findByLabel(info, '装运港'),
    portDischarge: findByLabel(info, '目的港'),
    items,
    total,
    shippingMarks: findByLabel(notes, '唛头'),
    remarks: findByLabel(notes, '备注'),
  };
  return doc;
}

/** 把解析结果拼成一条报价的 docData（与手工新建的字段一致）。 */
export function toQuoteDocData(p: TradedeskParsed): Record<string, QuoteDoc> {
  const doc: QuoteDoc = {
    ...EMPTY_DOC,
    docNo: p.docNo,
    docDate: p.docDate,
    sellerName: p.sellerName,
    buyerName: p.buyerName,
    tradeTerm: p.tradeTerm,
    payment: p.payment,
    leadTime: p.leadTime,
    portLoading: p.portLoading,
    portDestination: p.portDischarge,
    shippingMarks: p.shippingMarks,
    remarks: p.remarks,
    currency: p.currency,
  };
  return { [p.docKey]: doc };
}
