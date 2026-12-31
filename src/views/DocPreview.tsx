import type { QuoteDoc, QuoteItem } from '../types';
import { DOC_EXTRA_SECTIONS } from '../docFields';
import { docLabel } from '../docLang';
import { amountToChineseUpper, fmtDate } from '../utils';
import { packingSummary, fobCalc, GENERIC_CERT_TYPES, DOC_TRANSPORT_NOTE } from '../docTypeConfig';

/**
 * 按单证类型区分的正式预览（报价单 / 形式发票仍走 QuotationPreview）。
 * 版式对照外贸文书台原版：公司抬头、居中大标题、副标、单据信息格、卖方/买方、
 * 货物表、合计、大写金额、唛头、银行信息、备注、出口方授权、页脚。
 * 多页单证（销售合同 3 页、正式发票/装箱单/发票装箱单/装运通知/FOB 表单 2 页）
 * 用分页符分开，打印时自然分页。
 *
 * 绝不编数据：只显示记录里有的内容，没有就不显示那一格。
 */

interface DocPreviewProps {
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
  subtitle: string;
  lang: string;
  logo?: string | null;
  docType: string;
}

type GCol =
  | 'serial' | 'name' | 'spec' | 'hsCode' | 'qty' | 'unit' | 'unitPrice' | 'amount'
  | 'packages' | 'netWeight' | 'grossWeight' | 'volume' | 'costUnitPrice' | 'costAmount';

const fmt2 = (n: number) =>
  n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtNum = (n: number) => Number(n || 0).toLocaleString();
const fmtVol = (n: number) =>
  Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 3 });

export default function DocPreview(p: DocPreviewProps) {
  const zh = p.lang.startsWith('zh');
  const t = (k: string) => docLabel(p.lang, k);
  const sellerLines = [p.sellerContact, p.doc.sellerPhone, p.doc.sellerEmail].filter(Boolean);
  const buyerLines = [p.buyerContact, p.buyerPhone, p.buyerEmail].filter(Boolean);
  const packSum = packingSummary(p.doc, p.items);
  const fob = fobCalc(p.items, p.doc);
  const extraSections = DOC_EXTRA_SECTIONS[p.docType] ?? [];
  /** 通用单证（8 种）：文书台里预览不印银行/条款/备注，特有文字在“运输与付款”框里。 */
  const isGenericCert = GENERIC_CERT_TYPES.includes(p.docType);

  /** 抬头：卖方 | 标题+副标 | 单号+日期（FOB 表单不印 Logo）。 */
  function Header({ showLogo = true }: { showLogo?: boolean }) {
    return (
      <div className="flex items-start justify-between gap-4">
        <div className="w-64">
          <p className="text-xs text-muted">{t('seller')}</p>
          {showLogo && p.logo && <img src={p.logo} alt="logo" className="mb-1 max-h-12 max-w-40 object-contain" />}
          <p className="text-base font-extrabold leading-snug">{p.sellerName}</p>
          {p.doc.sellerAddress && <p className="mt-0.5 text-xs text-muted">{p.doc.sellerAddress}</p>}
          {sellerLines.length > 0 && (
            <p className="mt-0.5 text-xs text-muted">{sellerLines.join(' · ')}</p>
          )}
        </div>
        <div className="text-center">
          <p className="whitespace-nowrap text-3xl font-extrabold tracking-[0.2em]">{p.title}</p>
          {p.subtitle && <p className="mt-1 whitespace-nowrap text-xs text-muted">{p.subtitle}</p>}
        </div>
        <div className="w-64 text-right">
          <p className="text-xs text-muted">{t('docNo')}</p>
          <p className="font-mono text-base font-bold">{p.docNo}</p>
          <p className="mt-1 text-xs text-muted">{t('date')}：{p.docDate}</p>
        </div>
      </div>
    );
  }

  /** 单据信息格：只显示有值的格子。 */
  function InfoGrid({ cells }: { cells: { label: string; value: string }[] }) {
    const filled = cells.filter((c) => c.value);
    if (!filled.length) return null;
    return (
      <div className="qp-box mt-4 grid gap-0 sm:grid-cols-2">
        {filled.map((c) => (
          <div key={c.label} className="border border-neutral-300 px-3 py-2">
            <p className="text-xs text-muted">{c.label}</p>
            <p className="mt-0.5 break-words text-sm font-bold">{c.value}</p>
          </div>
        ))}
      </div>
    );
  }

  /** 卖方 / 买方两栏（装运通知：发件方 / 致；订舱委托书：发货人 / 收货人）。 */
  function Parties({ sellerTitle, buyerTitle, showBuyerTax = true }: {
    sellerTitle?: string; buyerTitle?: string; showBuyerTax?: boolean;
  }) {
    return (
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="qp-box border border-neutral-800">
          <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{sellerTitle ?? t('seller')}</p>
          <div className="px-3 py-2 text-sm">
            <p className="font-bold">{p.sellerName}</p>
            {p.doc.sellerAddress && <p className="mt-0.5 text-muted">{p.doc.sellerAddress}</p>}
            {sellerLines.length > 0 && <p className="mt-0.5 text-muted">{sellerLines.join(' · ')}</p>}
            {p.doc.sellerTax && <p className="mt-0.5 text-muted">{t('taxNo')}：{p.doc.sellerTax}</p>}
          </div>
        </div>
        <div className="qp-box border border-neutral-800">
          <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{buyerTitle ?? t('buyer')}</p>
          <div className="px-3 py-2 text-sm">
            <p className="font-bold">{p.buyerName}</p>
            {p.doc.buyerAddress && <p className="mt-0.5 text-muted">{p.doc.buyerAddress}</p>}
            {buyerLines.length > 0 && <p className="mt-0.5 text-muted">{buyerLines.join(' · ')}</p>}
            {showBuyerTax && p.doc.buyerTax && <p className="mt-0.5 text-muted">{t('taxNo')}：{p.doc.buyerTax}</p>}
          </div>
        </div>
      </div>
    );
  }

  function colLabel(c: GCol): string {
    switch (c) {
      case 'serial': return zh ? '序号' : 'No.';
      case 'name': return t('product');
      case 'spec': return t('specification');
      case 'hsCode': return t('hsCode');
      case 'qty': return t('qty');
      case 'unit': return t('unit');
      case 'unitPrice': return `${t('unitPrice')} (${p.currency})`;
      case 'amount': return `${t('amount')} (${p.currency})`;
      case 'packages': return t('packages');
      case 'netWeight': return `${t('netWeight')} (kg)`;
      case 'grossWeight': return `${t('grossWeight')} (kg)`;
      case 'volume': return `${t('volume')} (m³)`;
      case 'costUnitPrice': return `${t('costUnitPrice')} (CNY)`;
      case 'costAmount': return `${t('costTotal')} (CNY)`;
      default: return c;
    }
  }

  function colValue(it: QuoteItem, c: GCol): { text: string; right?: boolean } {
    switch (c) {
      case 'name': return { text: it.name };
      case 'spec': return { text: it.spec || '—' };
      case 'hsCode': return { text: it.hsCode || '—' };
      case 'qty': return { text: fmtNum(it.qty), right: true };
      case 'unit': return { text: it.unit, right: true };
      case 'unitPrice': return { text: fmtNum(it.unitPrice), right: true };
      case 'amount': return { text: fmt2(Number(it.qty || 0) * Number(it.unitPrice || 0)), right: true };
      case 'packages': return { text: it.packages != null ? fmtNum(it.packages) : '—', right: true };
      case 'netWeight': return { text: it.netWeight != null ? fmtNum(it.netWeight) : '—', right: true };
      case 'grossWeight': return { text: it.grossWeight != null ? fmtNum(it.grossWeight) : '—', right: true };
      case 'volume': return { text: it.volume != null ? fmtVol(it.volume) : '—', right: true };
      case 'costUnitPrice': return { text: fmtNum(it.unitPrice), right: true };
      case 'costAmount': return { text: fmt2(Number(it.qty || 0) * Number(it.unitPrice || 0)), right: true };
      default: return { text: '' };
    }
  }

  /** 货物表。totalValue 不传时不显示合计行；totalLabel 不传时叫“合计”。 */
  function GoodsTable({ cols, totalValue, totalCurrency, totalLabel }: {
    cols: GCol[]; totalValue?: number; totalCurrency?: string; totalLabel?: string;
  }) {
    const full: GCol[] = ['serial', ...cols];
    return (
      <table className="qp-table mt-4 w-full border-collapse text-sm">
        <thead>
          <tr className="bg-neutral-900 text-white">
            {full.map((c) => (
              <th key={c} className={`border border-neutral-800 px-3 py-2 ${c === 'serial' || c === 'name' || c === 'spec' || c === 'hsCode' ? 'text-left' : 'text-right'}`}>
                {colLabel(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {p.items.map((it, i) => (
            <tr key={i} className="qp-row">
              <td className="border border-line px-3 py-2 text-center">{i + 1}</td>
              {cols.map((c) => {
                const v = colValue(it, c);
                return (
                  <td key={c} className={`border border-line px-3 py-2 ${v.right ? 'text-right' : ''}`}>{v.text}</td>
                );
              })}
            </tr>
          ))}
          {totalValue !== undefined && (() => {
            // 合计值落在金额列正下方（金额列不一定是最后一列，如报关单、发票装箱单）。
            const amountIdx = Math.max(0, full.findIndex((c) => c === 'amount' || c === 'costAmount'));
            const after = full.length - amountIdx - 1;
            const totalQty = p.items.reduce((s, it) => s + Number(it.qty || 0), 0);
            return (
              <tr className="qp-row font-bold">
                <td className="border border-line px-3 py-2 text-right" colSpan={amountIdx}>
                  {totalLabel ?? t('total')}
                  {cols.includes('qty') ? ` · ${t('qty')} ${totalQty.toLocaleString()}` : ''}
                </td>
                <td className="border border-line px-3 py-2 text-right">
                  {fmt2(totalValue)}{totalCurrency ? ` ${totalCurrency}` : ''}
                </td>
                {after > 0 && <td className="border border-line px-3 py-2" colSpan={after} />}
              </tr>
            );
          })()}
        </tbody>
      </table>
    );
  }

  /** 装箱合计行（总件数 / 总净重 / 总毛重 / 总体积）。 */
  function PackingTotalsLine() {
    const parts: string[] = [];
    if (packSum.pieces > 0) parts.push(`${t('totalPieces')} ${packSum.pieces.toLocaleString()}`);
    if (packSum.net > 0) parts.push(`${t('totalNet')} ${packSum.net.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg`);
    if (packSum.gross > 0) parts.push(`${t('totalGross')} ${packSum.gross.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg`);
    if (packSum.volume > 0) parts.push(`${t('totalVolume')} ${packSum.volume.toLocaleString(undefined, { maximumFractionDigits: 2 })} m³`);
    if (!parts.length) return null;
    return <p className="mt-3 text-sm font-bold">{parts.join(' · ')}</p>;
  }

  function AmountWords({ value, currency }: { value: number; currency: string }) {
    if (!(value > 0)) return null;
    return (
      <div className="qp-box mt-4 border-l-4 border-neutral-900 bg-neutral-50 px-4 py-3">
        <p className="text-sm font-bold">{zh ? '大写金额 TOTAL AMOUNT' : 'TOTAL AMOUNT IN WORDS'}</p>
        <p className="mt-1 text-base font-bold">{amountToChineseUpper(value, currency)}</p>
      </div>
    );
  }

  function MarksBox() {
    if (!p.doc.shippingMarks) return null;
    return (
      <div className="qp-box mt-4 border border-neutral-800">
        <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('marks')}</p>
        <p className="whitespace-pre-wrap px-3 py-2 text-sm">{p.doc.shippingMarks}</p>
      </div>
    );
  }

  function BankBox() {
    if (!p.doc.bankName && !p.doc.bankAccount && !p.doc.bankSwift) return null;
    return (
      <div className="qp-box mt-4 text-sm">
        <p className="font-bold">{t('bankDetails')}</p>
        {p.doc.bankName && <p className="mt-1 text-muted">{t('bankName')}：{p.doc.bankName}</p>}
        {p.doc.bankAddress && <p className="text-muted">{t('bankAddress')}：{p.doc.bankAddress}</p>}
        {p.doc.bankAccount && <p className="text-muted">{t('bankAccount')}：{p.doc.bankAccount}</p>}
        {p.doc.bankSwift && <p className="text-muted">{t('swift')}：{p.doc.bankSwift}</p>}
      </div>
    );
  }

  function RemarksBox() {
    if (!p.doc.remarks) return null;
    return (
      <div className="qp-box mt-4 border border-neutral-800">
        <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('remarks')}</p>
        <p className="whitespace-pre-wrap px-3 py-2 text-sm">{p.doc.remarks}</p>
      </div>
    );
  }

  function TermsBox() {
    if (!p.doc.terms) return null;
    return (
      <div className="qp-box mt-4 border border-neutral-800">
        <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('terms')}</p>
        <p className="whitespace-pre-wrap px-3 py-2 text-sm">{p.doc.terms}</p>
      </div>
    );
  }

  /** 出口方授权（盖章 + 签字；FOB 表单不设印章区）。 */
  function AuthBlock({ showSeal = true, buyerSign = true }: { showSeal?: boolean; buyerSign?: boolean }) {
    return (
      <div className="qp-box mt-6 flex flex-col items-end gap-1">
        {showSeal && (
          <div className="qp-seal flex h-24 w-36 items-center justify-center border border-dashed border-neutral-400 text-xs text-muted">
            {p.doc.showSeal === 'yes' && p.doc.sellerSeal ? (
              <img src={p.doc.sellerSeal} alt="seal" className="max-h-20 max-w-32 object-contain" />
            ) : (
              zh ? '盖章处' : 'Seal'
            )}
          </div>
        )}
        <p className="mt-2 text-sm font-bold">{t('authSign')}</p>
        <p className="text-sm">___________________</p>
        <p className="text-xs text-muted">{p.sellerName} · {p.docDate}</p>
        {buyerSign && (
          <p className="mt-4 text-sm">{t('buyerSign')}：___________________<span className="text-xs text-muted"> {p.buyerName}</span></p>
        )}
      </div>
    );
  }

  function Footer() {
    return (
      <div className="mt-8 flex justify-between border-t border-line pt-3 text-xs text-muted">
        <span>{p.docNo}</span>
        <span>{p.title}</span>
      </div>
    );
  }

  function PageBreak({ n }: { n: number }) {
    return (
      <div className="qp-page-break my-6 border-t-2 border-dashed border-neutral-300 pt-2 text-center text-xs text-muted print:m-0 print:border-0 print:p-0">
        <span className="print:hidden">— {zh ? `第 ${n} 页` : `Page ${n}`} —</span>
      </div>
    );
  }

  /** 贸易信息小格（运输与付款：只列记录里有的；通用单证再加文书台那句特有文字）。 */
  function TradeBox() {
    const cells: { label: string; value: string }[] = [
      { label: t('tradeTerm'), value: p.doc.tradeTerm ? `${p.doc.tradeTerm}${p.doc.termPlace ? ` ${p.doc.termPlace}` : ''}` : '' },
      { label: t('payment'), value: p.doc.payment },
      { label: t('leadTime'), value: p.doc.leadTime },
      { label: t('portLoading'), value: p.doc.portLoading },
      { label: t('portDestination'), value: p.doc.portDestination },
    ].filter((c) => c.value);
    const note = isGenericCert ? (DOC_TRANSPORT_NOTE[p.docType] ?? []) : [];
    if (!cells.length && !note.length) return null;
    return (
      <div className="qp-box mt-4 border border-neutral-800">
        <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{zh ? '运输与付款' : 'Shipment & Payment'}</p>
        {cells.length > 0 && (
          <div className="grid gap-0 sm:grid-cols-2">
            {cells.map((c) => (
              <div key={c.label} className="border border-neutral-300 px-3 py-2">
                <p className="text-xs text-muted">{c.label}</p>
                <p className="mt-0.5 text-sm font-bold">{c.value}</p>
              </div>
            ))}
          </div>
        )}
        {note.map((line) => (
          <p key={line} className="border-t border-neutral-300 px-3 py-2 text-sm">{line}</p>
        ))}
      </div>
    );
  }

  const body = (() => {
    switch (p.docType) {
      case 'sales_contract':
        return (
          <>
            <Header />
            <InfoGrid cells={[
              { label: zh ? '合同编号' : t('docNo'), value: p.docNo },
              { label: t('date'), value: p.docDate },
              { label: t('currency'), value: p.currency },
              { label: t('poNo'), value: p.doc.poNo },
            ]} />
            <Parties />
            <TradeBox />
            <GoodsTable cols={['name', 'spec', 'qty', 'unit', 'unitPrice', 'amount']} totalValue={p.total} totalCurrency={p.currency} />
            <AmountWords value={p.total} currency={p.currency} />
            <PageBreak n={2} />
            <div className="qp-box border border-neutral-800">
              <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('contractTerms')}</p>
              <p className="whitespace-pre-wrap px-3 py-2 text-sm leading-relaxed">
                {p.doc.contractTerms || '—'}
              </p>
            </div>
            <PageBreak n={3} />
            <div className="qp-box mt-2 border border-neutral-800">
              <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{zh ? '签署页' : 'Signatures'}</p>
              <div className="grid gap-6 px-3 py-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-bold">{t('seller')}：{p.sellerName}</p>
                  {p.doc.showSeal === 'yes' && p.doc.sellerSeal && (
                    <img src={p.doc.sellerSeal} alt="seal" className="my-2 max-h-16 max-w-32 object-contain" />
                  )}
                  <p className="mt-6">___________________</p>
                  <p className="mt-1 text-xs text-muted">{zh ? '卖方签字盖章' : 'Seller’s signature & seal'}</p>
                  {p.doc.signPlace && <p className="mt-1 text-xs text-muted">{t('signPlace')}：{p.doc.signPlace}</p>}
                  <p className="mt-1 text-xs text-muted">{t('date')}：{p.docDate}</p>
                </div>
                <div>
                  <p className="font-bold">{t('buyer')}：{p.buyerName}</p>
                  <p className="mt-6">___________________</p>
                  <p className="mt-1 text-xs text-muted">{zh ? '买方签字盖章' : 'Buyer’s signature & seal'}</p>
                  <p className="mt-1 text-xs text-muted">{t('date')}：{p.docDate}</p>
                </div>
              </div>
              <p className="border-t border-neutral-300 px-3 py-2 text-xs text-muted">{t('docNo')}：{p.docNo}</p>
            </div>
          </>
        );
      case 'commercial_invoice':
        return (
          <>
            <Header />
            <InfoGrid cells={[
              { label: t('docNo'), value: p.docNo },
              { label: t('date'), value: p.docDate },
              { label: t('invoiceNo'), value: p.doc.invoiceNo },
              { label: t('contractNo'), value: p.doc.contractNo },
              { label: t('tradeTerm'), value: p.doc.tradeTerm ? `${p.doc.tradeTerm}${p.doc.termPlace ? ` ${p.doc.termPlace}` : ''}` : '' },
              { label: t('payment'), value: p.doc.payment },
              { label: t('transportMethod'), value: p.doc.transportMethod },
              { label: t('vesselVoyage'), value: p.doc.vesselVoyage },
              { label: t('blNo'), value: p.doc.blNo },
              { label: t('sailDate'), value: p.doc.sailDate },
            ]} />
            <Parties />
            <GoodsTable cols={['name', 'spec', 'hsCode', 'qty', 'unit', 'unitPrice', 'amount']} totalValue={p.total} totalCurrency={p.currency} />
            <AmountWords value={p.total} currency={p.currency} />
            <PageBreak n={2} />
            <MarksBox />
            <BankBox />
            <RemarksBox />
            <AuthBlock />
          </>
        );
      case 'packing_list':
        return (
          <>
            <Header />
            <InfoGrid cells={[
              { label: t('docNo'), value: p.docNo },
              { label: t('date'), value: p.docDate },
              { label: t('invoiceNo'), value: p.doc.invoiceNo },
              { label: t('tradeTerm'), value: p.doc.tradeTerm ? `${p.doc.tradeTerm}${p.doc.termPlace ? ` ${p.doc.termPlace}` : ''}` : '' },
              { label: t('portLoading'), value: p.doc.portLoading },
              { label: t('portDestination'), value: p.doc.portDestination },
              { label: t('containerNo'), value: p.doc.containerNo },
              { label: t('sealNo'), value: p.doc.sealNo },
            ]} />
            <Parties />
            <GoodsTable cols={['name', 'spec', 'qty', 'unit', 'packages', 'netWeight', 'grossWeight', 'volume']} />
            <PackingTotalsLine />
            <PageBreak n={2} />
            <MarksBox />
            <RemarksBox />
            <AuthBlock />
          </>
        );
      case 'invoice_packing_list':
        return (
          <>
            <Header />
            <InfoGrid cells={[
              { label: t('docNo'), value: p.docNo },
              { label: t('date'), value: p.docDate },
              { label: t('invoiceNo'), value: p.doc.invoiceNo },
              { label: t('contractNo'), value: p.doc.contractNo },
              { label: t('tradeTerm'), value: p.doc.tradeTerm ? `${p.doc.tradeTerm}${p.doc.termPlace ? ` ${p.doc.termPlace}` : ''}` : '' },
              { label: t('payment'), value: p.doc.payment },
              { label: t('transportMethod'), value: p.doc.transportMethod },
              { label: t('vesselVoyage'), value: p.doc.vesselVoyage },
              { label: t('blNo'), value: p.doc.blNo },
              { label: t('sailDate'), value: p.doc.sailDate },
              { label: t('portLoading'), value: p.doc.portLoading },
              { label: t('portDestination'), value: p.doc.portDestination },
              { label: t('containerNo'), value: p.doc.containerNo },
              { label: t('sealNo'), value: p.doc.sealNo },
            ]} />
            <Parties />
            <GoodsTable cols={['name', 'spec', 'hsCode', 'qty', 'unit', 'unitPrice', 'amount', 'packages', 'netWeight', 'grossWeight', 'volume']} totalValue={p.total} totalCurrency={p.currency} />
            <AmountWords value={p.total} currency={p.currency} />
            <PageBreak n={2} />
            <MarksBox />
            <BankBox />
            <RemarksBox />
            <AuthBlock />
          </>
        );
      case 'booking_note':
        return (
          <>
            <Header />
            <InfoGrid cells={[
              { label: t('docNo'), value: p.docNo },
              { label: t('date'), value: p.docDate },
              { label: t('forwarder'), value: [p.doc.forwarderName, p.doc.forwarderContact, p.doc.forwarderPhone, p.doc.forwarderEmail].filter(Boolean).join(' · ') },
              { label: t('seller'), value: p.sellerName },
              { label: t('buyer'), value: p.buyerName },
              { label: t('portLoading'), value: p.doc.portLoading },
              { label: t('portDestination'), value: p.doc.portDestination },
            ]} />
            <GoodsTable cols={['name', 'spec', 'hsCode', 'packages', 'netWeight', 'grossWeight', 'volume']} />
            <PackingTotalsLine />
            <div className="qp-box mt-4 border border-neutral-800">
              <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('bookingInfo')}</p>
              <div className="grid gap-0 sm:grid-cols-2">
                {[
                  { label: t('destCountry'), value: p.doc.destCountry },
                  { label: zh ? '柜型柜量' : 'Container', value: [p.doc.containerType, p.doc.containerQty].filter(Boolean).join(' × ') },
                  { label: t('expectedSailDate'), value: p.doc.expectedSailDate },
                  { label: t('freightTerms'), value: p.doc.freightTerms },
                  { label: t('blType'), value: p.doc.blType },
                ].filter((c) => c.value).map((c) => (
                  <div key={c.label} className="border border-neutral-300 px-3 py-2">
                    <p className="text-xs text-muted">{c.label}</p>
                    <p className="mt-0.5 text-sm font-bold">{c.value}</p>
                  </div>
                ))}
              </div>
            </div>
            <AuthBlock />
          </>
        );
      case 'shipping_advice':
        return (
          <>
            <Header />
            <Parties sellerTitle={t('from')} buyerTitle={t('to')} />
            <p className="mt-4 text-sm leading-relaxed">
              {zh ? '敬启者：兹通知贵方，下列货物已按合同 / 信用证要求装运，详情如下。' : 'Dear Sirs: Please be advised that the following goods have been shipped as per the contract / L/C requirements. Details are as follows.'}
            </p>
            <InfoGrid cells={[
              { label: t('contractNo'), value: p.doc.contractNo },
              { label: t('vesselVoyage'), value: p.doc.vesselVoyage },
              { label: t('blNo'), value: p.doc.blNo },
              { label: t('containerNo'), value: p.doc.containerNo },
              { label: t('sealNo'), value: p.doc.sealNo },
              { label: t('sailDate'), value: p.doc.sailDate },
              { label: t('eta'), value: p.doc.eta },
              { label: t('portLoading'), value: p.doc.portLoading },
              { label: t('portDestination'), value: p.doc.portDestination },
            ]} />
            <GoodsTable cols={['name', 'spec', 'packages', 'netWeight', 'grossWeight', 'volume']} />
            <PackingTotalsLine />
            <PageBreak n={2} />
            <RemarksBox />
            <AuthBlock />
          </>
        );
      case 'customs_declaration':
        return (
          <>
            <Header />
            <div className="qp-box mt-4 grid gap-0 sm:grid-cols-2">
              {[
                { label: t('preEntryNo'), value: p.doc.preEntryNo },
                { label: t('declareDate'), value: p.doc.declareDate },
                { label: t('contractAgreementNo'), value: p.doc.contractAgreementNo },
                { label: t('tradeMethod'), value: p.doc.tradeMethod },
                { label: t('exemptionNature'), value: p.doc.exemptionNature },
                { label: t('dutyRate'), value: p.doc.dutyRate },
                { label: t('supervisionMethod'), value: p.doc.supervisionMethod },
                { label: t('transportMethod'), value: p.doc.transportMethod },
                { label: t('vessel'), value: p.doc.vessel },
                { label: t('voyageNo'), value: p.doc.voyageNo },
                { label: t('blNo'), value: p.doc.blNo },
                { label: t('originCountry'), value: p.doc.originCountry },
                { label: t('destinationCountry'), value: p.doc.destCountry },
                { label: t('portDestination'), value: p.doc.portDestination },
                { label: t('dealMethod'), value: p.doc.dealMethod },
                { label: t('freightFee'), value: p.doc.freightFee },
                { label: t('premiumFee'), value: p.doc.premiumFee },
                { label: t('miscFee'), value: p.doc.miscFee },
              ].filter((c) => c.value).map((c) => (
                <div key={c.label} className="border border-neutral-300 px-3 py-2">
                  <p className="text-xs text-muted">{c.label}</p>
                  <p className="mt-0.5 break-words text-sm font-bold">{c.value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="qp-box border border-neutral-800">
                <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{zh ? '境内发货人' : 'Domestic Shipper'}</p>
                <div className="px-3 py-2 text-sm">
                  <p className="font-bold">{p.sellerName}</p>
                  {p.doc.sellerCreditCode && <p className="mt-0.5 text-muted">{zh ? '统一社会信用代码' : 'Unified Social Credit Code'}：{p.doc.sellerCreditCode}</p>}
                  {p.doc.sellerAddress && <p className="mt-0.5 text-muted">{p.doc.sellerAddress}</p>}
                  {sellerLines.length > 0 && <p className="mt-0.5 text-muted">{sellerLines.join(' · ')}</p>}
                </div>
              </div>
              <div className="qp-box border border-neutral-800">
                <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{zh ? '境外收货人' : 'Overseas Consignee'}</p>
                <div className="px-3 py-2 text-sm">
                  <p className="font-bold">{p.buyerName}</p>
                  {p.doc.buyerAddress && <p className="mt-0.5 text-muted">{p.doc.buyerAddress}</p>}
                  {buyerLines.length > 0 && <p className="mt-0.5 text-muted">{buyerLines.join(' · ')}</p>}
                </div>
              </div>
            </div>
            <GoodsTable cols={['name', 'spec', 'hsCode', 'qty', 'unit', 'unitPrice', 'amount', 'packages', 'grossWeight']} totalValue={p.total} totalCurrency={p.currency} />
            <AuthBlock />
          </>
        );
      case 'fob_sheet':
        return (
          <>
            <Header showLogo={false} />
            <InfoGrid cells={[
              { label: t('docNo'), value: p.docNo },
              { label: t('date'), value: p.docDate },
              { label: t('currency'), value: p.currency },
              { label: t('poNo'), value: p.doc.poNo },
              { label: t('seller'), value: p.sellerName },
              { label: t('buyer'), value: p.buyerName },
            ]} />
            <GoodsTable cols={['name', 'spec', 'qty', 'unit', 'costUnitPrice', 'costAmount']} totalValue={fob.totalCost} totalCurrency="CNY" totalLabel={zh ? '总成本' : 'Total Cost'} />
            <PageBreak n={2} />
            <div className="qp-box mt-2 border border-neutral-800">
              <p className="border-b border-neutral-800 bg-neutral-100 px-3 py-1.5 text-sm font-bold">{t('fobSummary')}</p>
              <div className="grid gap-0 sm:grid-cols-2">
                {[
                  { label: t('exchangeRate'), value: p.doc.exchangeRate },
                  { label: t('rebateRate'), value: p.doc.rebateRate },
                  { label: t('domesticFee'), value: p.doc.domesticFeeCny ? `${fmtNum(Number(p.doc.domesticFeeCny))} CNY` : '' },
                  { label: t('intlFreight'), value: p.doc.intlFreightCny ? `${fmtNum(Number(p.doc.intlFreightCny))} CNY` : '' },
                  { label: t('oceanInsurance'), value: p.doc.oceanInsuranceCny ? `${fmtNum(Number(p.doc.oceanInsuranceCny))} CNY` : '' },
                  { label: t('profitRate'), value: p.doc.profitRate },
                  { label: t('miscFee'), value: p.doc.miscFeeCny ? `${fmtNum(Number(p.doc.miscFeeCny))} CNY` : '' },
                  { label: t('fobUnitPrice'), value: fob.fobUnit > 0 ? `${fmt2(fob.fobUnit)} USD` : '' },
                  { label: t('fobTotal'), value: fob.fobTotal > 0 ? `${fmt2(fob.fobTotal)} USD` : '' },
                ].filter((c) => c.value).map((c) => (
                  <div key={c.label} className="border border-neutral-300 px-3 py-2">
                    <p className="text-xs text-muted">{c.label}</p>
                    <p className="mt-0.5 text-sm font-bold">{c.value}</p>
                  </div>
                ))}
              </div>
              <p className="border-t border-neutral-300 px-3 py-2 text-xs text-muted">
                {zh ? '备注：' : 'Note: '}FOB 单价 = 成本单价 × (1 - 退税率) × 汇率 ÷ (1 - 利润率) + 国内费用 + 国际运费 + 海运保险费 + 其他费用
              </p>
            </div>
            <AuthBlock showSeal={false} />
          </>
        );
      default:
        return (
          <>
            <Header />
            <InfoGrid cells={[
              { label: t('docNo'), value: p.docNo },
              { label: t('date'), value: p.docDate },
              { label: t('currency'), value: p.currency },
              { label: t('validUntil'), value: fmtDate(p.validUntil) },
              { label: t('poNo'), value: p.doc.poNo },
            ]} />
            <Parties />
            {(p.doc.tradeTerm || p.doc.payment || p.doc.leadTime || p.doc.portLoading || p.doc.portDestination || (isGenericCert && (DOC_TRANSPORT_NOTE[p.docType] ?? []).length > 0)) && (
              <TradeBox />
            )}
            {extraSections.map((s) => {
              const filled = s.fields.filter((f) => !f.computed && (p.doc as unknown as Record<string, string>)[f.key as string]);
              if (!filled.length) return null;
              return (
                <div key={s.title} className="mt-4">
                  <p className="text-sm font-bold">{s.title}</p>
                  <div className="mt-1 grid gap-2 text-sm sm:grid-cols-2">
                    {filled.map((f) => (
                      <p key={f.key}><span className="text-muted">{f.label}：</span>{(p.doc as unknown as Record<string, string>)[f.key as string]}</p>
                    ))}
                  </div>
                </div>
              );
            })}
            <GoodsTable cols={['name', 'spec', 'qty', 'unit', 'unitPrice', 'amount']} totalValue={p.total} totalCurrency={p.currency} />
            {p.doc.hsCode && <p className="mt-4 text-sm"><span className="text-muted">{t('hsCode')}：</span>{p.doc.hsCode}</p>}
            {!isGenericCert && (
              <>
                <TermsBox />
                <RemarksBox />
                {(p.doc.bankName || p.doc.bankAccount || p.doc.bankSwift) && <BankBox />}
              </>
            )}
            <AuthBlock />
          </>
        );
    }
  })();

  return (
    <div className="print-area card p-8">
      <style>{`
        @page { size: A4; margin: 12mm 15mm 15mm; @bottom-right { content: "第 " counter(page) " 页 / 共 " counter(pages) " 页"; font-size: 10px; color: #666; } }
        @media print {
          .qp-box, .qp-row { break-inside: avoid; }
          .qp-table thead { display: table-header-group; }
          .qp-table tr { break-inside: avoid; }
          .qp-page-break { break-before: page; }
        }
      `}</style>
      {body}
      <Footer />
    </div>
  );
}
