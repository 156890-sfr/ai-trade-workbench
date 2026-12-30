import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post, del } from '../api';
import type { Client, Stage } from '../types';
import { STAGE_LABEL, GRADE_CADENCE } from '../types';
import { fmtDate, downloadCsv, parseClientsCsv, today } from '../utils';

const STAGES: Stage[] = ['potential', 'intent', 'won', 'dormant'];

export default function Clients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const [q, setQ] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
  /** 取数状态：以前 reload() 失败是静默的——一次网络抖动（如转发 502）就会让页面永远停在
   * “客户台账（0）暂无客户”，而仪表盘/CRM 是另外两次取数、成功了，所以看着像数据丢了。
   * 现在：加载中显示“加载中…”，失败显示报错 + 自动重试一次 + 手动重试按钮。 */
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const retryTimer = useRef<number | null>(null);

  async function reload() {
    setLoadErr('');
    try {
      setClients(await get<Client[]>('/clients'));
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : '加载失败');
      if (retryTimer.current == null) {
        retryTimer.current = window.setTimeout(() => { retryTimer.current = null; reload(); }, 1500);
      }
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    reload();
    return () => { if (retryTimer.current != null) window.clearTimeout(retryTimer.current); };
  }, []);

  const filtered = clients
    .filter(
      (c) =>
        (stage === 'all' || c.stage === stage) &&
        (!q || [c.name, c.email, c.contact, c.country, c.product].join(' ').toLowerCase().includes(q.toLowerCase())),
    )
    /* 按紧急程度排：逾期的最前（逾期天数多的在前），其次按“下次跟进”从近到远。 */
    .sort((a, b) => {
      const overdueMs = (c: Client) =>
        c.nextFollowUp && c.nextFollowUp < today() ? new Date(today()).getTime() - new Date(c.nextFollowUp).getTime() : 0;
      const d = overdueMs(b) - overdueMs(a);
      if (d !== 0) return d;
      if (a.nextFollowUp && b.nextFollowUp) return a.nextFollowUp.localeCompare(b.nextFollowUp);
      if (a.nextFollowUp) return -1;
      if (b.nextFollowUp) return 1;
      return 0;
    });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">客户台账（{loading ? '…' : clients.length}）</h1>
        <div className="flex gap-2">
          <button className="btn-outline btn-sm" onClick={() => setShowImport(!showImport)}>导入 CSV</button>
          <button
            className="btn-outline btn-sm"
            onClick={() =>
              downloadCsv(`clients-${today()}.csv`,
                ['公司名', '联系人', '邮箱', '电话', '国家', '等级', '阶段', '产品', '上次跟进', '下次跟进'],
                clients.map((c) => [c.name, c.contact, c.email, c.phone, c.country, c.grade, STAGE_LABEL[c.stage], c.product, c.lastFollowUp, c.nextFollowUp]))
            }
          >
            导出 CSV
          </button>
          <button className="btn btn-sm" onClick={() => setShowNew(!showNew)}>＋ 新增客户</button>
        </div>
      </div>

      <WhatsAppPanel />

      {/* 四层台账 + 搜索 */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {(['all', ...STAGES] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStage(s)}
            className={'rounded-md border px-3 py-1.5 text-xs font-semibold ' +
              (stage === s ? 'border-brand bg-brand text-white' : 'border-line bg-paper text-muted hover:text-brand')}
          >
            {s === 'all' ? '全部' : STAGE_LABEL[s]}
            <span className="ml-1 opacity-70">{s === 'all' ? clients.length : clients.filter((c) => c.stage === s).length}</span>
          </button>
        ))}
        <input
          className="field ml-auto h-9 max-w-xs" placeholder="搜索公司/联系人/邮箱/国家…"
          value={q} onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {showNew && <NewClientForm onDone={() => { setShowNew(false); reload(); }} />}
      {showImport && <ImportCsvForm onDone={() => { setShowImport(false); reload(); }} />}

      {loadErr && (
        <div className="card mt-4 border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
          客户列表没加载出来（{loadErr}），不是没有客户。
          <button className="btn-outline btn-sm ml-2" onClick={() => { setLoading(true); reload(); }}>重新加载</button>
        </div>
      )}

      {/* 客户卡片：一个客户一张卡，信息分行标清楚，不再挤在十列表格里 */}
      <div className="mt-4 space-y-3">
        {filtered.map((c) => <ClientCard key={c.id} c={c} reload={reload} />)}
        {filtered.length === 0 && (
          <div className="card px-3 py-10 text-center text-sm text-muted">{loading ? '加载中…' : '暂无客户'}</div>
        )}
      </div>
      <p className="mt-3 text-xs text-muted">
        每个客户登记四项：手机号（联系人下面）、产品、标注、进来时间。台账按紧急程度排序：逾期最前，其次今/3 天内到期。
        逾期超过等级跟进周期（A+7 / B+14 / C+30 / D+45 天）的客户会标「沉睡预警」。
      </p>
    </div>
  );
}

const CADENCE_DAYS: Record<string, number> = { A: 7, B: 14, C: 30, D: 45 };
export const SOURCE_LABEL: Record<string, string> = {
  manual: '手动登记', website: '独立站', platform: 'B2B 平台',
  exhibition: '展会', social: '社媒', outreach: '主动开发', whatsapp: 'WhatsApp',
};

/** 逾期天数：下次跟进日已过才算，没过期为 0。CRM 表共用。 */
export function overdueDaysOf(c: Client): number {
  return c.nextFollowUp && c.nextFollowUp < today()
    ? Math.floor((new Date(today()).getTime() - new Date(c.nextFollowUp).getTime()) / 86400000)
    : 0;
}

/** 智能建议：按阶段 + 逾期 + 备注里的报价痕迹给一句话下一步。 */
export function smartSuggestion(c: Client, overdueDays: number): string {
  const text = `${c.notes} ${(c.timeline || []).map((t) => t.content).join(' ')}`;
  if (c.stage === 'dormant' || overdueDays > 45) return '沉睡客户：发一期新品目录或限时优惠，唤醒一次再判断。';
  if (overdueDays > 0) return `已逾期 ${overdueDays} 天：先跟进这个客户，问一句最新进展，别拖。`;
  if (c.stage === 'won') return '订单进行中：按节点跟进（生产、验货、出运），定期发进度照片给客户。';
  if (c.stage === 'intent') return '意向客户：已读未回时换个角度再推一次（发目录、新款或限时价），别只问在不在。';
  if (/报价已发|已报价/.test(text)) return '报价已发，等待客户反馈，到期再跟进。';
  return '新客户：48h 内首次回复，确认尺码分布和目标价再报实价。';
}

/** 一张客户卡：公司名 + 等级/阶段/来源/标签；联系人、国家、电话、邮箱各占一格；
 * 产品、标注各一行写全；跟进时间一条线；智能建议一整句；操作放底行。 */
function ClientCard({ c, reload }: { c: Client; reload: () => void }) {
  const overdueDays =
    c.nextFollowUp && c.nextFollowUp < today()
      ? Math.floor((new Date(today()).getTime() - new Date(c.nextFollowUp).getTime()) / 86400000)
      : 0;
  const dormant = overdueDays > (CADENCE_DAYS[c.grade] ?? 30);
  const entryDate = c.timeline?.[0]?.date || '';
  const waPhone = (c.phone || '').replace(/[^\d]/g, '');
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link to={`/clients/${c.id}`} className="text-base font-semibold hover:text-brand">{c.name}</Link>
        <div className="flex flex-wrap gap-1.5">
          <span className="tag bg-brand-tint text-brand">{c.grade} 级 · {GRADE_CADENCE[c.grade]}一跟</span>
          <span className="tag border border-line bg-paper text-muted">{STAGE_LABEL[c.stage]}</span>
          {dormant && <span className="tag border border-red-200 bg-red-50 font-semibold text-red-600">⚠ 沉睡预警</span>}
          <span className="tag border border-line bg-paper text-muted">{SOURCE_LABEL[c.source] || c.source || '手动登记'}</span>
          {(c.tags || []).map((t) => (
            <span key={t} className="tag border border-line bg-paper text-muted">{t}</span>
          ))}
        </div>
      </div>

      <div className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-muted">联系人</p>
          <p className="font-medium">{c.contact || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-muted">国家</p>
          <p>{c.country || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-muted">电话 / WhatsApp</p>
          <p>{c.phone ? <a className="font-medium text-brand hover:underline" href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer">{c.phone}</a> : '—'}</p>
        </div>
        <div>
          <p className="text-xs text-muted">邮箱</p>
          <p className="truncate" title={c.email}>{c.email || '—'}</p>
        </div>
      </div>

      <p className="mt-3 text-sm"><span className="text-xs text-muted">产品　</span>{c.product || '—'}</p>
      {c.notes && (
        <p className="mt-1 text-sm"><span className="text-xs text-muted">标注　</span><span className="text-muted">{c.notes}</span></p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded bg-brand-tint/50 px-3 py-2 text-sm">
        <span>进来 <b>{fmtDate(entryDate)}</b></span>
        <span>上次跟进 <b>{fmtDate(c.lastFollowUp)}</b></span>
        <span>
          下次跟进 <b className={overdueDays > 0 ? 'text-red-600' : ''}>{fmtDate(c.nextFollowUp)}</b>
          {overdueDays > 0 && <span className="ml-1 font-semibold text-red-600">逾期 {overdueDays} 天</span>}
        </span>
      </div>

      <p className="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm">
        💡 <b>智能建议：</b>{smartSuggestion(c, overdueDays)}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Link to={`/clients/${c.id}`} className="btn btn-sm">看详情 / 记跟进</Link>
        {waPhone && (
          <a className="btn-outline btn-sm" href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer">发 WhatsApp</a>
        )}
        <button
          className="btn-danger ml-auto"
          onClick={async () => { if (confirm(`删除客户「${c.name}」？`)) { await del(`/clients/${c.id}`); reload(); } }}
        >删除</button>
      </div>
    </div>
  );
}

type WaAccount = {
  id: string;
  label: string;
  phone?: string;
  state: 'connected' | 'waiting_qr' | 'disconnected' | 'not_running';
  number?: string;
  name?: string;
  since?: string;
};

/** 一张业务号卡：已连接显示号码和名字；未连接显示预留二维码位（可点刷新）+ 申请配对码。 */
function WaAccountCard({ a, tick }: { a: WaAccount; tick: number }) {
  const [phone, setPhone] = useState(a.phone || '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [qrTick, setQrTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  async function removeAccount() {
    if (!window.confirm(`删除${a.label}？这个号会断开登录，不再收新消息；台账里已经登记的客户不受影响。`)) return;
    try {
      await del('/whatsapp/accounts/' + a.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '删除失败');
    }
  }

  async function refreshQr() {
    setRefreshing(true);
    setErr('');
    try {
      await post('/whatsapp/accounts/' + a.id + '/refresh-qr', {});
      setQrTick((x) => x + 1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '刷新失败');
    } finally {
      setRefreshing(false);
    }
  }

  async function requestPair() {
    setBusy(true);
    setErr('');
    setCode('');
    try {
      const r = await post<{ code: string }>('/whatsapp/accounts/' + a.id + '/pair', { phone });
      setCode(r.code);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '申请失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={'card p-4 ' + (a.state === 'connected' ? 'border-green-300 bg-green-50' : '')}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">{a.label}</p>
        <button className="btn-outline btn-sm" onClick={removeAccount} title="删除这个业务号">删除</button>
      </div>
      {a.state === 'connected' ? (
        <>
          <p className="mt-1 text-sm text-green-800">
            已连接：+{a.number}{a.name ? `（${a.name}）` : ''}
          </p>
          <p className="mt-1 text-xs text-muted">
            这个号收到的客户消息自动登记进台账，抓 5 样：手机号、产品、信息、标注、进来时间；备注里会写是从这个业务号进来的。
          </p>
        </>
      ) : a.state === 'waiting_qr' ? (
        <div className="mt-2">
          <div className="flex items-center gap-3">
            <img src={`/api/whatsapp/qr/${a.id}?t=${tick + qrTick}`} alt="WhatsApp 登录二维码" className="h-36 w-36 rounded border border-line bg-white" />
            <div>
              <p className="text-xs text-muted">
                预留二维码位：拿这个业务号的 WhatsApp 扫码登录（设置 → 已关联设备 → 关联设备）。二维码几十秒换一张，页面自动刷新，也可以点下面按钮马上换一张新的。
              </p>
              <button className="btn-outline btn-sm mt-2" disabled={refreshing} onClick={refreshQr}>
                {refreshing ? '刷新中…' : '刷新二维码'}
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              className="field h-8 max-w-[180px] text-xs" placeholder="业务号手机号，如 86159…"
              value={phone} onChange={(e) => setPhone(e.target.value)}
            />
            <button className="btn-outline btn-sm" disabled={busy} onClick={requestPair}>
              {busy ? '生成中…' : '申请配对码'}
            </button>
          </div>
          {code && (
            <>
              <p className="mt-2 text-sm">
                配对码：<span className="font-mono text-lg font-bold tracking-widest">{code}</span>
              </p>
              <p className="text-xs text-muted">
                在该号码的 WhatsApp → 设置 → 已关联设备 → 关联设备 → 改用电话号码关联，输入此码（几分钟内有效）。登录后这张卡就显示已连接和号码。
              </p>
            </>
          )}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </div>
      ) : (
        <p className="mt-1 text-xs text-muted">桥没在跑，启动后这里会显示扫码二维码。</p>
      )}
    </div>
  );
}

/** WhatsApp 绑定面板：可多开业务号。每个号一张卡：已连接显示号码和名字，
 * 未连接显示自己的扫码二维码（3 秒一刷）；点“添加业务号”再开一个号。 */
function WhatsAppPanel() {
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [tick, setTick] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [label, setLabel] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () =>
      get<WaAccount[]>('/whatsapp/accounts')
        .then((a) => { if (alive) setAccounts(a); })
        .catch(() => {});
    load();
    const t = setInterval(() => { load(); setTick((x) => x + 1); }, 3000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  async function addAccount(e: React.FormEvent) {
    e.preventDefault();
    await post('/whatsapp/accounts', { label: label.trim() || '业务号', phone: phone.trim() });
    setLabel('');
    setPhone('');
    setShowAdd(false);
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">WhatsApp 同步</p>
          <p className="text-xs text-muted">多业务号自动登记客户：扫码或申请配对码登录，连上就自动同步采集进台账。</p>
        </div>
        <button className="btn-outline btn-sm" onClick={() => setShowAdd(!showAdd)}>＋ 添加业务号</button>
      </div>
      {showAdd && (
        <form onSubmit={addAccount} className="mt-2 flex flex-wrap gap-2">
          <input
            className="field h-9 max-w-xs" placeholder="给这个业务号起个名字，如：业务员小王"
            value={label} onChange={(e) => setLabel(e.target.value)}
          />
          <input
            className="field h-9 max-w-xs" placeholder="业务号手机号（可填，方便以后申请配对码）"
            value={phone} onChange={(e) => setPhone(e.target.value)}
          />
          <button className="btn btn-sm" type="submit">生成二维码</button>
        </form>
      )}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {accounts.map((a) => <WaAccountCard key={a.id} a={a} tick={tick} />)}
        {accounts.length === 0 && (
          <p className="text-sm text-muted">还没有业务号，点右上角“添加业务号”生成二维码扫码登录。</p>
        )}
      </div>
    </div>
  );
}

function NewClientForm({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({
    name: '', contact: '', email: '', phone: '', country: '', product: '',
    grade: 'C', stage: 'potential', source: 'manual', notes: '',
  });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await post('/clients', form);
    onDone();
  }
  return (
    <form onSubmit={submit} className="card mt-4 grid gap-3 p-5 sm:grid-cols-3">
      <div><label className="label">公司名 *</label><input className="field" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
      <div><label className="label">联系人 · 职位</label><input className="field" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></div>
      <div><label className="label">邮箱</label><input type="email" className="field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
      <div><label className="label">电话/WhatsApp</label><input className="field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
      <div><label className="label">国家</label><input className="field" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></div>
      <div><label className="label">主营产品</label><input className="field" value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} /></div>
      <div>
        <label className="label">等级（决定跟进节奏）</label>
        <select className="field" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
          <option value="A">A（7 天一跟）</option><option value="B">B（14 天一跟）</option>
          <option value="C">C（30 天一跟）</option><option value="D">D（45 天一跟）</option>
        </select>
      </div>
      <div>
        <label className="label">阶段</label>
        <select className="field" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
          {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </select>
      </div>
      <div>
        <label className="label">来源</label>
        <select className="field" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
          <option value="manual">手动录入</option><option value="website">独立站</option>
          <option value="platform">B2B 平台</option><option value="exhibition">展会</option>
          <option value="social">社媒</option><option value="outreach">主动开发</option>
        </select>
      </div>
      <div className="sm:col-span-3"><label className="label">备注</label><input className="field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
      <div className="sm:col-span-3"><button className="btn" type="submit">保存</button></div>
    </form>
  );
}

function ImportCsvForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const rows = parseClientsCsv(text);
    for (const row of rows) {
      await post('/clients', { name: row.company || row.name, email: row.email, country: row.country, phone: row.phone, product: row.product, contact: row.name });
    }
    onDone();
  }
  return (
    <form onSubmit={submit} className="card mt-4 space-y-3 p-5">
      <p className="text-sm font-semibold">粘贴 CSV（首行表头：name,email,company,country,phone,product）</p>
      <textarea className="field" rows={5} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'name,email,company,country\nJohn,john@x.com,Acme,US'} />
      <button className="btn" type="submit" disabled={!text.trim()}>导入</button>
    </form>
  );
}
