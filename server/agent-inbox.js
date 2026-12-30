import { load, save, newId } from './store.js';

/**
 * Harbor 收件箱：把 Hermes 换成 Harbor 之后，他在工作台「AI 助手」页里发的消息就存在这里。
 * Harbor 有两种办法读到：他在这里跟 Harbor 说一声（马上看）；或批一个每 30 分钟的静默检查，
 * 有新消息才动手、才回话，没消息什么都不做（不像之前那个看门狗，每次重启都报）。
 * 回复两条路：写回这里（部署版工作台的「AI 助手」页里能看到），同时在聊天里跟他说一声结果。
 */

export function loadInbox() {
  return load('agent-inbox', []);
}

export function addInboxMessage(role, content) {
  const msgs = loadInbox();
  const m = {
    id: newId('msg'),
    role,
    content: String(content || '').slice(0, 4000),
    createdAt: new Date().toISOString(),
    status: role === 'user' ? 'new' : 'read',
  };
  msgs.push(m);
  save('agent-inbox', msgs.slice(-100));
  return m;
}

/** Harbor 回完之后调用：把所有未读的用户消息标成已读。 */
export function markInboxRead() {
  const msgs = loadInbox();
  let changed = false;
  for (const m of msgs) {
    if (m.role === 'user' && m.status === 'new') { m.status = 'read'; changed = true; }
  }
  if (changed) save('agent-inbox', msgs);
}

export function unreadInbox() {
  return loadInbox().filter((m) => m.role === 'user' && m.status === 'new');
}
