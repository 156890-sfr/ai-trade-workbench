import { useState } from 'react';
import type { ReactNode } from 'react';
import type { QuoteDoc, QuoteItem, Product } from './types';
import { DOC_EXTRA_SECTIONS } from './docFields';
import {
  DOC_NO_LABEL, formRulesFor, itemColsFor, itemColLabel, ITEM_COL_WIDTH,
  packingSummary, hasPrice,
} from './docTypeConfig';
import type { ItemColKey } from './docTypeConfig';

/**
 * 单证填写区：每种单证填的不一样（对照外贸文书台）。
 * 单据信息 → 卖方/我方 → 买方/客户 → 贸易信息 → 货物明细 → 银行信息 → 条款与备注，
 * 但各区块按类型出不出现（见 docTypeConfig.DOC_FORM_RULES），货物行的列也按类型增减。
 * 新建单证表单和详情单证中心共用这一套，填法和显示一致。
 * 卖方默认从设置里的公司资料带入，买方从客户台账选择后带入，保存后进单据。
 *
 * 绝不编数据：所有栏位默认留空，只显示记录里已有的值。
 */
export default function DocFormSections({
  doc, onChange, items, onItemsChange, docType, clientPicker,
  validUntil, onValidUntilChange, currency, onCurrencyChange, products,
}: {
  doc: QuoteDoc;
  onChange: (key: keyof QuoteDoc, value: string) => void;
  items: QuoteItem[];
  onItemsChange: (items: QuoteItem[]) => void;
  /** 当前单证类型（销售合同的条款栏叫“合同条款”，其余叫“报价条款”）。 */
  docType: string;
  /** 买方栏上方的“从客户台账选择”下拉（详情页传入，新建页不用）。 */
  clientPicker?: ReactNode;
  /** 有效期（详情页传入：改的是报价记录的 validUntil；新建页不用）。 */
  validUntil?: string;
  onValidUntilChange?: (value: string) => void;
  /** 币种（详情页传入：改的是全部货物行的币种；新建页不用）。 */
  currency?: string;
  onCurrencyChange?: (value: string) => void;
  /** 产品目录（详情页传入：货物明细可从产品库添加；新建页用自己的目录选择器）。 */
  products?: Product[];
}) {
  const rules = formRulesFor(docType);
  const set = (key: keyof QuoteDoc) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange(key, e.target.value);
  /** 从产品库添加时选中的产品（详情页用；新建页用自己的目录选择器）。 */
  const [catalogPick, setCatalogPick] = useState('');
  /** 这类单证的专属栏位里是否已有唛头（有就不在备注区重复出现）。 */
  const extraHasMarks = (DOC_EXTRA_SECTIONS[docType] ?? []).some((s) => s.fields.some((f) => f.key === 'shippingMarks'));
  const itemCurrency = items[0]?.currency || currency || 'USD';
  const totalQty = items.reduce((s, it) => s + Number(it.qty || 0), 0);
  const itemsTotal = items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
  const cols = itemColsFor(docType);
  const hasHs = cols.includes('hsCode');
  const numCols = cols.filter((c) => c !== 'hsCode');
  const packSum = packingSummary(doc, items);
  /** 一格输入框；wide 时占两列（公司名称、地址、邮箱、单据编号这类长内容）。 */
  const field = (label: string, key: keyof QuoteDoc, placeholder = '', wide = false) => (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label className="label">{label}</label>
      <input className="field" value={doc[key]} onChange={set(key)} placeholder={placeholder} />
    </div>
  );

  /** 印章/签名图：缩到 300px 宽再存进单证。 */
  function onSealFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 300 / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
        onChange('sellerSeal', canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  const setItem = (i: number, key: keyof QuoteItem, value: string | number) =>
    onItemsChange(items.map((it, j) => (j === i ? { ...it, [key]: value } : it)));

  const amountOf = (it: QuoteItem) =>
    ((Number(it.qty) || 0) * (Number(it.unitPrice) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /** 货物行第二行里的一个数字格（数量/单位/单价/金额/件数/净重/毛重/体积）。 */
  function itemCell(it: QuoteItem, i: number, col: ItemColKey) {
    const label = itemColLabel(col, docType);
    const w = ITEM_COL_WIDTH[col];
    if (col === 'amount') {
      return (
        <div key={col} className={`${w} shrink-0`}>
          <span className="mb-0.5 block text-[11px] text-muted">{label}</span>
          <div className="field bg-surface-muted text-right font-semibold">{amountOf(it)}</div>
        </div>
      );
    }
    if (col === 'unit') {
      return (
        <div key={col} className={`${w} shrink-0`}>
          <span className="mb-0.5 block text-[11px] text-muted">{label}</span>
          <input className="field" value={it.unit} placeholder="单位" onChange={(e) => setItem(i, 'unit', e.target.value)} />
        </div>
      );
    }
    const numVal =
      col === 'qty' ? it.qty :
      col === 'unitPrice' ? it.unitPrice :
      col === 'packages' ? (it.packages ?? '') :
      col === 'netWeight' ? (it.netWeight ?? '') :
      col === 'grossWeight' ? (it.grossWeight ?? '') :
      (it.volume ?? '');
    return (
      <div key={col} className={`${w} shrink-0`}>
        <span className="mb-0.5 block text-[11px] text-muted">{label}</span>
        <input className="field text-right" type="number" value={numVal} placeholder={label}
          onChange={(e) => setItem(i, col, Number(e.target.value))} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">单据信息</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {field(DOC_NO_LABEL[docType] ?? '单据编号', 'docNo', '留空用报价编号', true)}
          {field('单据日期', 'docDate', '如 2026-12-28')}
          {rules.showValidUntil && onValidUntilChange && (
            <div>
              <label className="label">有效期至</label>
              <input type="date" className="field" value={validUntil || ''} onChange={(e) => onValidUntilChange(e.target.value)} />
            </div>
          )}
          {rules.showCurrency && onCurrencyChange && (
            <div>
              <label className="label">币种</label>
              <select className="field" value={currency || 'USD'} onChange={(e) => onCurrencyChange(e.target.value)}>
                {['USD', 'EUR', 'GBP', 'JPY', 'HKD', 'AUD', 'CAD', 'CNY'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}
          {rules.showOrigin && field('原产地', 'origin', '如 China')}
          {rules.showSignPlace && field('签约地点', 'signPlace', '如 Shenzhen')}
          {rules.showPoNo && field('客户 PO 号', 'poNo', '', true)}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">卖方 / 我方（默认从设置里的公司资料带入）</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('公司名称', 'sellerName', '', true)}
          {field('地址', 'sellerAddress', '', true)}
          {field('联系人', 'sellerContact')}
          {field('电话', 'sellerPhone')}
          {field('邮箱', 'sellerEmail')}
          {field('税号', 'sellerTax')}
        </div>
        {rules.showSeal && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="btn-outline btn-sm cursor-pointer">
              上传印章 / 签名
              <input type="file" accept="image/*" className="hidden"
                onChange={(e) => onSealFile(e.target.files?.[0])} />
            </label>
            {doc.sellerSeal && <img src={doc.sellerSeal} alt="印章" className="max-h-12 max-w-24 object-contain" />}
            {doc.sellerSeal && (
              <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => onChange('sellerSeal', '')}>移除</button>
            )}
            <label className="flex cursor-pointer items-center gap-1.5 text-xs">
              <input type="checkbox" checked={doc.showSeal === 'yes'}
                onChange={(e) => onChange('showSeal', e.target.checked ? 'yes' : 'no')} />
              在单据上显示印章和签名
            </label>
          </div>
        )}
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">{rules.buyerTitle}</p>
        {clientPicker}
        <div className="grid gap-3 sm:grid-cols-2">
          {field('公司名称', 'buyerName', '', true)}
          {field('地址', 'buyerAddress', '', true)}
          {field('联系人', 'buyerContact')}
          {field('电话', 'buyerPhone')}
          {field('邮箱', 'buyerEmail')}
          {rules.showBuyerTax && field('税号', 'buyerTax')}
        </div>
      </div>
      {rules.tradeSection && (
        <div>
          <p className="mb-2 text-xs font-semibold text-muted">贸易信息</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {rules.showTradeTerm && (
              <div>
                <label className="label">贸易术语</label>
                <select className="field" value={doc.tradeTerm} onChange={set('tradeTerm')}>
                  <option value="">请选择</option>
                  {['EXW', 'FOB', 'CIF', 'DDP', 'DAP'].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            )}
            {rules.showTradeTerm && field('术语地点', 'termPlace', '如 Shanghai')}
            {rules.showPayment && field('付款方式', 'payment', '如 30% TT in advance, 70% before shipment', true)}
            {rules.showLeadTime && field('交期', 'leadTime', '如 15 days after deposit')}
            {rules.showMoq && field('起订量', 'moq', '如 500 pcs per model')}
            {rules.showPorts && field('装运港', 'portLoading', '如 Shanghai')}
            {rules.showPorts && field('目的港', 'portDestination', '如 Los Angeles')}
            {rules.showSplitShipment && field('分批 / 转运', 'splitShipment', '如 Partial shipment allowed; transshipment not allowed', true)}
            {rules.showQuoteMethod && (
              <>
                <div>
                  <label className="label">报价方式</label>
                  <select className="field" value={doc.quoteMethod} onChange={set('quoteMethod')}>
                    <option value="">请选择</option>
                    {['FOB', 'FOB+CIF'].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                {field('海运费', 'oceanFreight')}
                {field('保险费率', 'insuranceRate')}
              </>
            )}
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">货物明细</p>
        <div className="space-y-2">
          {items.map((it, i) => (
            <div key={i} className="rounded-md border border-line bg-surface-muted/40 p-2">
              <div className="flex flex-wrap gap-2">
                <input className="field min-w-[180px] flex-[3]" value={it.name} placeholder="品名" onChange={(e) => setItem(i, 'name', e.target.value)} />
                <input className="field min-w-[120px] flex-[2]" value={it.spec} placeholder="规格型号" onChange={(e) => setItem(i, 'spec', e.target.value)} />
                {hasHs && (
                  <div className="w-[104px] shrink-0">
                    <input className="field" value={it.hsCode || ''} placeholder="HS 编码" onChange={(e) => setItem(i, 'hsCode', e.target.value)} />
                  </div>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                {numCols.map((c) => itemCell(it, i, c))}
                {docType === 'product_catalogue' && (
                  <button type="button" className="btn-outline btn-sm" disabled title="图片上传功能未开通">上传图片</button>
                )}
                <button type="button" className="btn-danger ml-auto" onClick={() => onItemsChange(items.filter((_, j) => j !== i))}>删</button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-outline btn-sm"
              onClick={() => onItemsChange([...items, { name: '', spec: '', hsCode: '', qty: 100, unit: 'pcs', unitPrice: 0, currency: itemCurrency }])}>
              ＋ 加一行
            </button>
            {products && products.length > 0 && (
              <>
                <select className="field h-8 w-56" value={catalogPick} onChange={(e) => setCatalogPick(e.target.value)}>
                  <option value="">从产品库添加…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}{p.spec ? ` · ${p.spec}` : ''}{p.unitPrice > 0 ? ` · ${p.unitPrice} ${p.currency}` : ' · 价格待定'}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => {
                    const p = products.find((x) => x.id === catalogPick);
                    if (!p) return;
                    onItemsChange([...items, { name: p.name, spec: p.spec, hsCode: p.hsCode || '', qty: p.moq || 100, unit: p.unit, unitPrice: p.unitPrice, currency: p.currency }]);
                    setCatalogPick('');
                  }}
                >＋ 加入货物</button>
              </>
            )}
          </div>
          {items.length > 0 && rules.summaryKind === 'amount' && hasPrice(docType) && (
            <p className="text-xs text-muted">共 {items.length} 行 · 总数量 {totalQty.toLocaleString()} · 合计 {itemsTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {itemCurrency}</p>
          )}
          {items.length > 0 && (rules.summaryKind === 'packing' || rules.summaryKind === 'both') && (
            <p className="text-xs text-muted">
              共 {items.length} 行
              {packSum.pieces > 0 && <> · 总件数 {packSum.pieces.toLocaleString()}</>}
              {packSum.net > 0 && <> · 总净重 {packSum.net.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg</>}
              {packSum.gross > 0 && <> · 总毛重 {packSum.gross.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg</>}
              {packSum.volume > 0 && <> · 总体积 {packSum.volume.toLocaleString(undefined, { maximumFractionDigits: 2 })} m³</>}
            </p>
          )}
          {items.length > 0 && rules.summaryKind === 'both' && hasPrice(docType) && (
            <p className="text-xs text-muted">总数量 {totalQty.toLocaleString()} · 合计 {itemsTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {itemCurrency}</p>
          )}
          {items.length > 0 && rules.summaryKind === 'cost' && (
            <p className="text-xs text-muted">共 {items.length} 行 · 总数量 {totalQty.toLocaleString()} · 总成本 {itemsTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CNY</p>
          )}
        </div>
      </div>
      {rules.showBank && (
        <div>
          <p className="mb-2 text-xs font-semibold text-muted">银行信息</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {field('开户银行', 'bankName')}
            {field('银行地址', 'bankAddress')}
            {field('银行账号', 'bankAccount')}
            {field('SWIFT 代码', 'bankSwift')}
          </div>
        </div>
      )}
      {(rules.showTerms || rules.showRemarks || (rules.showMarks && !extraHasMarks)) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {rules.showTerms && (
            <div>
              <label className="label">{docType === 'sales_contract' ? '合同条款' : '报价条款'}</label>
              <textarea className="field" rows={docType === 'sales_contract' ? 10 : 3}
                value={docType === 'sales_contract' ? doc.contractTerms : doc.terms}
                onChange={set(docType === 'sales_contract' ? 'contractTerms' : 'terms')}
                placeholder={docType === 'sales_contract' ? '如：适用法律、质量标准、检验、索赔、仲裁、不可抗力' : '如：价格有效期、保修、运费、起订量等'} />
            </div>
          )}
          {rules.showRemarks && (
            <div>
              <label className="label">备注</label>
              <textarea className="field" rows={3} value={doc.remarks} onChange={set('remarks')} />
            </div>
          )}
          {rules.showMarks && !extraHasMarks && (
            <div className="sm:col-span-2">
              <label className="label">唛头</label>
              <textarea className="field" rows={2} value={doc.shippingMarks} onChange={set('shippingMarks')} placeholder="如 N/M" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
