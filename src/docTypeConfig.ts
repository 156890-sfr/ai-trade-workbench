/**
 * 按单证类型区分的填表 + 预览配置（对照外贸文书台 18 种单证的做法）。
 *
 * - 每种单证填的不一样（哪些栏位出现、货物行有哪些列）、看的不一样
 *   （标题、副标、货物表列、哪些区块出现、几页）。
 * - 绝不编数据：这里只有栏位名、标签和算式，没有任何价格、数值、公司信息。
 * - 文书台的两个 bug 不照抄：形式发票的编号栏叫“形式发票号”（文书台仍写“报价单号”）；
 *   装箱单表单底部不显示总金额（文书台表单底部仍显示、预览却无价格）。
 */
import type { QuoteDoc, QuoteItem } from './types';

/** 每种单证预览标题下的英文副标（文书台原句；销售合同没有副标）。 */
export const DOC_SUBTITLE: Record<string, string> = {
  quotation: 'Quotation for the goods listed below.',
  proforma_invoice: 'Proforma invoice for the goods listed below.',
  commercial_invoice: 'Commercial invoice for the goods listed below.',
  packing_list: 'Packing list for the goods listed below.',
  invoice_packing_list: '商业发票与装箱明细合并出具。',
  booking_note: 'Booking note for the goods listed below.',
  shipping_advice: 'Shipping advice for the goods listed below.',
  customs_declaration: '出口货物报关单（草单）',
  fob_sheet: 'FOB 报价核算表',
  ddp_clearance: 'I hereby declare that the goods described above have been shipped in accordance with the contract terms.',
  certificate_origin: 'Declaration of origin of goods.',
  insurance_certificate: 'Cargo insurance particulars.',
  inspection_certificate: 'Inspection particulars for the goods below.',
  fumigation_certificate: 'Fumigation treatment details.',
  bill_of_exchange: 'Pay against this bill of exchange.',
  beneficiary_certificate: 'Beneficiary declaration for this shipment.',
  product_catalogue: 'Product schedule and export particulars.',
};

/**
 * 8 种“通用单证”：文书台里这 8 种的填表和预览除大标题、贸易术语默认值
 * 及下面这句特有文字外完全相同，没有专属栏位或区块（2026-12-31 实读文书台）。
 * 所以它们共用通用填表 + 通用预览，只在下面几处按文书台区分：
 * 单据编号栏叫“合同编号”、单据信息里有签约地点、贸易信息里有分批/转运、
 * 没有条款和唛头、预览不印银行/条款/备注、特有文字放在“运输与付款”框里
 * （而不是标题下的副标）、预览大标题只写中文名。
 */
export const GENERIC_CERT_TYPES = [
  'ddp_clearance',
  'certificate_origin',
  'insurance_certificate',
  'inspection_certificate',
  'fumigation_certificate',
  'bill_of_exchange',
  'beneficiary_certificate',
  'product_catalogue',
];

/** 通用单证在预览“运输与付款”框里的特有文字（文书台原句；DDP 有三句）。 */
export const DOC_TRANSPORT_NOTE: Record<string, string[]> = {
  ddp_clearance: [
    'I hereby declare that the goods described above have been shipped in accordance with the contract terms.',
    '本公司承诺以上货物按合同要求发出。',
    '提供 DDP 双清包税到门服务，包税包清关，送货上门，客户无需自行报关。',
  ],
  certificate_origin: ['Declaration of origin of goods.'],
  insurance_certificate: ['Cargo insurance particulars.'],
  inspection_certificate: ['Inspection particulars for the goods below.'],
  fumigation_certificate: ['Fumigation treatment details.'],
  bill_of_exchange: ['Pay against this bill of exchange.'],
  beneficiary_certificate: ['Beneficiary declaration for this shipment.'],
  product_catalogue: ['Product schedule and export particulars.'],
};

/** 单据信息里“单据编号”一栏按类型改叫的名字（没列出的仍叫“单据编号”）。 */
export const DOC_NO_LABEL: Record<string, string> = {
  quotation: '报价单号',
  proforma_invoice: '形式发票号',
  sales_contract: '合同编号',
  customs_declaration: '报关单号',
  fob_sheet: 'FOB 报价单号',
  ddp_clearance: '合同编号',
  certificate_origin: '合同编号',
  insurance_certificate: '合同编号',
  inspection_certificate: '合同编号',
  fumigation_certificate: '合同编号',
  bill_of_exchange: '合同编号',
  beneficiary_certificate: '合同编号',
  product_catalogue: '合同编号',
};

/** 报价单备注预填的英文句（即预览副标那句；记录里已有备注时不覆盖）。 */
export const QUOTATION_REMARKS_DEFAULT = 'Quotation for the goods listed below.';

/** 销售合同条款模板：11 条 + 落款（用户定的条目，只写标题行，不编条款内容）。 */
export const CONTRACT_TERMS_TEMPLATE = [
  '第 1 条 商品名称及规格',
  '第 2 条 数量',
  '第 3 条 单价及总值',
  '第 4 条 包装',
  '第 5 条 装运',
  '第 6 条 保险',
  '第 7 条 付款',
  '第 8 条 商品检验',
  '第 9 条 索赔',
  '第 10 条 不可抗力',
  '第 11 条 仲裁',
  '本合同由买卖双方签署，并自签字之日起生效',
].join('\n');

/** 货物行的一列。amount 为只读（数量 × 单价实时算出）。 */
export type ItemColKey =
  | 'hsCode' | 'qty' | 'unit' | 'unitPrice' | 'amount'
  | 'packages' | 'netWeight' | 'grossWeight' | 'volume';

/** 每种单证货物行要填的列（没列出的用默认：数量/单位/单价/金额）。 */
export const DOC_ITEM_COLS: Record<string, ItemColKey[]> = {
  commercial_invoice: ['hsCode', 'qty', 'unit', 'unitPrice', 'amount'],
  packing_list: ['qty', 'unit', 'packages', 'netWeight', 'grossWeight', 'volume'],
  invoice_packing_list: ['hsCode', 'qty', 'unit', 'unitPrice', 'amount', 'packages', 'netWeight', 'grossWeight', 'volume'],
  booking_note: ['hsCode', 'packages', 'netWeight', 'grossWeight', 'volume'],
  shipping_advice: ['packages', 'netWeight', 'grossWeight', 'volume'],
  customs_declaration: ['hsCode', 'qty', 'unit', 'unitPrice', 'amount', 'packages', 'grossWeight'],
};
export const DEFAULT_ITEM_COLS: ItemColKey[] = ['qty', 'unit', 'unitPrice', 'amount'];

export function itemColsFor(docType: string): ItemColKey[] {
  return DOC_ITEM_COLS[docType] ?? DEFAULT_ITEM_COLS;
}

/** 没有价格列的单证（货物表和合计里都不出现单价/金额）。 */
export const NO_PRICE_TYPES = ['packing_list', 'shipping_advice', 'booking_note'];
export function hasPrice(docType: string): boolean {
  return !NO_PRICE_TYPES.includes(docType);
}

/** 货物行各列的标签（FOB 表单的单价/金额改叫成本单价/成本合计，单位 CNY）。 */
export function itemColLabel(col: ItemColKey, docType: string): string {
  if (docType === 'fob_sheet' && col === 'unitPrice') return '成本单价 (CNY)';
  if (docType === 'fob_sheet' && col === 'amount') return '成本合计 (CNY)';
  const map: Record<ItemColKey, string> = {
    hsCode: 'HS 编码',
    qty: '数量',
    unit: '单位',
    unitPrice: '单价',
    amount: '金额',
    packages: '件数',
    netWeight: '净重 (kg)',
    grossWeight: '毛重 (kg)',
    volume: '体积 (m³)',
  };
  return map[col];
}

/** 货物行各列的输入框宽度（数字要完整看得见，和 7c8a5cf 的两行排布一致）。 */
export const ITEM_COL_WIDTH: Record<ItemColKey, string> = {
  hsCode: 'w-[104px]',
  qty: 'w-[88px]',
  unit: 'w-[64px]',
  unitPrice: 'w-[112px]',
  amount: 'w-[128px]',
  packages: 'w-[88px]',
  netWeight: 'w-[96px]',
  grossWeight: 'w-[96px]',
  volume: 'w-[96px]',
};

/** 表单里各共享区块按类型出不出现。 */
export interface DocFormRules {
  showValidUntil: boolean;
  showOrigin: boolean;
  showCurrency: boolean;
  showPoNo: boolean;
  showSeal: boolean;
  showBuyerTax: boolean;
  /** 买方栏标题（装运通知改称“致（To）”）。 */
  buyerTitle: string;
  tradeSection: boolean;
  showTradeTerm: boolean;
  showPayment: boolean;
  showLeadTime: boolean;
  showMoq: boolean;
  showPorts: boolean;
  showQuoteMethod: boolean;
  showBank: boolean;
  showTerms: boolean;
  showRemarks: boolean;
  /** 条款与备注区里的唛头栏（唛头在专属栏位里的类型不在此重复出现）。 */
  showMarks: boolean;
  /** 单据信息里有没有签约地点（通用单证有，文书台原样）。 */
  showSignPlace: boolean;
  /** 贸易信息里有没有分批 / 转运（通用单证有，文书台原样；销售合同在专属栏位里，不走这里）。 */
  showSplitShipment: boolean;
  /** 货物明细底部合计行的种类。 */
  summaryKind: 'amount' | 'packing' | 'both' | 'cost';
}

const BASE_RULES: DocFormRules = {
  showValidUntil: false,
  showOrigin: false,
  showCurrency: true,
  showPoNo: true,
  showSeal: true,
  showBuyerTax: true,
  buyerTitle: '买方 / 客户（从客户台账选择后自动带入）',
  tradeSection: true,
  showTradeTerm: true,
  showPayment: true,
  showLeadTime: true,
  showMoq: true,
  showPorts: true,
  showQuoteMethod: false,
  showBank: true,
  showTerms: true,
  showRemarks: true,
  showMarks: true,
  showSignPlace: false,
  showSplitShipment: false,
  summaryKind: 'amount',
};

export const DOC_FORM_RULES: Record<string, Partial<DocFormRules>> = {
  quotation: { showValidUntil: true, showOrigin: true, showQuoteMethod: true, showMarks: false },
  proforma_invoice: { showValidUntil: true, showOrigin: true, showMarks: false },
  sales_contract: { showMarks: false },
  commercial_invoice: { showLeadTime: false, showMoq: false },
  packing_list: {
    showTradeTerm: false, showPayment: false, showLeadTime: false, showMoq: false,
    showCurrency: false, showBank: false, showTerms: false, summaryKind: 'packing',
  },
  invoice_packing_list: { summaryKind: 'both' },
  booking_note: {
    showTradeTerm: false, showPayment: false, showLeadTime: false, showMoq: false,
    showCurrency: false, showBank: false, showTerms: false, showRemarks: false, summaryKind: 'packing',
  },
  shipping_advice: {
    showTradeTerm: false, showPayment: false, showLeadTime: false, showMoq: false,
    showCurrency: false, showBank: false, showTerms: false,
    buyerTitle: '致（To）', summaryKind: 'packing',
  },
  customs_declaration: {
    tradeSection: false, showBank: false, showTerms: false, showRemarks: false, showMarks: false,
  },
  fob_sheet: {
    tradeSection: false, showBank: false, showTerms: false, showRemarks: false, showMarks: false,
    showCurrency: false, showSeal: false, showBuyerTax: false, summaryKind: 'cost',
  },
  // 通用单证（文书台原样）：没有条款和唛头；单据信息有签约地点；贸易信息有分批/转运；
  // 合计行金额与装箱都显示。DDP 的签约地点原来在专属栏位里，现统一走这条规则。
  ddp_clearance: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
  certificate_origin: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
  insurance_certificate: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
  inspection_certificate: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
  fumigation_certificate: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
  bill_of_exchange: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
  beneficiary_certificate: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
  product_catalogue: { showTerms: false, showMarks: false, showSignPlace: true, showSplitShipment: true, summaryKind: 'both' },
};

export function formRulesFor(docType: string): DocFormRules {
  return { ...BASE_RULES, ...(DOC_FORM_RULES[docType] ?? {}) };
}

/** 装箱自动算：每箱数据 × 总箱数 → 总件数 / 总净重 / 总毛重 / 总体积。 */
export interface PackingTotals {
  totalPieces: number;
  totalNet: number;
  totalGross: number;
  totalVolume: number;
  suggestion: string;
}

const CONTAINER_USABLE_M3 = { gp20: 28, gp40: 58, hq40: 68 };

/** 按总体积给装柜建议（20GP 约 28m³、40GP 约 58m³、40HQ 约 68m³ 可用容积）。 */
export function containerSuggestion(totalVolumeM3: number): string {
  if (!totalVolumeM3 || totalVolumeM3 <= 0) return '';
  const v = totalVolumeM3;
  if (v <= CONTAINER_USABLE_M3.gp20) return `1×20GP（总体积 ${v.toFixed(2)} m³）`;
  if (v <= CONTAINER_USABLE_M3.gp40) return `1×40GP（总体积 ${v.toFixed(2)} m³）`;
  const n = Math.ceil(v / CONTAINER_USABLE_M3.hq40);
  return `${n}×40HQ（总体积 ${v.toFixed(2)} m³）`;
}

export function packingTotals(doc: QuoteDoc): PackingTotals {
  const per = Number(doc.qtyPerCarton || 0);
  const net = Number(doc.netWeightPerCarton || 0);
  const gross = Number(doc.grossWeightPerCarton || 0);
  const l = Number(doc.cartonL || 0);
  const w = Number(doc.cartonW || 0);
  const h = Number(doc.cartonH || 0);
  const cartons = Number(doc.totalPackages || 0);
  const totalVolume = (l * w * h * cartons) / 1e6;
  return {
    totalPieces: per * cartons,
    totalNet: net * cartons,
    totalGross: gross * cartons,
    totalVolume,
    suggestion: containerSuggestion(totalVolume),
  };
}

/** 装箱合计展示值：优先用每箱数据自动算出的，没有就用货物行加总。 */
export function packingSummary(doc: QuoteDoc, items: QuoteItem[]): { pieces: number; net: number; gross: number; volume: number } {
  const t = packingTotals(doc);
  const itemPieces = items.reduce((s, it) => s + Number(it.packages || 0), 0);
  const itemNet = items.reduce((s, it) => s + Number(it.netWeight || 0), 0);
  const itemGross = items.reduce((s, it) => s + Number(it.grossWeight || 0), 0);
  const itemVolume = items.reduce((s, it) => s + Number(it.volume || 0), 0);
  return {
    pieces: t.totalPieces || itemPieces,
    net: t.totalNet || itemNet,
    gross: t.totalGross || itemGross,
    volume: t.totalVolume || itemVolume,
  };
}

/** 数字串转比率：填“13”按 13% 算，填“0.13”按 0.13 算。 */
function parseRate(v: string): number {
  const n = Number(v || 0);
  if (!n) return 0;
  return n > 1 ? n / 100 : n;
}

/**
 * FOB 核算：FOB 单价 = 成本单价 × (1 - 退税率) × 汇率 ÷ (1 - 利润率)
 *   + 国内费用 + 国际运费 + 海运保险费 + 其他费用（按用户给的公式字面算）。
 * 成本单价取全部货物行的加权平均（总成本 ÷ 总数量）。
 */
export function fobCalc(items: QuoteItem[], doc: QuoteDoc): {
  totalCost: number;
  totalQty: number;
  avgCostUnit: number;
  fobUnit: number;
  fobTotal: number;
} {
  const totalCost = items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
  const totalQty = items.reduce((s, it) => s + Number(it.qty || 0), 0);
  const avgCostUnit = totalQty > 0 ? totalCost / totalQty : 0;
  const rate = Number(doc.exchangeRate || 0);
  const rebate = parseRate(doc.rebateRate);
  const profit = parseRate(doc.profitRate);
  const fees =
    Number(doc.domesticFeeCny || 0) +
    Number(doc.intlFreightCny || 0) +
    Number(doc.oceanInsuranceCny || 0) +
    Number(doc.miscFeeCny || 0);
  const base = profit >= 1 ? 0 : avgCostUnit * (1 - rebate) * rate / (1 - profit);
  const fobUnit = base + fees;
  return { totalCost, totalQty, avgCostUnit, fobUnit, fobTotal: fobUnit * totalQty };
}
