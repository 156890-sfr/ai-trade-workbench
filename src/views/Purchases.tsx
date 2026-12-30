import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post, put, del } from '../api';
import type { PurchaseOrder, Order } from '../types';
import { fmtDate } from '../utils';

const STATUS_LABEL: Record<PurchaseOrder['status'], string> = { ordered: '已下单', pending: '待下单', received: '已到货' };

/** 订购单：向工厂/供应商下的采购单（CG-…），关联销售订单（PO-…）；新增/编辑/删除都在这页。 */
export default function Purchases() {
  const [items, setItems] = useState<PurchaseOrder[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const retryTimer = useRef<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ product: '', qty: '', unit: 'sets', supplier: '', orderId: '', status: 'pending' as PurchaseOrder['status'], orderDate: '', notes: '' });

  async function reload() {
    setLoadErr('');
    try {
      const [ps, os] = await Promise.all([get<PurchaseOrder[]>('/purchases'), get<Order[]>('/orders')]);
      setItems(ps);
      setOrders(os);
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

  function startEdit(it: PurchaseOrder) {
    setEditingId(it.id);
    setForm({
      product: it.product, qty: String(it.qty ?? ''), unit: it.unit || 'sets',
      supplier: it.supplier || '', orderId: it.orderId || '', status: it.status,
      orderDate: it.orderDate || '', notes: it.notes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function resetForm() {
    setEditingId(null);
    setForm({ product: '', qty: '', unit: 'sets', supplier: '', orderId: '', status: 'pending', orderDate: '', notes: '' });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.product.trim()) return;
    const body = {
      product: form.product.trim(), qty: Number(form.qty || 0), unit: form.unit || 'sets',
      supplier: form.supplier.trim(), orderId: form.orderId || null, status: form.status,
      orderDate: form.orderDate, notes: form.notes.trim(),
    };
    if (editingId) await put(`/purchases/${editingId}`, body);
    else await post('/purchases', body);
    resetForm();
    reload();
  }

  return (
    <div>
      <h1 className="page-title">订购单（{loading ? '…' : items.length}）</h1>

      <form onSubmit={submit} className="card mt-4 grid gap-3 p-5 sm:grid-cols-3">
        <div><label className="label">产品 *</label><input className="field" required value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} placeholder="如：2026/27 利物浦主场球迷版" /></div>
        <div><label className="label">数量</label><input type="number" min="0" className="field" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} /></div>
        <div><label className="label">单位</label><input className="field" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="sets / pcs" /></div>
        <div><label className="label">供应商</label><input className="field" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} placeholder="填供应商名" /></div>
        <div>
          <label className="label">关联销售订单</label>
          <select className="field" value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })}>
            <option value="">不关联</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.id}</option>)}
          </select>
        </div>
        <div>
          <label className="label">状态</label>
          <select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PurchaseOrder['status'] })}>
            <option value="pending">待下单</option><option value="ordered">已下单</option><option value="received">已到货</option>
          </select>
        </div>
        <div><label className="label">下单日期</label><input type="date" className="field" value={form.orderDate} onChange={(e) => setForm({ ...form, orderDate: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className="label">备注</label><input className="field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        <div className="flex gap-2 sm:col-span-3">
          <button className="btn" type="submit">{editingId ? '保存修改' : '＋ 新增订购单'}</button>
          {editingId && <button className="btn-outline" type="button" onClick={resetForm}>取消编辑</button>}
        </div>
      </form>

      {loadErr && (
        <div className="card mt-4 border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
          订购单没加载出来（{loadErr}），不是没有订购单。
          <button className="btn-outline btn-sm ml-2" onClick={() => { setLoading(true); reload(); }}>重新加载</button>
        </div>
      )}

      <div className="card mt-4 overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="px-3 py-2.5">订购单号</th><th className="px-3 py-2.5">产品</th>
              <th className="px-3 py-2.5">数量</th><th className="px-3 py-2.5">供应商</th>
              <th className="px-3 py-2.5">关联订单</th><th className="px-3 py-2.5">状态</th>
              <th className="px-3 py-2.5">下单日期</th><th className="px-3 py-2.5">备注</th><th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-line last:border-0 hover:bg-brand-tint/40">
                <td className="px-3 py-2.5 font-mono font-bold">{it.id}</td>
                <td className="px-3 py-2.5">{it.product}</td>
                <td className="px-3 py-2.5">{it.qty} {it.unit}</td>
                <td className="px-3 py-2.5 text-muted">{it.supplier || '—'}</td>
                <td className="px-3 py-2.5">
                  {it.orderId ? <Link to={`/orders/${it.orderId}`} className="font-mono text-brand hover:underline">{it.orderId}</Link> : '—'}
                </td>
                <td className="px-3 py-2.5"><span className={'tag ' + (it.status === 'ordered' ? 'bg-green-50 text-green-700' : it.status === 'received' ? 'bg-brand-tint text-brand' : 'bg-amber-50 text-amber-700')}>{STATUS_LABEL[it.status]}</span></td>
                <td className="px-3 py-2.5">{fmtDate(it.orderDate)}</td>
                <td className="max-w-[160px] truncate px-3 py-2.5 text-muted" title={it.notes}>{it.notes || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <button className="mr-2 text-brand hover:underline" onClick={() => startEdit(it)}>编辑</button>
                  <button className="text-red-600 hover:underline" onClick={async () => { if (confirm(`删除订购单「${it.id}」？`)) { await del(`/purchases/${it.id}`); reload(); } }}>删除</button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-sm text-muted">{loading ? '加载中…' : '暂无订购单'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
