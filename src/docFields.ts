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
};

export interface DocFieldDef {
  label: string;
  key: keyof QuoteDoc;
  placeholder?: string;
  options?: string[];
  textarea?: boolean;
}
export interface DocSectionDef {
  title: string;
  fields: DocFieldDef[];
}

/**
 * 每种单证独有的栏位组（2026-12-28 实读外贸文书台 18 种单证整理）。
 * 共用栏位（单据信息、贸易信息、买卖双方、银行信息、备注）不在这里，各单证通用。
 * 没有独有栏位的单证（产品画册、原产地证、保险凭证、检验证书、熏蒸证书、汇票、受益人证明）不在表里。
 */
export const DOC_EXTRA_SECTIONS: Record<string, DocSectionDef[]> = {
  quotation: [
    {
      title: '报价专属',
      fields: [
        { label: '报价方式', key: 'quoteMethod', options: ['FOB', 'FOB+CIF'] },
        { label: '海运费', key: 'oceanFreight' },
        { label: '保险费率', key: 'insuranceRate' },
        { label: '起订量', key: 'moq' },
      ],
    },
  ],
  fob_sheet: [
    {
      title: '费用与价格测算',
      fields: [
        { label: '销售售价 (USD)', key: 'salePriceUsd' },
        { label: '成本价 (CNY)', key: 'costPriceCny' },
        { label: '包装费 (CNY)', key: 'packingFeeCny' },
        { label: '国内运费 (CNY)', key: 'domesticFreightCny' },
        { label: '杂费 (CNY)', key: 'miscFeeCny' },
        { label: '汇率', key: 'exchangeRate', placeholder: '如 7.1' },
        { label: '业务费', key: 'businessFee' },
        { label: '出口退税率', key: 'rebateRate' },
        { label: '出口退税', key: 'rebateAmount' },
        { label: '总费用 (CNY)', key: 'totalFeesCny' },
        { label: '总成本 (CNY)', key: 'totalCostCny' },
        { label: '人民币利润', key: 'profitCny' },
        { label: '利润率', key: 'profitRate' },
        { label: '报价区间', key: 'priceRange' },
        { label: '建议报价', key: 'suggestedPrice' },
        { label: '当前售价 (USD)', key: 'currentPriceUsd' },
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
        { label: '保险条款', key: 'insuranceTerms', textarea: true },
        { label: '检验条款', key: 'inspectionTerms', textarea: true },
        { label: '仲裁条款', key: 'arbitrationTerms', textarea: true },
      ],
    },
  ],
  commercial_invoice: [
    {
      title: '运输信息',
      fields: [
        { label: '船名 / 航次', key: 'vesselVoyage' },
        { label: '提单号', key: 'blNo' },
        { label: '开船日期', key: 'sailDate' },
        { label: '发票号', key: 'invoiceNo' },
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
        { label: '唛头内容', key: 'shippingMarks', textarea: true },
        { label: '总箱数', key: 'totalPackages' },
        { label: '包装方式', key: 'packingMethod', placeholder: '如 纸箱' },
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
      ],
    },
    {
      title: '总重量体积',
      fields: [
        { label: '总净重 (kg)', key: 'totalNetWeight' },
        { label: '总毛重 (kg)', key: 'totalGrossWeight' },
        { label: '总体积 (m³)', key: 'totalVolume' },
      ],
    },
  ],
  invoice_packing_list: [
    {
      title: '包装与唛头',
      fields: [
        { label: '唛头内容', key: 'shippingMarks', textarea: true },
        { label: '总箱数', key: 'totalPackages' },
        { label: '包装方式', key: 'packingMethod', placeholder: '如 纸箱' },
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
      ],
    },
    {
      title: '总重量体积',
      fields: [
        { label: '总净重 (kg)', key: 'totalNetWeight' },
        { label: '总毛重 (kg)', key: 'totalGrossWeight' },
        { label: '总体积 (m³)', key: 'totalVolume' },
      ],
    },
  ],
  booking_note: [
    {
      title: '订舱信息',
      fields: [
        { label: '发货人', key: 'shipper' },
        { label: '收货人', key: 'consignee' },
        { label: '通知方', key: 'notifyParty' },
        { label: '目的国', key: 'destCountry' },
        { label: '运输方式', key: 'transportMethod' },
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
        { label: '开航日期', key: 'sailDate' },
        { label: '预计到港', key: 'eta' },
        { label: '柜号', key: 'containerNo' },
        { label: '封条号', key: 'sealNo' },
        { label: '包装种类', key: 'packingKind' },
      ],
    },
  ],
  customs_declaration: [
    {
      title: '申报信息',
      fields: [
        { label: '申报单位', key: 'declarant' },
        { label: '报关员', key: 'customsBroker' },
        { label: '申报日期', key: 'declareDate' },
        { label: '贸易方式', key: 'tradeMethod' },
        { label: '征免性质', key: 'exemptionNature' },
        { label: '许可证号', key: 'licenseNo' },
        { label: '成交方式', key: 'dealMethod' },
        { label: '运费', key: 'freightFee' },
        { label: '保费', key: 'premiumFee' },
        { label: '杂费', key: 'miscFee' },
        { label: '合同协议号', key: 'contractAgreementNo' },
        { label: '监管方式', key: 'supervisionMethod' },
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
