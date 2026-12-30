import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { load, save, newId, ensureData } from './store.js';
import { gmailConfigured, pullGmail, ATT_DIR } from './gmail.mjs';
import { autoGrade, buildReplyDraft } from './autoGrade.js';
import { agentChat, agentStatus, getAgentConfig, publicAgentConfig } from './agent.js';
import { getFeishuConfig, publicFeishuConfig, sendFeishuText, notifyNewInquiry } from './feishu.js';
import { loadInbox, addInboxMessage, markInboxRead } from './agent-inbox.js';
import {
  COOKIE_NAME, COOKIE_OPTIONS, getSettings, saveSettings, isDefaultPassword,
  verifyPassword, setPassword, createSessionToken, verifySessionToken,
} from './auth.js';

/**
 * AI Trade Workbench API 服务
 * - 数据：data/*.json（零数据库；首次启动从 seeds/ 生成）
 * - 鉴权：HMAC 签名 cookie；除 /api/auth/login 外全部需要登录
 * - 业务闭环：跟进事件自动按等级节奏推导 nextFollowUp；带 clientId 的任务完成自动回写客户时间线
 * - 同步：对接 AI-Trade-OfficialSite-Admin 的 GET /api/sync/inquiries（契约 docs/CONTRACT-inquiry-sync.md）
 * - WhatsApp 自动登记：WAHA 把消息 POST 到 POST /api/whatsapp/webhook（登录鉴权之前，
 *   用 WHATSAPP_WEBHOOK_SECRET 共享密钥），新号码自动建询盘并转客户，老客户记时间线 + 回复待办。
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5189);

/* .env 极简装载（KEY=VALUE，# 注释；不引入 dotenv 依赖） */
(function loadEnvFile() {
  const p = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();

ensureData();

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

/* ---------- 鉴权 ---------- */

app.post('/api/auth/login', (req, res) => {
  const { password } = req.body || {};
  if (!password || !verifyPassword(String(password))) {
    return res.status(401).json({ error: '密码不正确' });
  }
  res.cookie(COOKIE_NAME, createSessionToken(), COOKIE_OPTIONS);
  res.json({ ok: true, defaultPassword: isDefaultPassword() });
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ ok: verifySessionToken(req.cookies?.[COOKIE_NAME]), defaultPassword: isDefaultPassword() });
});

/* ---------- WhatsApp 自动登记（WAHA webhook；不走登录 cookie，用共享密钥） ----------
 * WAHA 把收到的 WhatsApp 消息 POST 到这里，工作台自动登记：
 * 新号码 → 建询盘（来源 whatsapp）并自动转客户（潜在 / C 级 / 48h 回复待办）；
 * 老客户 → 时间线记一条 WhatsApp 新消息，并生成一条回复待办（没有未完成的才建）。
 * 接入方法：WAHA 里把 webhook 地址设为 http://<本机或服务器>:5189/api/whatsapp/webhook，
 * 事件选 message；建议在 .env 里设 WHATSAPP_WEBHOOK_SECRET，WAHA 请求头带
 * X-Webhook-Secret: <同一串密钥>，或直接把密钥放地址后面 ?secret=<密钥>
 * （WAHA 发 webhook 时带不了自定义请求头，所以地址里带密钥是最稳的）。
 * 没设密钥时本地直接可用，公网暴露前务必设好。
 * 注意：本接口挂在登录鉴权之前，WAHA 没有浏览器 cookie，所以不用登录态。 */

const WHATSAPP_SECRET = process.env.WHATSAPP_WEBHOOK_SECRET || '';
const normPhone = (p) => String(p || '').replace(/\D/g, '');

/** WAHA 消息事件解析：兼容 payload 直挂与 payload 嵌套两种格式。返回 null 表示忽略。 */
function parseWahaMessage(body) {
  const b = body || {};
  if (b.event && b.event !== 'message' && b.event !== 'message.any') return null;
  const p = b.payload || b;
  const from = String(p.from || p.chatId || '');
  if (!from || from.endsWith('@g.us')) return null; // 群消息不处理
  if (p.fromMe) return null; // 自己发出去的不处理
  const text = String(p.body || p.text || p.caption || '').trim();
  if (!text) return null; // 无文字内容（纯图片/语音等）暂不处理
  const phone = normPhone(from.replace(/@.*$/, ''));
  if (!phone) return null;
  return { phone, name: String(p.pushName || p.notifyName || phone), message: text };
}

/** 从 WhatsApp 消息里认产品：俱乐部 + 主/客场 + 版本 + 赛季，认不出就返回 ''。 */
const PRODUCT_CLUBS = [
  'Liverpool', 'Real Madrid', 'Arsenal', 'Barcelona', 'Manchester United',
  'Manchester City', 'Chelsea', 'Tottenham', 'AC Milan', 'Inter Milan',
  'Bayern Munich', 'Paris Saint-Germain', 'PSG', 'Juventus', 'Borussia Dortmund', 'Dortmund',
];
function extractProduct(message) {
  const text = String(message || '');
  const lower = text.toLowerCase();
  const club = PRODUCT_CLUBS.find((c) => lower.includes(c.toLowerCase()));
  if (!club) return '';
  const homeAway = /\baway\b/.test(lower) ? 'Away' : /\bhome\b/.test(lower) ? 'Home' : '';
  const version = /\bplayer version\b/.test(lower) ? 'Player Version'
    : /\bfan version\b/.test(lower) ? 'Fan Version'
    : /\breplica\b/.test(lower) ? 'Replica Version' : '';
  const season = (text.match(/20\d\d[/-]\d\d/) || [])[0] || '';
  const base = [season, club, homeAway, 'Replica Football Jersey'].filter(Boolean).join(' ');
  return version ? `${base}, ${version}` : base;
}

/** WhatsApp 自动登记：返回 { action: 'created' | 'updated', clientId, inquiryId }。
 * via 是收到这条消息的业务号（桥在转发里带 accountNumber），记在询盘和客户备注里，
 * 多个业务号同时收消息时能分清客户是从哪个号进来的。 */
function whatsappAutoRegister({ phone, name, message, via }) {
  const inquiries = load('inquiries', []);
  const clients = load('clients', []);
  const tasks = load('tasks', []);
  const client = clients.find((c) => normPhone(c.phone) && normPhone(c.phone) === phone);

  if (client) {
    client.timeline.push({
      date: today(),
      content: `WhatsApp 新消息：${message.slice(0, 80)}`,
      method: 'whatsapp',
      result: '待回复',
      nextStep: '48h 内回复',
    });
    save('clients', clients);
    const pending = tasks.find((t) => t.clientId === client.id && !t.done && /WhatsApp/.test(t.title || ''));
    if (!pending) {
      tasks.push({
        id: newId('t'),
        title: `回复 ${client.name} 的 WhatsApp 消息`,
        clientId: client.id,
        due: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        execState: 'pending', done: false,
        createdAt: new Date().toISOString(),
      });
      save('tasks', tasks);
    }
    return { action: 'updated', clientId: client.id, inquiryId: null };
  }

  const item = {
    id: newId('INQ-local'),
    receivedAt: new Date().toISOString(),
    name, email: '', company: '',
    country: '', phone, product: extractProduct(message),
    message, source: 'whatsapp', sourceDetail: 'WhatsApp', pageUrl: '',
    status: 'new', grade: null, clientId: null, taskId: null,
    via: via || '',
  };
  enrichInquiry(item);
  inquiries.push(item);
  save('inquiries', inquiries);
  const created = convertInquiryToClient(item);
  notifyNewInquiry(item);
  return { action: 'created', clientId: created.id, inquiryId: item.id };
}

app.post('/api/whatsapp/webhook', (req, res) => {
  if (WHATSAPP_SECRET && req.headers['x-webhook-secret'] !== WHATSAPP_SECRET && req.query.secret !== WHATSAPP_SECRET) {
    return res.status(401).json({ error: '密钥不正确' });
  }
  const msg = parseWahaMessage(req.body);
  if (!msg) return res.json({ ok: true, ignored: true });
  try {
    res.json({ ok: true, ...whatsappAutoRegister({ ...msg, via: req.body.accountNumber || req.body.accountId || '' }) });
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
});

app.use('/api', (req, res, next) => {
  if (!verifySessionToken(req.cookies?.[COOKIE_NAME])) {
    return res.status(401).json({ error: '未登录' });
  }
  next();
});

app.post('/api/auth/password', (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!verifyPassword(String(oldPassword || ''))) return res.status(400).json({ error: '旧密码不正确' });
  if (!newPassword || String(newPassword).length < 6) return res.status(400).json({ error: '新密码至少 6 位' });
  setPassword(String(newPassword));
  res.json({ ok: true });
});

/* ---------- WhatsApp 绑定面板：多账号连接状态 + 扫码二维码（登录后才能看） ----------
 * 一个业务号一个桥进程、一个 accounts/<id>/ 会话目录，可多开。
 * 状态从各账号的桥日志推导。已连接显示号码和名字；未连接时二维码图片
 * 由 GET /api/whatsapp/qr/:id 提供，页面每 3 秒刷新一次，扫码就是绑定。
 * POST /api/whatsapp/accounts 新增业务号并起桥进程。 */

function whatsappBridgeDir() {
  if (process.env.WHATSAPP_BRIDGE_DIR) return process.env.WHATSAPP_BRIDGE_DIR;
  // 打包布局优先：工作台根目录下的 whatsapp-bridge（桥的 bridge.js 在里面）
  const packaged = path.resolve(__dirname, '../whatsapp-bridge');
  if (fs.existsSync(path.join(packaged, 'bridge.js'))) return packaged;
  // 本机开发布局：工作台的同级目录
  const sibling = path.resolve(__dirname, '../../whatsapp-bridge');
  if (fs.existsSync(path.join(sibling, 'bridge.log')) || fs.existsSync(path.join(sibling, 'bridge-run.log'))) return sibling;
  return packaged;
}

/** 读一个账号目录的桥日志，推导状态。 */
function whatsappAccountStatus(accountDir) {
  const logFile = path.join(accountDir, 'bridge.log');
  if (!fs.existsSync(logFile)) return { state: 'not_running' };
  const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n').slice(-300);
  let connected = null;
  let closedAt = 0;
  let qrAt = 0;
  for (const line of lines) {
    const ts = (line.match(/^\[([^\]]+)\]/) || [])[1];
    const t = ts ? Date.parse(ts) : 0;
    const cm = line.match(/CONNECTED as (\d+):\d+@\S+ name: (.*)$/);
    if (cm) connected = { number: cm[1], name: cm[2].trim(), at: t };
    else if (line.includes('connection closed')) closedAt = t;
    else if (line.includes('QR saved')) qrAt = t;
  }
  if (connected && connected.at > closedAt) {
    return { state: 'connected', number: connected.number, name: connected.name, since: new Date(connected.at).toISOString() };
  }
  if (qrAt && Date.now() - qrAt < 90000) {
    return { state: 'waiting_qr', qrUpdatedAt: new Date(qrAt).toISOString() };
  }
  return { state: 'disconnected' };
}

function whatsappAccountsDir() {
  return path.join(whatsappBridgeDir(), 'accounts');
}

/** 多账号列表：accounts/ 下每个子目录一个业务号；兼容旧版单账号布局（根目录有 bridge.log 时当作 main）。 */
function listWhatsappAccounts() {
  const dir = whatsappAccountsDir();
  const ids = [];
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (fs.statSync(path.join(dir, name)).isDirectory()) ids.push(name);
    }
  }
  if (ids.length === 0 && fs.existsSync(path.join(whatsappBridgeDir(), 'bridge.log'))) ids.push('main');
  ids.sort((a, b) => (a === 'main' ? -1 : b === 'main' ? 1 : a.localeCompare(b)));
  return ids.map((id) => {
    const accountDir = fs.existsSync(path.join(dir, id)) ? path.join(dir, id) : whatsappBridgeDir();
    const labelFile = path.join(accountDir, 'label.txt');
    const label = fs.existsSync(labelFile) ? fs.readFileSync(labelFile, 'utf8').trim() : id;
    const phoneFile = path.join(accountDir, 'phone.txt');
    const phone = fs.existsSync(phoneFile) ? fs.readFileSync(phoneFile, 'utf8').trim() : '';
    return { id, label, phone, ...whatsappAccountStatus(accountDir) };
  });
}

function whatsappAccountDir(id) {
  const dir = path.join(whatsappAccountsDir(), id);
  if (fs.existsSync(dir)) return dir;
  if (id === 'main' && fs.existsSync(path.join(whatsappBridgeDir(), 'bridge.log'))) return whatsappBridgeDir();
  return null;
}

app.get('/api/whatsapp/accounts', (req, res) => res.json(listWhatsappAccounts()));

/** 旧版单账号接口：等价于 main 账号，保持兼容。 */
app.get('/api/whatsapp/status', (req, res) => {
  res.json(listWhatsappAccounts().find((x) => x.id === 'main') || { state: 'not_running' });
});

app.get('/api/whatsapp/qr/:id', (req, res) => {
  const accountDir = whatsappAccountDir(req.params.id);
  const st = accountDir ? whatsappAccountStatus(accountDir) : { state: 'not_running' };
  const qrFile = accountDir ? path.join(accountDir, 'qr.png') : '';
  if (st.state !== 'waiting_qr' || !qrFile || !fs.existsSync(qrFile)) {
    return res.status(404).json({ error: '暂无二维码（已连接或桥未运行）' });
  }
  res.set('Cache-Control', 'no-store');
  res.type('png').send(fs.readFileSync(qrFile));
});

app.get('/api/whatsapp/qr', (req, res) => {
  const accountDir = whatsappAccountDir('main');
  const st = accountDir ? whatsappAccountStatus(accountDir) : { state: 'not_running' };
  const qrFile = accountDir ? path.join(accountDir, 'qr.png') : '';
  if (st.state !== 'waiting_qr' || !qrFile || !fs.existsSync(qrFile)) {
    return res.status(404).json({ error: '暂无二维码（已连接或桥未运行）' });
  }
  res.set('Cache-Control', 'no-store');
  res.type('png').send(fs.readFileSync(qrFile));
});

/** 新增业务号：建账号目录并起一个桥进程，扫码登录后自动收消息。 */
app.post('/api/whatsapp/accounts', (req, res) => {
  const label = String((req.body || {}).label || '').trim() || '业务号';
  const phone = String((req.body || {}).phone || '').replace(/\D/g, '');
  const id = 'acc-' + Date.now().toString(36);
  const accountDir = path.join(whatsappAccountsDir(), id);
  fs.mkdirSync(path.join(accountDir, 'auth'), { recursive: true });
  fs.writeFileSync(path.join(accountDir, 'label.txt'), label);
  if (phone) fs.writeFileSync(path.join(accountDir, 'phone.txt'), phone);
  const child = spawn(process.execPath, ['bridge.js', id], { cwd: whatsappBridgeDir(), detached: true, stdio: 'ignore' });
  child.unref();
  res.json({ id, label, phone, state: 'waiting_qr' });
});

/** 删除业务号：停掉该账号的桥，删掉它的账号目录（登录会话一起删掉）。
 * 台账里已经登记的客户不受影响，还在工作台数据里。
 * 绝不能删桥的根目录本身（main 账号的老布局会解析到根目录），直接拒绝。 */
app.delete('/api/whatsapp/accounts/:id', (req, res) => {
  const id = req.params.id;
  const accountDir = whatsappAccountDir(id);
  if (!accountDir) return res.status(404).json({ error: '账号不存在' });
  if (path.resolve(accountDir) === path.resolve(whatsappBridgeDir())) {
    return res.status(400).json({ error: '这个账号不能这样删' });
  }
  const pidFile = path.join(accountDir, 'bridge.pid');
  if (fs.existsSync(pidFile)) {
    const pid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
    if (pid) { try { process.kill(pid, 'SIGTERM'); } catch {} }
  }
  fs.rmSync(accountDir, { recursive: true, force: true });
  res.json({ ok: true });
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 刷新二维码：重启该账号的桥（扫码模式），等新二维码生成后返回。
 * 点一下就换一张全新的码，不用等自动刷新周期。 */
app.post('/api/whatsapp/accounts/:id/refresh-qr', async (req, res) => {
  const id = req.params.id;
  const accountDir = whatsappAccountDir(id);
  if (!accountDir) return res.status(404).json({ error: '账号不存在' });
  const pidFile = path.join(accountDir, 'bridge.pid');
  if (fs.existsSync(pidFile)) {
    const pid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
    if (pid) { try { process.kill(pid, 'SIGTERM'); } catch {} }
  }
  await sleep(2500);
  const qrFile = path.join(accountDir, 'qr.png');
  const beforeMtime = fs.existsSync(qrFile) ? fs.statSync(qrFile).mtimeMs : 0;
  const child = spawn(process.execPath, ['bridge.js', id], { cwd: whatsappBridgeDir(), detached: true, stdio: 'ignore' });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    if (fs.existsSync(qrFile) && fs.statSync(qrFile).mtimeMs > beforeMtime) {
      return res.json({ ok: true, qrUpdatedAt: new Date(fs.statSync(qrFile).mtimeMs).toISOString() });
    }
  }
  res.status(504).json({ error: '二维码没刷新出来，稍后再试' });
});

/** 申请配对码：停掉该账号的旧桥，以配对模式重起，等桥日志里出现 8 位码后返回。
 * 手机号从请求里取，没有就读 accounts/<id>/phone.txt（以前填过就不用再填），再没有就报错。
 * 配对码几分钟内有效，拿到就马上在手机 WhatsApp 里输入。 */
app.post('/api/whatsapp/accounts/:id/pair', async (req, res) => {
  const id = req.params.id;
  const accountDir = whatsappAccountDir(id);
  if (!accountDir) return res.status(404).json({ error: '账号不存在' });
  let phone = String((req.body || {}).phone || '').replace(/\D/g, '');
  const phoneFile = path.join(accountDir, 'phone.txt');
  if (!phone && fs.existsSync(phoneFile)) phone = fs.readFileSync(phoneFile, 'utf8').trim().replace(/\D/g, '');
  if (!phone) return res.status(400).json({ error: '请先填这个业务号的手机号' });
  fs.writeFileSync(phoneFile, phone);
  // 停旧桥（进程号在 bridge.pid 里）
  const pidFile = path.join(accountDir, 'bridge.pid');
  if (fs.existsSync(pidFile)) {
    const pid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
    if (pid) { try { process.kill(pid, 'SIGTERM'); } catch {} }
  }
  await sleep(2500);
  const logFile = path.join(accountDir, 'bridge.log');
  const beforeLines = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').length : 0;
  const child = spawn(process.execPath, ['bridge.js', id, 'pair', phone], { cwd: whatsappBridgeDir(), detached: true, stdio: 'ignore' });
  child.unref();
  // 等配对码出现（最多 20 秒）
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    if (!fs.existsSync(logFile)) continue;
    const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n').slice(beforeLines);
    const m = lines.join('\n').match(/PAIRING CODE: (\S+)/);
    if (m) return res.json({ code: m[1], phone });
    if (/LOGGED OUT|pairing code FAILED/.test(lines.join('\n'))) {
      return res.status(500).json({ error: '配对码生成失败，稍后再试' });
    }
  }
  res.status(504).json({ error: '配对码没生成，稍后再试' });
});

/* ---------- 工具 ---------- */

const GRADE_CADENCE_DAYS = { A: 7, B: 14, C: 30, D: 45 };

function cadenceNextFollowUp(grade, fromDate) {
  const days = GRADE_CADENCE_DAYS[grade] ?? 30;
  const d = new Date(fromDate || Date.now());
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function syncFollowUpTask(client) {
  const tasks = load('tasks', []);
  const canonicalId = `fu-${client.id}`;
  const due = client.nextFollowUp;
  if (!due) return tasks;
  const existing = tasks.find((t) => t.id === canonicalId);
  const entry = {
    id: canonicalId,
    title: `跟进 ${client.name}（${client.grade} 级 · ${due} 到期）`,
    clientId: client.id,
    due,
    execState: 'pending',
    done: false,
    createdAt: new Date().toISOString(),
  };
  if (existing) {
    // 已完成且到期日相同 → 不复活；否则更新到期日并恢复未完成
    if (existing.done && existing.due === due) return tasks;
    Object.assign(existing, entry, { done: false });
  } else {
    tasks.push(entry);
  }
  save('tasks', tasks);
  return tasks;
}

/* ---------- 个人资料 / 站点对接 ---------- */

app.get('/api/profile', (req, res) => res.json(getSettings().profile));

app.put('/api/profile', (req, res) => {
  const s = getSettings();
  s.profile = { ...s.profile, ...req.body };
  saveSettings(s);
  res.json(s.profile);
});

app.get('/api/site-link', (req, res) => {
  const { url, apiKey, autoSync, lastSyncAt } = getSettings().siteLink;
  res.json({ url, apiKey: apiKey ? `${apiKey.slice(0, 12)}…${apiKey.slice(-4)}` : '', hasKey: Boolean(apiKey), autoSync, lastSyncAt });
});

app.put('/api/site-link', (req, res) => {
  const s = getSettings();
  const { url, apiKey, autoSync } = req.body || {};
  s.siteLink.url = url !== undefined ? String(url).replace(/\/$/, '') : s.siteLink.url;
  if (apiKey) s.siteLink.apiKey = String(apiKey).trim(); // 留空表示不修改
  if (autoSync !== undefined) s.siteLink.autoSync = Boolean(autoSync);
  saveSettings(s);
  res.json({ ok: true });
});

/** 测试连接：向独立站拉 1 条验证 URL+Key（契约 GET /api/sync/inquiries?limit=1）。 */
app.post('/api/site-link/test', async (req, res) => {
  const { url, apiKey } = getSettings().siteLink;
  if (!url || !apiKey) return res.status(400).json({ ok: false, error: '请先填写站点地址与 API Key' });
  try {
    const r = await fetch(`${url}/api/sync/inquiries?limit=1`, { headers: { 'X-Api-Key': apiKey } });
    if (r.status === 401 || r.status === 403) return res.json({ ok: false, error: `Key 无效或已吊销（${r.status}）` });
    if (!r.ok) return res.json({ ok: false, error: `站点返回 ${r.status}` });
    const data = await r.json();
    res.json({ ok: true, count: data.inquiries?.length ?? 0 });
  } catch (e) {
    res.json({ ok: false, error: `无法连接：${e.message}` });
  }
});

/** 同步实现：增量拉取（since=lastSyncAt）→ 按 id 去重 → 入询盘池 + 生成 48h 回复待办。 */
async function doSync() {
  const s = getSettings();
  const { url, apiKey, lastSyncAt } = s.siteLink;
  if (!url || !apiKey) throw new Error('请先在设置中配置并测试独立站对接');

  const inquiries = load('inquiries', []);
  const tasks = load('tasks', []);
  const known = new Set(inquiries.map((i) => i.id));
  let imported = 0;
  let cursor = lastSyncAt || '';

  for (let round = 0; round < 20; round++) {
    const qs = new URLSearchParams({ limit: '100', ...(cursor ? { cursor } : {}) });
    const r = await fetch(`${url}/api/sync/inquiries?${qs}`, { headers: { 'X-Api-Key': apiKey } });
    if (!r.ok) throw new Error(`站点返回 ${r.status}${r.status === 403 ? '（Key 无效或已吊销）' : ''}`);
    const data = await r.json();

    for (const item of data.inquiries) {
      if (known.has(item.id)) continue;
      const taskId = newId('t');
      const ni = {
        id: item.id,
        receivedAt: item.createdAt,
        name: item.name, email: item.email, company: item.company,
        country: item.country, phone: item.phone,
        product: item.product, message: item.message,
        source: 'website', sourceDetail: item.source, pageUrl: item.pageUrl,
        status: 'new', grade: null, clientId: null, taskId,
      };
      enrichInquiry(ni);
      inquiries.push(ni);
      known.add(item.id);
      imported++;
      notifyNewInquiry(ni);
      tasks.push({
        id: taskId,
        title: `48h 内回复询盘 ${item.id}（${item.name}）`,
        clientId: null,
        due: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        execState: 'pending',
        done: false,
        createdAt: new Date().toISOString(),
      });
    }

    if (!data.hasMore || !data.nextCursor) break;
    cursor = data.nextCursor;
  }

  save('inquiries', inquiries);
  save('tasks', tasks);
  s.siteLink.lastSyncAt = new Date().toISOString();
  saveSettings(s);
  return imported;
}

app.post('/api/sync/now', async (req, res) => {
  try {
    const imported = await doSync();
    res.json({ ok: true, imported });
  } catch (e) {
    res.status(502).json({ error: `同步失败：${e.message}` });
  }
});

/* ---------- Gmail 询盘管道（W3 · P0；.env 配 GMAIL_USER 即启用）---------- */

/* P2：附件下载（RFQ/规格书）——只允许下载已登记在询盘上的文件，双防路径穿越 */
app.get('/api/inquiries/:id/attachments/:file', (req, res) => {
  const { id, file } = req.params;
  const inq = load('inquiries', []).find((i) => i.id === id);
  const rec = inq?.attachments?.find((a) => a.file === file);
  if (!rec) return res.status(404).json({ error: '附件不存在' });
  const safeDir = path.resolve(ATT_DIR, id);
  const abs = path.resolve(safeDir, file);
  if (!abs.startsWith(safeDir + path.sep) || !fs.existsSync(abs)) {
    return res.status(404).json({ error: '文件不存在' });
  }
  res.download(abs, rec.name);
});

app.post('/api/gmail/pull', async (req, res) => {
  try {
    const r = await pullGmail();
    console.log(`[gmail] 手动拉取 fetched=${r.fetched} kept=${r.kept} skipped=${r.skipped}`);
    res.json(r);
  } catch (e) {
    console.error('[gmail] 拉取失败:', e.message);
    res.status(500).json({ error: `Gmail 拉取失败：${e.message}` });
  }
});

if (gmailConfigured()) {
  const mins = Number(process.env.GMAIL_POLL_MINUTES || 15);
  const timer = setInterval(() => {
    pullGmail()
      .then((r) => r.ok && console.log(`[gmail] 轮询 fetched=${r.fetched} kept=${r.kept} skipped=${r.skipped}`))
      .catch((e) => console.error('[gmail] 轮询失败:', e.message));
  }, mins * 60 * 1000);
  timer.unref?.();
  setTimeout(() => {
    pullGmail()
      .then((r) => r.ok && console.log(`[gmail] 启动首拉 fetched=${r.fetched} kept=${r.kept}`))
      .catch((e) => console.error('[gmail] 首拉失败:', e.message));
  }, 5000);
  console.log(`[gmail] 询盘管道已启用：每 ${mins} 分钟轮询`);
} else {
  console.log('[gmail] 未配置 GMAIL_USER —— 询盘管道未启用（.env 填 GMAIL_USER / GMAIL_APP_PASSWORD 开启）');
}

/* ---------- 客户 ---------- */

app.get('/api/clients', (req, res) => res.json(load('clients', [])));

app.post('/api/clients', (req, res) => {
  const clients = load('clients', []);
  const b = req.body || {};
  const client = {
    id: newId('cl'),
    name: b.name || '', country: b.country || '', contact: b.contact || '',
    email: b.email || '', phone: b.phone || '',
    grade: b.grade || 'C', stage: b.stage || 'potential', source: b.source || 'manual',
    product: b.product || '', tags: b.tags || [], notes: b.notes || '',
    lastFollowUp: null,
    nextFollowUp: b.nextFollowUp || cadenceNextFollowUp(b.grade || 'C', today()),
    timeline: [],
  };
  clients.push(client);
  save('clients', clients);
  syncFollowUpTask(client);
  res.json(client);
});

app.put('/api/clients/:id', (req, res) => {
  const clients = load('clients', []);
  const c = clients.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: '客户不存在' });
  Object.assign(c, req.body, { id: c.id });
  save('clients', clients);
  syncFollowUpTask(c);
  res.json(c);
});

app.delete('/api/clients/:id', (req, res) => {
  let clients = load('clients', []);
  clients = clients.filter((x) => x.id !== req.params.id);
  save('clients', clients);
  const tasks = load('tasks', []).filter((t) => t.clientId !== req.params.id);
  save('tasks', tasks);
  res.json({ ok: true });
});

/** 记跟进事件：不传 nextFollowUp 时按等级节奏自动推导（A+7/B+14/C+30/D+45）。 */
app.post('/api/clients/:id/events', (req, res) => {
  const clients = load('clients', []);
  const c = clients.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: '客户不存在' });
  const b = req.body || {};
  const date = b.date || today();
  c.timeline.push({
    date,
    content: b.content || '',
    method: b.method || 'email',
    result: b.result || '',
    nextStep: b.nextStep || '',
  });
  c.lastFollowUp = date;
  c.nextFollowUp = b.nextFollowUp || cadenceNextFollowUp(c.grade, date);
  save('clients', clients);
  syncFollowUpTask(c);
  res.json(c);
});

/* ---------- 产品目录 ---------- */

app.get('/api/products', (req, res) => res.json(load('products', [])));

app.post('/api/products', (req, res) => {
  const products = load('products', []);
  const b = req.body || {};
  const product = {
    id: newId('pd'),
    name: b.name || '', spec: b.spec || '', category: b.category || '',
    unit: b.unit || 'sets', unitPrice: Number(b.unitPrice || 0), currency: b.currency || 'USD',
    moq: Number(b.moq || 0), notes: b.notes || '',
    hsCode: b.hsCode || '', leadTime: b.leadTime || '',
    createdAt: new Date().toISOString(),
  };
  products.push(product);
  save('products', products);
  res.json(product);
});

app.put('/api/products/:id', (req, res) => {
  const products = load('products', []);
  const p = products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: '产品不存在' });
  Object.assign(p, req.body, { id: p.id });
  save('products', products);
  res.json(p);
});

app.delete('/api/products/:id', (req, res) => {
  save('products', load('products', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

/** 批量导入产品（AI 导入 / 文件导入 / GitHub 导入共用）：按 品名+规格 去重，已有的跳过。 */
app.post('/api/products/import', (req, res) => {
  const products = load('products', []);
  const list = Array.isArray((req.body || {}).products) ? req.body.products : [];
  const key = (p) => `${String(p.name || '').trim().toLowerCase()}|${String(p.spec || '').trim().toLowerCase()}`;
  const seen = new Set(products.map(key));
  let added = 0;
  let skipped = 0;
  for (const b of list.slice(0, 1000)) {
    const name = String(b.name || '').trim();
    if (!name) { skipped++; continue; }
    if (seen.has(key(b))) { skipped++; continue; }
    seen.add(key(b));
    products.push({
      id: newId('pd'),
      name, spec: String(b.spec || '').trim(), category: String(b.category || '').trim(),
      unit: b.unit || 'sets', unitPrice: Number(b.unitPrice || 0), currency: b.currency || 'USD',
      moq: Number(b.moq || 0), notes: String(b.notes || '').trim(),
      hsCode: b.hsCode || '', leadTime: b.leadTime || '',
      createdAt: new Date().toISOString(),
    });
    added++;
  }
  save('products', products);
  res.json({ ok: true, added, skipped, total: products.length });
});

/* ---------- 库存 / 供应商 / 订购单 / 社媒创作 ---------- */
/* 与产品目录同款写法：load/save + newId，数据文件 data/inventory.json 等，首次启动从 seeds/ 生成。 */

app.get('/api/inventory', (req, res) => res.json(load('inventory', [])));

app.post('/api/inventory', (req, res) => {
  const items = load('inventory', []);
  const b = req.body || {};
  const item = {
    id: newId('inv'),
    product: b.product || '', spec: b.spec || '',
    stock: Number(b.stock || 0), inTransit: Number(b.inTransit || 0),
    unit: b.unit || 'sets', notes: b.notes || '',
  };
  items.push(item);
  save('inventory', items);
  res.json(item);
});

app.put('/api/inventory/:id', (req, res) => {
  const items = load('inventory', []);
  const it = items.find((x) => x.id === req.params.id);
  if (!it) return res.status(404).json({ error: '库存记录不存在' });
  Object.assign(it, req.body, { id: it.id });
  save('inventory', items);
  res.json(it);
});

app.delete('/api/inventory/:id', (req, res) => {
  save('inventory', load('inventory', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

app.get('/api/suppliers', (req, res) => res.json(load('suppliers', [])));

app.post('/api/suppliers', (req, res) => {
  const items = load('suppliers', []);
  const b = req.body || {};
  const item = {
    id: newId('sup'),
    name: b.name || '', category: b.category || '', contact: b.contact || '',
    phone: b.phone || '', status: b.status || 'evaluating', notes: b.notes || '',
  };
  items.push(item);
  save('suppliers', items);
  res.json(item);
});

app.put('/api/suppliers/:id', (req, res) => {
  const items = load('suppliers', []);
  const it = items.find((x) => x.id === req.params.id);
  if (!it) return res.status(404).json({ error: '供应商不存在' });
  Object.assign(it, req.body, { id: it.id });
  save('suppliers', items);
  res.json(it);
});

app.delete('/api/suppliers/:id', (req, res) => {
  save('suppliers', load('suppliers', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

app.get('/api/purchases', (req, res) => res.json(load('purchases', [])));

app.post('/api/purchases', (req, res) => {
  const items = load('purchases', []);
  const b = req.body || {};
  const item = {
    id: b.id || newId('CG'),
    product: b.product || '', qty: Number(b.qty || 0), unit: b.unit || 'sets',
    supplier: b.supplier || '', orderId: b.orderId || null,
    status: b.status || 'pending', orderDate: b.orderDate || '', notes: b.notes || '',
  };
  items.push(item);
  save('purchases', items);
  res.json(item);
});

app.put('/api/purchases/:id', (req, res) => {
  const items = load('purchases', []);
  const it = items.find((x) => x.id === req.params.id);
  if (!it) return res.status(404).json({ error: '订购单不存在' });
  Object.assign(it, req.body, { id: it.id });
  save('purchases', items);
  res.json(it);
});

app.delete('/api/purchases/:id', (req, res) => {
  save('purchases', load('purchases', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

app.get('/api/content', (req, res) => res.json(load('content', [])));

app.post('/api/content', (req, res) => {
  const items = load('content', []);
  const b = req.body || {};
  const item = {
    id: newId('ct'),
    title: b.title || '', platform: b.platform || '', format: b.format || '视频',
    status: b.status || 'draft', notes: b.notes || '',
    createdAt: new Date().toISOString(),
  };
  items.push(item);
  save('content', items);
  res.json(item);
});

app.put('/api/content/:id', (req, res) => {
  const items = load('content', []);
  const it = items.find((x) => x.id === req.params.id);
  if (!it) return res.status(404).json({ error: '内容不存在' });
  Object.assign(it, req.body, { id: it.id });
  save('content', items);
  res.json(it);
});

app.delete('/api/content/:id', (req, res) => {
  save('content', load('content', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

/* ---------- 询盘 ---------- */

/** 询盘进线自动化（所有入口共用：手动登记、WhatsApp、独立站同步、Gmail）：
 * 开关在设置 automation 里，默认全开。自动分级（数量/目标市场/产品明确度/公司邮箱四条规则，
 * 理由写进 gradeReason）、自动回信草稿（英文模板）、自动 48h 回复待办。 */
function enrichInquiry(item, { makeTask = false } = {}) {
  const s = getSettings();
  const auto = s.automation || { autoGrade: true, autoDraft: true };
  if (auto.autoGrade && !item.grade) {
    const g = autoGrade(item);
    item.grade = g.grade;
    item.gradeReason = g.reason;
    item.autoGraded = true;
    if (g.signal) item.signal = g.signal;
    if (item.status === 'new') item.status = 'graded';
  }
  if (auto.autoDraft && !item.replyDraft) {
    item.replyDraft = buildReplyDraft(item, s.profile || {});
  }
  if (makeTask && !item.taskId) {
    const tasks = load('tasks', []);
    const task = {
      id: newId('t'),
      title: `48h 内回复询盘 ${item.id}（${item.name || item.company || ''}）`,
      clientId: item.clientId || null,
      due: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      execState: 'pending', done: false,
      createdAt: new Date().toISOString(),
    };
    tasks.push(task);
    save('tasks', tasks);
    item.taskId = task.id;
  }
  return item;
}

/** 自动化开关（自动分级 / 自动回信草稿）。 */
app.get('/api/automation', (req, res) => {
  res.json({ ok: true, automation: getSettings().automation || { autoGrade: true, autoDraft: true } });
});

app.put('/api/automation', (req, res) => {
  const s = getSettings();
  const b = req.body || {};
  s.automation = {
    autoGrade: b.autoGrade !== undefined ? Boolean(b.autoGrade) : (s.automation?.autoGrade ?? true),
    autoDraft: b.autoDraft !== undefined ? Boolean(b.autoDraft) : (s.automation?.autoDraft ?? true),
  };
  saveSettings(s);
  res.json({ ok: true, automation: s.automation });
});

/** Hermes Agent 接入：Key 只存服务端，浏览器只看到“有没有配”。 */
app.get('/api/agent/config', (req, res) => {
  res.json(publicAgentConfig());
});

app.put('/api/agent/config', (req, res) => {
  const s = getSettings();
  const b = req.body || {};
  if (!s.agent) s.agent = { baseUrl: 'http://127.0.0.1:8642/v1', apiKey: '', model: '' };
  if (b.baseUrl !== undefined) s.agent.baseUrl = String(b.baseUrl).replace(/\/$/, '') || 'http://127.0.0.1:8642/v1';
  if (b.apiKey) s.agent.apiKey = String(b.apiKey).trim(); // 留空表示不修改
  if (b.model !== undefined) s.agent.model = String(b.model).trim();
  saveSettings(s);
  res.json(publicAgentConfig());
});

/** 测 Hermes 网关连通（列模型）。 */
app.get('/api/agent/status', async (req, res) => {
  res.json(await agentStatus());
});

/** 跟 Hermes 聊一轮：前端发完整历史，服务端拼上工作台系统提示词再转发。 */
app.post('/api/agent/chat', async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const clean = messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-30)
    .map((m) => ({ role: m.role, content: m.content }));
  if (!clean.length || clean[clean.length - 1].role !== 'user') {
    return res.status(400).json({ ok: false, error: '最后一条得是你发的话。' });
  }
  try {
    const out = await agentChat(clean);
    res.json({ ok: true, ...out });
  } catch (e) {
    res.status(502).json({ ok: false, error: e.message });
  }
});

/** 飞书机器人：新询盘推送到他飞书群里的自定义机器人（webhook 只存服务端）。 */
app.get('/api/feishu/config', (req, res) => {
  res.json(publicFeishuConfig());
});

app.put('/api/feishu/config', (req, res) => {
  const s = getSettings();
  const b = req.body || {};
  if (!s.feishu) s.feishu = { webhookUrl: '', notifyNewInquiry: true };
  if (b.webhookUrl) s.feishu.webhookUrl = String(b.webhookUrl).trim(); // 留空表示不修改
  if (b.notifyNewInquiry !== undefined) s.feishu.notifyNewInquiry = Boolean(b.notifyNewInquiry);
  saveSettings(s);
  res.json(publicFeishuConfig());
});

/** 往飞书发一条测试消息。 */
app.post('/api/feishu/test', async (req, res) => {
  const r = await sendFeishuText('【外贸工作台】测试消息：飞书已接通，之后有新询盘会推到这里。');
  res.json(r);
});

/** Harbor 收件箱：他在「AI 助手」页（Harbor 模式）里发的消息存在这里，Harbor 来读、来回。 */
app.get('/api/agent/inbox', (req, res) => {
  res.json({ messages: loadInbox() });
});

app.post('/api/agent/inbox', (req, res) => {
  const content = String(req.body?.content || '').trim();
  if (!content) return res.status(400).json({ ok: false, error: '内容不能为空' });
  res.json({ ok: true, message: addInboxMessage('user', content) });
});

/** Harbor 回话：写一条回复，并把未读的用户消息标成已读。 */
app.post('/api/agent/inbox/reply', (req, res) => {
  const content = String(req.body?.content || '').trim();
  if (!content) return res.status(400).json({ ok: false, error: '内容不能为空' });
  const message = addInboxMessage('assistant', content);
  markInboxRead();
  res.json({ ok: true, message });
});

app.get('/api/inquiries', (req, res) => res.json(load('inquiries', [])));

app.post('/api/inquiries', (req, res) => {
  const inquiries = load('inquiries', []);
  const b = req.body || {};
  const item = {
    id: b.id || newId('INQ-local'),
    receivedAt: new Date().toISOString(),
    name: b.name || '', email: b.email || '', company: b.company || '',
    country: b.country || '', phone: b.phone || '', product: b.product || '',
    message: b.message || '', source: b.source || 'manual', sourceDetail: '', pageUrl: '',
    status: 'new', grade: null, clientId: null, taskId: null,
  };
  enrichInquiry(item, { makeTask: true });
  inquiries.push(item);
  save('inquiries', inquiries);
  notifyNewInquiry(item);
  res.json(item);
});

app.put('/api/inquiries/:id', (req, res) => {
  const inquiries = load('inquiries', []);
  const item = inquiries.find((x) => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: '询盘不存在' });
  Object.assign(item, req.body, { id: item.id });
  save('inquiries', inquiries);
  res.json(item);
});

app.delete('/api/inquiries/:id', (req, res) => {
  save('inquiries', load('inquiries', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

/** 询盘转客户（共用逻辑：手动转换和 WhatsApp 自动登记都走这里）：
 * 邮箱或电话去重（命中则只记时间线），自动生成 48h 回复待办。 */
function convertInquiryToClient(item) {
  const inquiries = load('inquiries', []);
  const clients = load('clients', []);
  const tasks = load('tasks', []);
  // 关键：改磁盘里那条询盘，不要只改调用方手里那份对象，否则 status/clientId 存不回去。
  item = inquiries.find((x) => x.id === item.id) || item;

  let client = clients.find((c) =>
    (c.email && item.email && c.email.toLowerCase() === item.email.toLowerCase()) ||
    (normPhone(c.phone) && normPhone(c.phone) === normPhone(item.phone)));
  if (!client) {
    client = {
      id: newId('cl'),
      name: item.company || item.name || '未命名客户',
      country: item.country || '',
      contact: item.name || '',
      email: item.email || '', phone: item.phone || '',
      grade: item.grade || 'C', stage: 'potential',
      source: item.source === 'website' ? 'website' : item.source,
      product: item.product || '',
      tags: item.source === 'website' ? ['独立站'] : item.source === 'whatsapp' ? ['WhatsApp'] : [],
      notes: `来自询盘 ${item.id}${item.via ? `（业务号 +${item.via}）` : ''}：${(item.message || '').slice(0, 120)}`,
      lastFollowUp: null,
      nextFollowUp: cadenceNextFollowUp(item.grade || 'C', today()),
      createdAt: new Date().toISOString(),
      timeline: [],
    };
    clients.push(client);
  }
  client.timeline.push({
    date: today(),
    content: `询盘进线（${item.id}）：${(item.message || '').slice(0, 80)}`,
    method: item.source === 'website' ? 'website' : item.source === 'whatsapp' ? 'whatsapp' : 'email',
    result: '已建档',
    nextStep: '48h 内首次回复',
  });

  if (!item.taskId) {
    const task = {
      id: newId('t'),
      title: `48h 内回复 ${client.name}（询盘 ${item.id}）`,
      clientId: client.id,
      due: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      execState: 'pending', done: false,
      createdAt: new Date().toISOString(),
    };
    tasks.push(task);
    item.taskId = task.id;
  }

  item.clientId = client.id;
  if (item.status === 'new') item.status = 'graded';
  save('inquiries', inquiries);
  save('clients', clients);
  save('tasks', tasks);
  syncFollowUpTask(client);
  return client;
}

app.post('/api/inquiries/:id/convert', (req, res) => {
  const inquiries = load('inquiries', []);
  const item = inquiries.find((x) => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: '询盘不存在' });
  const client = convertInquiryToClient(item);
  res.json({ ok: true, clientId: client.id });
});

/* ---------- 报价 ---------- */

app.get('/api/quotes', (req, res) => res.json(load('quotes', [])));

app.post('/api/quotes', (req, res) => {
  const quotes = load('quotes', []);
  const b = req.body || {};
  const d = new Date();
  const item = {
    id: `QT-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${String(quotes.length + 1).padStart(2, '0')}`,
    clientId: b.clientId || null,
    items: b.items || [],
    validUntil: b.validUntil || '',
    status: b.status || 'draft',
    note: b.note || '',
    docs: Array.isArray(b.docs) && b.docs.length ? b.docs : ['quotation'],
    docData: b.docData || {},
    docLang: b.docLang || 'zh',
    sentAt: null,
    /** 记录来源：manual 手工新建，tradedesk-excel 从文书台 Excel 导入。 */
    source: b.source || 'manual',
    importedAt: b.importedAt || null,
    inquiryId: b.inquiryId || null,
    createdAt: new Date().toISOString(),
  };
  quotes.push(item);
  save('quotes', quotes);
  /* 状态自动同步：从询盘生成的报价一保存，询盘自动变“已报价”。 */
  if (item.inquiryId) {
    const inquiries = load('inquiries', []);
    const inq = inquiries.find((x) => x.id === item.inquiryId);
    if (inq && ['new', 'graded', 'replied'].includes(inq.status)) {
      inq.status = 'quoted';
      save('inquiries', inquiries);
    }
  }
  res.json(item);
});

app.put('/api/quotes/:id', (req, res) => {
  const quotes = load('quotes', []);
  const item = quotes.find((x) => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: '报价不存在' });
  Object.assign(item, req.body, { id: item.id });
  save('quotes', quotes);
  res.json(item);
});

app.delete('/api/quotes/:id', (req, res) => {
  save('quotes', load('quotes', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

/** 报价转订单。 */
app.post('/api/quotes/:id/to-order', (req, res) => {
  const quotes = load('quotes', []);
  const orders = load('orders', []);
  const q = quotes.find((x) => x.id === req.params.id);
  if (!q) return res.status(404).json({ error: '报价不存在' });
  const amount = (q.items || []).reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
  const currency = q.items?.[0]?.currency || 'USD';
  const d = new Date();
  const order = {
    id: `PO-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${String(orders.length + 1).padStart(2, '0')}`,
    clientId: q.clientId, quoteId: q.id,
    amount, currency, depositPct: 30,
    stages: { pi: null, deposit: null, production: null, inspection: null, shipment: null, balance: null, bl: null, received: null },
    status: 'new',
  };
  orders.push(order);
  q.status = 'confirmed';
  save('quotes', quotes);
  save('orders', orders);
  /* 状态自动同步：报价转订单后，关联询盘自动变“成交”。 */
  if (q.inquiryId) {
    const inquiries = load('inquiries', []);
    const inq = inquiries.find((x) => x.id === q.inquiryId);
    if (inq && inq.status !== 'closed') {
      inq.status = 'won';
      save('inquiries', inquiries);
    }
  }
  res.json(order);
});

/* ---------- 订单 ---------- */

app.get('/api/orders', (req, res) => res.json(load('orders', [])));

app.put('/api/orders/:id', (req, res) => {
  const orders = load('orders', []);
  const o = orders.find((x) => x.id === req.params.id);
  if (!o) return res.status(404).json({ error: '订单不存在' });
  Object.assign(o, req.body, { id: o.id });
  save('orders', orders);
  res.json(o);
});

app.delete('/api/orders/:id', (req, res) => {
  save('orders', load('orders', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

/* ---------- 任务 ---------- */

app.get('/api/tasks', (req, res) => res.json(load('tasks', [])));

app.post('/api/tasks', (req, res) => {
  const tasks = load('tasks', []);
  const b = req.body || {};
  const item = {
    id: newId('t'), title: b.title || '', clientId: b.clientId || null,
    due: b.due || today(), execState: b.execState || 'pending',
    done: false, createdAt: new Date().toISOString(),
  };
  tasks.push(item);
  save('tasks', tasks);
  res.json(item);
});

app.put('/api/tasks/:id', (req, res) => {
  const tasks = load('tasks', []);
  const t = tasks.find((x) => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: '任务不存在' });
  const wasDone = t.done;
  Object.assign(t, req.body, { id: t.id });

  // 完成回写：带 clientId 的任务标记完成 → 客户时间线追加条目 + 推进 lastFollowUp
  if (req.body?.done === true && !wasDone && t.clientId) {
    const clients = load('clients', []);
    const c = clients.find((x) => x.id === t.clientId);
    if (c) {
      c.timeline.push({ date: today(), content: `跟进任务完成：${t.title}`, method: 'task', result: '完成', nextStep: '' });
      c.lastFollowUp = today();
      save('clients', clients);
    }
  }
  save('tasks', tasks);
  res.json(t);
});

app.delete('/api/tasks/:id', (req, res) => {
  save('tasks', load('tasks', []).filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

/* ---------- 提示词库（读 seeds + 用户自定义） ---------- */

app.get('/api/prompts', (req, res) => {
  const builtin = load('prompts', []);
  res.json(builtin);
});

/* ---------- 仪表盘聚合 ---------- */

app.get('/api/dashboard', (req, res) => {
  const tasks = load('tasks', []);
  const clients = load('clients', []);
  const inquiries = load('inquiries', []);
  const quotes = load('quotes', []);
  const t = today();
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  res.json({
    todayTasks: tasks.filter((x) => !x.done && x.due <= t).length,
    overdueFollowUps: clients.filter((c) => c.nextFollowUp && c.nextFollowUp < t).length,
    dueSoonClients: clients.filter((c) => c.nextFollowUp && c.nextFollowUp >= t && c.nextFollowUp <= addDaysIso(t, 3)).length,
    weekInquiries: inquiries.filter((i) => i.receivedAt >= weekAgo).length,
    weekQuotes: quotes.filter((q) => q.createdAt >= weekAgo).length,
    totalClients: clients.length,
    defaultPassword: isDefaultPassword(),
  });
});

function addDaysIso(dateStr, days) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/* ---------- 备份 / 恢复 ---------- */

app.get('/api/backup', (req, res) => {
  const names = ['clients', 'inquiries', 'quotes', 'orders', 'tasks', 'prompts', 'products', 'inventory', 'suppliers', 'purchases', 'content'];
  const data = {};
  for (const n of names) data[n] = load(n, []);
  res.setHeader('Content-Disposition', `attachment; filename="workbench-backup-${today()}.json"`);
  res.json({ exportedAt: new Date().toISOString(), data });
});

app.post('/api/restore', (req, res) => {
  const { data } = req.body || {};
  if (!data) return res.status(400).json({ error: '无效的备份文件' });
  for (const n of ['clients', 'inquiries', 'quotes', 'orders', 'tasks']) {
    if (Array.isArray(data[n])) save(n, data[n]);
  }
  res.json({ ok: true });
});

/* ---------- 静态资源（生产模式：vite build 后由本服务直出） ---------- */

const distDir = path.join(__dirname, '..', 'dist');
const hasDist = fs.existsSync(distDir);
if (hasDist) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`[workbench] API 服务已启动: http://localhost:${PORT}${hasDist ? '（生产模式，含前端）' : '（开发模式，配合 vite :5173）'}`);
  // 每日自动同步：每小时检查一次，距上次同步 ≥24h 且开关打开时执行
  setInterval(async () => {
    try {
      const { siteLink } = getSettings();
      if (!siteLink.autoSync || !siteLink.url || !siteLink.apiKey) return;
      if (siteLink.lastSyncAt && Date.now() - Date.parse(siteLink.lastSyncAt) < 24 * 60 * 60 * 1000) return;
      const n = await doSync();
      if (n > 0) console.log(`[sync] 自动同步：新进 ${n} 条询盘`);
    } catch (e) {
      console.warn('[sync] 自动同步失败：', e.message);
    }
  }, 60 * 60 * 1000);
});
