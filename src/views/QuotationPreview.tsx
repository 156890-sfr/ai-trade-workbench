import type { QuoteDoc, QuoteItem } from '../types';
import { amountToChineseUpper, daysBetween, fmtDate } from '../utils';

/**
 * 报价单正式版式预览（只用于 quotation 一种单证；其余 17 种仍走 QuoteDetail 的通用预览）。
 * 版式对照外贸文书台原版报价单：公司抬头、居中大标题、四格信息框、卖方/买方两栏、
 * 贸易信息框、产品表、合计、大写金额、备注、盖章与签字、页脚。
 *
 * 绝不编数据：只显示记录里有的内容。
 * - 产品明细只有记录里的 items；PDF 识别导入的记录只有合计一行，就只显示这一行，
 *   以后 Excel 导入补了明细，表里自然出现多行。
 * - 联系人/电话/邮箱、付款方式、交期、起订量、装运港/目的港、唛头、条注：记录里没有就不显示，
 *   绝不照抄目标图里的音箱、数据线、Morgan Lee、Alex Example 等示例内容。
 * - 有效期：记录里只有 validUntil 日期时，用 日期差算出天数（如 30 天）；算不出就显示日期本身。
 * - 备注框只显示 doc.terms（条注）/ doc.remarks；quote.note 是内部导入说明，不印在单据上。
 * - 大写金额按记录合计用 amountToChineseUpper 算出。
 */

interface QuotationPreviewProps {
  doc: QuoteDoc;
  items: QuoteItem[];
  total: number;
  currency: string;
  sellerName: string;
  sellerContact: string;
  buyerName: string;
  buyerContact: string;
  buyerPhone: string;
  buyerEmail: string;
  docNo: string;
  docDate: string;
  validUntil: string;
  title: string;
  lang: string;
  logo?: string | null;
  /** 标题下的副标（报价单 / 形式发票用文书台原句；不传用旧的“对外报价及贸易条件确认”）。 */
  subtitle?: string;
  /** 单据编号栏的标签（形式发票叫“形式发票号”）。 */
  noLabel?: string;
  /** 报价单 / 形式发票预览里不印唛头。 */
  showMarks?: boolean;
}

const LBL: Record<string, { zh: string; en: string }> = {
  sellerSide: { zh: '卖方/我方', en: 'Seller' },
  buyerSide: { zh: '买方/客户', en: 'Buyer' },
  quoteNo: { zh: '报价编号', en: 'Quotation No.' },
  validity: { zh: '有效期', en: 'Validity' },
  tradeInfo: { zh: '贸易信息', en: 'Trade Information' },
  moq: { zh: '起订量', en: 'MOQ' },
  serial: { zh: '序号', en: 'No.' },
  amountWords: { zh: '大写金额 TOTAL AMOUNT', en: 'TOTAL AMOUNT IN WORDS' },
  remarksBox: { zh: '备注', en: 'Remarks' },
  marks: { zh: '唛头', en: 'Shipping Marks' },
  termsBox: { zh: '条注', en: 'Terms' },
  seal: { zh: '盖章处', en: 'Seal' },
  authSign: { zh: '卖方/我方 · 授权签字', en: 'Authorized Signature (Seller)' },
  subtitle: { zh: '对外报价及贸易条件确认', en: 'Quotation & Trade Terms Confirmation' },
};

export default function QuotationPreview(p: QuotationPreviewProps) {
  const zh = p.lang.startsWith('zh');
  const t = (k: keyof typeof LBL) => (zh ? LBL[k].zh : LBL[k].en);
  const subtitle = p.subtitle ?? t('subtitle');
  const noLabel = p.noLabel ?? t('quoteNo');
  const showMarks = p.showMarks ?? true;
  const validityDays = daysBetween(p.docDate, p.validUntil);
  const validityText = validityDays !== null ? `${validityDays} days` : fmtDate(p.validUntil);
  const totalQty = p.items.reduce((s, it) => s + Number(it.qty || 0), 0);

  // 贸易信息：只列记录里有的格子，全空就不显示整个框。
  const tradeCells: { label: string; value: string }[] = [
    { label: zh ? '贸易术语' : 'Trade Term', value: p.doc.tradeTerm ? `${p.doc.tradeTerm}${p.doc.termPlace ? ` ${p.doc.termPlace}` : ''}` : '' },
    { label: zh ? '交期' : 'Lead Time', value: p.doc.leadTime },
    { label: zh ? '付款方式' : 'Payment Terms', value: p.doc.payment },
    { label: t('moq'), value: p.doc.moq },
    { label: zh ? '装运港' : 'Port of Loading', value: p.doc.portLoading },
    { label: zh ? '目的港' : 'Port of Destination', value: p.doc.portDestination },
    { label: zh ? '报价方式' : 'Quotation Method', value: p.doc.quoteMethod },
    { label: zh ? '海运费' : 'Ocean Freight', value: p.doc.oceanFreight },
    { label: zh ? '保险费率' : 'Insurance Rate', value: p.doc.insuranceRate },
  ].filter((c) => c.value);

  const sellerLines = [p.sellerContact, p.doc.sellerPhone, p.doc.sellerEmail].filter(Boolean);
  const buyerLines = [p.buyerContact, p.buyerPhone, p.buyerEmail].filter(Boolean);

  return (
    <div className="print-area card p-8">
      {/* 打印页脚：A4，每页底部右下角“第 X 页 / 共 Y 页”（Chrome @page 边距框实测可用；固定定位元素的 counter 不可用）。 */}
      <style>{`
        @page { size: A4; margin: 12mm 15mm 15mm; @bottom-right { content: "第 " counter(page) " 页 / 共 " counter(pages) " 页"; font-size: 10px; color: #666; } }
        @media print {
          .qp-box, .qp-row { break-inside: avoid; }
          .qp-table thead { display: table-header-group; }
          .qp-table tr { break-inside: avoid; }
        }
      `}</style>

      {/* 抬头：卖方 | 标题 | 单号 */}
      <div className="flex items-start justify-between gap-4">
        <div className="w-64">
          <p className="text-xs text-muted">{t('sellerSide')}</p>
          {p.logo && <img src={p.logo} alt="logo" className="mb-1 max-h-12 max-w-40 object-contain" />}
          <p className="text-base font-extrabold leading-snug">{p.sellerName}</p>
          {p.doc.sellerAddress && <p className="mt-0.5 text-xs text-muted">{p.doc.sellerAddress}</p>}
          {sellerLines.length > 0 && (
            <p className="mt-0.5 text-xs text-muted">{sellerLines.join(' · ')}</p>
          )}
        </div>
        <div className="text-center">
          <p className="whitespace-nowrap text-3xl font-extrabold tracking-[0.2em]">{p.title}</p>
          <p className="mt-1 whitespace-nowrap text-xs text-muted">{subtitle}</p>
        </div>
        <div className="w-64 text-right">
          <p className="text-xs text-muted">{noLabel}</p>
          <p className="font-mono text-base font-bold">{p.docNo}</p>
          <p className="mt-1 text-xs text-muted">{zh ? '日期' : 'Date'}：{p.docDate}</p>
        </div>
      </div>

      {/* 四格信息框 */}
      <div className="mt-5 grid grid-cols-4 gap-0">
        {[
          { label: noLabel, value: p.docNo },
          { label: zh ? '日期' : 'Date', value: p.docDate },
          { label: t('validity'), value: validityText },
          { label: zh ? '币种' : 'Currency', value: p.currency },
        ].map((c) => (
          <div key={c.label} className="border border-neutral-800 px-3 py-2">
            <p className="text-xs text-muted">{c.label}</p>
            <p className="mt-0.5 break-words text-sm font-bold">{c.value}</p>
          </div>
        ))}
      </div>

      {/* 卖方 / 买方 */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="qp-box border border-neutral-800">
          <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('sellerSide')}</p>
          <div className="px-3 py-2 text-sm">
            <p className="font-bold">{p.sellerName}</p>
            {p.doc.sellerAddress && <p className="mt-0.5 text-muted">{p.doc.sellerAddress}</p>}
            {sellerLines.length > 0 && <p className="mt-0.5 text-muted">{sellerLines.join(' · ')}</p>}
            {p.doc.sellerTax && <p className="mt-0.5 text-muted">{zh ? '税号' : 'Tax No.'}：{p.doc.sellerTax}</p>}
          </div>
        </div>
        <div className="qp-box border border-neutral-800">
          <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('buyerSide')}</p>
          <div className="px-3 py-2 text-sm">
            <p className="font-bold">{p.buyerName}</p>
            {p.doc.buyerAddress && <p className="mt-0.5 text-muted">{p.doc.buyerAddress}</p>}
            {buyerLines.length > 0 && <p className="mt-0.5 text-muted">{buyerLines.join(' · ')}</p>}
            {p.doc.buyerTax && <p className="mt-0.5 text-muted">{zh ? '税号' : 'Tax No.'}：{p.doc.buyerTax}</p>}
          </div>
        </div>
      </div>

      {/* 贸易信息（只显示记录里有的格子） */}
      {tradeCells.length > 0 && (
        <div className="qp-box mt-4 border border-neutral-800">
          <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('tradeInfo')}</p>
          <div className="grid gap-0 sm:grid-cols-2">
            {tradeCells.map((c) => (
              <div key={c.label} className="border border-neutral-300 px-3 py-2">
                <p className="text-xs text-muted">{c.label}</p>
                <p className="mt-0.5 text-sm font-bold">{c.value}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 产品表 */}
      <table className="qp-table mt-4 w-full border-collapse text-sm">
        <thead>
          <tr className="bg-neutral-900 text-white">
            <th className="border border-neutral-800 px-3 py-2 text-left">{t('serial')}</th>
            <th className="border border-neutral-800 px-3 py-2 text-left">{zh ? '品名' : 'Product'}</th>
            <th className="border border-neutral-800 px-3 py-2 text-left">{zh ? '规格型号' : 'Specification'}</th>
            <th className="border border-neutral-800 px-3 py-2 text-right">{zh ? '数量' : 'Qty'}</th>
            <th className="border border-neutral-800 px-3 py-2 text-right">{zh ? '单位' : 'Unit'}</th>
            <th className="border border-neutral-800 px-3 py-2 text-right">{zh ? '单价' : 'Unit Price'} ({p.currency})</th>
            <th className="border border-neutral-800 px-3 py-2 text-right">{zh ? '金额' : 'Amount'} ({p.currency})</th>
          </tr>
        </thead>
        <tbody>
          {p.items.map((it, i) => (
            <tr key={i} className="qp-row">
              <td className="border border-line px-3 py-2 text-center">{i + 1}</td>
              <td className="border border-line px-3 py-2">{it.name}</td>
              <td className="border border-line px-3 py-2">{it.spec || '—'}</td>
              <td className="border border-line px-3 py-2 text-right">{Number(it.qty || 0).toLocaleString()}</td>
              <td className="border border-line px-3 py-2 text-right">{it.unit}</td>
              <td className="border border-line px-3 py-2 text-right">{Number(it.unitPrice || 0).toLocaleString()}</td>
              <td className="border border-line px-3 py-2 text-right">{(Number(it.qty || 0) * Number(it.unitPrice || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
          ))}
          <tr className="qp-row font-bold">
            <td className="border border-line px-3 py-2 text-right" colSpan={3}>{zh ? '合计 TOTAL' : 'TOTAL'}</td>
            <td className="border border-line px-3 py-2 text-right">{totalQty.toLocaleString()}</td>
            <td className="border border-line px-3 py-2" />
            <td className="border border-line px-3 py-2" />
            <td className="border border-line px-3 py-2 text-right">{p.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        </tbody>
      </table>

      {/* 大写金额 */}
      {p.total > 0 && (
        <div className="qp-box mt-4 border-l-4 border-neutral-900 bg-neutral-50 px-4 py-3">
          <p className="text-sm font-bold">{t('amountWords')}</p>
          <p className="mt-1 text-base font-bold">{amountToChineseUpper(p.total, p.currency)}</p>
        </div>
      )}

      {/* 备注（只显示记录里的条注/备注；唛头只在 showMarks 时印；内部导入说明不印） */}
      {(p.doc.terms || p.doc.remarks || (showMarks && p.doc.shippingMarks)) && (
        <div className="qp-box mt-4 border border-neutral-800">
          <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('remarksBox')}</p>
          <div className="space-y-2 px-3 py-2 text-sm">
            {showMarks && p.doc.shippingMarks && (
              <div className="border border-neutral-300 px-3 py-2">
                <p className="text-xs font-bold text-muted">{t('marks')}</p>
                <p className="mt-0.5 whitespace-pre-wrap">{p.doc.shippingMarks}</p>
              </div>
            )}
            {p.doc.terms && (
              <div className="border border-neutral-300 px-3 py-2">
                <p className="text-xs font-bold text-muted">{t('termsBox')}</p>
                <p className="mt-0.5 whitespace-pre-wrap">{p.doc.terms}</p>
              </div>
            )}
            {p.doc.remarks && (
              <div className="border border-neutral-300 px-3 py-2">
                <p className="text-xs font-bold text-muted">{t('remarksBox')}</p>
                <p className="mt-0.5 whitespace-pre-wrap">{p.doc.remarks}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 盖章与签字 */}
      <div className="qp-box mt-6 flex flex-col items-end gap-1">
        <div className="qp-seal flex h-24 w-36 items-center justify-center border border-dashed border-neutral-400 text-xs text-muted">
          {p.doc.showSeal === 'yes' && p.doc.sellerSeal ? (
            <img src={p.doc.sellerSeal} alt="seal" className="max-h-20 max-w-32 object-contain" />
          ) : (
            t('seal')
          )}
        </div>
        <p className="mt-2 text-sm font-bold">{t('authSign')}</p>
        <p className="text-sm">___________________</p>
        <p className="text-xs text-muted">{p.sellerName} · {p.docDate}</p>
      </div>

      {/* 页脚（屏显）：编号；打印页码由 @page 边距框出 */}
      <div className="mt-8 flex justify-between border-t border-line pt-3 text-xs text-muted">
        <span>{p.docNo}</span>
        <span>{p.title}</span>
      </div>
    </div>
  );
}
