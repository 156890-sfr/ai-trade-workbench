import { useEffect, useRef, useState } from 'react';
import { get, post, put, del } from '../api';
import type { SocialContent } from '../types';
import { fmtDate } from '../utils';

const STATUS_LABEL: Record<SocialContent['status'], string> = { draft: '草稿', shooting: '待拍摄', ready: '待发布', published: '已发布' };

/** 社媒创作：TikTok / Instagram 等平台的视频、图文内容；新增/编辑/删除都在这页。 */
export default function Content() {
  const [items, setItems] = useState<SocialContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const retryTimer = useRef<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', platform: '', format: '视频', status: 'draft' as SocialContent['status'], notes: '' });

  async function reload() {
    setLoadErr('');
    try {
      setItems(await get<SocialContent[]>('/content'));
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

  function startEdit(it: SocialContent) {
    setEditingId(it.id);
    setForm({ title: it.title, platform: it.platform || '', format: it.format || '视频', status: it.status, notes: it.notes || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function resetForm() {
    setEditingId(null);
    setForm({ title: '', platform: '', format: '视频', status: 'draft', notes: '' });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    const body = {
      title: form.title.trim(), platform: form.platform.trim(), format: form.format,
      status: form.status, notes: form.notes.trim(),
    };
    if (editingId) await put(`/content/${editingId}`, body);
    else await post('/content', body);
    resetForm();
    reload();
  }

  return (
    <div>
      <h1 className="page-title">社媒创作（{loading ? '…' : items.length}）</h1>

      <form onSubmit={submit} className="card mt-4 grid gap-3 p-5 sm:grid-cols-3">
        <div><label className="label">标题 *</label><input className="field" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="如：利物浦 15 秒 B2B 视频" /></div>
        <div><label className="label">平台</label><input className="field" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} placeholder="TikTok / Instagram / 小红书…" /></div>
        <div>
          <label className="label">形式</label>
          <select className="field" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}>
            <option value="视频">视频</option><option value="图文">图文</option><option value="直播">直播</option>
          </select>
        </div>
        <div>
          <label className="label">状态</label>
          <select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as SocialContent['status'] })}>
            <option value="draft">草稿</option><option value="shooting">待拍摄</option><option value="ready">待发布</option><option value="published">已发布</option>
          </select>
        </div>
        <div className="sm:col-span-2"><label className="label">备注</label><input className="field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="如：15 秒、9:16、配英文字幕" /></div>
        <div className="flex gap-2 sm:col-span-3">
          <button className="btn" type="submit">{editingId ? '保存修改' : '＋ 新增内容'}</button>
          {editingId && <button className="btn-outline" type="button" onClick={resetForm}>取消编辑</button>}
        </div>
      </form>

      {loadErr && (
        <div className="card mt-4 border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
          内容没加载出来（{loadErr}），不是没有内容。
          <button className="btn-outline btn-sm ml-2" onClick={() => { setLoading(true); reload(); }}>重新加载</button>
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {items.map((it) => (
          <div key={it.id} className="card p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold">{it.title}</p>
              <span className={'tag shrink-0 ' + (it.status === 'published' ? 'bg-green-50 text-green-700' : it.status === 'ready' ? 'bg-brand-tint text-brand' : 'bg-amber-50 text-amber-700')}>{STATUS_LABEL[it.status]}</span>
            </div>
            <p className="mt-2 text-sm text-muted">{it.platform || '平台待定'} · {it.format} · 创建 {fmtDate(it.createdAt)}</p>
            {it.notes && <p className="mt-1 text-sm text-muted">{it.notes}</p>}
            <div className="mt-3 flex gap-2">
              <button className="btn-outline btn-sm" onClick={() => startEdit(it)}>编辑</button>
              <button className="btn-danger" onClick={async () => { if (confirm(`删除内容「${it.title}」？`)) { await del(`/content/${it.id}`); reload(); } }}>删除</button>
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <p className="card p-10 text-center text-sm text-muted md:col-span-2">{loading ? '加载中…' : '暂无内容'}</p>
        )}
      </div>
    </div>
  );
}
