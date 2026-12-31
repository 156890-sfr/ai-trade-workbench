import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { get, put, post } from '../api';
import type { Quote, QuoteDoc, QuoteItem, Client, Profile, Product } from '../types';
import { DOC_TYPE_MAP } from '../types';
import { EMPTY_DOC, DOC_EXTRA_SECTIONS } from '../docFields';
import {
  DOC_SUBTITLE, DOC_NO_LABEL, CONTRACT_TERMS_TEMPLATE, QUOTATION_REMARKS_DEFAULT,
  hasPrice, packingTotals, GENERIC_CERT_TYPES,
} from '../docTypeConfig';
import { DOC_LANGS, docLabel, docTitle } from '../docLang';
import DocFormSections from '../DocFormSections';
import QuotationPreview from './QuotationPreview';
import DocPreview from './DocPreview';
import { fmtDate, today } from '../utils';

const STATUS_LABEL: Record<string, string> = { draft: '草稿', sent: '已发', confirmed: '已确认', expired: '失效' };

/**
 * 单证详情：左填右出，像外贸文书台一样 —— 左边约 2/5 是可独立滚动的填写区
 * （单据信息、卖方/买方、贸易信息、货物明细、银行信息、备注 + 每种专属栏位），
 * 右边约 3/5 是可独立滚动的实时单据预览；改表单立即在预览里变，不用点保存。
 * 卖方默认从设置里的公司资料带入，买方从客户台账选择后带入。
 * 切单证标签不丢未保存的改动（各单证的草稿缓存在内存里，来回切都在）；
 * 离开页面前有未保存改动时浏览器会提示。
 */
export default function QuoteDetail() {
  const { id } = useParams();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientsLoaded, setClientsLoaded] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [docType, setDocType] = useState('quotation');
  const [doc, setDoc] = useState<QuoteDoc>(EMPTY_DOC);
  const [items, setItems] = useState<QuoteItem[]>([]);
  /** 有效期是报价记录的栏位（不是单证栏位），单独存一份，改了立即进预览，保存时写回记录。 */
  const [validUntil, setValidUntil] = useState('');
  const [docSaved, setDocSaved] = useState(false);
  /** 预览缩放：fit 适应宽度，page 整页（A4 宽 794px，可横向滚动看）。 */
  const [zoom, setZoom] = useState<'fit' | 'page'>('fit');
  /** 预览实测页数：按 A4 宽高比从预览实际高度算出。 */
  const [pages, setPages] = useState(1);
  /** 各单证未保存的草稿（切标签时存下，切回来恢复）。 */
  const draftsRef = useRef<Record<string, { doc: QuoteDoc; items: QuoteItem[]; validUntil: string }>>({});
  /** 各单证最后一次保存/载入时的快照（用来判断有没有未保存改动）。 */
  const savedRef = useRef<Record<string, string>>({});
  /** 当前表单里装的是哪种单证的数据。 */
  const loadedTypeRef = useRef<string | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    loadedTypeRef.current = null;
    draftsRef.current = {};
    savedRef.current = {};
    setQuote(null);
    setDoc(EMPTY_DOC);
    setItems([]);
    setValidUntil('');
    setClientsLoaded(false);
    get<Quote[]>('/quotes').then((qs) => {
      const q = qs.find((x) => x.id === id) ?? null;
      setQuote(q);
      // 详情页默认打开这条记录的第一种单证（PDF 导入的单张记录只有一种），
      // 而不是永远停在报价单上——否则导入的形式发票打不开对应的填表和预览，
      // 预览就一直是报价单那一张。
      if (q?.docs?.length) setDocType(q.docs[0]);
    });
    get<Client[]>('/clients').then((cs) => { setClients(cs); setClientsLoaded(true); });
    get<Profile>('/profile').then(setProfile);
    get<Product[]>('/products').then(setProducts).catch(() => setProducts([]));
  }, [id]);

  const docTypes = quote?.docs?.length ? quote.docs : ['quotation'];

  // 当前单证的栏位：已有保存值用保存值，没有的卖方从设置带入、买方从客户台账带入。
  // 切标签回来时优先恢复这张单证的未保存草稿，而不是用保存值覆盖掉。
  useEffect(() => {
    if (!quote || !profile || !clientsLoaded || loadedTypeRef.current === docType) return;
    const cached = draftsRef.current[docType];
    if (cached) {
      setDoc(cached.doc);
      setItems(cached.items);
      setValidUntil(cached.validUntil);
    } else {
      const saved = quote.docData?.[docType] ?? (docType === 'quotation' ? quote.doc : undefined);
      const client = clients.find((c) => c.id === quote.clientId);
      const next: QuoteDoc = {
        ...EMPTY_DOC,
        ...(saved || {}),
        sellerName: saved?.sellerName || profile.company || '',
        sellerAddress: saved?.sellerAddress ?? profile.address ?? '',
        sellerContact: saved?.sellerContact || profile.yourName || '',
        sellerPhone: saved?.sellerPhone ?? profile.phone ?? '',
        sellerEmail: saved?.sellerEmail ?? profile.email ?? '',
        sellerTax: saved?.sellerTax || profile.taxId || '',
        buyerName: saved?.buyerName || client?.name || '',
        buyerContact: saved?.buyerContact || client?.contact || '',
        buyerPhone: saved?.buyerPhone || client?.phone || '',
        buyerEmail: saved?.buyerEmail || client?.email || '',
        bankName: saved?.bankName ?? profile.bankName ?? '',
        bankAddress: saved?.bankAddress ?? profile.bankAddress ?? '',
        bankAccount: saved?.bankAccount ?? profile.bankAccount ?? '',
        bankSwift: saved?.bankSwift ?? profile.bankSwift ?? '',
      };
      const nextItems = quote.items || [];
      const nextValid = quote.validUntil || '';
      // 新开的销售合同没填条款时，用 11 条模板打底；报价单 / 形式发票没写备注时，
      // 用副标那句英文打底。记录里已有的值一律不动。
      if (docType === 'sales_contract' && !saved?.contractTerms) next.contractTerms = CONTRACT_TERMS_TEMPLATE;
      if ((docType === 'quotation' || docType === 'proforma_invoice') && !saved?.remarks) next.remarks = QUOTATION_REMARKS_DEFAULT;
      setDoc(next);
      setItems(nextItems);
      setValidUntil(nextValid);
      savedRef.current[docType] = JSON.stringify({ doc: next, items: nextItems, validUntil: nextValid });
    }
    loadedTypeRef.current = docType;
  }, [quote, profile, docType, clients, clientsLoaded]);

  /** 有未保存改动时，关页面/刷新前浏览器提示一次。 */
  const dirty = useMemo(() => {
    const saved = savedRef.current[docType];
    if (saved === undefined) return false;
    return JSON.stringify({ doc, items, validUntil }) !== saved;
  }, [doc, items, validUntil, docType]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  /** 预览页数：按 A4 宽高比（297/210）从预览实际渲染高度算出。
   * 打印时样式会收紧（内边距/间距/盖章块，见 styles.css @media print），
   * 估算先扣 100px 打印收紧量——宁可多算半页，不可少算（少算会让用户以为 1 页，印出来却是 2 页）。 */
  useEffect(() => {
    const measure = () => {
      const el = previewScrollRef.current?.querySelector('.print-area') as HTMLElement | null;
      if (!el || !el.clientWidth) return;
      const pageH = (el.clientWidth * 297) / 210;
      setPages(Math.max(1, Math.ceil(Math.max(0, el.scrollHeight - 100) / pageH)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [doc, items, validUntil, docType, zoom]);

  function switchDocType(t: string) {
    if (t === docType) return;
    draftsRef.current[docType] = { doc, items, validUntil };
    setDocType(t);
    loadedTypeRef.current = null;
  }

  if (!quote) return <p className="text-sm text-muted">报价不存在</p>;

  const client = clients.find((c) => c.id === quote.clientId);
  const total = items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
  const currency = items[0]?.currency || 'USD';
  const typeName = DOC_TYPE_MAP[docType]?.name ?? '报价单';
  const lang = quote.docLang || 'zh';
  const t = (k: string) => docLabel(lang, k);
  const title = docTitle(lang, docType);
  /** 中文预览的大标题按“报价单 QUOTATION”这种中英并列写；通用单证（8 种）文书台只写中文名；
   * 其余语言用原标题。通用单证的特有文字不在标题下，改放在预览“运输与付款”框里。 */
  const isGenericCert = GENERIC_CERT_TYPES.includes(docType);
  const displayTitle = lang === 'zh'
    ? (isGenericCert
      ? (DOC_TYPE_MAP[docType]?.name ?? '报价单')
      : `${DOC_TYPE_MAP[docType]?.name ?? '报价单'} ${DOC_TYPE_MAP[docType]?.en ?? ''}`.trim())
    : title;
  const subtitle = isGenericCert ? '' : (DOC_SUBTITLE[docType] ?? '');
  const extraSections = DOC_EXTRA_SECTIONS[docType] ?? [];

  /** 预览检查：缺的必填项列出来，全齐才显示“✓ 检查通过”。 */
  const missing: string[] = [];
  if (!doc.docNo) missing.push('单据编号');
  if (!doc.docDate) missing.push('单据日期');
  if (!doc.buyerName) missing.push('买方');
  if (items.length === 0 || items.some((it) => !it.name.trim())) missing.push('货物明细');
  if (hasPrice(docType) && total <= 0) missing.push('金额');

  async function setStatus(status: string) {
    setQuote(await put<Quote>(`/quotes/${quote!.id}`, { status }));
  }

  async function setDocLang(value: string) {
    setQuote(await put<Quote>(`/quotes/${quote!.id}`, { docLang: value }));
  }

  /** 从客户台账换买方：改报价的客户，并把新客户的公司名、联系人、电话、邮箱带进买方栏。 */
  async function pickClient(clientId: string) {
    const updated = await put<Quote>(`/quotes/${quote!.id}`, { clientId: clientId || null });
    setQuote(updated);
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;
    setDoc((d) => ({ ...d, buyerName: c.name, buyerContact: c.contact, buyerPhone: c.phone, buyerEmail: c.email }));
  }

  /** 改币种：全部货物行一起改币种（单价数字不动）。 */
  function changeCurrency(c: string) {
    setItems((its) => its.map((it) => ({ ...it, currency: c })));
  }

  async function saveDoc() {
    const docData = { ...(quote!.docData || {}), [docType]: doc };
    const patch: Partial<Quote> = { docData, items, validUntil };
    if (docType === 'quotation') patch.doc = doc;
    const updated = await put<Quote>(`/quotes/${quote!.id}`, patch);
    setQuote(updated);
    savedRef.current[docType] = JSON.stringify({ doc, items, validUntil });
    setDocSaved(true);
    setTimeout(() => setDocSaved(false), 2000);
  }

  /** 发给客户：记下发送时间并改成已发，然后打开客户的 WhatsApp（有电话）或邮箱（没电话有邮箱）。 */
  async function sendToClient() {
    const updated = await put<Quote>(`/quotes/${quote!.id}`, { status: 'sent', sentAt: new Date().toISOString() });
    setQuote(updated);
    const phone = (doc.buyerPhone || client?.phone || '').replace(/\D/g, '');
    const text = encodeURIComponent(`${title} ${quote!.id} - ${doc.sellerName || profile?.company || ''}，${t('total')} ${total.toLocaleString()} ${currency}，${t('validUntil')} ${fmtDate(quote!.validUntil)}。`);
    if (phone) window.open(`https://wa.me/${phone}?text=${text}`, '_blank');
    else if (doc.buyerEmail || client?.email) window.location.href = `mailto:${doc.buyerEmail || client?.email}?subject=${encodeURIComponent(`${title} ${quote!.id}`)}`;
    else alert('客户没有留电话或邮箱，先在买方栏里补上');
  }

  const sellerName = doc.sellerName || profile?.company || 'Your Company';
  const sellerContact = doc.sellerContact || profile?.yourName || '';
  const buyerName = doc.buyerName || client?.name || '—';
  const buyerContact = doc.buyerContact || client?.contact || '';
  const buyerPhone = doc.buyerPhone || client?.phone || '';
  const buyerEmail = doc.buyerEmail || client?.email || '';
  const docNo = doc.docNo || quote.id;
  const docDate = doc.docDate || today();

  return (
    <div>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/quotes" className="text-xs text-brand hover:underline">← 返回单证列表</Link>
          <h1 className="page-title mt-1 font-mono">{quote.id}</h1>
          {quote.sentAt && <p className="mt-1 text-xs text-muted">已发送给客户：{fmtDate(quote.sentAt)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <select className="field h-9 w-28" value={quote.status} onChange={(e) => setStatus(e.target.value)}>
            {Object.keys(STATUS_LABEL).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          {quote.status !== 'confirmed' && (
            <button className="btn btn-sm" onClick={async () => {
              const order = await post<{ id: string }>(`/quotes/${quote!.id}/to-order`);
              if (confirm(`已生成订单 ${order.id}，打开订单？`)) window.location.href = `/orders`;
            }}>转订单</button>
          )}
          <button className="btn btn-sm" onClick={sendToClient}>✉ 发送给客户</button>
          <button className="btn-outline btn-sm" onClick={() => window.print()}>🖨 打印{typeName} / PDF</button>
        </div>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-5 lg:h-[calc(100vh-12rem)] lg:overflow-hidden print:h-auto print:overflow-visible print:grid-cols-1">
        {/* 左边：填写区（可独立滚动） */}
        <div className="no-print card space-y-4 p-5 lg:col-span-2 lg:h-full lg:min-h-0 lg:overflow-y-auto qd-col">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold">单证中心 · {typeName}</p>
              <p className="mt-0.5 text-xs text-muted">左侧填写，右侧实时生成正式单据。</p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted">单据语言</label>
              <select className="field h-8 w-32" value={lang} onChange={(e) => setDocLang(e.target.value)}>
                {DOC_LANGS.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
              </select>
              {dirty && <span className="text-xs text-amber-600">● 未保存</span>}
              {docSaved && <span className="text-xs text-green-700">已保存</span>}
              <button className="btn btn-sm" onClick={saveDoc}>保存单证信息</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {docTypes.map((t) => (
              <button key={t} type="button" onClick={() => switchDocType(t)}
                className={`rounded-full border px-3 py-1 text-xs ${t === docType ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:border-brand'}`}>
                {DOC_TYPE_MAP[t]?.name ?? t}
              </button>
            ))}
            <span className="self-center text-xs text-muted">新建单证时勾选要申请的单证，这里逐张填</span>
          </div>
          <DocFormSections
            doc={doc}
            onChange={(key, value) => setDoc((d) => ({ ...d, [key]: value }))}
            items={items}
            onItemsChange={setItems}
            docType={docType}
            validUntil={validUntil}
            onValidUntilChange={setValidUntil}
            currency={currency}
            onCurrencyChange={changeCurrency}
            products={products}
            clientPicker={
              <div className="mb-3">
                <label className="label">从客户台账选择</label>
                <select className="field" value={quote.clientId ?? ''} onChange={(e) => pickClient(e.target.value)}>
                  <option value="">（未关联）</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            }
          />
          {extraSections.map((s) => (
            <div key={s.title}>
              <p className="mb-2 text-xs font-semibold text-brand">「{typeName}」{s.title}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {s.fields.map((f) => {
                  if (f.computed) {
                    const pt = packingTotals(doc);
                    const val =
                      f.computed === 'packingPieces' ? (pt.totalPieces ? pt.totalPieces.toLocaleString() : '') :
                      f.computed === 'packingNet' ? (pt.totalNet ? pt.totalNet.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '') :
                      f.computed === 'packingGross' ? (pt.totalGross ? pt.totalGross.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '') :
                      f.computed === 'packingVolume' ? (pt.totalVolume ? pt.totalVolume.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '') :
                      pt.suggestion;
                    return (
                      <div key={f.key}>
                        <label className="label">{f.label}（自动算）</label>
                        <div className="field bg-surface-muted font-semibold">{val || '—'}</div>
                      </div>
                    );
                  }
                  return (
                    <div key={f.key} className={f.textarea ? 'sm:col-span-2' : ''}>
                      <label className="label">{f.label}</label>
                      {f.options ? (
                        <select className="field" value={doc[f.key as keyof typeof doc]} onChange={(e) => setDoc((d) => ({ ...d, [f.key as keyof typeof d]: e.target.value }))}>
                          <option value="">请选择</option>
                          {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      ) : f.textarea ? (
                        <textarea className="field" rows={f.rows ?? 2} value={doc[f.key as keyof typeof doc]} onChange={(e) => setDoc((d) => ({ ...d, [f.key as keyof typeof d]: e.target.value }))} />
                      ) : (
                        <input className="field" value={doc[f.key as keyof typeof doc]} onChange={(e) => setDoc((d) => ({ ...d, [f.key as keyof typeof d]: e.target.value }))} placeholder={f.placeholder || ''} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* 右边：实时预览（顶栏 + 可独立滚动的预览区） */}
        <div className="flex flex-col lg:col-span-3 lg:h-full lg:min-h-0 lg:overflow-hidden print:col-span-1 print:block print:h-auto print:overflow-visible">
          <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-white px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold">实时预览 · A4 · 共 {pages} 页</span>
              {missing.length === 0 ? (
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-green-700">✓ 检查通过</span>
              ) : (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-700">待完善：缺{missing.join('、')}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded border border-line text-xs">
                <button type="button" onClick={() => setZoom('fit')}
                  className={`px-2 py-1 ${zoom === 'fit' ? 'bg-brand text-white' : ''}`}>适应宽度</button>
                <button type="button" onClick={() => setZoom('page')}
                  className={`px-2 py-1 ${zoom === 'page' ? 'bg-brand text-white' : ''}`}>整页</button>
              </div>
              <button className="btn-outline btn-sm" onClick={() => window.print()}>🖨 打印 / PDF</button>
            </div>
          </div>
          <div ref={previewScrollRef} className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto qd-col print:overflow-visible print:h-auto">
            <div className="qd-preview-wrap mx-auto" style={zoom === 'page' ? { width: 794 } : undefined}>
              {docType === 'quotation' || docType === 'proforma_invoice' ? (
                <QuotationPreview
                  doc={doc}
                  items={items}
                  total={total}
                  currency={currency}
                  sellerName={sellerName}
                  sellerContact={sellerContact}
                  buyerName={buyerName}
                  buyerContact={buyerContact}
                  buyerPhone={buyerPhone}
                  buyerEmail={buyerEmail}
                  docNo={docNo}
                  docDate={docDate}
                  validUntil={validUntil}
                  title={displayTitle}
                  subtitle={subtitle}
                  noLabel={DOC_NO_LABEL[docType]}
                  showMarks={false}
                  lang={lang}
                  logo={profile?.logo}
                />
              ) : (
                <DocPreview
                  doc={doc}
                  items={items}
                  total={total}
                  currency={currency}
                  sellerName={sellerName}
                  sellerContact={sellerContact}
                  buyerName={buyerName}
                  buyerContact={buyerContact}
                  buyerPhone={buyerPhone}
                  buyerEmail={buyerEmail}
                  docNo={docNo}
                  docDate={docDate}
                  validUntil={validUntil}
                  title={displayTitle}
                  subtitle={subtitle}
                  lang={lang}
                  logo={profile?.logo}
                  docType={docType}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
