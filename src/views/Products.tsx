import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { get, post, put, del } from '../api';
import type { Product } from '../types';
import { parseProductsFromText, parseCsv, type ParsedProduct } from '../productImport';

/** 产品目录：用户自己的产品库（品名/规格/分类/单位/批发价/起订量）。
 * 报价时直接拿：点「生成报价」跳到单证新建，货物行已带上该产品；也可在新建报价里从目录选。
 * 单价 0 表示待定——价格以用户填的为准，绝不编造。 */
/** 从 GitHub 找产品文件的候选名（按优先顺序）。 */
const GITHUB_CATALOG_FILES = ['products-all-387.json', 'products-all.json', 'catalog.json', 'data/catalog.json', 'seo-export.csv'];

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export default function Products() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', spec: '', category: '', unit: 'sets', unitPrice: '', currency: 'USD', moq: '', notes: '', hsCode: '', leadTime: '' });
  /** AI/批量导入：解析出的待确认产品（先核对再入库，价格没填就是待定）。 */
  const [importBusy, setImportBusy] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [importFormat, setImportFormat] = useState('');
  const [pending, setPending] = useState<ParsedProduct[] | null>(null);
  const [pendingChecked, setPendingChecked] = useState<Record<number, boolean>>({});
  const [githubUrl, setGithubUrl] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [showPaste, setShowPaste] = useState(false);

  async function reload() {
    setProducts(await get<Product[]>('/products'));
  }
  useEffect(() => { reload(); }, []);

  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  const shown = products.filter((p) => {
    if (cat && p.category !== cat) return false;
    if (!q.trim()) return true;
    const k = q.toLowerCase();
    return [p.name, p.spec, p.category, p.notes].join(' ').toLowerCase().includes(k);
  });

  function startEdit(p: Product) {
    setEditingId(p.id);
    setForm({
      name: p.name, spec: p.spec, category: p.category, unit: p.unit,
      unitPrice: String(p.unitPrice || ''), currency: p.currency || 'USD',
      moq: String(p.moq || ''), notes: p.notes || '',
      hsCode: p.hsCode || '', leadTime: p.leadTime || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function resetForm() {
    setEditingId(null);
    setForm({ name: '', spec: '', category: '', unit: 'sets', unitPrice: '', currency: 'USD', moq: '', notes: '', hsCode: '', leadTime: '' });
  }

  /** 导入三路共用：解析 → 待确认表；确认后批量入库（按品名+规格去重）。 */
  function stageImport(text: string, fileName = '') {
    const r = parseProductsFromText(text, fileName);
    if (r.error || !r.products.length) {
      setImportMsg(r.error || '没认出产品');
      setPending(null);
      return;
    }
    setPending(r.products);
    setPendingChecked(Object.fromEntries(r.products.map((_, i) => [i, true])));
    setImportFormat(r.format);
    setImportMsg(`识别出 ${r.products.length} 个产品（${r.format}），请核对一遍再确认导入；价格没填就是待定，导入后在目录里填。`);
  }
  async function importFile(file: File) {
    setImportBusy('正在读取文件…');
    try {
      if (/\.xlsx?$/i.test(file.name)) {
        const wb = XLSX.read(await file.arrayBuffer());
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        if (!rows.length) { setImportMsg('这个 Excel 里没有数据'); return; }
        const header = Object.keys(rows[0]).join(',');
        const csv = [header, ...rows.map((r) => Object.values(r).map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
        stageImport(csv, file.name);
      } else {
        stageImport(await file.text(), file.name);
      }
    } catch {
      setImportMsg('这个文件读不出来：请用 CSV、Excel、JSON 或 Markdown 表格。');
    } finally {
      setImportBusy('');
    }
  }
  async function importFromGithub() {
    const url = githubUrl.trim();
    const rawMatch = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
    const blobMatch = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/);
    const repoMatch = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\/tree\/([^/]+))?\/?$/);
    if (!rawMatch && !blobMatch && !repoMatch) {
      setImportMsg('请填 GitHub 的仓库链接（https://github.com/账号/仓库）或 Raw 链接（raw.githubusercontent.com/…）。');
      return;
    }
    setImportBusy('正在从 GitHub 拉取…（4MB 左右，稍等）');
    try {
      // 1) Raw 链接：照原来直接拉
      if (rawMatch) {
        stageImport(await fetchText(url), url);
        return;
      }
      // 2) GitHub 文件页链接：换成 Raw 链接再拉
      if (blobMatch) {
        const [, owner, repoRaw, branch, path] = blobMatch;
        const repo = repoRaw.replace(/\.git$/, '');
        stageImport(await fetchText(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`), url);
        return;
      }
      // 3) 仓库地址：先查目录列表找产品文件，找不到再逐个试候选 Raw 地址
      const [, owner, repoRaw, treeBranch] = repoMatch as RegExpMatchArray;
      const repo = repoRaw.replace(/\.git$/, '');
      const branches = treeBranch ? [treeBranch] : ['main', 'master'];
      try {
        const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents${treeBranch ? `?ref=${encodeURIComponent(treeBranch)}` : ''}`;
        const listRes = await fetch(apiUrl);
        if (listRes.ok) {
          const items = (await listRes.json()) as Array<{ type: string; path: string; download_url?: string | null }>;
          for (const name of GITHUB_CATALOG_FILES) {
            const hit = items.find((it) => it.type === 'file' && it.path === name && it.download_url);
            if (hit?.download_url) {
              stageImport(await fetchText(hit.download_url), hit.download_url);
              return;
            }
          }
        }
      } catch {
        // 目录列表拉不到就走候选地址直试
      }
      let fetchedButUnparsed = false;
      for (const b of branches) {
        for (const name of GITHUB_CATALOG_FILES) {
          const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${b}/${name}`;
          try {
            const text = await fetchText(rawUrl);
            const r = parseProductsFromText(text, rawUrl);
            if (!r.error && r.products.length) {
              stageImport(text, rawUrl);
              return;
            }
            fetchedButUnparsed = true;
          } catch {
            // 这个候选不存在或拉不到，试下一个
          }
        }
      }
      if (fetchedButUnparsed) {
        setImportMsg('拉到了文件，但内容认不出来：请确认是产品目录文件（catalog.json、seo-export.csv 这类），或直接贴产品文件的 Raw 链接。');
      } else {
        setImportMsg(`这个仓库里没找到产品文件（${GITHUB_CATALOG_FILES.join('、')}）：请确认仓库是公开的、里面有产品文件，或直接贴产品文件的 Raw 链接。`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (msg.includes('404')) {
        setImportMsg('这个链接打不开（404）：请确认文件存在且仓库是公开的。');
      } else {
        setImportMsg('拉取失败：网络打不开 githubusercontent.com，请检查网络后重试。');
      }
    } finally {
      setImportBusy('');
    }
  }
  async function confirmImport() {
    if (!pending) return;
    const picked = pending.filter((_, i) => pendingChecked[i]);
    if (!picked.length) { setImportMsg('没勾选要导入的产品'); return; }
    setImportBusy('正在导入…');
    try {
      const r = await post<{ added: number; skipped: number; total: number }>('/products/import', { products: picked });
      setPending(null);
      setImportMsg(`导入完成：进了 ${r.added} 个，跳过 ${r.skipped} 个（已在目录里或没品名）。目录现在共 ${r.total} 个产品。`);
      reload();
    } catch {
      setImportMsg('导入失败，请重试。');
    } finally {
      setImportBusy('');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    const body = {
      name: form.name.trim(), spec: form.spec.trim(), category: form.category.trim(),
      unit: form.unit || 'sets', unitPrice: Number(form.unitPrice || 0), currency: form.currency,
      moq: Number(form.moq || 0), notes: form.notes.trim(),
      hsCode: form.hsCode.trim(), leadTime: form.leadTime.trim(),
    };
    if (editingId) await put(`/products/${editingId}`, body);
    else await post('/products', body);
    resetForm();
    reload();
  }

  return (
    <div>
      <h1 className="page-title">产品目录（{products.length}）</h1>
      <p className="mt-1 text-xs text-muted">把你的产品和批发价都放在这里：客户要哪个产品，点「生成报价」直接带进报价单，不用每次重填。单价没定就留 0（显示待定），以后在 PI、装箱单、报关单、商业发票、形式发票里用的都是同一批产品。</p>

      {/* 新增 / 编辑产品 */}
      <form onSubmit={submit} className="card mt-4 space-y-3 p-5">
        <p className="text-sm font-semibold">{editingId ? '编辑产品' : '＋ 新增产品'}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="label">品名 *</label>
            <input className="field" placeholder="如：2026/27 Liverpool Home Replica Football Jersey" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="label">规格型号</label>
            <input className="field" placeholder="如：2026/27 利物浦主场 · 球迷版" value={form.spec} onChange={(e) => setForm({ ...form, spec: e.target.value })} />
          </div>
          <div>
            <label className="label">分类</label>
            <input className="field" list="product-categories" placeholder="如：英超 / 西甲 / 国家队" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <datalist id="product-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <label className="label">单位</label>
            <select className="field" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
              <option value="sets">sets（套）</option>
              <option value="pcs">pcs（件）</option>
              <option value="lot">lot（批）</option>
            </select>
          </div>
          <div>
            <label className="label">批发价（单价）</label>
            <input className="field" type="number" min="0" step="0.01" placeholder="留空 = 待定" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} />
          </div>
          <div>
            <label className="label">币种</label>
            <select className="field" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              <option>USD</option><option>EUR</option><option>GBP</option><option>CNY</option>
            </select>
          </div>
          <div>
            <label className="label">起订量 MOQ</label>
            <input className="field" type="number" min="0" step="1" placeholder="留空 = 未定" value={form.moq} onChange={(e) => setForm({ ...form, moq: e.target.value })} />
          </div>
          <div>
            <label className="label">HS 编码</label>
            <input className="field" placeholder="如：6109.10（报关用）" value={form.hsCode} onChange={(e) => setForm({ ...form, hsCode: e.target.value })} />
          </div>
          <div>
            <label className="label">交期</label>
            <input className="field" placeholder="如：15-20 天" value={form.leadTime} onChange={(e) => setForm({ ...form, leadTime: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="label">备注</label>
          <input className="field" placeholder="如：球迷版 / 球员版、面料、注意事项" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div className="flex gap-2">
          <button className="btn" type="submit">{editingId ? '保存修改' : '加入目录'}</button>
          {editingId && <button className="btn-outline" type="button" onClick={resetForm}>取消编辑</button>}
        </div>
      </form>

      {/* AI / 批量导入：文件、GitHub、粘贴文本三路 */}
      <div className="card mt-4 space-y-3 p-5">
        <p className="text-sm font-semibold">📥 AI 导入产品</p>
        <p className="text-xs text-muted">外面做好的产品内容（AI 优化过的、GitHub 上的、表格里的）不用一个一个手工录：拉进来先认成产品列表，核对一遍再确认入库。分类按联赛自动归（英超/西甲/意甲/德甲/法甲/国家队/南美俱乐部/其他）；价格没填就是待定，不编价格；已在目录里的按品名+规格跳过，不重复进。</p>
        <div className="flex flex-wrap gap-2">
          <label className="btn btn-sm cursor-pointer">
            上传文件导入（CSV / Excel / JSON / 表格）
            <input type="file" accept=".csv,.xlsx,.xls,.json,.md,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) await importFile(f); e.target.value = ''; }} />
          </label>
          <button className="btn btn-sm" type="button" onClick={() => setShowPaste(!showPaste)}>粘贴文本导入</button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label className="label">从 GitHub 导入（仓库链接或 Raw 链接）</label>
            <input className="field" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/你的账号/仓库（或 Raw 链接）" />
          </div>
          <button className="btn btn-sm" type="button" onClick={importFromGithub}>拉取并识别</button>
        </div>
        <p className="text-xs text-muted">填仓库链接或公开仓库的 Raw 链接（catalog.json 或 seo-export.csv 都认），点「拉取并识别」：贴仓库链接会自动去找里面的产品文件。以前预填的球衣目录仓库已删掉，这里不再预填。</p>
        {showPaste && (
          <div>
            <label className="label">粘贴产品内容（CSV、JSON、Markdown 表格都行）</label>
            <textarea className="field" rows={4} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="粘贴 CSV、JSON 或表格…" />
            <button className="btn btn-sm mt-2" type="button" onClick={() => stageImport(pasteText)}>识别</button>
          </div>
        )}
        {importBusy && <p className="text-xs text-brand">{importBusy}</p>}
        {importMsg && <p className="text-xs text-muted">{importMsg}</p>}
        {pending && (
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold">待确认导入 · {pending.length} 个（{importFormat}）</p>
              <button className="btn-outline btn-sm" type="button" onClick={() => setPendingChecked(Object.fromEntries(pending.map((_, i) => [i, true])))}>全选</button>
              <button className="btn-outline btn-sm" type="button" onClick={() => setPendingChecked({})}>全不选</button>
              <button className="btn btn-sm" type="button" onClick={confirmImport}>确认导入勾选的 {pending.filter((_, i) => pendingChecked[i]).length} 个</button>
              <button className="btn-outline btn-sm" type="button" onClick={() => setPending(null)}>取消</button>
            </div>
            <div className="max-h-80 overflow-auto rounded border border-line">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th className="px-2 py-1.5"></th><th className="px-2 py-1.5">品名 / 规格</th><th className="px-2 py-1.5">分类</th><th className="px-2 py-1.5">批发价</th><th className="px-2 py-1.5">备注</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.slice(0, 50).map((p, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td className="px-2 py-1.5"><input type="checkbox" checked={!!pendingChecked[i]} onChange={(e) => setPendingChecked((c) => ({ ...c, [i]: e.target.checked }))} /></td>
                      <td className="px-2 py-1.5"><span className="block font-medium">{p.name}</span>{p.spec && <span className="block text-xs text-muted">{p.spec}</span>}</td>
                      <td className="px-2 py-1.5">{p.category}</td>
                      <td className="px-2 py-1.5">
                        <input className="field h-7 w-24 text-xs" type="number" min="0" step="0.01" value={p.unitPrice || ''} placeholder="待定"
                          onChange={(e) => setPending((ps) => ps!.map((x, j) => (j === i ? { ...x, unitPrice: Number(e.target.value || 0) } : x)))} />
                        <span className="ml-1 text-xs text-muted">{p.currency}</span>
                      </td>
                      <td className="px-2 py-1.5 text-xs text-muted">{p.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pending.length > 50 && <p className="px-2 py-2 text-xs text-muted">只显示前 50 个，还有 {pending.length - 50} 个一起导入。</p>}
            </div>
          </div>
        )}
      </div>

      {/* 搜索 / 分类 */}
      <div className="mt-4 flex flex-wrap gap-2">
        <input className="field h-10 max-w-xs flex-1" placeholder="搜品名、规格、备注…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field h-10" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">全部分类</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* 产品表 */}
      <div className="card mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th className="px-3 py-2">品名 / 规格</th>
              <th className="px-3 py-2">分类</th>
              <th className="px-3 py-2">单位</th>
              <th className="px-3 py-2">批发价</th>
              <th className="px-3 py-2">起订量</th>
              <th className="px-3 py-2">备注</th>
              <th className="px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2">
                  <span className="block font-medium">{p.name}</span>
                  {p.spec && <span className="block text-xs text-muted">{p.spec}</span>}
                </td>
                <td className="px-3 py-2">{p.category || '—'}</td>
                <td className="px-3 py-2">{p.unit}</td>
                <td className="px-3 py-2 font-medium">{p.unitPrice > 0 ? `${p.unitPrice.toLocaleString()} ${p.currency}` : <span className="text-amber-600">待定</span>}</td>
                <td className="px-3 py-2">{p.moq > 0 ? p.moq : '—'}</td>
                <td className="px-3 py-2 text-xs text-muted">{p.notes || '—'}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button className="btn btn-sm" onClick={() => navigate('/quotes', { state: { fromProduct: p } })}>生成报价</button>
                    <button className="btn-outline btn-sm" onClick={() => startEdit(p)}>编辑</button>
                    <button className="btn-danger btn-sm" onClick={async () => { if (confirm(`删除产品「${p.name}」？`)) { await del(`/products/${p.id}`); reload(); } }}>删除</button>
                  </div>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-xs text-muted">目录里还没有产品，上面填一个加进来。</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
