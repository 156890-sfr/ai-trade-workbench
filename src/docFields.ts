import type { QuoteDoc } from './types';

export const EMPTY_DOC: QuoteDoc = {
  poNo: '',
  docNo: '', docDate: '',
  sellerName: '', sellerContact: '', sellerTax: '', sellerSeal: '', showSeal: '',
  buyerName: '', buyerContact: '', buyerPhone: '', buyerEmail: '',
  tradeTerm: '', termPlace: '', payment: '', leadTime: '',
  portLoading: '', portDestination: '', terms: '', hsCode: '',
  bankName: '', bankAddress: '', bankAccount: '', bankSwift: '',
  sellerAddress: '', sellerPhone: '', sellerEmail: '',
  buyerAddress: '', buyerTax: '', remarks: '',
  quoteMethod: '', oceanFreight: '', insuranceRate: '', moq: '',
  transportMethod: '',
  salePriceUsd: '', costPriceCny: '', packingFeeCny: '', domesticFreightCny: '',
  miscFeeCny: '', exchangeRate: '', businessFee: '', rebateRate: '', rebateAmount: '',
  totalFeesCny: '', totalCostCny: '', profitCny: '', profitRate: '', priceRange: '',
  suggestedPrice: '', currentPriceUsd: '',
  totalPackages: '', shippingMarks: '', packingMethod: '',
  qtyPerCarton: '', netWeightPerCarton: '', grossWeightPerCarton: '',
  cartonL: '', cartonW: '', cartonH: '',
  totalNetWeight: '', totalGrossWeight: '', totalVolume: '',
  containerNo: '', sealNo: '',
  shipper: '', consignee: '', notifyParty: '', vessel: '', containerType: '', containerQty: '', etd: '',
  destCountry: '', expectedSailDate: '', freightTerms: '', blType: '',
  signPlace: '', splitShipment: '', insuranceTerms: '', inspectionTerms: '', arbitrationTerms: '',
  contractTerms: '',
  vesselVoyage: '', blNo: '', sailDate: '', invoiceNo: '',
  contractNo: '', eta: '', packingKind: '',
  declarant: '', customsBroker: '', declareDate: '', tradeMethod: '', exemptionNature: '',
  licenseNo: '', dealMethod: '', freightFee: '', premiumFee: '', miscFee: '',
  contractAgreementNo: '', supervisionMethod: '', exportPort: '', domesticOrigin: '', sellerCreditCode: '',
  origin: '',
  forwarderName: '', forwarderAddress: '', forwarderContact: '', forwarderPhone: '', forwarderEmail: '',
  preEntryNo: '', dutyRate: '', originCountry: '', voyageNo: '',
  domesticFeeCny: '', intlFreightCny: '', oceanInsuranceCny: '',
};

export interface DocFieldDef {
  label: string;
  key: keyof QuoteDoc | 'totalPieces' | 'containerAdvice';
  placeholder?: string;
  options?: string[];
  textarea?: boolean;
  /** 多行文本框的行数（合同条款用大框）。 */
  rows?: number;
  /** 自动算出的只读值（装箱合计）：按每箱数据 × 总箱数算出，不用手填。 */
  computed?: 'packingPieces' | 'packingNet' | 'packingGross' | 'packingVolume' | 'packingAdvice';
}
export interface DocSectionDef {
  title: string;
  fields: DocFieldDef[];
}

/**
 * 每种单证独有的栏位组（按 2026-12-31 用户定的“每种单证填的不一样”清单）。
 * 共用栏位（单据信息、贸易信息、买卖双方、银行信息、备注）不在这里，各单证通用，
 * 但 DocFormSections 会按类型决定共用栏位里哪些出现（见 docTypeConfig.DOC_FORM_RULES）。
 * 没有独有栏位的单证（产品画册、原产地证、保险凭证、检验证书、熏蒸证书、汇票、受益人证明）不在表里。
 * 合计栏（装箱单 / 发票装箱单）是自动算出的只读值，不用手填。
 */
export const DOC_EXTRA_SECTIONS: Record<string, DocSectionDef[]> = {
  fob_sheet: [
    {
      title: '成本核算参数',
      fields: [
        { label: '汇率', key: 'exchangeRate', placeholder: '如 7.1' },
        { label: '出口退税率', key: 'rebateRate', placeholder: '如 13 或 0.13' },
        { label: '国内费用 (CNY)', key: 'domesticFeeCny' },
        { label: '国际运费 (CNY)', key: 'intlFreightCny' },
        { label: '海运保险费 (CNY)', key: 'oceanInsuranceCny' },
        { label: '利润率', key: 'profitRate', placeholder: '如 10 或 0.1' },
        { label: '其他费用 (CNY)', key: 'miscFeeCny' },
      ],
    },
  ],
  proforma_invoice: [
    {
      title: '运输信息',
      fields: [{ label: '运输方式', key: 'transportMethod' }],
    },
  ],
  sales_contract: [
    {
      title: '合同信息',
      fields: [
        { label: '签约地点', key: 'signPlace' },
        { label: '分批 / 转运', key: 'splitShipment' },
      ],
    },
    {
      title: '合同条款',
      fields: [
        { label: '合同条款（11 条）', key: 'contractTerms', textarea: true, rows: 12 },
      ],
    },
  ],
  commercial_invoice: [
    {
      title: '运输信息',
      fields: [
        { label: '发票号', key: 'invoiceNo' },
        { label: '合同号', key: 'contractNo' },
        { label: '运输方式', key: 'transportMethod' },
        { label: '船名 / 航次', key: 'vesselVoyage' },
        { label: '提单号', key: 'blNo' },
        { label: '开船日期', key: 'sailDate' },
      ],
    },
    {
      title: '唛头',
      fields: [{ label: '唛头内容', key: 'shippingMarks', textarea: true }],
    },
  ],
  packing_list: [
    {
      title: '包装与唛头',
      fields: [
        { label: '发票号', key: 'invoiceNo' },
        { label: '唛头内容', key: 'shippingMarks', textarea: true },
        { label: '包装种类', key: 'packingKind', options: ['纸箱', '木箱', '托盘', '裸装', '其他'] },
        { label: '柜号', key: 'containerNo' },
        { label: '封条号', key: 'sealNo' },
      ],
    },
    {
      title: '装箱数据',
      fields: [
        { label: '每箱数量', key: 'qtyPerCarton' },
        { label: '单箱净重 (kg)', key: 'netWeightPerCarton' },
        { label: '单箱毛重 (kg)', key: 'grossWeightPerCarton' },
        { label: '箱长 (cm)', key: 'cartonL' },
        { label: '箱宽 (cm)', key: 'cartonW' },
        { label: '箱高 (cm)', key: 'cartonH' },
        { label: '总箱数', key: 'totalPackages' },
      ],
    },
    {
      title: '合计（自动算）',
      fields: [
        { label: '总件数', key: 'totalPieces', computed: 'packingPieces' },
        { label: '总净重 (kg)', key: 'totalNetWeight', computed: 'packingNet' },
        { label: '总毛重 (kg)', key: 'totalGrossWeight', computed: 'packingGross' },
        { label: '总体积 (m³)', key: 'totalVolume', computed: 'packingVolume' },
        { label: '装柜建议', key: 'containerAdvice', computed: 'packingAdvice' },
      ],
    },
  ],
  invoice_packing_list: [
    {
      title: '运输信息',
      fields: [
        { label: '发票号', key: 'invoiceNo' },
        { label: '合同号', key: 'contractNo' },
        { label: '运输方式', key: 'transportMethod' },
        { label: '船名 / 航次', key: 'vesselVoyage' },
        { label: '提单号', key: 'blNo' },
        { label: '开船日期', key: 'sailDate' },
      ],
    },
    {
      title: '包装与唛头',
      fields: [
        { label: '唛头内容', key: 'shippingMarks', textarea: true },
        { label: '包装种类', key: 'packingKind', options: ['纸箱', '木箱', '托盘', '裸装', '其他'] },
        { label: '柜号', key: 'containerNo' },
        { label: '封条号', key: 'sealNo' },
      ],
    },
    {
      title: '装箱数据',
      fields: [
        { label: '每箱数量', key: 'qtyPerCarton' },
        { label: '单箱净重 (kg)', key: 'netWeightPerCarton' },
        { label: '单箱毛重 (kg)', key: 'grossWeightPerCarton' },
        { label: '箱长 (cm)', key: 'cartonL' },
        { label: '箱宽 (cm)', key: 'cartonW' },
        { label: '箱高 (cm)', key: 'cartonH' },
        { label: '总箱数', key: 'totalPackages' },
      ],
    },
    {
      title: '合计（自动算）',
      fields: [
        { label: '总件数', key: 'totalPieces', computed: 'packingPieces' },
        { label: '总净重 (kg)', key: 'totalNetWeight', computed: 'packingNet' },
        { label: '总毛重 (kg)', key: 'totalGrossWeight', computed: 'packingGross' },
        { label: '总体积 (m³)', key: 'totalVolume', computed: 'packingVolume' },
        { label: '装柜建议', key: 'containerAdvice', computed: 'packingAdvice' },
      ],
    },
  ],
  booking_note: [
    {
      title: '货代信息',
      fields: [
        { label: '货代公司', key: 'forwarderName' },
        { label: '货代地址', key: 'forwarderAddress' },
        { label: '货代联系人', key: 'forwarderContact' },
        { label: '货代电话', key: 'forwarderPhone' },
        { label: '货代邮箱', key: 'forwarderEmail' },
      ],
    },
    {
      title: '订舱信息',
      fields: [
        { label: '目的国', key: 'destCountry' },
        { label: '柜型', key: 'containerType', placeholder: '如 40HQ' },
        { label: '柜量', key: 'containerQty' },
        { label: '期望船期', key: 'expectedSailDate' },
        { label: '运费条款', key: 'freightTerms' },
        { label: '提单类型', key: 'blType' },
      ],
    },
  ],
  shipping_advice: [
    {
      title: '装运信息',
      fields: [
        { label: '合同 / 信用证号', key: 'contractNo' },
        { label: '船名 / 航次', key: 'vesselVoyage' },
        { label: '提单号', key: 'blNo' },
        { label: '柜号', key: 'containerNo' },
        { label: '封条号', key: 'sealNo' },
        { label: '开航日期', key: 'sailDate' },
        { label: '预计到港', key: 'eta' },
        { label: '包装种类', key: 'packingKind', options: ['纸箱', '木箱', '托盘', '裸装', '其他'] },
      ],
    },
  ],
  customs_declaration: [
    {
      title: '申报信息',
      fields: [
        { label: '预录入编号', key: 'preEntryNo' },
        { label: '申报日期', key: 'declareDate' },
        { label: '合同协议号', key: 'contractAgreementNo' },
        { label: '贸易方式', key: 'tradeMethod' },
        { label: '征免性质', key: 'exemptionNature' },
        { label: '征税比例', key: 'dutyRate', placeholder: '如 0 或 0.13' },
        { label: '监管方式', key: 'supervisionMethod' },
        { label: '运输方式', key: 'transportMethod' },
        { label: '运输工具名称', key: 'vessel' },
        { label: '航次号', key: 'voyageNo' },
        { label: '提运单号', key: 'blNo' },
        { label: '起运国', key: 'originCountry' },
        { label: '运抵国', key: 'destCountry' },
        { label: '指运港', key: 'portDestination' },
        { label: '成交方式', key: 'dealMethod' },
        { label: '运费', key: 'freightFee' },
        { label: '保费', key: 'premiumFee' },
        { label: '杂费', key: 'miscFee' },
        { label: '申报单位', key: 'declarant' },
        { label: '报关员', key: 'customsBroker' },
        { label: '许可证号', key: 'licenseNo' },
        { label: '出口口岸', key: 'exportPort' },
        { label: '境内货源地', key: 'domesticOrigin' },
        { label: '卖方统一社会信用代码', key: 'sellerCreditCode' },
      ],
    },
  ],
  ddp_clearance: [
    {
      title: '合同信息',
      fields: [{ label: '签约地点', key: 'signPlace' }],
    },
  ],
};
