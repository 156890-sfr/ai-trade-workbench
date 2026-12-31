/** 数据模型类型（与 docs/DATA-MODEL.md v1 对齐）。 */

export type Grade = 'A' | 'B' | 'C' | 'D';
export type Stage = 'potential' | 'intent' | 'won' | 'dormant';

export interface TimelineEvent {
  date: string;
  content: string;
  method: string;
  result?: string;
  nextStep?: string;
}

export interface Client {
  id: string;
  name: string;
  country: string;
  contact: string;
  email: string;
  phone: string;
  grade: Grade;
  stage: Stage;
  source: string;
  product: string;
  tags: string[];
  notes: string;
  lastFollowUp: string | null;
  nextFollowUp: string | null;
  timeline: TimelineEvent[];
}

export interface Inquiry {
  id: string;
  receivedAt: string;
  name: string;
  email: string;
  company: string;
  country: string;
  phone: string;
  product: string;
  message: string;
  source: string;
  sourceDetail?: string;
  /** LLM 分诊的一句话采购信号（Gmail 管道 P1） */
  signal?: string;
  /** 邮件 Message-ID（P2 线程关联用） */
  messageId?: string;
  /** 客户后续回复（同一邮件线程，不另开新询盘） */
  replies?: { receivedAt: string; subject: string; text: string; messageId?: string }[];
  /** 附件（RFQ/规格书等，存 data/attachments/<id>/） */
  attachments?: { name: string; size: number; file: string }[];
  pageUrl?: string;
  status: 'new' | 'graded' | 'replied' | 'quoted' | 'won' | 'closed';
  grade: Grade | null;
  /** 自动分级的一句理由（如“500 套 · 美国 · 产品明确 · 公司邮箱”） */
  gradeReason?: string;
  /** 是否由自动分级打出（人工改级后为 false） */
  autoGraded?: boolean;
  /** 自动生成的回信草稿（英文模板，按询盘填空；不是 AI 写的） */
  replyDraft?: string;
  clientId: string | null;
  taskId: string | null;
}

export interface QuoteItem {
  name: string;
  spec: string;
  qty: number;
  unit: string;
  unitPrice: number;
  currency: string;
  /** HS 编码（正式发票 / 发票装箱单 / 订舱委托书 / 报关单的货物行）。 */
  hsCode?: string;
  /** 件数 / 净重 (kg) / 毛重 (kg) / 体积 (m³)（装箱类单证的货物行）。 */
  packages?: number;
  netWeight?: number;
  grossWeight?: number;
  volume?: number;
}

/** 产品目录：用户自己的产品库（品名/规格/分类/单位/批发价/起订量），报价时直接拿。单价 0 表示待定。 */
export interface Product {
  id: string;
  name: string;
  spec: string;
  category: string;
  unit: string;
  unitPrice: number;
  currency: string;
  moq: number;
  notes: string;
  hsCode?: string;
  leadTime?: string;
  createdAt: string;
}

/** 库存：每种产品一条，现货 + 在途分开记。 */
export interface InventoryItem {
  id: string;
  product: string;
  spec: string;
  stock: number;
  inTransit: number;
  unit: string;
  notes: string;
}

/** 供应商：工厂 / 辅料 / 包装商都放这里。 */
export interface Supplier {
  id: string;
  name: string;
  category: string;
  contact: string;
  phone: string;
  status: 'active' | 'evaluating' | 'paused';
  notes: string;
}

/** 订购单：向工厂/供应商下的采购单（CG-…），关联销售订单（PO-…）。 */
export interface PurchaseOrder {
  id: string;
  product: string;
  qty: number;
  unit: string;
  supplier: string;
  orderId: string | null;
  status: 'ordered' | 'pending' | 'received';
  orderDate: string;
  notes: string;
}

/** 社媒创作：TikTok / Instagram 等平台的视频、图文内容。 */
export interface SocialContent {
  id: string;
  title: string;
  platform: string;
  format: string;
  status: 'draft' | 'shooting' | 'ready' | 'published';
  notes: string;
  createdAt: string;
}

/** 单证种类：以 2026-12-28 实读外贸文书台下拉菜单为准，共 18 种（之前说的 20 种不对）。 */
export const DOC_TYPES = [
  { key: 'product_catalogue', name: '产品画册', en: 'PRODUCT CATALOGUE' },
  { key: 'fob_sheet', name: 'FOB 表单', en: 'FOB COSTING SHEET' },
  { key: 'quotation', name: '报价单', en: 'QUOTATION' },
  { key: 'proforma_invoice', name: '形式发票', en: 'PROFORMA INVOICE' },
  { key: 'sales_contract', name: '销售合同', en: 'SALES CONTRACT' },
  { key: 'commercial_invoice', name: '正式发票', en: 'COMMERCIAL INVOICE' },
  { key: 'packing_list', name: '装箱单', en: 'PACKING LIST' },
  { key: 'invoice_packing_list', name: '发票装箱单', en: 'INVOICE & PACKING LIST' },
  { key: 'booking_note', name: '订舱委托书', en: 'BOOKING NOTE' },
  { key: 'shipping_advice', name: '装运通知', en: 'SHIPPING ADVICE' },
  { key: 'customs_declaration', name: '报关单', en: 'CUSTOMS DECLARATION FOR EXPORT' },
  { key: 'ddp_clearance', name: 'DDP 双清报关单', en: 'DDP CUSTOMS DECLARATION' },
  { key: 'certificate_origin', name: '原产地证', en: 'CERTIFICATE OF ORIGIN' },
  { key: 'insurance_certificate', name: '保险凭证', en: 'INSURANCE CERTIFICATE' },
  { key: 'inspection_certificate', name: '检验证书', en: 'INSPECTION CERTIFICATE' },
  { key: 'fumigation_certificate', name: '熏蒸证书', en: 'FUMIGATION CERTIFICATE' },
  { key: 'bill_of_exchange', name: '汇票', en: 'BILL OF EXCHANGE (DRAFT)' },
  { key: 'beneficiary_certificate', name: '受益人证明', en: "BENEFICIARY'S CERTIFICATE" },
] as const;
export type DocTypeKey = (typeof DOC_TYPES)[number]['key'];
export const DOC_TYPE_MAP: Record<string, { name: string; en: string }> = Object.fromEntries(
  DOC_TYPES.map((d) => [d.key, { name: d.name, en: d.en }]),
);

/** 单证栏位：共用核心栏位 + 各单证独有栏位（2026-12-28 实读外贸文书台 18 种单证整理）。 */
export interface QuoteDoc {
  /** 客户 PO 号 */
  poNo: string;
  /** 单据信息 */
  docNo: string;
  docDate: string;
  /** 单据币种（如 USD） */
  currency?: string;
  /** 卖方/我方 */
  sellerName: string;
  sellerContact: string;
  sellerTax: string;
  /** 印章/签名图（data URL）+ 是否在单据上显示（'yes'/'no'） */
  sellerSeal: string;
  showSeal: string;
  /** 买方/客户 */
  buyerName: string;
  buyerContact: string;
  buyerPhone: string;
  buyerEmail: string;
  tradeTerm: string;
  termPlace: string;
  payment: string;
  leadTime: string;
  portLoading: string;
  portDestination: string;
  terms: string;
  hsCode: string;
  bankName: string;
  bankAddress: string;
  bankAccount: string;
  bankSwift: string;
  sellerAddress: string;
  sellerPhone: string;
  sellerEmail: string;
  buyerAddress: string;
  buyerTax: string;
  remarks: string;
  /** 报价单：报价方式 / 海运费 / 保险费率 / 起订量 */
  quoteMethod: string;
  oceanFreight: string;
  insuranceRate: string;
  moq: string;
  /** 形式发票 / 订舱 / 装运通知：运输方式 */
  transportMethod: string;
  /** FOB 表单：费用与价格测算 */
  salePriceUsd: string;
  costPriceCny: string;
  packingFeeCny: string;
  domesticFreightCny: string;
  miscFeeCny: string;
  exchangeRate: string;
  businessFee: string;
  rebateRate: string;
  rebateAmount: string;
  totalFeesCny: string;
  totalCostCny: string;
  profitCny: string;
  profitRate: string;
  priceRange: string;
  suggestedPrice: string;
  currentPriceUsd: string;
  /** 装箱单 / 发票装箱单：包装与唛头、装箱数据、总重量体积 */
  totalPackages: string;
  shippingMarks: string;
  packingMethod: string;
  qtyPerCarton: string;
  netWeightPerCarton: string;
  grossWeightPerCarton: string;
  cartonL: string;
  cartonW: string;
  cartonH: string;
  totalNetWeight: string;
  totalGrossWeight: string;
  totalVolume: string;
  containerNo: string;
  sealNo: string;
  /** 订舱委托书 */
  shipper: string;
  consignee: string;
  notifyParty: string;
  vessel: string;
  containerType: string;
  containerQty: string;
  etd: string;
  destCountry: string;
  expectedSailDate: string;
  freightTerms: string;
  blType: string;
  /** 销售合同：签约地点、分批/转运、合同条款三框 */
  signPlace: string;
  splitShipment: string;
  insuranceTerms: string;
  inspectionTerms: string;
  arbitrationTerms: string;
  /** 合同条款（旧字段，保留兼容） */
  contractTerms: string;
  /** 正式发票：船名/航次、提单号、开船日期、发票号 */
  vesselVoyage: string;
  blNo: string;
  sailDate: string;
  invoiceNo: string;
  /** 装运通知：合同/信用证号、预计到港、包装种类 */
  contractNo: string;
  eta: string;
  packingKind: string;
  /** 报关单：申报信息 */
  declarant: string;
  customsBroker: string;
  declareDate: string;
  tradeMethod: string;
  exemptionNature: string;
  licenseNo: string;
  dealMethod: string;
  freightFee: string;
  premiumFee: string;
  miscFee: string;
  contractAgreementNo: string;
  supervisionMethod: string;
  exportPort: string;
  domesticOrigin: string;
  sellerCreditCode: string;
  /** 报价单 / 形式发票：原产地。 */
  origin: string;
  /** 订舱委托书：货代（公司 / 地址 / 联系人 / 电话 / 邮箱）。 */
  forwarderName: string;
  forwarderAddress: string;
  forwarderContact: string;
  forwarderPhone: string;
  forwarderEmail: string;
  /** 报关单：预录入编号 / 征税比例 / 起运国 / 运输工具名称 / 航次号。 */
  preEntryNo: string;
  dutyRate: string;
  originCountry: string;
  voyageNo: string;
  /** FOB 表单：成本核算参数（国内费用 / 国际运费 / 海运保险费，CNY）。 */
  domesticFeeCny: string;
  intlFreightCny: string;
  oceanInsuranceCny: string;
}

export interface Quote {
  id: string;
  clientId: string | null;
  items: QuoteItem[];
  validUntil: string;
  status: 'draft' | 'sent' | 'confirmed' | 'expired';
  note: string;
  createdAt?: string;
  /** 发给客户的时间（点“发送给客户”时记下）。 */
  sentAt?: string | null;
  /** 单据语言（docLang.ts 的 10 种之一，默认中文）。 */
  docLang?: string;
  /** 旧数据：报价单的单证栏位（新数据走 docData.quotation）。 */
  doc?: QuoteDoc;
  /** 这条报价要申请的单证类型（DOC_TYPES 的 key）。 */
  docs?: string[];
  /** 每种单证的栏位。 */
  docData?: Record<string, QuoteDoc>;
  /** 记录来源：manual 手工新建，tradedesk-excel 从文书台 Excel 导入。 */
  source?: string;
  /** 关联的询盘（从询盘生成报价时记下，报价/成单后询盘状态自动推进）。 */
  inquiryId?: string | null;
  /** 从文书台 Excel 导入的时间。 */
  importedAt?: string | null;
}

export interface OrderStages {
  pi: string | null;
  deposit: string | null;
  production: string | null;
  inspection: string | null;
  shipment: string | null;
  balance: string | null;
  bl: string | null;
  received: string | null;
}

export interface Order {
  id: string;
  clientId: string | null;
  quoteId: string | null;
  amount: number;
  currency: string;
  depositPct: number;
  stages: OrderStages;
  status: string;
}

export interface Task {
  id: string;
  title: string;
  clientId: string | null;
  due: string;
  execState: 'pending' | 'scheduled' | 'sent' | 'awaiting';
  done: boolean;
  createdAt: string;
}

export interface PromptTemplate {
  id: string;
  category: string;
  scene: string;
  title: string;
  body: string;
}

export interface Profile {
  yourName: string;
  company: string;
  products: string;
  market: string;
  /** 单证用信息：填一次，报价单等单证自动带入。 */
  address: string;
  phone: string;
  email: string;
  bankName: string;
  bankAddress: string;
  bankAccount: string;
  bankSwift: string;
  /** 公司抬头：Logo（图片 data URL），印在每张单证顶上。 */
  logo: string;
  taxId: string;
}

export interface SiteLink {
  url: string;
  apiKey: string;
  hasKey: boolean;
  autoSync: boolean;
  lastSyncAt: string | null;
}

export interface DashboardStats {
  todayTasks: number;
  overdueFollowUps: number;
  dueSoonClients: number;
  weekInquiries: number;
  weekQuotes: number;
  totalClients: number;
  defaultPassword: boolean;
}

export const STAGE_LABEL: Record<Stage, string> = {
  potential: '潜在', intent: '意向', won: '成交', dormant: '沉睡',
};
export const GRADE_CADENCE: Record<Grade, string> = { A: '+7天', B: '+14天', C: '+30天', D: '+45天' };
export const INQUIRY_STATUS_LABEL: Record<string, string> = {
  new: '新询盘', graded: '已分级', replied: '已回复', quoted: '已报价', won: '成交', closed: '关闭',
};
