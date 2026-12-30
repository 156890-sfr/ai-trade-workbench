import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api';
import type { Client, Grade, Stage } from '../types';
import { STAGE_LABEL } from '../types';
import { fmtDate, downloadCsv, today } from '../utils';
import { SOURCE_LABEL, smartSuggestion, overdueDaysOf } from './Clients';

const STAGES: Stage[] = ['potential', 'intent', 'won', 'dormant'];
const GRADES: Grade[] = ['A', 'B', 'C', 'D'];

/** CRM 客户表：跟「客户」台账同一批数据，换成一行一个客户的密表，方便筛选、排序、导出——以后想加列、改筛选项直接说。 */
export default function Crm() {
  const [clients, setClients] = useState<Client[]>([]);
  const [q, setQ] = useState('');
  const [grade, setGrade] = useState<Grade | 'all'>('all');
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const [source, setSource] = useState('all');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  /** 跟客户台账页同一个坑：以前取数失败是静默的，一次网络抖动页面就一直显示 0 条。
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

  const overdueCount = clients.filter((c) => overdueDaysOf(c) > 0).length;
  const dueThisWeek = clients.filter((c) => {
    if (!c.nextFollowUp || overdueDaysOf(c) > 0) return false;
    const diff = (new Date(c.nextFollowUp).getTime() - new Date(today()).getTime()) / 86400000;
    return diff >= 0 && diff <= 7;
  }).length;

  const filtered = clients
    .filter((c) => {
      if (grade !== 'all' && c.grade !== grade) return false;
      if (stage !== 'all' && c.stage !== stage) return false;
      if (source !== 'all' && c.source !== source) return false;
      if (onlyOverdue && overdueDaysOf(c) <= 0) return false;
      if (q && ![c.name, c.email, c.contact, c.country, c.product, c.notes].join(' ').toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    })
    /* 按紧急程度排：逾期的最前（逾期天数多的在前），其次按“下次跟进”从近到远。 */
    .sort((a, b) => {
      const d = overdueDaysOf(b) - overdueDaysOf(a);
      if (d !== 0) return d;
      if (a.nextFollowUp && b.nextFollowUp) return a.nextFollowUp.localeCompare(b.nextFollowUp);
      if (a.nextFollowUp) return -1;
      if (b.nextFollowUp) return 1;
      return 0;
    });

  const sources = Array.from(new Set(clients.map((c) => c.source)));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">CRM 客户表（{loading ? '…' : clients.length}）</h1>
        <button
          className="btn-outline btn-sm"
          onClick={() =>
            downloadCsv(`crm-${today()}.csv`,
              ['公司名', '联系人', '国家', '电话', '邮箱', '等级', '阶段', '来源', '产品', '标注', '进来时间', '上次跟进', '下次跟进', '逾期天数', '智能建议'],
              filtered.map((c) => [c.name, c.contact, c.country, c.phone, c.email, c.grade, STAGE_LABEL[c.stage], SOURCE_LABEL[c.source] || c.source, c.product, c.notes, c.timeline?.[0]?.date || '', c.lastFollowUp, c.nextFollowUp, overdueDaysOf(c), smartSuggestion(c, overdueDaysOf(c))]))
          }
        >
          导出 CSV
        </button>
      </div>

      <p className="mt-1 text-xs text-muted">跟「客户」台账是同一批客户，改一边另一边同步变。这张表是一行一个客户，方便筛、排、导；以后想加列（比如成交金额、最近一次报价）或改筛选项，直接说。</p>

      {loadErr && (
        <div className="card mt-4 border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
          客户列表没加载出来（{loadErr}），不是没有客户。
          <button className="btn-outline btn-sm ml-2" onClick={() => { setLoading(true); reload(); }}>重新加载</button>
        </div>
      )}

      {/* 统计 */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-3"><p className="text-xs text-muted">客户总数</p><p className="text-xl font-bold">{clients.length}</p></div>
        <div className="card p-3"><p className="text-xs text-muted">等级分布</p><p className="text-xl font-bold">{GRADES.map((g) => `${g} ${clients.filter((c) => c.grade === g).length}`).join(' · ')}</p></div>
        <div className="card p-3"><p className="text-xs text-muted">逾期未跟进</p><p className="text-xl font-bold text-red-600">{overdueCount}</p></div>
        <div className="card p-3"><p className="text-xs text-muted">本周需跟进</p><p className="text-xl font-bold">{dueThisWeek}</p></div>
      </div>

      {/* 筛选 */}
      <div className="card mt-4 flex flex-wrap items-center gap-2 p-3">
        <input className="field w-56" placeholder="搜公司 / 联系人 / 产品 / 备注…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field w-24" value={grade} onChange={(e) => setGrade(e.target.value as Grade | 'all')}>
          <option value="all">等级全部</option>
          {GRADES.map((g) => <option key={g} value={g}>{g} 级</option>)}
        </select>
        <select className="field w-28" value={stage} onChange={(e) => setStage(e.target.value as Stage | 'all')}>
          <option value="all">阶段全部</option>
          {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </select>
        <select className="field w-28" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="all">来源全部</option>
          {sources.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s] || s}</option>)}
        </select>
        <label className="flex cursor-pointer items-center gap-1.5 text-sm">
          <input type="checkbox" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} />
          只看逾期
        </label>
        <span className="ml-auto text-xs text-muted">共 {filtered.length} 条</span>
      </div>

      {/* 表格 */}
      <div className="card mt-4 overflow-x-auto p-0">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="px-3 py-2.5">客户</th>
              <th className="px-3 py-2.5">国家</th>
              <th className="px-3 py-2.5">电话 · WhatsApp</th>
              <th className="px-3 py-2.5">邮箱</th>
              <th className="px-3 py-2.5">等级</th>
              <th className="px-3 py-2.5">阶段</th>
              <th className="px-3 py-2.5">来源</th>
              <th className="px-3 py-2.5">产品</th>
              <th className="px-3 py-2.5">标注</th>
              <th className="px-3 py-2.5">进来时间</th>
              <th className="px-3 py-2.5">上次跟进</th>
              <th className="px-3 py-2.5">下次跟进</th>
              <th className="px-3 py-2.5">智能建议</th>
              <th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const od = overdueDaysOf(c);
              const waPhone = (c.phone || '').replace(/[^\d]/g, '');
              return (
                <tr key={c.id} className="border-b border-line last:border-0 hover:bg-brand-tint/40">
                  <td className="px-3 py-2.5">
                    <Link to={`/clients/${c.id}`} className="font-semibold hover:text-brand">{c.name}</Link>
                    <p className="text-xs text-muted">{c.contact}</p>
                  </td>
                  <td className="px-3 py-2.5">{c.country || '—'}</td>
                  <td className="px-3 py-2.5">
                    {waPhone ? <a className="text-brand hover:underline" target="_blank" rel="noreferrer" href={`https://wa.me/${waPhone}`}>{c.phone}</a> : '—'}
                  </td>
                  <td className="max-w-[180px] truncate px-3 py-2.5" title={c.email}>{c.email || '—'}</td>
                  <td className="px-3 py-2.5"><span className="tag bg-amber-50 text-amber-700">{c.grade} 级</span></td>
                  <td className="px-3 py-2.5">{STAGE_LABEL[c.stage]}</td>
                  <td className="px-3 py-2.5">{SOURCE_LABEL[c.source] || c.source}</td>
                  <td className="max-w-[200px] truncate px-3 py-2.5" title={c.product}>{c.product || '—'}</td>
                  <td className="max-w-[180px] truncate px-3 py-2.5" title={c.notes}>{c.notes || '—'}</td>
                  <td className="px-3 py-2.5">{fmtDate(c.timeline?.[0]?.date || '')}</td>
                  <td className="px-3 py-2.5">{fmtDate(c.lastFollowUp)}</td>
                  <td className="px-3 py-2.5">
                    <span className={od > 0 ? 'font-semibold text-red-600' : ''}>{fmtDate(c.nextFollowUp)}</span>
                    {od > 0 && <span className="ml-1 text-xs font-semibold text-red-600">逾期 {od} 天</span>}
                  </td>
                  <td className="max-w-[240px] px-3 py-2.5 text-xs text-muted">{smartSuggestion(c, od)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <Link to={`/clients/${c.id}`} className="mr-2 text-brand hover:underline">看详情</Link>
                    <Link to={`/clients/${c.id}`} className="text-brand hover:underline">记跟进</Link>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr><td colSpan={14} className="px-3 py-6 text-center text-sm text-muted">{loading ? '加载中…' : '没有符合条件的客户。'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
