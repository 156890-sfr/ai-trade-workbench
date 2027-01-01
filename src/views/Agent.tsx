import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../api';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

interface InboxMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  status: string;
}

/** Harbor 接通状态存在 localStorage 里：切页面/刷新后，加载时自动 ping 一下收件箱接口验证并恢复，
 * 不用每次都点「连接 Muse」；ping 不通就清掉标记、回落到未接通。 */
const HARBOR_CONN_KEY = 'harbor-connected';

const QUICK = [
  '今天有哪些待办？',
  '有哪些询盘还没分级？',
  '最近一周的跟进情况怎么样？',
  '帮我看看逾期最严重的客户是谁',
];

/** AI 助手：两种 Agent，二选一。
 * Harbor（默认）：你在这里发消息，存在工作台的 Harbor 收件箱里；Harbor 来读、来干活、来回。
 *   Harbor 读收件箱的办法：你在这里跟他说一声就马上看；或批一个每 30 分钟的静默检查，有新消息才动手回话。
 * Hermes：接你自己的 Hermes Agent 网关（hermes gateway），点「连接 Agent」握手后直接对话。 */
export default function Agent() {
  const [mode, setMode] = useState<'harbor' | 'hermes'>('harbor');

  /* ---- Hermes 模式 ---- */
  const [status, setStatus] = useState<{ configured: boolean; ok: boolean; error?: string; models?: string[] } | null>(null);
  const [handshake, setHandshake] = useState<{ state: 'connecting' | 'ok' | 'fail'; detail: string; tools?: string[] } | null>(null);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  /* ---- Harbor 模式 ---- */
  const [inbox, setInbox] = useState<InboxMsg[]>([]);
  const [inboxInput, setInboxInput] = useState('');
  const [inboxBusy, setInboxBusy] = useState(false);
  const [inboxErr, setInboxErr] = useState('');
  const [harborConn, setHarborConn] = useState<{ state: 'idle' | 'connecting' | 'ok' | 'fail'; detail: string }>({ state: 'idle', detail: '' });
  const inboxBottomRef = useRef<HTMLDivElement>(null);
  const harborConnected = harborConn.state === 'ok';

  const connected = handshake?.state === 'ok';

  async function loadStatus() {
    try {
      setStatus(await get('/agent/status'));
    } catch {
      setStatus({ configured: false, ok: false, error: '工作台接口没响应' });
    }
  }
  useEffect(() => { loadStatus(); }, []);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  async function loadInbox() {
    try {
      const r = await get<{ messages: InboxMsg[] }>('/agent/inbox');
      setInbox(r.messages || []);
    } catch { /* 工作台没起来就等下一次 */ }
  }
  const lastInboxMsg = inbox.length ? inbox[inbox.length - 1] : null;
  /* 最后一条是用户刚发的、还没被标已读的消息 → Harbor 还没回，显示“正在回复…”；回复一到就消失。 */
  const harborTyping = !!lastInboxMsg && lastInboxMsg.role === 'user' && lastInboxMsg.status === 'new';

  useEffect(() => {
    loadInbox();
    const t = setInterval(loadInbox, 3000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { inboxBottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [inbox]);

  /** 连接 Muse：点这个按钮，工作台检查 Harbor 收件箱通不通，通了才算接进来，然后才能说话。 */
  async function connectMuse() {
    setHarborConn({ state: 'connecting', detail: '正在连 Harbor 收件箱…' });
    try {
      await get<{ messages: InboxMsg[] }>('/agent/inbox');
      localStorage.setItem(HARBOR_CONN_KEY, '1');
      setHarborConn({ state: 'ok', detail: '已接通 Muse（Harbor），直接说话就行：消息存进收件箱，Harbor 来读、来干活、来回。' });
      await loadInbox();
    } catch {
      localStorage.removeItem(HARBOR_CONN_KEY);
      setHarborConn({ state: 'fail', detail: '没连上：工作台接口没响应，稍等一下再点一次。' });
    }
  }

  /* 上次已接通：页面加载时自动 ping 收件箱验证并恢复接通状态，不用再点连接。 */
  useEffect(() => {
    if (localStorage.getItem(HARBOR_CONN_KEY) !== '1') return;
    let alive = true;
    setHarborConn({ state: 'connecting', detail: '正在恢复与 Harbor 的连接…' });
    get<{ messages: InboxMsg[] }>('/agent/inbox')
      .then(() => {
        if (alive) setHarborConn({ state: 'ok', detail: '已接通 Muse（Harbor），直接说话就行：消息存进收件箱，Harbor 来读、来干活、来回。' });
      })
      .catch(() => {
        if (!alive) return;
        localStorage.removeItem(HARBOR_CONN_KEY);
        setHarborConn({ state: 'fail', detail: '上次的连接断了：工作台接口没响应，点「连接 Muse」重新接一次。' });
      });
    return () => { alive = false; };
  }, []);

  /** 一键连接：测网关 → 让 Agent 报出它能用的工作台工具 → 工具对上才算接进来。 */
  async function connect() {
    setHandshake({ state: 'connecting', detail: '正在连 Hermes 网关…' });
    setErr('');
    try {
      const st = await get<{ configured: boolean; ok: boolean; error?: string; models?: string[] }>('/agent/status');
      setStatus(st);
      if (!st.ok) {
        setHandshake({ state: 'fail', detail: st.configured ? `网关不通：${st.error}` : '还没配：去设置里填网关地址和 API Key。' });
        return;
      }
      setHandshake({ state: 'connecting', detail: '网关通了，正在核对它能用的工作台工具…' });
      const r = await post<{ ok: boolean; reply?: string; error?: string }>('/agent/chat', {
        messages: [{ role: 'user', content: '请只列出你能调用的以 mcp_workbench_ 开头的工作台工具名，一行一个，不要解释、不要执行。' }],
      });
      if (!r.ok) throw new Error(r.error || 'Hermes 没回话');
      const tools = Array.from(new Set((r.reply || '').match(/mcp_workbench_[a-z_]+/g) || []));
      if (!tools.length) {
        setHandshake({ state: 'fail', detail: '已连上网关，但 Hermes 还没接工作台的工具：去它 ~/.hermes/config.yaml 里配 mcp_servers（见 docs/hermes-agent-接入.md 第三节），重启 Hermes 再点连接。' });
        return;
      }
      setHandshake({ state: 'ok', detail: `已接通，Hermes 能用工作台的 ${tools.length} 个工具，可以直接使唤它干活了。`, tools });
    } catch (e) {
      setHandshake({ state: 'fail', detail: e instanceof Error ? e.message : String(e) });
    }
  }

  async function sendHermes(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setErr('');
    const next = [...msgs, { role: 'user' as const, content }];
    setMsgs(next);
    setInput('');
    setBusy(true);
    try {
      const r = await post<{ ok: boolean; reply?: string; error?: string }>('/agent/chat', { messages: next });
      if (!r.ok) throw new Error(r.error || 'Hermes 没回话');
      setMsgs([...next, { role: 'assistant', content: r.reply || '' }]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /** Harbor 模式：发消息进 Harbor 收件箱。 */
  async function sendInbox(text: string) {
    const content = text.trim();
    if (!content || inboxBusy) return;
    setInboxErr('');
    setInboxInput('');
    setInboxBusy(true);
    try {
      const r = await post<{ ok: boolean; message?: InboxMsg; error?: string }>('/agent/inbox', { content });
      if (!r.ok) throw new Error(r.error || '没发出去');
      await loadInbox();
    } catch (e) {
      setInboxErr(e instanceof Error ? e.message : String(e));
    } finally {
      setInboxBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">🤖 AI 助手</h1>
        <div className="flex gap-1 rounded-md bg-brand-tint p-1 text-sm">
          <button className={'rounded px-3 py-1 ' + (mode === 'harbor' ? 'bg-brand font-semibold text-white' : '')} onClick={() => setMode('harbor')}>Harbor</button>
          <button className={'rounded px-3 py-1 ' + (mode === 'hermes' ? 'bg-brand font-semibold text-white' : '')} onClick={() => setMode('hermes')}>Hermes</button>
        </div>
      </div>

      {mode === 'harbor' ? (
        <div>
          <div className="card mt-4 space-y-3 p-4 text-sm">
            <p>✅ <b>这里接的是 Muse（Harbor），不用再接 Hermes。</b>点下面「连接 Muse」，工作台检查 Harbor 收件箱通不通，通了就直接对话：你在这里发消息，存在工作台的 Harbor 收件箱里；Harbor 来读、直接在工作台里干活（查客户、询盘、报价，分级、记跟进、生成报价单都行，规矩跟以前一样：价格以你给的为准，写操作先复述、等你确认）。</p>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn" onClick={connectMuse} disabled={harborConn.state === 'connecting'}>
                {harborConn.state === 'connecting' ? '连接中…' : harborConnected ? '✅ 已接通 Muse · 重新连接' : '🔌 连接 Muse'}
              </button>
            </div>
            {harborConn.state === 'connecting' && <p className="text-muted">{harborConn.detail}</p>}
            {harborConnected && <p className="font-semibold text-green-700">✅ {harborConn.detail}</p>}
            {harborConn.state === 'fail' && <p className="text-red-700">❌ {harborConn.detail}</p>}
            {harborConn.state === 'idle' && <p className="text-muted">还没接通：点「连接 Muse」接进来，接通后才能发消息。</p>}
            <p className="text-muted">Harbor 怎么知道你发了：① 你在聊天里跟他说一声，他马上来看；② 批一个每 30 分钟的静默检查，有新消息才动手、才回话，没消息什么都不做。回话会写回这里，也会在聊天里跟你说一声结果。</p>
          </div>

          <div className="card mt-4 space-y-3 p-4">
            {inbox.length === 0 && <p className="text-sm text-muted">{harborConnected ? '收件箱还是空的。在下面发第一条吧，比如“帮我看看今天有哪些待办”。' : '还没接通 Muse，接通后这里会显示你和 Harbor 的对话。'}</p>}
            {inbox.map((m) => (
              <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div className={'max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ' + (m.role === 'user' ? 'bg-brand text-white' : 'bg-paper ring-1 ring-line')}>
                  {m.content}
                  {m.role === 'user' && m.status === 'new' && <span className="ml-2 text-[10px] opacity-70">待处理</span>}
                </div>
              </div>
            ))}
            {harborTyping && <p className="text-sm text-muted">Harbor 正在回复…</p>}
            {inboxErr && <p className="text-sm text-red-700">❌ {inboxErr}</p>}
            <div ref={inboxBottomRef} />
          </div>

          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); sendInbox(inboxInput); }}>
            <input
              className="field flex-1"
              placeholder={harborConnected ? '发给 Harbor：比如“帮我给 Miller Sports 生成一张报价单，500 套利物浦主场球迷版”' : '先点「连接 Muse」，接通后才能聊'}
              value={inboxInput}
              disabled={inboxBusy || !harborConnected}
              onChange={(e) => setInboxInput(e.target.value)}
            />
            <button className="btn" type="submit" disabled={inboxBusy || !harborConnected || !inboxInput.trim()}>发送给 Harbor</button>
          </form>
          <p className="mt-2 text-xs text-muted">发完之后，在聊天里跟 Harbor 说一声，他马上来看；或者批一个每 30 分钟的静默检查，他自己来看。</p>
        </div>
      ) : (
        <div>
          {/* 连接状态 + 一键连接 */}
          <div className="card mt-4 space-y-3 p-4 text-sm">
            {!status && <p className="text-muted">正在检查 Hermes 连接…</p>}
            {status && !status.configured && (
              <p>⚠️ 还没接通：去<Link to="/settings" className="text-brand hover:underline">设置 → Hermes Agent 接入</Link>填上网关地址和 API Key（Hermes 在你电脑上跑 <code>hermes gateway</code>，默认地址 http://127.0.0.1:8642/v1）。</p>
            )}
            {status && status.configured && status.ok && (
              <p>✅ 已检测到 Hermes 网关{status.models?.length ? `，可用模型：${status.models.slice(0, 3).join('、')}${status.models.length > 3 ? '…' : ''}` : ''}。点下面「连接 Agent」，它会报出自己能用的工作台工具，工具对上了才算真正接进来。</p>
            )}
            {status && status.configured && !status.ok && (
              <p className="text-red-700">❌ 接不上 Hermes：{status.error} 去<Link to="/settings" className="text-brand hover:underline">设置</Link>里核对地址和 Key，或者确认你电脑上的 <code>hermes gateway</code> 在跑。</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn" onClick={connect} disabled={handshake?.state === 'connecting' || !status?.configured}>
                {handshake?.state === 'connecting' ? '连接中…' : connected ? '✅ 已接通 · 重新连接' : '🔌 连接 Agent'}
              </button>
              <Link to="/settings" className="btn-outline btn-sm">去设置里配 Hermes 连接</Link>
            </div>
            {handshake?.state === 'connecting' && <p className="text-muted">{handshake.detail}</p>}
            {handshake?.state === 'ok' && (
              <div>
                <p className="font-semibold text-green-700">✅ {handshake.detail}</p>
                {handshake.tools && <p className="mt-1 text-xs text-muted">工具：{handshake.tools.join('、')}</p>}
                <p className="mt-1 text-xs text-muted">下面直接说话使唤它：查客户、询盘、报价、任务，分级、记跟进、生成报价单都行。写操作之前它会先复述一遍，等你确认再动。</p>
              </div>
            )}
            {handshake?.state === 'fail' && <p className="text-red-700">❌ {handshake.detail}</p>}
          </div>

          {/* 对话 */}
          <div className="card mt-4 space-y-3 p-4">
            {msgs.length === 0 && (
              <div>
                <p className="text-sm text-muted">还没说话。先点上面「连接 Agent」，接通后试试下面这些，或者直接打字：</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {QUICK.map((q) => (
                    <button key={q} className="btn-outline btn-sm" disabled={!connected || busy} onClick={() => sendHermes(q)}>{q}</button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div className={'max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ' + (m.role === 'user' ? 'bg-brand text-white' : 'bg-paper ring-1 ring-line')}>
                  {m.content}
                </div>
              </div>
            ))}
            {busy && <p className="text-sm text-muted">Hermes 正在想…</p>}
            {err && <p className="text-sm text-red-700">❌ {err}</p>}
            <div ref={bottomRef} />
          </div>

          {/* 输入 */}
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => { e.preventDefault(); sendHermes(input); }}
          >
            <input
              className="field flex-1"
              placeholder={connected ? '跟 Hermes 说：比如“帮我给 Miller Sports 生成一张报价单，500 套利物浦主场球迷版”' : '先点「连接 Agent」，接通后才能聊'}
              value={input}
              disabled={!connected || busy}
              onChange={(e) => setInput(e.target.value)}
            />
            <button className="btn" type="submit" disabled={!connected || busy || !input.trim()}>发送</button>
          </form>
          <p className="mt-2 text-xs text-muted">单价、MOQ、交期、贸易术语以你给的为准，没给它会问你，不会编；写操作它会先复述、等你确认再执行。Key 只存在工作台服务端，不会发给浏览器。</p>
        </div>
      )}
    </div>
  );
}
