import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, post, put, del } from '../api';
import type { Inquiry, Grade } from '../types';
import { INQUIRY_STATUS_LABEL } from '../types';
import { fmtDateTime, downloadCsv } from '../utils';

/** 从留言里抠数量（与服务端 autoGrade 同一条规则）。 */
function parseQty(text: string): number {
  const m = text.match(/(\d[\d,]*)\s*(sets?|pcs|pieces|units|件|套)/i);
  return m ? Number(m[1].replace(/,/g, '')) || 0 : 0;
}

/** 询盘池：手动登记 + 独立站同步进线，A–D 分级，一键转客户。 */
export default function Inquiries() {
  const [items, setItems] = useState<Inquiry[]>([]);
  const [status, setStatus] = useState('all');
  const [showNew, setShowNew] = useState(false);
  const navigate = useNavigate();
  /** 自动化状态：独立站对接 + 两个开关。 */
  const [siteLink, setSiteLink] = useState<{ url: string; hasKey: boolean; autoSync: boolean; lastSyncAt: string | null } | null>(null);
  const [automation, setAutomation] = useState<{ autoGrade: boolean; autoDraft: boolean }>({ autoGrade: true, autoDraft: true });
  const [syncMsg, setSyncMsg] = useState('');

  async function reload() {
    setItems(await get<Inquiry[]>('/inquiries'));
  }
  useEffect(() => {
    reload();
    get<{ url: string; hasKey: boolean; autoSync: boolean; lastSyncAt: string | null }>('/site-link').then(setSiteLink).catch(() => {});
    get<{ automation: { autoGrade: boolean; autoDraft: boolean } }>('/automation').then((r) => setAutomation(r.automation)).catch(() => {});
  }, []);

  async function toggleAutomation(key: 'autoGrade' | 'autoDraft', value: boolean) {
    const next = { ...automation, [key]: value };
    setAutomation(next);
    await put('/automation', next);
  }

  async function syncNow() {
    setSyncMsg('正在同步…');
    try {
      const r = await post<{ imported: number }>('/sync/now', {});
      setSyncMsg(`同步完成：新进 ${r.imported} 条询盘。`);
      reload();
    } catch {
      setSyncMsg('同步失败：请先在设置里配好独立站地址和 Key（Northline 演示站暂无同步接口）。');
    }
  }

  const filtered = status === 'all' ? items : items.filter((i) => i.status === status);
  const statuses = ['new', 'graded', 'replied', 'quoted', 'won', 'closed'];

  async function grade(id: string, grade: Grade) {
    await put(`/inquiries/${id}`, { grade, status: 'graded', autoGraded: false });
    reload();
  }

  async function convert(id: string) {
    const r = await post<{ clientId: string }>(`/inquiries/${id}/convert`);
    if (confirm(`已转客户并生成 48h 回复待办。打开客户档案？`)) {
      window.location.href = `/clients/${r.clientId}`;
    }
    reload();
  }

  /** 从询盘生成报价：没转客户的先转，再跳到单证新建，产品和数量自动带过去；保存后询盘自动变“已报价”。 */
  async function quoteFromInquiry(i: Inquiry) {
    let clientId = i.clientId;
    if (!clientId) {
      const r = await post<{ clientId: string }>(`/inquiries/${i.id}/convert`);
      clientId = r.clientId;
    }
    navigate('/quotes', {
      state: {
        fromInquiry: {
          inquiryId: i.id, clientId,
          product: i.product, qty: parseQty(`${i.product || ''} ${i.message || ''}`),
        },
      },
    });
  }

  async function markReplied(i: Inquiry) {
    await put(`/inquiries/${i.id}`, { status: 'replied' });
    reload();
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      alert('已复制');
    } catch {
      alert('复制失败，请手动选中复制');
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">询盘池（{items.length}）</h1>
        <div className="flex gap-2">
          <button className="btn-outline btn-sm" onClick={() =>
            downloadCsv(`inquiries-${new Date().toISOString().slice(0, 10)}.csv`,
              ['ID', '时间', '姓名', '邮箱', '公司', '国家', '产品', '内容', '来源', '状态', '等级'],
              items.map((i) => [i.id, i.receivedAt, i.name, i.email, i.company, i.country, i.product, i.message, i.source, i.status, i.grade ?? '']))
          }>导出 CSV</button>
          <button className="btn btn-sm" onClick={() => setShowNew(!showNew)}>＋ 手动登记</button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => setStatus('all')}
          className={'rounded-md border px-3 py-1.5 text-xs font-semibold ' + (status === 'all' ? 'border-brand bg-brand text-white' : 'border-line text-muted')}>
          全部 {items.length}
        </button>
        {statuses.map((s) => (
          <button key={s} onClick={() => setStatus(s)}
            className={'rounded-md border px-3 py-1.5 text-xs font-semibold ' + (status === s ? 'border-brand bg-brand text-white' : 'border-line text-muted')}>
            {INQUIRY_STATUS_LABEL[s]} {items.filter((i) => i.status === s).length}
          </button>
        ))}
      </div>

      {/* 自动化：进线自动分级 + 自动回信草稿 + 48h 待办；独立站每小时自动同步一次 */}
      <div className="card mt-4 space-y-2 p-4">
        <p className="text-sm font-semibold">⚙️ 询盘自动化</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <label className="flex cursor-pointer items-center gap-1.5">
            <input type="checkbox" checked={automation.autoGrade} onChange={(e) => toggleAutomation('autoGrade', e.target.checked)} />
            自动分级 <span className="text-xs text-muted">（数量 / 目标市场 / 产品明确度 / 公司邮箱）</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input type="checkbox" checked={automation.autoDraft} onChange={(e) => toggleAutomation('autoDraft', e.target.checked)} />
            自动回信草稿 <span className="text-xs text-muted">（英文模板，按询盘填空）</span>
          </label>
          <span className="text-xs text-muted">新询盘进来自动：分级 → 写回信草稿 → 生成 48h 回复待办；报价一保存，询盘自动变“已报价”；成单后自动变“成交”。</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs text-muted">
            独立站同步：{siteLink?.url ? `已配置 ${siteLink.url}${siteLink.autoSync ? ' · 每小时自动同步' : ' · 自动同步关'}` : '未配置'}
            {siteLink?.lastSyncAt ? ` · 上次同步 ${siteLink.lastSyncAt.slice(0, 10)}` : ''}
          </span>
          <button className="btn-outline btn-sm" onClick={syncNow}>立即同步</button>
          {syncMsg && <span className="text-xs text-muted">{syncMsg}</span>}
          {!siteLink?.url && <span className="text-xs text-muted">（Northline 演示站暂无同步接口——等你有了自己的域名和部署，设置里填地址和 Key 就能自动同步。）</span>}
        </div>
      </div>

      {showNew && <NewInquiryForm onDone={() => { setShowNew(false); reload(); }} />}

      <div className="mt-4 space-y-3">
        {filtered.map((i) => (
          <div key={i.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted">{i.id}</span>
                  <span className="tag bg-brand-tint text-brand">{INQUIRY_STATUS_LABEL[i.status]}</span>
                  {i.source === 'website' && <span className="tag bg-green-50 text-green-700">独立站{i.sourceDetail ? ` · ${i.sourceDetail}` : ''}</span>}
                  {i.source === 'gmail' && <span className="tag bg-blue-50 text-blue-700">📧 Gmail{i.sourceDetail ? ` · ${i.sourceDetail.slice(0, 24)}` : ''}</span>}
                  {i.grade && <span className="tag bg-amber-50 text-amber-700">{i.grade} 级</span>}
                  {i.autoGraded && <span className="tag bg-paper text-muted">🤖 自动分级</span>}
                </div>
                <p className="mt-1.5 text-sm font-bold">{i.name} {i.company && <span className="font-normal text-muted">· {i.company}</span>}</p>
                <p className="text-xs text-muted">{i.email} {i.phone && `· ${i.phone}`} · {i.country || '未知地区'} · {fmtDateTime(i.receivedAt)}</p>
                {i.gradeReason && <p className="mt-0.5 text-xs text-muted">分级理由：{i.gradeReason}</p>}
                {i.product && <p className="mt-1 text-xs">意向产品：<span className="font-semibold">{i.product}</span></p>}
                {i.signal && <p className="mt-0.5 text-xs text-brand">⚡ {i.signal}</p>}
                {i.replies && i.replies.length > 0 && (
                  <p className="mt-0.5 text-xs text-muted">
                    🔁 回复 ×{i.replies.length} · 最近：{i.replies[i.replies.length - 1].text.slice(0, 60) || i.replies[i.replies.length - 1].subject}
                  </p>
                )}
                {i.attachments && i.attachments.length > 0 && (
                  <p className="mt-1 text-xs">
                    📎{' '}
                    {i.attachments.map((a) => (
                      <a key={a.file} className="mr-2 text-brand underline" href={`/api/inquiries/${i.id}/attachments/${a.file}`} download>
                        {a.name}
                      </a>
                    ))}
                  </p>
                )}
                <p className="mt-1 max-w-2xl text-sm text-muted">{i.message}</p>
                {i.replyDraft && (i.status === 'new' || i.status === 'graded') && (
                  <div className="mt-2 max-w-2xl rounded border border-blue-200 bg-blue-50/60 p-3">
                    <p className="text-xs font-semibold text-blue-800">✉️ 自动回信草稿（英文模板，检查一遍再发）</p>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">{i.replyDraft}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className="btn-outline btn-sm" onClick={() => copyText(i.replyDraft!)}>复制</button>
                      {i.phone && (
                        <a className="btn-outline btn-sm" target="_blank" rel="noreferrer"
                          href={`https://wa.me/${i.phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(i.replyDraft)}`}
                          onClick={() => markReplied(i)}>WhatsApp 发送</a>
                      )}
                      {i.email && (
                        <a className="btn-outline btn-sm"
                          href={`mailto:${i.email}?subject=${encodeURIComponent(`Re: ${i.product || 'your inquiry'}`)}&body=${encodeURIComponent(i.replyDraft)}`}
                          onClick={() => markReplied(i)}>邮件发送</a>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                {!i.grade && (
                  <div className="flex gap-1">
                    {(['A', 'B', 'C', 'D'] as Grade[]).map((g) => (
                      <button key={g} onClick={() => grade(i.id, g)}
                        className="h-7 w-7 rounded border border-line text-xs font-bold hover:border-brand hover:text-brand">{g}</button>
                    ))}
                  </div>
                )}
                <div className="flex gap-1">
                  <select className="field h-8 w-24 text-xs" value={i.status}
                    onChange={(e) => put(`/inquiries/${i.id}`, { status: e.target.value }).then(reload)}>
                    {statuses.map((s) => <option key={s} value={s}>{INQUIRY_STATUS_LABEL[s]}</option>)}
                  </select>
                  <button className="btn btn-sm h-8" onClick={() => quoteFromInquiry(i)}>生成报价</button>
                  {i.clientId ? (
                    <Link to={`/clients/${i.clientId}`} className="btn-outline btn-sm h-8">看客户</Link>
                  ) : (
                    <button className="btn-outline btn-sm h-8" onClick={() => convert(i.id)}>转客户</button>
                  )}
                  <button className="btn-danger" onClick={async () => { if (confirm('删除该询盘？')) { await del(`/inquiries/${i.id}`); reload(); } }}>删</button>
                </div>
              </div>
            </div>
          </div>
        ))}
        {filtered.length === 0 && <p className="card p-10 text-center text-sm text-muted">暂无询盘——独立站进线会自动出现在这里（设置中配置对接后点「立即同步」）</p>}
      </div>
    </div>
  );
}

function NewInquiryForm({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({ name: '', email: '', company: '', country: '', phone: '', product: '', message: '' });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await post('/inquiries', { ...form, source: 'manual' });
    onDone();
  }
  return (
    <form onSubmit={submit} className="card mt-4 grid gap-3 p-5 sm:grid-cols-3">
      <div><label className="label">姓名 *</label><input className="field" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
      <div><label className="label">邮箱 *</label><input type="email" className="field" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
      <div><label className="label">公司</label><input className="field" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></div>
      <div><label className="label">国家</label><input className="field" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></div>
      <div><label className="label">电话</label><input className="field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
      <div><label className="label">产品</label><input className="field" value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} /></div>
      <div className="sm:col-span-3"><label className="label">内容 *</label><textarea className="field" rows={2} required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></div>
      <div className="sm:col-span-3"><button className="btn" type="submit">登记</button>
        <span className="ml-2 text-xs text-muted">登记后自动分级、自动生成回信草稿和 48h 待办（开关在上面）。</span>
      </div>
    </form>
  );
}
