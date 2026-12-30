import { useEffect, useRef, useState } from 'react';
import { get, post, put, del } from '../api';
import type { InventoryItem } from '../types';

/** 库存：每种产品一条，现货 + 在途分开记；新增/编辑/删除都在这页。 */
export default function Inventory() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const retryTimer = useRef<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ product: '', spec: '', stock: '', inTransit: '', unit: 'sets', notes: '' });

  async function reload() {
    setLoadErr('');
    try {
      setItems(await get<InventoryItem[]>('/inventory'));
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

  function startEdit(it: InventoryItem) {
    setEditingId(it.id);
    setForm({
      product: it.product, spec: it.spec || '', stock: String(it.stock ?? ''),
      inTransit: String(it.inTransit ?? ''), unit: it.unit || 'sets', notes: it.notes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function resetForm() {
    setEditingId(null);
    setForm({ product: '', spec: '', stock: '', inTransit: '', unit: 'sets', notes: '' });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.product.trim()) return;
    const body = {
      product: form.product.trim(), spec: form.spec.trim(),
      stock: Number(form.stock || 0), inTransit: Number(form.inTransit || 0),
      unit: form.unit || 'sets', notes: form.notes.trim(),
    };
    if (editingId) await put(`/inventory/${editingId}`, body);
    else await post('/inventory', body);
    resetForm();
    reload();
  }

  const totalStock = items.reduce((s, x) => s + (x.stock || 0), 0);
  const totalTransit = items.reduce((s, x) => s + (x.inTransit || 0), 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">库存（{loading ? '…' : items.length}）</h1>
        <p className="text-sm text-muted">现货 {totalStock} · 在途 {totalTransit}</p>
      </div>

      <form onSubmit={submit} className="card mt-4 grid gap-3 p-5 sm:grid-cols-3">
        <div><label className="label">产品 *</label><input className="field" required value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} placeholder="如：2026/27 利物浦主场" /></div>
        <div><label className="label">规格 / 版本</label><input className="field" value={form.spec} onChange={(e) => setForm({ ...form, spec: e.target.value })} placeholder="如：球迷版 Fan Version" /></div>
        <div><label className="label">单位</label><input className="field" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="sets / pcs" /></div>
        <div><label className="label">现货数量</label><input type="number" min="0" className="field" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></div>
        <div><label className="label">在途数量</label><input type="number" min="0" className="field" value={form.inTransit} onChange={(e) => setForm({ ...form, inTransit: e.target.value })} /></div>
        <div><label className="label">备注</label><input className="field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        <div className="flex gap-2 sm:col-span-3">
          <button className="btn" type="submit">{editingId ? '保存修改' : '＋ 新增库存'}</button>
          {editingId && <button className="btn-outline" type="button" onClick={resetForm}>取消编辑</button>}
        </div>
      </form>

      {loadErr && (
        <div className="card mt-4 border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
          库存没加载出来（{loadErr}），不是没有库存。
          <button className="btn-outline btn-sm ml-2" onClick={() => { setLoading(true); reload(); }}>重新加载</button>
        </div>
      )}

      <div className="card mt-4 overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="px-3 py-2.5">产品</th><th className="px-3 py-2.5">规格</th>
              <th className="px-3 py-2.5">现货</th><th className="px-3 py-2.5">在途</th>
              <th className="px-3 py-2.5">合计</th><th className="px-3 py-2.5">备注</th><th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-line last:border-0 hover:bg-brand-tint/40">
                <td className="px-3 py-2.5 font-medium">{it.product}</td>
                <td className="px-3 py-2.5 text-muted">{it.spec || '—'}</td>
                <td className="px-3 py-2.5 font-semibold">{it.stock}</td>
                <td className="px-3 py-2.5">{it.inTransit}</td>
                <td className="px-3 py-2.5">{(it.stock || 0) + (it.inTransit || 0)} {it.unit}</td>
                <td className="max-w-[200px] truncate px-3 py-2.5 text-muted" title={it.notes}>{it.notes || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <button className="mr-2 text-brand hover:underline" onClick={() => startEdit(it)}>编辑</button>
                  <button className="text-red-600 hover:underline" onClick={async () => { if (confirm(`删除库存「${it.product}」？`)) { await del(`/inventory/${it.id}`); reload(); } }}>删除</button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-sm text-muted">{loading ? '加载中…' : '暂无库存'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
