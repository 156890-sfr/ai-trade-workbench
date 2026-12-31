/**
 * 单据语言：与外贸文书台的单据语言一致，共 10 种。
 * 中文 / English / 中英双语 / Español / Français / Deutsch / 日本語 / 한국어 / Português / Русский。
 * 字典只翻单据打印区（客户看到的那张单），后台表单仍用中文。
 */
export const DOC_LANGS = [
  { key: 'zh', name: '中文' },
  { key: 'en', name: 'English' },
  { key: 'zh-en', name: '中英双语' },
  { key: 'es', name: 'Español' },
  { key: 'fr', name: 'Français' },
  { key: 'de', name: 'Deutsch' },
  { key: 'ja', name: '日本語' },
  { key: 'ko', name: '한국어' },
  { key: 'pt', name: 'Português' },
  { key: 'ru', name: 'Русский' },
] as const;
export type DocLangKey = (typeof DOC_LANGS)[number]['key'];

type LabelSet = Record<string, string>;

const LABELS: Record<string, LabelSet> = {
  zh: {
    seller: '卖方', buyer: '买方', shipper: '发货人', consignee: '收货人', from: '发件方', to: '致',
    docNo: '单据编号', date: '日期', currency: '币种',
    validUntil: '有效期至', poNo: '客户 PO 号', invoiceNo: '发票号', tradeTerm: '贸易术语',
    payment: '付款方式', leadTime: '交期', portLoading: '装运港', portDestination: '目的港',
    product: '产品', specification: '规格', hsCode: 'HS 编码', qty: '数量', unitPrice: '单价',
    amount: '金额', total: '合计', bankDetails: '银行信息', bankName: '开户银行',
    bankAddress: '银行地址', bankAccount: '银行账号', swift: 'SWIFT', sellerSign: '卖方签署',
    buyerSign: '买方签署', terms: '报价条款', remarks: '备注', taxNo: '税号',
    packages: '件数', netWeight: '净重', grossWeight: '毛重', volume: '体积',
    marks: '唛头', contractTerms: '合同条款', bookingInfo: '订舱信息', shippingInfo: '装运信息',
    fobSummary: 'FOB 核算汇总', totalPieces: '总件数', totalGross: '总毛重', totalVolume: '总体积',
    containerAdvice: '装柜建议', costUnitPrice: '成本单价', costTotal: '成本合计',
    fobUnitPrice: 'FOB 单价', fobTotal: 'FOB 总价', origin: '原产地', forwarder: '货代',
    totalNet: '总净重', sealNo: '封条号', containerNo: '柜号', expectedSailDate: '期望船期',
    freightTerms: '运费条款', blType: '提单类型', destCountry: '目的国',
    vesselVoyage: '船名 / 航次', blNo: '提单号', sailDate: '开船日期', contractNo: '合同 / 信用证号',
    eta: '预计到港', packingKind: '包装种类', preEntryNo: '预录入编号', declareDate: '申报日期',
    contractAgreementNo: '合同协议号', tradeMethod: '贸易方式', exemptionNature: '征免性质',
    dutyRate: '征税比例', supervisionMethod: '监管方式', transportMethod: '运输方式',
    vessel: '运输工具名称', voyageNo: '航次号', originCountry: '起运国',
    destinationCountry: '运抵国', dealMethod: '成交方式', freightFee: '运费',
    premiumFee: '保费', miscFee: '杂费', exchangeRate: '汇率', rebateRate: '出口退税率',
    domesticFee: '国内费用', intlFreight: '国际运费', oceanInsurance: '海运保险费',
    profitRate: '利润率', authSign: '出口方授权', signPlace: '签约地点', unit: '单位',
  },
  en: {
    seller: 'Seller', buyer: 'Buyer', shipper: 'Shipper', consignee: 'Consignee', from: 'From', to: 'To',
    docNo: 'Document No.', date: 'Date', currency: 'Currency',
    validUntil: 'Valid Until', poNo: 'Customer PO No.', invoiceNo: 'Invoice No.', tradeTerm: 'Trade Term',
    payment: 'Payment Terms', leadTime: 'Lead Time', portLoading: 'Port of Loading', portDestination: 'Port of Destination',
    product: 'Product', specification: 'Specification', hsCode: 'HS Code', qty: 'Qty', unitPrice: 'Unit Price',
    amount: 'Amount', total: 'TOTAL', bankDetails: 'Bank Details', bankName: 'Bank Name',
    bankAddress: 'Bank Address', bankAccount: 'Account No.', swift: 'SWIFT', sellerSign: 'Seller’s Signature',
    buyerSign: 'Buyer’s Signature', terms: 'Terms', remarks: 'Remarks', taxNo: 'Tax No.',
    packages: 'Packages', netWeight: 'Net Weight', grossWeight: 'Gross Weight', volume: 'Volume',
    marks: 'Shipping Marks', contractTerms: 'Contract Terms', bookingInfo: 'Booking Information', shippingInfo: 'Shipping Information',
    fobSummary: 'FOB Costing Summary', totalPieces: 'Total Packages', totalGross: 'Total Gross Weight', totalVolume: 'Total Volume',
    containerAdvice: 'Container Advice', costUnitPrice: 'Cost Unit Price', costTotal: 'Total Cost',
    fobUnitPrice: 'FOB Unit Price', fobTotal: 'FOB Total', origin: 'Origin', forwarder: 'Forwarder',
    totalNet: 'Total Net Weight', sealNo: 'Seal No.', containerNo: 'Container No.', expectedSailDate: 'Expected Sailing Date',
    freightTerms: 'Freight Terms', blType: 'B/L Type', destCountry: 'Destination Country',
    vesselVoyage: 'Vessel & Voyage', blNo: 'B/L No.', sailDate: 'Sailing Date', contractNo: 'Contract / L/C No.',
    eta: 'ETA', packingKind: 'Packing Kind', preEntryNo: 'Pre-entry No.', declareDate: 'Declaration Date',
    contractAgreementNo: 'Contract Agreement No.', tradeMethod: 'Trade Method', exemptionNature: 'Exemption Nature',
    dutyRate: 'Duty Rate', supervisionMethod: 'Supervision Method', transportMethod: 'Transport Method',
    vessel: 'Means of Transport', voyageNo: 'Voyage No.', originCountry: 'Country of Origin',
    destinationCountry: 'Country of Destination', dealMethod: 'Transaction Method', freightFee: 'Freight',
    premiumFee: 'Premium', miscFee: 'Misc. Charges', exchangeRate: 'Exchange Rate', rebateRate: 'Export Rebate Rate',
    domesticFee: 'Domestic Charges', intlFreight: 'International Freight', oceanInsurance: 'Ocean Insurance',
    profitRate: 'Profit Margin', authSign: 'Authorized Signature (Exporter)', signPlace: 'Place of Signing', unit: 'Unit',
  },
  es: {
    seller: 'Vendedor', buyer: 'Comprador', shipper: 'Expedidor', consignee: 'Destinatario', from: 'Remitente', to: 'Destinatario',
    docNo: 'N.º de documento', date: 'Fecha', currency: 'Moneda',
    validUntil: 'Válido hasta', poNo: 'N.º de pedido del cliente', invoiceNo: 'N.º de factura', tradeTerm: 'Término comercial',
    payment: 'Forma de pago', leadTime: 'Plazo de entrega', portLoading: 'Puerto de embarque', portDestination: 'Puerto de destino',
    product: 'Producto', specification: 'Especificación', hsCode: 'Código HS', qty: 'Cantidad', unitPrice: 'Precio unitario',
    amount: 'Importe', total: 'TOTAL', bankDetails: 'Datos bancarios', bankName: 'Banco',
    bankAddress: 'Dirección del banco', bankAccount: 'N.º de cuenta', swift: 'SWIFT', sellerSign: 'Firma del vendedor',
    buyerSign: 'Firma del comprador', terms: 'Términos', remarks: 'Observaciones', taxNo: 'N.º fiscal',
  },
  fr: {
    seller: 'Vendeur', buyer: 'Acheteur', shipper: 'Expéditeur', consignee: 'Destinataire', from: 'Expéditeur', to: 'Destinataire',
    docNo: 'N° de document', date: 'Date', currency: 'Devise',
    validUntil: 'Valable jusqu’au', poNo: 'N° de commande client', invoiceNo: 'N° de facture', tradeTerm: 'Incoterm',
    payment: 'Modalités de paiement', leadTime: 'Délai de livraison', portLoading: 'Port de chargement', portDestination: 'Port de destination',
    product: 'Produit', specification: 'Spécification', hsCode: 'Code SH', qty: 'Quantité', unitPrice: 'Prix unitaire',
    amount: 'Montant', total: 'TOTAL', bankDetails: 'Coordonnées bancaires', bankName: 'Banque',
    bankAddress: 'Adresse de la banque', bankAccount: 'N° de compte', swift: 'SWIFT', sellerSign: 'Signature du vendeur',
    buyerSign: 'Signature de l’acheteur', terms: 'Conditions', remarks: 'Remarques', taxNo: 'N° fiscal',
  },
  de: {
    seller: 'Verkäufer', buyer: 'Käufer', shipper: 'Versender', consignee: 'Empfänger', from: 'Absender', to: 'Empfänger',
    docNo: 'Dokument-Nr.', date: 'Datum', currency: 'Währung',
    validUntil: 'Gültig bis', poNo: 'Kunden-Bestell-Nr.', invoiceNo: 'Rechnungs-Nr.', tradeTerm: 'Handelsklausel',
    payment: 'Zahlungsbedingungen', leadTime: 'Lieferzeit', portLoading: 'Verladehafen', portDestination: 'Bestimmungshafen',
    product: 'Produkt', specification: 'Spezifikation', hsCode: 'HS-Code', qty: 'Menge', unitPrice: 'Einzelpreis',
    amount: 'Betrag', total: 'GESAMT', bankDetails: 'Bankverbindung', bankName: 'Bank',
    bankAddress: 'Bankadresse', bankAccount: 'Kontonummer', swift: 'SWIFT', sellerSign: 'Unterschrift Verkäufer',
    buyerSign: 'Unterschrift Käufer', terms: 'Bedingungen', remarks: 'Bemerkungen', taxNo: 'Steuernummer',
  },
  ja: {
    seller: '売主', buyer: '買主', shipper: '荷送人', consignee: '荷受人', from: '差出人', to: '宛先',
    docNo: '書類番号', date: '日付', currency: '通貨',
    validUntil: '有効期限', poNo: '顧客注文番号', invoiceNo: '請求書番号', tradeTerm: '貿易条件',
    payment: '支払条件', leadTime: '納期', portLoading: '積出港', portDestination: '仕向港',
    product: '製品', specification: '仕様', hsCode: 'HSコード', qty: '数量', unitPrice: '単価',
    amount: '金額', total: '合計', bankDetails: '銀行情報', bankName: '銀行名',
    bankAddress: '銀行住所', bankAccount: '口座番号', swift: 'SWIFT', sellerSign: '売主署名',
    buyerSign: '買主署名', terms: '条件', remarks: '備考', taxNo: '税番号',
  },
  ko: {
    seller: '판매자', buyer: '구매자', shipper: '발송인', consignee: '수하인', from: '발신인', to: '수신인',
    docNo: '문서 번호', date: '날짜', currency: '통화',
    validUntil: '유효 기간', poNo: '고객 PO 번호', invoiceNo: '송장 번호', tradeTerm: '무역 조건',
    payment: '결제 조건', leadTime: '납기', portLoading: '선적항', portDestination: '도착항',
    product: '제품', specification: '사양', hsCode: 'HS 코드', qty: '수량', unitPrice: '단가',
    amount: '금액', total: '합계', bankDetails: '은행 정보', bankName: '은행명',
    bankAddress: '은행 주소', bankAccount: '계좌번호', swift: 'SWIFT', sellerSign: '판매자 서명',
    buyerSign: '구매자 서명', terms: '조건', remarks: '비고', taxNo: '세금 번호',
  },
  pt: {
    seller: 'Vendedor', buyer: 'Comprador', shipper: 'Expedidor', consignee: 'Destinatário', from: 'Remetente', to: 'Destinatário',
    docNo: 'N.º do documento', date: 'Data', currency: 'Moeda',
    validUntil: 'Válido até', poNo: 'N.º do pedido do cliente', invoiceNo: 'N.º da fatura', tradeTerm: 'Termo comercial',
    payment: 'Condições de pagamento', leadTime: 'Prazo de entrega', portLoading: 'Porto de embarque', portDestination: 'Porto de destino',
    product: 'Produto', specification: 'Especificação', hsCode: 'Código HS', qty: 'Quantidade', unitPrice: 'Preço unitário',
    amount: 'Valor', total: 'TOTAL', bankDetails: 'Dados bancários', bankName: 'Banco',
    bankAddress: 'Endereço do banco', bankAccount: 'N.º da conta', swift: 'SWIFT', sellerSign: 'Assinatura do vendedor',
    buyerSign: 'Assinatura do comprador', terms: 'Termos', remarks: 'Observações', taxNo: 'N.º fiscal',
  },
  ru: {
    seller: 'Продавец', buyer: 'Покупатель', shipper: 'Грузоотправитель', consignee: 'Грузополучатель', from: 'Отправитель', to: 'Получатель',
    docNo: '№ документа', date: 'Дата', currency: 'Валюта',
    validUntil: 'Действительно до', poNo: '№ заказа клиента', invoiceNo: '№ счёта-фактуры', tradeTerm: 'Торговый термин',
    payment: 'Условия оплаты', leadTime: 'Срок поставки', portLoading: 'Порт погрузки', portDestination: 'Порт назначения',
    product: 'Товар', specification: 'Спецификация', hsCode: 'Код ТН ВЭД', qty: 'Кол-во', unitPrice: 'Цена за ед.',
    amount: 'Сумма', total: 'ИТОГО', bankDetails: 'Банковские реквизиты', bankName: 'Банк',
    bankAddress: 'Адрес банка', bankAccount: '№ счёта', swift: 'SWIFT', sellerSign: 'Подпись продавца',
    buyerSign: 'Подпись покупателя', terms: 'Условия', remarks: 'Примечания', taxNo: 'Налоговый №',
  },
};

/** 每种单证的标题（单据上显示的大标题）。 */
const TITLES: Record<string, Record<string, string>> = {
  product_catalogue: { zh: '产品画册', en: 'PRODUCT CATALOGUE', es: 'CATÁLOGO DE PRODUCTOS', fr: 'CATALOGUE DE PRODUITS', de: 'PRODUKTKATALOG', ja: '製品カタログ', ko: '제품 카탈로그', pt: 'CATÁLOGO DE PRODUTOS', ru: 'КАТАЛОГ ПРОДУКЦИИ' },
  fob_sheet: { zh: 'FOB 表单', en: 'FOB COSTING SHEET', es: 'HOJA DE CÁLCULO FOB', fr: 'FICHE DE CALCUL FOB', de: 'FOB-KALKULATIONSBLATT', ja: 'FOB 計算シート', ko: 'FOB 원가 계산서', pt: 'PLANILHA DE CUSTOS FOB', ru: 'РАСЧЁТ FOB' },
  quotation: { zh: '报价单', en: 'QUOTATION', es: 'COTIZACIÓN', fr: 'DEVIS', de: 'ANGEBOT', ja: '見積書', ko: '견적서', pt: 'COTAÇÃO', ru: 'КОММЕРЧЕСКОЕ ПРЕДЛОЖЕНИЕ' },
  proforma_invoice: { zh: '形式发票', en: 'PROFORMA INVOICE', es: 'FACTURA PROFORMA', fr: 'FACTURE PROFORMA', de: 'PROFORMA-RECHNUNG', ja: 'プロフォーマインボイス', ko: '프로포마 인보이스', pt: 'FATURA PROFORMA', ru: 'СЧЁТ-ПРОФОРМА' },
  sales_contract: { zh: '销售合同', en: 'SALES CONTRACT', es: 'CONTRATO DE VENTA', fr: 'CONTRAT DE VENTE', de: 'KAUFVERTRAG', ja: '売買契約書', ko: '매매 계약서', pt: 'CONTRATO DE VENDA', ru: 'ДОГОВОР КУПЛИ-ПРОДАЖИ' },
  commercial_invoice: { zh: '正式发票', en: 'COMMERCIAL INVOICE', es: 'FACTURA COMERCIAL', fr: 'FACTURE COMMERCIALE', de: 'HANDELSRECHNUNG', ja: '商業送り状', ko: '상업 송장', pt: 'FATURA COMERCIAL', ru: 'КОММЕРЧЕСКИЙ СЧЁТ-ФАКТУРА' },
  packing_list: { zh: '装箱单', en: 'PACKING LIST', es: 'LISTA DE EMPAQUE', fr: 'LISTE DE COLISAGE', de: 'PACKLISTE', ja: 'パッキングリスト', ko: '포장 명세서', pt: 'LISTA DE EMBALAGEM', ru: 'УПАКОВОЧНЫЙ ЛИСТ' },
  invoice_packing_list: { zh: '发票装箱单', en: 'INVOICE & PACKING LIST', es: 'FACTURA Y LISTA DE EMPAQUE', fr: 'FACTURE ET LISTE DE COLISAGE', de: 'RECHNUNG UND PACKLISTE', ja: '送り状兼パッキングリスト', ko: '송장 및 포장 명세서', pt: 'FATURA E LISTA DE EMBALAGEM', ru: 'СЧЁТ-ФАКТУРА И УПАКОВОЧНЫЙ ЛИСТ' },
  booking_note: { zh: '订舱委托书', en: 'BOOKING NOTE', es: 'NOTA DE RESERVA', fr: 'NOTE DE RÉSERVATION', de: 'BUCHUNGSAUFTRAG', ja: '船積依頼書', ko: '선적 예약서', pt: 'NOTA DE RESERVA', ru: 'ЗАЯВКА НА БРОНИРОВАНИЕ' },
  shipping_advice: { zh: '装运通知', en: 'SHIPPING ADVICE', es: 'AVISO DE EMBARQUE', fr: 'AVIS D’EXPÉDITION', de: 'VERSANDANZEIGE', ja: '船積通知書', ko: '선적 통지서', pt: 'AVISO DE EMBARQUE', ru: 'ИЗВЕЩЕНИЕ ОБ ОТГРУЗКЕ' },
  customs_declaration: { zh: '报关单', en: 'CUSTOMS DECLARATION FOR EXPORT', es: 'DECLARACIÓN DE ADUANA', fr: 'DÉCLARATION EN DOUANE', de: 'ZOLLANMELDUNG', ja: '税関申告書', ko: '세관 신고서', pt: 'DECLARAÇÃO ADUANEIRA', ru: 'ТАМОЖЕННАЯ ДЕКЛАРАЦИЯ' },
  ddp_clearance: { zh: 'DDP 双清报关单', en: 'DDP CUSTOMS DECLARATION', es: 'DECLARACIÓN ADUANERA DDP', fr: 'DÉCLARATION EN DOUANE DDP', de: 'DDP-ZOLLANMELDUNG', ja: 'DDP 通関申告書', ko: 'DDP 통관 신고서', pt: 'DECLARAÇÃO ADUANEIRA DDP', ru: 'ТАМОЖЕННАЯ ДЕКЛАРАЦИЯ DDP' },
  certificate_origin: { zh: '原产地证', en: 'CERTIFICATE OF ORIGIN', es: 'CERTIFICADO DE ORIGEN', fr: 'CERTIFICAT D’ORIGINE', de: 'URSPRUNGSZEUGNIS', ja: '原産地証明書', ko: '원산지 증명서', pt: 'CERTIFICADO DE ORIGEM', ru: 'СЕРТИФИКАТ ПРОИСХОЖДЕНИЯ' },
  insurance_certificate: { zh: '保险凭证', en: 'INSURANCE CERTIFICATE', es: 'CERTIFICADO DE SEGURO', fr: 'CERTIFICAT D’ASSURANCE', de: 'VERSICHERUNGSZERTIFIKAT', ja: '保険証明書', ko: '보험 증명서', pt: 'CERTIFICADO DE SEGURO', ru: 'СТРАХОВОЙ СЕРТИФИКАТ' },
  inspection_certificate: { zh: '检验证书', en: 'INSPECTION CERTIFICATE', es: 'CERTIFICADO DE INSPECCIÓN', fr: 'CERTIFICAT D’INSPECTION', de: 'INSPEKTIONSZERTIFIKAT', ja: '検査証明書', ko: '검사 증명서', pt: 'CERTIFICADO DE INSPEÇÃO', ru: 'СЕРТИФИКАТ ИНСПЕКЦИИ' },
  fumigation_certificate: { zh: '熏蒸证书', en: 'FUMIGATION CERTIFICATE', es: 'CERTIFICADO DE FUMIGACIÓN', fr: 'CERTIFICAT DE FUMIGATION', de: 'BEGASUNGSZERTIFIKAT', ja: '燻蒸証明書', ko: '훈증 증명서', pt: 'CERTIFICADO DE FUMIGAÇÃO', ru: 'СЕРТИФИКАТ ФУМИГАЦИИ' },
  bill_of_exchange: { zh: '汇票', en: 'BILL OF EXCHANGE (DRAFT)', es: 'LETRA DE CAMBIO', fr: 'LETTRE DE CHANGE', de: 'WECHSEL', ja: '為替手形', ko: '환어음', pt: 'LETRA DE CÂMBIO', ru: 'ПЕРЕВОДНОЙ ВЕКСЕЛЬ' },
  beneficiary_certificate: { zh: '受益人证明', en: 'BENEFICIARY’S CERTIFICATE', es: 'CERTIFICADO DEL BENEFICIARIO', fr: 'CERTIFICAT DU BÉNÉFICIAIRE', de: 'BEGÜNSTIGTENBESCHEINIGUNG', ja: '受益者証明書', ko: '수익자 증명서', pt: 'CERTIFICADO DO BENEFICIÁRIO', ru: 'СЕРТИФИКАТ БЕНЕФИЦИАРА' },
};

/** 取单据上某个栏目的翻译；中英双语显示“中文 / English”，缺失时回落英文。 */
export function docLabel(lang: string, key: string): string {
  if (lang === 'zh-en') return `${LABELS.zh[key] ?? key} / ${LABELS.en[key] ?? key}`;
  return LABELS[lang]?.[key] ?? LABELS.en[key] ?? key;
}

/** 取单据大标题的翻译；中英双语显示“中文 / ENGLISH”。 */
export function docTitle(lang: string, typeKey: string): string {
  const t = TITLES[typeKey];
  if (!t) return typeKey;
  if (lang === 'zh-en') return `${t.zh} / ${t.en}`;
  return t[lang] ?? t.en;
}
