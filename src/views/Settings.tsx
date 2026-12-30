import { useEffect, useState } from 'react';
import { get, put, post } from '../api';
import type { Profile, SiteLink } from '../types';
import { fmtDateTime } from '../utils';

/** 设置：个人信息 / 独立站对接（测试+同步）/ 数据备份恢复 / 账号安全。 */
export default function Settings({ onPasswordChanged }: { onPasswordChanged: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [link, setLink] = useState<SiteLink | null>(null);
  const [linkForm, setLinkForm] = useState({ url: '', apiKey: '' });
  const [testMsg, setTestMsg] = useState('');
  const [agent, setAgent] = useState<{ baseUrl: string; model: string; hasKey: boolean } | null>(null);
  const [agentForm, setAgentForm] = useState({ baseUrl: '', apiKey: '', model: '' });
  const [agentMsg, setAgentMsg] = useState('');
  const [feishu, setFeishu] = useState<{ webhookUrl: string; hasWebhook: boolean; notifyNewInquiry: boolean } | null>(null);
  const [feishuForm, setFeishuForm] = useState({ webhookUrl: '' });
  const [feishuMsg, setFeishuMsg] = useState('');
  const [syncMsg, setSyncMsg] = useState('');
  const [pw, setPw] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [logoMsg, setLogoMsg] = useState('');

  async function uploadLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setLogoMsg('请选图片文件'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      const scale = Math.min(1, 400 / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const updated = await put<Profile>('/profile', { logo: canvas.toDataURL('image/png') });
      setProfile(updated);
      setLogoMsg('Logo 已保存，会印在每张单证顶上');
    };
    img.onerror = () => { URL.revokeObjectURL(url); setLogoMsg('图片读不出来，换一张试试'); };
    img.src = url;
  }

  async function reload() {
    setProfile(await get<Profile>('/profile'));
    const l = await get<SiteLink>('/site-link');
    setLink(l);
    setLinkForm((f) => ({ ...f, url: l.url }));
    const a = await get<{ baseUrl: string; model: string; hasKey: boolean }>('/agent/config');
    setAgent(a);
    setAgentForm((f) => ({ ...f, baseUrl: a.baseUrl, model: a.model }));
    const fs = await get<{ webhookUrl: string; hasWebhook: boolean; notifyNewInquiry: boolean }>('/feishu/config');
    setFeishu(fs);
  }
  useEffect(() => { reload(); }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfile(await put<Profile>('/profile', profile));
  }

  async function saveLink(e: React.FormEvent) {
    e.preventDefault();
    await put('/site-link', { ...linkForm, ...(link ? { autoSync: link.autoSync } : {}) });
    setLinkForm({ url: '', apiKey: '' });
    await reload();
    setTestMsg('已保存');
  }

  async function testConnection() {
    setTestMsg('测试中…');
    const r = await post<{ ok: boolean; error?: string; count?: number }>('/site-link/test');
    setTestMsg(r.ok ? `✓ 连接成功（拉到 ${r.count} 条）` : `✗ ${r.error}`);
  }

  async function syncNow() {
    setSyncMsg('同步中…');
    try {
      const r = await post<{ imported: number }>('/sync/now');
      setSyncMsg(`✓ 同步完成：新进 ${r.imported} 条询盘（询盘池可见，含 48h 回复待办）`);
    } catch (err) {
      setSyncMsg(`✗ ${err instanceof Error ? err.message : '同步失败'}`);
    }
  }

  /** Hermes Agent 接入：网关地址 + API Key + 模型（留空用网关的第一个模型）。Key 只存服务端。 */
  async function saveAgent(e: React.FormEvent) {
    e.preventDefault();
    await put('/agent/config', agentForm);
    setAgentForm((f) => ({ ...f, apiKey: '' }));
    await reload();
    setAgentMsg('已保存');
  }

  async function testAgent() {
    setAgentMsg('测试中…');
    try {
      const r = await get<{ configured: boolean; ok: boolean; error?: string; models?: string[] }>('/agent/status');
      setAgentMsg(r.ok ? `✓ 已接通（可用模型：${(r.models || []).slice(0, 3).join('、') || '未列出'}）` : `✗ ${r.error}`);
    } catch (err) {
      setAgentMsg(`✗ ${err instanceof Error ? err.message : '测试失败'}`);
    }
  }

  /** 飞书机器人：自定义机器人的 webhook 地址，配好后新询盘自动推到飞书群里。 */
  async function saveFeishu(e: React.FormEvent) {
    e.preventDefault();
    await put('/feishu/config', { ...feishuForm, ...(feishu ? { notifyNewInquiry: feishu.notifyNewInquiry } : {}) });
    setFeishuForm({ webhookUrl: '' });
    await reload();
    setFeishuMsg('已保存');
  }

  async function testFeishu() {
    setFeishuMsg('发送中…');
    try {
      const r = await post<{ ok: boolean; error?: string }>('/feishu/test');
      setFeishuMsg(r.ok ? '✓ 测试消息已发，去飞书群里看看' : `✗ ${r.error}`);
    } catch (err) {
      setFeishuMsg(`✗ ${err instanceof Error ? err.message : '发送失败'}`);
    }
  }

  async function changePw(e: React.FormEvent) {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) { setPwMsg('两次输入不一致'); return; }
    try {
      await post('/auth/password', pw);
      setPwMsg('✓ 密码已修改');
      setPw({ oldPassword: '', newPassword: '', confirm: '' });
      onPasswordChanged();
    } catch (err) {
      setPwMsg(`✗ ${err instanceof Error ? err.message : '失败'}`);
    }
  }

  function restoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!confirm('恢复将覆盖当前全部业务数据，确定？')) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const json = JSON.parse(String(reader.result));
        await post('/restore', json);
        alert('恢复完成');
        reload();
      } catch {
        alert('无效的备份文件');
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="page-title">设置</h1>
      </div>

      {/* 个人信息 */}
      {profile && (
        <form onSubmit={saveProfile} className="card grid gap-3 p-5 sm:grid-cols-2">
          <p className="text-sm font-bold sm:col-span-2">个人信息（自动填充 AI 提示词变量）</p>
          <div><label className="label">你的名字（签名用）</label><input className="field" value={profile.yourName} onChange={(e) => setProfile({ ...profile, yourName: e.target.value })} /></div>
          <div><label className="label">公司名</label><input className="field" value={profile.company} onChange={(e) => setProfile({ ...profile, company: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">主营产品</label><input className="field" value={profile.products} onChange={(e) => setProfile({ ...profile, products: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">目标市场</label><input className="field" value={profile.market} onChange={(e) => setProfile({ ...profile, market: e.target.value })} /></div>
          <p className="text-sm font-bold sm:col-span-2">单证用信息（填一次，报价单等单证自动带入）</p>
          <div className="sm:col-span-2"><label className="label">公司地址</label><input className="field" value={profile.address || ''} onChange={(e) => setProfile({ ...profile, address: e.target.value })} /></div>
          <div><label className="label">电话</label><input className="field" value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
          <div><label className="label">邮箱</label><input className="field" value={profile.email || ''} onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></div>
          <div><label className="label">开户银行</label><input className="field" value={profile.bankName || ''} onChange={(e) => setProfile({ ...profile, bankName: e.target.value })} /></div>
          <div><label className="label">银行地址</label><input className="field" value={profile.bankAddress || ''} onChange={(e) => setProfile({ ...profile, bankAddress: e.target.value })} /></div>
          <div><label className="label">银行账号</label><input className="field" value={profile.bankAccount || ''} onChange={(e) => setProfile({ ...profile, bankAccount: e.target.value })} /></div>
          <div><label className="label">SWIFT 代码</label><input className="field" value={profile.bankSwift || ''} onChange={(e) => setProfile({ ...profile, bankSwift: e.target.value })} /></div>
          <div className="sm:col-span-2"><button className="btn" type="submit">保存</button></div>
        </form>
      )}

      {/* 公司抬头 */}
      {profile && (
        <div className="card space-y-3 p-5">
          <p className="text-sm font-bold">公司抬头（印在每张单证顶上）</p>
          <p className="text-xs text-muted">抬头 = Logo + 公司名 + 地址 + 电话 + 邮箱。公司名、地址、电话、邮箱在上面个人信息里填；这里只传 Logo，传一次，所有单证自动带上。</p>
          {profile.logo ? <img src={profile.logo} alt="公司 Logo" className="max-h-20 max-w-64 object-contain" /> : <p className="text-xs text-muted">还没传 Logo，单证顶上只显示公司名。</p>}
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-outline btn-sm cursor-pointer">上传 Logo<input type="file" accept="image/*" className="hidden" onChange={uploadLogo} /></label>
            {profile.logo && <button className="btn-danger" onClick={async () => { const u = await put<Profile>('/profile', { logo: '' }); setProfile(u); setLogoMsg('Logo 已去掉'); }}>去掉 Logo</button>}
            {logoMsg && <span className="text-xs text-muted">{logoMsg}</span>}
          </div>
          <div>
            <label className="label">公司税号（单证上买方/卖方栏备用）</label>
            <input className="field" value={profile.taxId || ''} onChange={(e) => setProfile({ ...profile, taxId: e.target.value })}
              onBlur={async () => { setProfile(await put<Profile>('/profile', { taxId: profile.taxId || '' })); }} />
          </div>
        </div>
      )}

      {/* 独立站对接 */}
      {link && (
        <div className="card space-y-3 p-5">
          <p className="text-sm font-bold">独立站对接（询盘自动同步）</p>
          <p className="text-xs text-muted">
            在独立站 Admin「询盘管理 → API Keys」签发 Key 填到这里；站点地址填完整域名（如 https://www.yourcompany.com）。
          </p>
          <form onSubmit={saveLink} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">站点地址</label>
              <input className="field" placeholder="https://www.yourcompany.com" value={linkForm.url || link.url}
                onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })} />
            </div>
            <div>
              <label className="label">API Key {link.hasKey ? `（已保存 ${link.apiKey}，输入新值可替换）` : ''}</label>
              <input className="field" placeholder="sk-site-…" value={linkForm.apiKey}
                onChange={(e) => setLinkForm({ ...linkForm, apiKey: e.target.value })} />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
              <button className="btn-outline btn-sm" type="button" onClick={testConnection}>测试连接</button>
              <button className="btn btn-sm" type="button" onClick={syncNow}>立即同步</button>
              <button className="btn btn-sm" type="submit">保存配置</button>
              {link.autoSync !== undefined && (
                <label className="ml-2 flex items-center gap-1.5 text-xs text-muted">
                  <input type="checkbox" checked={link.autoSync}
                    onChange={(e) => put('/site-link', { autoSync: e.target.checked }).then(reload)} />
                  每日自动同步
                </label>
              )}
            </div>
          </form>
          {testMsg && <p className="text-xs">{testMsg}</p>}
          {syncMsg && <p className="text-xs">{syncMsg}</p>}
          {link.lastSyncAt && <p className="text-xs text-muted">上次同步：{fmtDateTime(link.lastSyncAt)}</p>}
        </div>
      )}

      {/* Hermes Agent 接入 */}
      {agent && (
        <div className="card space-y-3 p-5">
          <p className="text-sm font-bold">Hermes Agent 接入（工作台里的 AI 助手）</p>
          <p className="text-xs text-muted">
            Hermes Agent 是 Nous Research 的开源 Agent：先在你电脑上装好、配好模型，再开 API 服务（<code>hermes gateway</code>，默认 http://127.0.0.1:8642/v1），
            并在它的 <code>~/.hermes/config.yaml</code> 里把工作台 MCP 接进来（mcp_servers，详见 docs/hermes-agent-接入.md），它就能在「AI 助手」页里直接操作这台工作台：查客户询盘报价、做分级、记跟进、生成报价单。
            Key 只存在服务端，不会发给浏览器。
          </p>
          <form onSubmit={saveAgent} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">网关地址</label>
              <input className="field" placeholder="http://127.0.0.1:8642/v1" value={agentForm.baseUrl || agent.baseUrl}
                onChange={(e) => setAgentForm({ ...agentForm, baseUrl: e.target.value })} />
            </div>
            <div>
              <label className="label">API Key {agent.hasKey ? '（已保存，输入新值可替换）' : ''}</label>
              <input className="field" type="password" placeholder="API_SERVER_KEY 的值" value={agentForm.apiKey}
                onChange={(e) => setAgentForm({ ...agentForm, apiKey: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">模型（留空用网关的第一个模型）</label>
              <input className="field" placeholder="比如 hermes-3-llama-3.1-405b，或留空" value={agentForm.model || agent.model}
                onChange={(e) => setAgentForm({ ...agentForm, model: e.target.value })} />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
              <button className="btn-outline btn-sm" type="button" onClick={testAgent}>测试连接</button>
              <button className="btn btn-sm" type="submit">保存配置</button>
              {agentMsg && <span className="text-xs">{agentMsg}</span>}
            </div>
          </form>
        </div>
      )}

      {/* 飞书机器人 */}
      {feishu && (
        <div className="card space-y-3 p-5">
          <p className="text-sm font-bold">飞书机器人（新询盘推送到飞书群）</p>
          <p className="text-xs text-muted">
            在飞书群里加一个自定义机器人，把它的 webhook 地址贴到这里（以 https://open.feishu.cn/open-apis/bot/v2/hook/ 开头）。之后有新询盘（手动登记、WhatsApp、独立站同步进来的都算），工作台自动往群里推一条：客户、国家、产品、等级、内容摘要。只推新询盘，不推别的。
          </p>
          <form onSubmit={saveFeishu} className="grid gap-3">
            <div>
              <label className="label">Webhook 地址 {feishu.hasWebhook ? `（已保存 ${feishu.webhookUrl}，输入新值可替换）` : ''}</label>
              <input className="field" placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/…" value={feishuForm.webhookUrl}
                onChange={(e) => setFeishuForm({ ...feishuForm, webhookUrl: e.target.value })} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-outline btn-sm" type="button" onClick={testFeishu}>发送测试消息</button>
              <button className="btn btn-sm" type="submit">保存配置</button>
              <label className="ml-2 flex items-center gap-1.5 text-xs text-muted">
                <input type="checkbox" checked={feishu.notifyNewInquiry}
                  onChange={(e) => put('/feishu/config', { notifyNewInquiry: e.target.checked }).then(reload)} />
                新询盘自动推送
              </label>
              {feishuMsg && <span className="text-xs">{feishuMsg}</span>}
            </div>
          </form>
        </div>
      )}

      {/* 备份恢复 */}
      <div className="card space-y-3 p-5">
        <p className="text-sm font-bold">数据备份与恢复（全部数据都在本地 data/ 目录）</p>
        <div className="flex flex-wrap items-center gap-3">
          <a className="btn-outline btn-sm" href="/api/backup" download>⬇ 导出备份 JSON</a>
          <label className="btn-outline btn-sm cursor-pointer">
            ⬆ 恢复备份
            <input type="file" accept="application/json" className="hidden" onChange={restoreBackup} />
          </label>
        </div>
      </div>

      {/* 账号安全 */}
      <form onSubmit={changePw} className="card grid gap-3 p-5 sm:grid-cols-3">
        <p className="text-sm font-bold sm:col-span-3">账号安全</p>
        <div><label className="label">旧密码</label><input type="password" className="field" required value={pw.oldPassword} onChange={(e) => setPw({ ...pw, oldPassword: e.target.value })} /></div>
        <div><label className="label">新密码（≥6 位）</label><input type="password" className="field" required minLength={6} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></div>
        <div><label className="label">确认新密码</label><input type="password" className="field" required minLength={6} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></div>
        <div className="sm:col-span-3">
          <button className="btn" type="submit">修改密码</button>
          {pwMsg && <span className="ml-3 text-xs">{pwMsg}</span>}
        </div>
      </form>
    </div>
  );
}
