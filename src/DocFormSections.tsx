import type { ReactNode } from 'react';
import type { QuoteDoc, QuoteItem } from './types';

/**
 * 单证填写区：与外贸文书台编辑区同样的顺序和栏位 ——
 * 单据信息 → 卖方/我方 → 买方/客户 → 贸易信息 → 货物明细 → 银行信息 → 条款与备注。
 * 新建单证表单和详情单证中心共用这一套，填法和显示一致。
 * 卖方默认从设置里的公司资料带入，买方从客户台账选择后带入，保存后进单据。
 */
export default function DocFormSections({
  doc, onChange, items, onItemsChange, docType, clientPicker,
}: {
  doc: QuoteDoc;
  onChange: (key: keyof QuoteDoc, value: string) => void;
  items: QuoteItem[];
  onItemsChange: (items: QuoteItem[]) => void;
  /** 当前单证类型（销售合同的条款栏叫“合同条款”，其余叫“报价条款”）。 */
  docType: string;
  /** 买方栏上方的“从客户台账选择”下拉（详情页传入，新建页不用）。 */
  clientPicker?: ReactNode;
}) {
  const set = (key: keyof QuoteDoc) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange(key, e.target.value);
  const field = (label: string, key: keyof QuoteDoc, placeholder = '') => (
    <div>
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

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">单据信息</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {field('单据编号', 'docNo', '留空用报价编号')}
          {field('单据日期', 'docDate', '如 2026-12-28')}
          {field('客户 PO 号', 'poNo')}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">卖方 / 我方（默认从设置里的公司资料带入）</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {field('公司名称', 'sellerName')}
          {field('地址', 'sellerAddress')}
          {field('联系人', 'sellerContact')}
          {field('电话', 'sellerPhone')}
          {field('邮箱', 'sellerEmail')}
          {field('税号', 'sellerTax')}
        </div>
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
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">买方 / 客户（从客户台账选择后自动带入）</p>
        {clientPicker}
        <div className="grid gap-3 sm:grid-cols-3">
          {field('公司名称', 'buyerName')}
          {field('地址', 'buyerAddress')}
          {field('联系人', 'buyerContact')}
          {field('电话', 'buyerPhone')}
          {field('邮箱', 'buyerEmail')}
          {field('税号', 'buyerTax')}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">贸易信息</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">贸易术语</label>
            <select className="field" value={doc.tradeTerm} onChange={set('tradeTerm')}>
              <option value="">请选择</option>
              {['EXW', 'FOB', 'CIF', 'DDP', 'DAP'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {field('术语地点', 'termPlace', '如 Shanghai')}
          {field('付款方式', 'payment', '如 30% TT in advance, 70% before shipment')}
          {field('交期', 'leadTime', '如 15 days after deposit')}
          {field('装运港', 'portLoading', '如 Shanghai')}
          {field('目的港', 'portDestination', '如 Los Angeles')}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">货物明细</p>
        <div className="space-y-2">
          {items.map((it, i) => (
            <div key={i} className="grid grid-cols-12 gap-2">
              <input className="field col-span-4" value={it.name} placeholder="品名" onChange={(e) => setItem(i, 'name', e.target.value)} />
              <input className="field col-span-3" value={it.spec} placeholder="规格型号" onChange={(e) => setItem(i, 'spec', e.target.value)} />
              <input className="field col-span-2" type="number" value={it.qty} placeholder="数量" onChange={(e) => setItem(i, 'qty', Number(e.target.value))} />
              <input className="field col-span-1" value={it.unit} placeholder="单位" onChange={(e) => setItem(i, 'unit', e.target.value)} />
              <input className="field col-span-1" type="number" value={it.unitPrice} placeholder="单价" onChange={(e) => setItem(i, 'unitPrice', Number(e.target.value))} />
              <button type="button" className="btn-danger col-span-1" onClick={() => onItemsChange(items.filter((_, j) => j !== i))}>删</button>
            </div>
          ))}
          <button type="button" className="btn-outline btn-sm"
            onClick={() => onItemsChange([...items, { name: '', spec: '', qty: 100, unit: 'pcs', unitPrice: 0, currency: items[0]?.currency || 'USD' }])}>
            ＋ 加一行
          </button>
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-muted">银行信息</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('开户银行', 'bankName')}
          {field('银行地址', 'bankAddress')}
          {field('银行账号', 'bankAccount')}
          {field('SWIFT 代码', 'bankSwift')}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">{docType === 'sales_contract' ? '合同条款' : '报价条款'}</label>
          <textarea className="field" rows={3} value={docType === 'sales_contract' ? doc.contractTerms : doc.terms}
            onChange={set(docType === 'sales_contract' ? 'contractTerms' : 'terms')}
            placeholder={docType === 'sales_contract' ? '如：适用法律、质量标准、检验、索赔、仲裁、不可抗力' : '如：价格有效期、保修、运费、起订量等'} />
        </div>
        <div>
          <label className="label">备注</label>
          <textarea className="field" rows={3} value={doc.remarks} onChange={set('remarks')} />
        </div>
      </div>
    </div>
  );
}
