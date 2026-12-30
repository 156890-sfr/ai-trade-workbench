import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api';
import type { Quote, Order, Client } from '../types';

/** 销售数据：不用新数据，直接用已有的报价/订单算统计——按月、按客户的报价总额、订单总额、成交情况。
 * 单价 0 的报价按 0 计（价格待确认，不是实价）；金额都是 USD。 */

function quoteTotal(q: Quote): number {
  return (q.items || []).reduce((s, it) => s + (it.qty || 0) * (it.unitPrice || 0), 0);
}

function quoteMonth(q: Quote): string {
  if (q.createdAt) return q.createdAt.slice(0, 7);
  const m = q.id.match(/(\d{4})(\d{2})\d{2}/);
  return m ? `${m[1]}-${m[2]}` : '未知';
}

function orderMonth(o: Order): string {
  if (o.stages?.pi) return o.stages.pi.slice(0, 7);
  const m = o.id.match(/(\d{4})(\d{2})\d{2}/);
  return m ? `${m[1]}-${m[2]}` : '未知';
}

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export default function Sales() {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const retryTimer = useRef<number | null>(null);

  async function reload() {
    setLoadErr('');
    try {
      const [qs, os, cs] = await Promise.all([
        get<Quote[]>('/quotes'), get<Order[]>('/orders'), get<Client[]>('/clients'),
      ]);
      setQuotes(qs);
      setOrders(os);
      setClients(cs);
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

  const clientName = (id: string | null) => clients.find((c) => c.id === id)?.name ?? '—';
  const quoteSum = quotes.reduce((s, q) => s + quoteTotal(q), 0);
  const confirmedSum = quotes.filter((q) => q.status === 'confirmed').reduce((s, q) => s + quoteTotal(q), 0);
  const orderSum = orders.reduce((s, o) => s + (o.amount || 0), 0);
  const orderedQuoteIds = new Set(orders.map((o) => o.quoteId).filter(Boolean));
  const converted = quotes.filter((q) => orderedQuoteIds.has(q.id)).length;
  const convertRate = quotes.length ? Math.round((converted / quotes.length) * 100) : 0;

  /* 按月：报价按 createdAt（没有就从编号里的日期取），订单按 PI 日期。 */
  const months = new Map<string, { quotes: number; quoteSum: number; orders: number; orderSum: number }>();
  const bump = (m: string, patch: Partial<{ quotes: number; quoteSum: number; orders: number; orderSum: number }>) => {
    const cur = months.get(m) || { quotes: 0, quoteSum: 0, orders: 0, orderSum: 0 };
    months.set(m, {
      quotes: cur.quotes + (patch.quotes || 0),
      quoteSum: cur.quoteSum + (patch.quoteSum || 0),
      orders: cur.orders + (patch.orders || 0),
      orderSum: cur.orderSum + (patch.orderSum || 0),
    });
  };
  quotes.forEach((q) => bump(quoteMonth(q), { quotes: 1, quoteSum: quoteTotal(q) }));
  orders.forEach((o) => bump(orderMonth(o), { orders: 1, orderSum: o.amount || 0 }));
  const monthRows = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  /* 按客户：报价总额 / 订单总额 / 成交情况。 */
  const perClient = new Map<string, { quotes: number; quoteSum: number; orders: number; orderSum: number }>();
  quotes.forEach((q) => {
    const cur = perClient.get(q.clientId || '') || { quotes: 0, quoteSum: 0, orders: 0, orderSum: 0 };
    cur.quotes += 1;
    cur.quoteSum += quoteTotal(q);
    perClient.set(q.clientId || '', cur);
  });
  orders.forEach((o) => {
    const cur = perClient.get(o.clientId || '') || { quotes: 0, quoteSum: 0, orders: 0, orderSum: 0 };
    cur.orders += 1;
    cur.orderSum += o.amount || 0;
    perClient.set(o.clientId || '', cur);
  });
  const clientRows = [...perClient.entries()]
    .map(([id, v]) => ({ id, name: clientName(id), ...v }))
    .sort((a, b) => b.orderSum - a.orderSum || b.quoteSum - a.quoteSum);

  return (
    <div>
      <h1 className="page-title">销售数据</h1>
      <p className="mt-1 text-xs text-muted">直接用报价单和订单算出来的统计，不用另录数据；单价 0 的报价按 0 计（价格待确认，不是实价）。金额单位：USD。</p>

      {loadErr && (
        <div className="card mt-4 border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
          销售数据没加载出来（{loadErr}）。
          <button className="btn-outline btn-sm ml-2" onClick={() => { setLoading(true); reload(); }}>重新加载</button>
        </div>
      )}

      {loading ? (
        <p className="card mt-4 p-10 text-center text-sm text-muted">加载中…</p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="card p-3"><p className="text-xs text-muted">报价单数</p><p className="text-xl font-bold">{quotes.length}</p></div>
            <div className="card p-3"><p className="text-xs text-muted">报价总额</p><p className="text-xl font-bold">${fmt(quoteSum)}</p></div>
            <div className="card p-3"><p className="text-xs text-muted">已确认报价额</p><p className="text-xl font-bold">${fmt(confirmedSum)}</p></div>
            <div className="card p-3"><p className="text-xs text-muted">订单数</p><p className="text-xl font-bold">{orders.length}</p></div>
            <div className="card p-3"><p className="text-xs text-muted">订单总额</p><p className="text-xl font-bold">${fmt(orderSum)}</p></div>
            <div className="card p-3"><p className="text-xs text-muted">报价→订单转化</p><p className="text-xl font-bold">{converted}/{quotes.length}（{convertRate}%）</p></div>
          </div>

          <h2 className="mt-6 text-sm font-bold">按月</h2>
          <div className="card mt-2 overflow-x-auto p-0">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="px-3 py-2.5">月份</th><th className="px-3 py-2.5">报价数</th>
                  <th className="px-3 py-2.5">报价总额</th><th className="px-3 py-2.5">订单数</th><th className="px-3 py-2.5">订单总额</th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map(([m, v]) => (
                  <tr key={m} className="border-b border-line last:border-0 hover:bg-brand-tint/40">
                    <td className="px-3 py-2.5 font-medium">{m}</td>
                    <td className="px-3 py-2.5">{v.quotes}</td>
                    <td className="px-3 py-2.5">${fmt(v.quoteSum)}</td>
                    <td className="px-3 py-2.5">{v.orders}</td>
                    <td className="px-3 py-2.5">${fmt(v.orderSum)}</td>
                  </tr>
                ))}
                {monthRows.length === 0 && (
                  <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-muted">暂无报价 / 订单数据</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <h2 className="mt-6 text-sm font-bold">按客户</h2>
          <div className="card mt-2 overflow-x-auto p-0">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="px-3 py-2.5">客户</th><th className="px-3 py-2.5">报价数</th>
                  <th className="px-3 py-2.5">报价总额</th><th className="px-3 py-2.5">订单数</th>
                  <th className="px-3 py-2.5">订单总额</th><th className="px-3 py-2.5">成交</th>
                </tr>
              </thead>
              <tbody>
                {clientRows.map((r) => (
                  <tr key={r.id || 'none'} className="border-b border-line last:border-0 hover:bg-brand-tint/40">
                    <td className="px-3 py-2.5">
                      {r.id ? <Link to={`/clients/${r.id}`} className="font-medium hover:text-brand">{r.name}</Link> : r.name}
                    </td>
                    <td className="px-3 py-2.5">{r.quotes}</td>
                    <td className="px-3 py-2.5">${fmt(r.quoteSum)}</td>
                    <td className="px-3 py-2.5">{r.orders}</td>
                    <td className="px-3 py-2.5">${fmt(r.orderSum)}</td>
                    <td className="px-3 py-2.5">{r.orders > 0 ? '✅ 已成交' : '—'}</td>
                  </tr>
                ))}
                {clientRows.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-muted">暂无报价 / 订单数据</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
