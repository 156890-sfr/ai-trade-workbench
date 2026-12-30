import { useEffect, useRef, useState } from 'react';
import { get, post, put, del } from '../api';
import type { Supplier } from '../types';

const STATUS_LABEL: Record<Supplier['status'], string> = { active: '合作中', evaluating: '待考察', paused: '已暂停' };

/** 供应商：工厂 / 辅料 / 包装商都放这里；新增/编辑/删除都在这页。 */
export default function Suppliers() {
  const [items, setItems] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const retryTimer = useRef<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', category: '', contact: '', phone: '', status: 'evaluating' as Supplier['status'], notes: '' });

  async function reload() {
    setLoadErr('');
    try {
      setItems(await get<Supplier[]>('/suppliers'));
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

  function startEdit(it: Supplier) {
    setEditingId(it.id);
    setForm({ name: it.name, category: it.category || '', contact: it.contact || '', phone: it.phone || '', status: it.status, notes: it.notes || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function resetForm() {
    setEditingId(null);
    setForm({ name: '', category: '', contact: '', phone: '', status: 'evaluating', notes: '' });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    const body = {
      name: form.name.trim(), category: form.category.trim(), contact: form.contact.trim(),
      phone: form.phone.trim(), status: form.status, notes: form.notes.trim(),
    };
    if (editingId) await put(`/suppliers/${editingId}`, body);
    else await post('/suppliers', body);
    resetForm();
    reload();
  }

  return (
    <div>
      <h1 className="page-title">供应商（{loading ? '…' : items.length}）</h1>

      <form onSubmit={submit} className="card mt-4 grid gap-3 p-5 sm:grid-cols-3">
        <div><label className="label">供应商名 *</label><input className="field" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="如：示例供应商 A" /></div>
        <div><label className="label">主营类别</label><input className="field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="如：足球球衣定制 / 包装/吊牌" /></div>
        <div>
          <label className="label">状态</label>
          <select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Supplier['status'] })}>
            <option value="active">合作中</option><option value="evaluating">待考察</option><option value="paused">已暂停</option>
          </select>
        </div>
        <div><label className="label">联系人</label><input className="field" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></div>
        <div><label className="label">电话 / 微信</label><input className="field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
        <div><label className="label">备注</label><input className="field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        <div className="flex gap-2 sm:col-span-3">
          <button className="btn" type="submit">{editingId ? '保存修改' : '＋ 新增供应商'}</button>
          {editingId && <button className="btn-outline" type="button" onClick={resetForm}>取消编辑</button>}
        </div>
      </form>

      {loadErr && (
        <div className="card mt-4 border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
          供应商没加载出来（{loadErr}），不是没有供应商。
          <button className="btn-outline btn-sm ml-2" onClick={() => { setLoading(true); reload(); }}>重新加载</button>
        </div>
      )}

      <div className="card mt-4 overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="px-3 py-2.5">供应商</th><th className="px-3 py-2.5">主营</th>
              <th className="px-3 py-2.5">状态</th><th className="px-3 py-2.5">联系人</th>
              <th className="px-3 py-2.5">电话</th><th className="px-3 py-2.5">备注</th><th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-line last:border-0 hover:bg-brand-tint/40">
                <td className="px-3 py-2.5 font-medium">{it.name}</td>
                <td className="px-3 py-2.5 text-muted">{it.category || '—'}</td>
                <td className="px-3 py-2.5"><span className={'tag ' + (it.status === 'active' ? 'bg-green-50 text-green-700' : it.status === 'evaluating' ? 'bg-amber-50 text-amber-700' : 'bg-paper text-muted')}>{STATUS_LABEL[it.status]}</span></td>
                <td className="px-3 py-2.5">{it.contact || '—'}</td>
                <td className="px-3 py-2.5">{it.phone || '—'}</td>
                <td className="max-w-[200px] truncate px-3 py-2.5 text-muted" title={it.notes}>{it.notes || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <button className="mr-2 text-brand hover:underline" onClick={() => startEdit(it)}>编辑</button>
                  <button className="text-red-600 hover:underline" onClick={async () => { if (confirm(`删除供应商「${it.name}」？`)) { await del(`/suppliers/${it.id}`); reload(); } }}>删除</button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-sm text-muted">{loading ? '加载中…' : '暂无供应商'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
