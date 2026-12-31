import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { get, post, put, del } from '../api';
import type { Quote, QuoteItem, QuoteDoc, Client, Profile, Product } from '../types';
import { DOC_TYPES, DOC_TYPE_MAP } from '../types';
import { EMPTY_DOC, DOC_EXTRA_SECTIONS } from '../docFields';
import { CONTRACT_TERMS_TEMPLATE, QUOTATION_REMARKS_DEFAULT, packingTotals } from '../docTypeConfig';
import { DOC_LANGS } from '../docLang';
import DocFormSections from '../DocFormSections';
import { parseTradedeskExcel, toQuoteDocData } from '../tradedeskImport';
import { recognizePdfDocs } from '../pdfImport';
import type { OcrDoc } from '../pdfParse';
import { fmtDate } from '../utils';

const STATUS_LABEL: Record<string, string> = { draft: '草稿', sent: '已发', confirmed: '已确认', expired: '失效' };

export default function Quotes() {
  const location = useLocation();
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [showNew, setShowNew] = useState(false);
  /** 从产品目录「生成报价」跳过来时带上的产品：新建表单直接带上它当货物行。 */
  const [prefillProduct, setPrefillProduct] = useState<Product | null>(null);
  /** 从询盘池「生成报价」跳过来：带上询盘、客户、产品和数量；保存后询盘自动变“已报价”。 */
  const [fromInquiry, setFromInquiry] = useState<{ inquiryId: string; clientId: string; product: string; qty: number } | null>(null);
  useEffect(() => {
    const p = (location.state as { fromProduct?: Product } | null)?.fromProduct;
    if (p) {
      setPrefillProduct(p);
      setShowNew(true);
      navigate('/quotes', { replace: true });
    }
    const fi = (location.state as { fromInquiry?: { inquiryId: string; clientId: string; product: string; qty: number } } | null)?.fromInquiry;
    if (fi) {
      setFromInquiry(fi);
      setShowNew(true);
      navigate('/quotes', { replace: true });
    }
  }, [location, navigate]);
  const [importMsg, setImportMsg] = useState('');
  /** PDF 识别出的待确认单证（每行可改，确认后才入库）。 */
  const [pdfBusy, setPdfBusy] = useState('');
  /** 取消 PDF 识别：点“取消”后置 true，识别在每步之间检查到就停。 */
  const pdfCancelRef = useRef(false);
  const [pdfDocs, setPdfDocs] = useState<OcrDoc[] | null>(null);
  const [pdfChecked, setPdfChecked] = useState<Record<number, boolean>>({});

  /** 从文书台导出的 PDF 识别进记录：PDF 是图片，靠 OCR 读，认出的先给人核对。 */
  async function importPdf(file: File) {
    setPdfDocs(null);
    pdfCancelRef.current = false;
    setPdfBusy('正在加载识别组件…');
    try {
      const docs = await recognizePdfDocs(
        file,
        profile?.company || '',
        (stage, done, total) => {
          if (stage === 'loading-worker') setPdfBusy('正在加载识别组件…');
          else if (stage === 'opening-pdf') setPdfBusy('正在打开 PDF…');
          else setPdfBusy(`正在识别第 ${done}/${total} 页…（本地识别，稍等）`);
        },
        () => pdfCancelRef.current,
      );
      setPdfBusy('');
      if (!docs.length) {
        setImportMsg('这份 PDF 没认出单据信息：请确认是从文书台点的“导出 PDF”，或改用 Excel 导入。');
        return;
      }
      setPdfDocs(docs);
      setPdfChecked(Object.fromEntries(docs.map((_, i) => [i, true])));
      setImportMsg(`识别出 ${docs.length} 张单证，请在下面核对一遍再确认导入；认不出的格子是空的，确认时补上。`);
    } catch (e) {
      setPdfBusy('');
      // 有些底层失败抛的不是 Error 实例（如 worker 加载失败），也要把原因带出来。
      const reason = e instanceof Error ? (e.message || String(e)) : String(e ?? '');
      if (reason === '已取消') {
        setImportMsg('已取消 PDF 识别。');
        return;
      }
      setImportMsg(`PDF 识别失败：${reason || '未知错误'}；也可以改用 Excel 导入。`);
    }
  }

  /** 确认导入勾选的 PDF 识别结果（同一单号+同一种不重复进）。 */
  async function confirmPdfImport() {
    if (!pdfDocs) return;
    const picked = pdfDocs.filter((_, i) => pdfChecked[i]);
    if (!picked.length) { setImportMsg('请先勾选要导入的单证。'); return; }
    let added = 0;
    let skipped = 0;
    // 本轮新建的客户也要进本地列表，后面的单证复用同一个客户，不重复建。
    const knownClients = [...clients];
    for (const d of picked) {
      if (!d.docNo || !d.buyerName) { skipped++; continue; }
      const dup = quotes.find((q) =>
        Object.entries(q.docData || {}).some(([k, v]) => v?.docNo === d.docNo && k === d.docKey));
      if (dup) { skipped++; continue; }
      let client = knownClients.find((c) => c.name === d.buyerName);
      if (!client) {
        client = await post<Client>('/clients', {
          name: d.buyerName, source: 'tradedesk', grade: 'C', stage: 'potential',
          notes: '从外贸文书台 PDF 识别导入时自动登记',
        });
        knownClients.push(client);
      }
      // PDF 只认出了合计，货物明细不可靠：记一条合计行，金额就进记录了。
      await post<Quote>('/quotes', {
        clientId: client?.id ?? null,
        items: d.total > 0 ? [{ name: `${d.docTitleCn}（PDF识别合计）`, spec: '', qty: 1, unit: 'lot', unitPrice: d.total, currency: d.currency || 'USD' }] : [],
        validUntil: d.validUntil || '',
        status: 'draft',
        note: `从外贸文书台 PDF 识别导入（${d.docNo}，${d.docTitleCn}），货物明细未识别，以合计为准`,
        docs: [d.docKey],
        docData: { [d.docKey]: { ...EMPTY_DOC, docNo: d.docNo, docDate: d.docDate, sellerName: d.sellerName, buyerName: d.buyerName, tradeTerm: d.tradeTerm, currency: d.currency || 'USD', remarks: '从 PDF 识别导入' } },
        docLang: 'zh',
        source: 'tradedesk-pdf',
        importedAt: new Date().toISOString(),
      });
      added++;
    }
    await reload();
    setPdfDocs(null);
    setImportMsg(`PDF 导入完成：进了 ${added} 条${skipped ? `，${skipped} 条没进（没认出编号/买方，或已经在记录里）` : ''}。`);
  }

  /** 从外贸文书台导出的 Excel 导入一张单证进记录：一个文件 = 一张单证。 */
  async function importExcel(file: File) {
    setImportMsg('正在读取 Excel…');
    try {
      const p = parseTradedeskExcel(await file.arrayBuffer());
      if (!p.docNo) { setImportMsg('这个 Excel 里没有读到单据编号，没导进去。'); return; }
      const dup = quotes.find((q) =>
        Object.entries(q.docData || {}).some(([k, v]) => v?.docNo === p.docNo && k === p.docKey));
      if (dup) {
        if (dup.source === 'tradedesk-pdf') {
          // 这条记录是先传 PDF 识别进来的（只有合计，没有货物明细）：Excel 补上明细，不另建记录。
          const merged = { ...dup.docData, [p.docKey]: { ...(dup.docData?.[p.docKey] || {}), ...toQuoteDocData(p)[p.docKey] } };
          await put(`/quotes/${dup.id}`, { items: p.items, docData: merged, note: `${dup.note || ''}；后补 Excel 货物明细` });
          await reload();
          setImportMsg(`单据 ${p.docNo} 已经在记录里了（${dup.id}，PDF 识别进来的），这次把 Excel 的货物明细补进去了，没有重复建记录。`);
        } else {
          setImportMsg(`单据 ${p.docNo} 已经在记录里了（${dup.id}），没有重复导入。`);
        }
        return;
      }
      let client = clients.find((c) => c.name === p.buyerName);
      if (!client && p.buyerName) {
        client = await post<Client>('/clients', {
          name: p.buyerName, source: 'tradedesk', grade: 'C', stage: 'potential',
          notes: '从外贸文书台 Excel 导入时自动登记',
        });
      }
      const q = await post<Quote>('/quotes', {
        clientId: client?.id ?? null,
        items: p.items,
        validUntil: '',
        status: 'draft',
        note: `从外贸文书台 Excel 导入（${p.docNo}，${p.docTitleCn}）`,
        docs: [p.docKey],
        docData: toQuoteDocData(p),
        docLang: 'zh',
        source: 'tradedesk-excel',
        importedAt: new Date().toISOString(),
      });
      await reload();
      setImportMsg(`已导入：${p.buyerName || '未填买方'} 的${p.docTitleCn}（${p.docNo}，${p.total.toLocaleString()} ${p.currency || 'USD'}），记录号 ${q.id}。Excel 里没有有效期，发送前记得填。`);
    } catch (e) {
      setImportMsg('这个 Excel 读不出来，没导进去：请确认是从外贸文书台点的“导出 Excel”。');
    }
  }

  async function reload() {
    setQuotes(await get<Quote[]>('/quotes'));
    setClients(await get<Client[]>('/clients'));
    setProfile(await get<Profile>('/profile'));
  }
  useEffect(() => { reload(); }, []);

  const clientName = (id: string | null) => clients.find((c) => c.id === id)?.name ?? '—';

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">单证管理（{quotes.length}）</h1>
        <div className="flex flex-wrap gap-2">
          <label className="btn btn-sm cursor-pointer">
            导入 TradeDesk Excel
            <input id="excel-import-input" aria-label="导入 TradeDesk Excel" type="file" accept=".xlsx,.xls" className="absolute h-px w-px opacity-0" onChange={async (e) => { const f = e.target.files?.[0]; if (f) await importExcel(f); e.target.value = ''; }} />
          </label>
          <label className="btn btn-sm cursor-pointer">
            导入 PDF（识别）
            <input id="pdf-import-input" aria-label="导入 PDF（识别）" type="file" accept=".pdf" className="absolute h-px w-px opacity-0" onChange={async (e) => { const f = e.target.files?.[0]; if (f) await importPdf(f); e.target.value = ''; }} />
          </label>
          <button className="btn btn-sm" onClick={() => setShowNew(!showNew)}>＋ 新增报价单</button>
        </div>
      </div>
      {importMsg && <p className="mt-3 text-xs text-muted">{importMsg}</p>}
      {pdfBusy && (
        <p className="mt-3 flex items-center gap-2 text-xs text-brand">
          <span>{pdfBusy}</span>
          <button className="btn btn-sm" onClick={() => { pdfCancelRef.current = true; }}>取消</button>
        </p>
      )}
      {pdfDocs && (
        <div className="card mt-4 p-4">
          <p className="text-sm font-semibold">PDF 识别结果 · 请核对后确认导入</p>
          <p className="mt-1 text-xs text-muted">PDF 是图片，靠识别读出来，数字可能认错，确认前请核对；认不出的格子是空的，确认时补上。货物明细识别不稳，只记合计金额。识别在浏览器本地跑，首次使用需联网加载识别组件。</p>
          <div className="mt-3 space-y-3">
            {pdfDocs.map((d, i) => (
              <div key={i} className="rounded border border-line p-3">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={!!pdfChecked[i]} onChange={(e) => setPdfChecked((c) => ({ ...c, [i]: e.target.checked }))} />
                  {d.docTitleCn}（第 {d.pages.join('、')} 页）
                </label>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <div><label className="label">单据编号</label><input className="field" value={d.docNo} onChange={(e) => setPdfDocs((ds) => ds!.map((x, j) => (j === i ? { ...x, docNo: e.target.value } : x)))} /></div>
                  <div><label className="label">日期</label><input className="field" type="date" value={d.docDate} onChange={(e) => setPdfDocs((ds) => ds!.map((x, j) => (j === i ? { ...x, docDate: e.target.value } : x)))} /></div>
                  <div><label className="label">买方</label><input className="field" value={d.buyerName} onChange={(e) => setPdfDocs((ds) => ds!.map((x, j) => (j === i ? { ...x, buyerName: e.target.value } : x)))} /></div>
                  <div><label className="label">合计金额</label><input className="field" type="number" value={d.total || ''} onChange={(e) => setPdfDocs((ds) => ds!.map((x, j) => (j === i ? { ...x, total: Number(e.target.value) || 0 } : x)))} /></div>
                  <div><label className="label">币种</label><input className="field" value={d.currency} onChange={(e) => setPdfDocs((ds) => ds!.map((x, j) => (j === i ? { ...x, currency: e.target.value } : x)))} /></div>
                  <div><label className="label">贸易术语</label><input className="field" value={d.tradeTerm} onChange={(e) => setPdfDocs((ds) => ds!.map((x, j) => (j === i ? { ...x, tradeTerm: e.target.value } : x)))} /></div>
                  <div><label className="label">有效期至</label><input className="field" type="date" value={d.validUntil} onChange={(e) => setPdfDocs((ds) => ds!.map((x, j) => (j === i ? { ...x, validUntil: e.target.value } : x)))} /></div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button className="btn btn-sm" onClick={confirmPdfImport}>确认导入勾选的单证</button>
            <button className="btn btn-sm" onClick={() => setPdfDocs(null)}>取消</button>
          </div>
        </div>
      )}

      <div className="card mt-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">单证系统 · 外贸文书台</p>
            <p className="mt-1 text-xs text-muted">报价单、FOB 表单、形式发票、销售合同、装箱单等 18 种单证，左填右预览，可导出 PDF / Excel。那个站不允许被别的页面框进去，所以这里是新窗口打开，不是嵌在页里。在文书台那边申请的单证，两种办法进记录：点“导出 Excel”再点上面“导入 TradeDesk Excel”，直接进；点“导出 PDF”再点“导入 PDF（识别）”，这边把图片认成文字，先给你核对一遍再确认进（一个文件一张或多张单证；全套 PDF 一次认出 6 种）。</p>
          </div>
          <a className="btn btn-sm" href="https://qiu.qiuzx.cc.cd/app" target="_blank" rel="noreferrer">打开单证系统</a>
        </div>
      </div>

      {showNew && (
        <NewQuoteForm
          key={prefillProduct?.id ?? fromInquiry?.inquiryId ?? 'new'}
          clients={clients}
          profile={profile}
          initialClientId={fromInquiry?.clientId}
          inquiryId={fromInquiry?.inquiryId}
          initialItems={
            prefillProduct
              ? [{ name: prefillProduct.name, spec: prefillProduct.spec, qty: prefillProduct.moq || 100, unit: prefillProduct.unit, unitPrice: prefillProduct.unitPrice, currency: prefillProduct.currency }]
              : fromInquiry
                ? [{ name: fromInquiry.product, spec: '', qty: fromInquiry.qty || 100, unit: 'sets', unitPrice: 0, currency: 'USD' }]
                : undefined
          }
          onDone={async () => { setShowNew(false); setPrefillProduct(null); setFromInquiry(null); reload(); }}
        />
      )}

      <div className="card mt-4 overflow-x-auto">
        <table className="w-full min-w-[880px]">
          <thead className="border-b border-line bg-brand-tint">
            <tr>
              <th className="th">编号</th><th className="th">客户</th><th className="th">单证</th><th className="th">金额</th>
              <th className="th">有效期至</th><th className="th">状态</th><th className="th">发送时间</th><th className="th"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {quotes.map((q) => {
              const total = (q.items || []).reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
              const docNames = (q.docs?.length ? q.docs : ['quotation']).map((t) => DOC_TYPE_MAP[t]?.name ?? t).join('、');
              return (
                <tr key={q.id} className="hover:bg-brand-tint/50">
                  <td className="td"><Link to={`/quotes/${q.id}`} className="font-mono text-xs hover:text-brand">{q.id}</Link>{q.source?.startsWith('tradedesk') && <span className="ml-2 rounded bg-brand-tint px-1 text-[10px] text-brand">文书台</span>}</td>
                  <td className="td">{clientName(q.clientId)}</td>
                  <td className="td max-w-48 truncate text-xs text-muted" title={docNames}>{docNames}</td>
                  <td className="td font-semibold">{total.toLocaleString()} {q.items?.[0]?.currency || 'USD'}</td>
                  <td className="td text-muted">{fmtDate(q.validUntil)}</td>
                  <td className="td"><span className="tag bg-brand-tint text-brand">{STATUS_LABEL[q.status] ?? q.status}</span></td>
                  <td className="td text-xs text-muted">{q.sentAt ? fmtDate(q.sentAt) : '—'}</td>
                  <td className="td text-right">
                    <Link className="mr-3 text-xs text-brand hover:underline" to={`/quotes/${q.id}`} title="在后台直接开这张报价的单证">开单证</Link>
                    <button className="btn-danger" onClick={async () => { if (confirm('删除该报价？')) { await del(`/quotes/${q.id}`); reload(); } }}>删除</button>
                  </td>
                </tr>
              );
            })}
            {quotes.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-sm text-muted">暂无报价</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewQuoteForm({ clients, profile, initialItems, initialClientId, inquiryId, onDone }: { clients: Client[]; profile: Profile | null; initialItems?: QuoteItem[]; initialClientId?: string | null; inquiryId?: string | null; onDone: () => void }) {
  const [clientId, setClientId] = useState(initialClientId ?? clients[0]?.id ?? '');
  useEffect(() => {
    if (initialClientId && !clientId) setClientId(initialClientId);
    else if (!clientId && clients[0]) setClientId(clients[0].id);
  }, [clients, initialClientId]);
  const [items, setItems] = useState<QuoteItem[]>(initialItems?.length ? initialItems : [{ name: '', spec: '', qty: 100, unit: 'pcs', unitPrice: 0, currency: 'USD' }]);
  /** 产品目录：新建报价时直接从目录拿产品，不用每次重填品名和价格。 */
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [catalogPick, setCatalogPick] = useState('');
  useEffect(() => { get<Product[]>('/products').then(setCatalog).catch(() => setCatalog([])); }, []);
  const [validUntil, setValidUntil] = useState(new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10));
  const [docs, setDocs] = useState<string[]>(['quotation']);
  const [docLang, setDocLang] = useState('zh');
  const [doc, setDoc] = useState<QuoteDoc>(EMPTY_DOC);
  const [docPrefilled, setDocPrefilled] = useState(false);
  /** 每种单证独有的栏位（共用栏位在 doc 里，填一次带进所有单证）。 */
  const [extras, setExtras] = useState<Record<string, Partial<QuoteDoc>>>({});

  // 卖方/银行默认从设置里带入，填一次就不用每张重填。
  useEffect(() => {
    if (!profile || docPrefilled) return;
    setDoc((d) => ({
      ...d,
      sellerName: profile.company || '',
      sellerAddress: profile.address || '',
      sellerContact: profile.yourName || '',
      sellerPhone: profile.phone || '',
      sellerEmail: profile.email || '',
      sellerTax: profile.taxId || '',
      bankName: profile.bankName || '',
      bankAddress: profile.bankAddress || '',
      bankAccount: profile.bankAccount || '',
      bankSwift: profile.bankSwift || '',
    }));
    setDocPrefilled(true);
  }, [profile, docPrefilled]);

  /** 选客户后，买方栏直接从客户台账带入（公司名、联系人、电话、邮箱）。 */
  function pickClient(id: string) {
    setClientId(id);
    const c = clients.find((x) => x.id === id);
    if (!c) return;
    setDoc((d) => ({ ...d, buyerName: c.name, buyerContact: c.contact, buyerPhone: c.phone, buyerEmail: c.email }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const selected = docs.length ? docs : ['quotation'];
    const docData: Record<string, QuoteDoc> = {};
    const nextExtras = { ...extras };
    // 新开的销售合同没填条款时，用 11 条模板打底。
    if (selected.includes('sales_contract') && !nextExtras.sales_contract?.contractTerms) {
      nextExtras.sales_contract = { ...(nextExtras.sales_contract || {}), contractTerms: CONTRACT_TERMS_TEMPLATE };
    }
    // 只申请报价单 / 形式发票、备注又空着时，用副标那句英文打底。
    const nextDoc = { ...doc };
    if (selected.every((t) => t === 'quotation' || t === 'proforma_invoice') && !nextDoc.remarks) {
      nextDoc.remarks = QUOTATION_REMARKS_DEFAULT;
    }
    selected.forEach((t) => { docData[t] = { ...nextDoc, ...(nextExtras[t] || {}) }; });
    await post('/quotes', { clientId, items: items.filter((i) => i.name), validUntil, note: nextDoc.remarks, docs: selected, docData, docLang, inquiryId: inquiryId ?? null });
    onDone();
  }

  return (
    <form onSubmit={submit} className="card mt-4 space-y-4 p-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className="label">客户（从客户台账选，买方栏自动带入）</label>
          <select className="field" value={clientId} onChange={(e) => pickClient(e.target.value)}>
            <option value="">（未关联）</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {inquiryId && <p className="mt-1 text-xs text-brand">来自询盘 {inquiryId}：保存后询盘自动变“已报价”。</p>}
        </div>
        <div>
          <label className="label">有效期至</label>
          <input type="date" className="field" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </div>
        <div>
          <label className="label">币种</label>
          <select className="field" value={items[0]?.currency || 'USD'}
            onChange={(e) => setItems(items.map((it) => ({ ...it, currency: e.target.value })))}>
            <option>USD</option><option>EUR</option><option>GBP</option><option>CNY</option>
          </select>
        </div>
        <div>
          <label className="label">单据语言</label>
          <select className="field" value={docLang} onChange={(e) => setDocLang(e.target.value)}>
            {DOC_LANGS.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
          </select>
        </div>
      </div>
      <DocFormSections
        doc={doc}
        onChange={(key, value) => setDoc((d) => ({ ...d, [key]: value }))}
        items={items}
        onItemsChange={setItems}
        docType={docs[0] || 'quotation'}
      />
      {catalog.length > 0 && (
        <div className="flex flex-wrap items-end gap-2 rounded border border-dashed border-line bg-brand-tint/40 p-3">
          <div className="min-w-0 flex-1">
            <label className="label">从产品目录添加（品名、规格、批发价直接带过来）</label>
            <select className="field" value={catalogPick} onChange={(e) => setCatalogPick(e.target.value)}>
              <option value="">选一个产品…</option>
              {catalog.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.spec ? ` · ${p.spec}` : ''}{p.unitPrice > 0 ? ` · ${p.unitPrice} ${p.currency}` : ' · 价格待定'}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn-outline"
            onClick={() => {
              const p = catalog.find((x) => x.id === catalogPick);
              if (!p) return;
              setItems((its) => [...its.filter((i) => i.name), { name: p.name, spec: p.spec, qty: p.moq || 100, unit: p.unit, unitPrice: p.unitPrice, currency: p.currency }]);
              setCatalogPick('');
            }}
          >＋ 加入货物</button>
        </div>
      )}
      {docs.map((t) => {
        const sections = DOC_EXTRA_SECTIONS[t];
        if (!sections) return null;
        const typeName = DOC_TYPES.find((d) => d.key === t)?.name ?? t;
        return (
          <div key={t}>
            <p className="mb-2 text-xs font-semibold text-brand">「{typeName}」专属栏位</p>
            {sections.map((s) => (
              <div key={s.title} className="mb-3">
                <p className="mb-2 text-xs font-semibold text-muted">{s.title}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {s.fields.map((f) => {
                    if (f.computed) {
                      const pt = packingTotals({ ...doc, ...(extras[t] || {}) });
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
                          <select className="field" value={(extras[t]?.[f.key as keyof QuoteDoc] as string) ?? ''}
                            onChange={(e) => setExtras((ex) => ({ ...ex, [t]: { ...(ex[t] || {}), [f.key as keyof QuoteDoc]: e.target.value } }))}>
                            <option value="">请选择</option>
                            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : f.textarea ? (
                          <textarea className="field" rows={f.rows ?? 2} value={(extras[t]?.[f.key as keyof QuoteDoc] as string) ?? ''}
                            onChange={(e) => setExtras((ex) => ({ ...ex, [t]: { ...(ex[t] || {}), [f.key as keyof QuoteDoc]: e.target.value } }))} />
                        ) : (
                          <input className="field" value={(extras[t]?.[f.key as keyof QuoteDoc] as string) ?? ''} placeholder={f.placeholder || ''}
                            onChange={(e) => setExtras((ex) => ({ ...ex, [t]: { ...(ex[t] || {}), [f.key as keyof QuoteDoc]: e.target.value } }))} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        );
      })}
      <div>
        <label className="label">要申请的单证（18 种可多选）已选 {docs.length} 种</label>
        <p className="mb-2 text-xs text-muted">上面填的单据信息、贸易信息、买卖双方、银行信息会直接带进勾的每种单证里，保存后进详情页逐张确认、打印。</p>
        <div className="mt-1 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {DOC_TYPES.map((d) => (
            <label key={d.key} className="flex cursor-pointer items-center gap-1.5 rounded border border-line px-2 py-1.5 text-xs">
              <input type="checkbox" checked={docs.includes(d.key)}
                onChange={(e) => setDocs(e.target.checked ? [...docs, d.key] : docs.filter((x) => x !== d.key))} />
              {d.name}
            </label>
          ))}
        </div>
      </div>
      <button className="btn" type="submit">保存报价并开单证</button>
    </form>
  );
}
