import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api';
import type { DashboardStats, Task, Client } from '../types';
import { fmtDate, today } from '../utils';

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [clients, setClients] = useState<Client[]>([]);

  useEffect(() => {
    get<DashboardStats>('/dashboard').then(setStats);
    get<Task[]>('/tasks').then(setTasks);
    get<Client[]>('/clients').then(setClients);
  }, []);

  const t = today();
  const todayTasks = tasks.filter((x) => !x.done && x.due <= t).slice(0, 6);
  const dueClients = clients
    .filter((c) => c.nextFollowUp && c.nextFollowUp <= addDays(t, 3))
    .sort((a, b) => (a.nextFollowUp || '').localeCompare(b.nextFollowUp || ''))
    .slice(0, 6);

  const cards = stats
    ? [
        { label: '今日待办', value: stats.todayTasks, to: '/tasks' },
        { label: '逾期跟进', value: stats.overdueFollowUps, to: '/clients', danger: stats.overdueFollowUps > 0 },
        { label: '3 天内到期', value: stats.dueSoonClients, to: '/clients' },
        { label: '本周新询盘', value: stats.weekInquiries, to: '/inquiries' },
        { label: '本周报价', value: stats.weekQuotes, to: '/quotes' },
        { label: '客户总数', value: stats.totalClients, to: '/clients' },
      ]
    : [];

  return (
    <div>
      <h1 className="page-title text-[28px] sm:text-[28px]">仪表盘</h1>
      <p className="mt-1 text-base text-muted">{t} · 今天要干什么，一眼看清</p>

      <Link to="/agent" className="mt-5 flex flex-col items-start gap-3 rounded-lg bg-brand p-5 text-white shadow-sm transition-colors hover:bg-brand-dark sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <p className="text-lg font-bold">🤖 Muse AI 模型已接入工作台 · Harbor 大白话直达</p>
          <p className="mt-1 text-sm leading-relaxed text-white/90">
            你在 AI 助手里用大白话（或发图片）说话，Harbor 在云端带着记忆和工作台数据当场理解、操作、回复，10 秒内看到。不用学任何指令格式。
          </p>
        </div>
        <span className="shrink-0 text-base font-semibold">点这里开始 →</span>
      </Link>

      <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-3">
        {cards.map((c, i) => (
          <Link key={c.label} to={c.to} className={'card p-5 hover:shadow-md' + (i === 0 ? ' beam-card' : '')}>
            <p className="text-base font-medium text-muted">{c.label}</p>
            <p className={'mt-1 text-4xl font-extrabold md:text-5xl ' + (c.danger ? 'text-red-600' : 'text-brand')}>{c.value}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card min-w-0 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold">🎯 今日行动</h2>
            <Link to="/tasks" className="shrink-0 whitespace-nowrap text-sm font-semibold text-brand hover:underline">全部 →</Link>
          </div>
          {todayTasks.length === 0 ? (
            <p className="py-6 text-center text-base text-muted">今天没有到期待办 🎉</p>
          ) : (
            <ul className="divide-y divide-line">
              {todayTasks.map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-2 py-3">
                  <span className="min-w-0 flex-1 truncate text-base">{task.title}</span>
                  {task.due < t && <span className="tag bg-red-50 text-sm text-red-600">逾期</span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card min-w-0 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold">⏰ 待跟进客户（3 天内到期/逾期）</h2>
            <Link to="/clients" className="shrink-0 whitespace-nowrap text-sm font-semibold text-brand hover:underline">全部 →</Link>
          </div>
          {dueClients.length === 0 ? (
            <p className="py-6 text-center text-base text-muted">近期无到期跟进</p>
          ) : (
            <ul className="divide-y divide-line">
              {dueClients.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-3">
                  <Link to={`/clients/${c.id}`} className="min-w-0 flex-1 truncate text-base font-medium hover:text-brand">
                    {c.name}
                  </Link>
                  <span className="tag bg-brand-tint text-sm text-brand">{c.grade} 级</span>
                  <span className={'text-sm ' + ((c.nextFollowUp || '') < t ? 'font-bold text-red-600' : 'text-muted')}>
                    {fmtDate(c.nextFollowUp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card mt-6 bg-brand-tint p-6">
        <h2 className="text-lg font-bold">🚀 新手三步走</h2>
        <ol className="mt-2 grid gap-2 text-base text-muted md:grid-cols-3">
          <li>① <Link to="/settings" className="font-semibold text-brand hover:underline">设置</Link> 里填好个人信息与主营产品（喂给 AI 提示词），并对接独立站</li>
          <li>② <Link to="/inquiries" className="font-semibold text-brand hover:underline">询盘池</Link> 分级后一键转客户，自动生成 48h 回复待办</li>
          <li>③ 每记一次跟进，下次跟进日按 A+7/B+14/C+30/D+45 自动推进，任务自动生成</li>
        </ol>
      </section>
    </div>
  );
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
