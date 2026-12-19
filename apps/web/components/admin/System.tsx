'use client';

import { useQuery } from '@tanstack/react-query';
import { Database, ExternalLink, KeyRound, Server, Zap } from 'lucide-react';
import type { Client, SystemInfo } from './api';
import { API, ago, duration, fmtDate, fmtNum, retry } from './api';
import { Badge, Card, KV } from './ui';

const Ok = ({ on, yes = 'Connected', no = 'Not connected' }: { on: boolean; yes?: string; no?: string }) =>
  on ? <Badge tone="good">✓ {yes}</Badge> : <Badge tone="critical">✕ {no}</Badge>;
const Set_ = ({ on }: { on: boolean }) => (on ? <Badge tone="good">✓ Set up</Badge> : <Badge tone="gray">– Not set</Badge>);

const LINKS: [string, string][] = [
  ['Live portfolio', 'https://vishwajit-labs-web.vercel.app'],
  ['Vercel project (frontend)', 'https://vercel.com/vishwajitvms-projects/vishwajit-labs-web'],
  ['Render dashboard (backend)', 'https://dashboard.render.com'],
  ['Backend health check', `${API}/`],
  ['API docs (OpenAPI)', `${API}/api/openapi.json`],
  ['GitHub repository', 'https://github.com/vishwajitvm/vishwajit-labs'],
  ['GitHub Actions (CI)', 'https://github.com/vishwajitvm/vishwajit-labs/actions'],
];

const LABELS: Record<string, string> = { visitors: 'Visits', messages: 'Contact messages', downloads: 'Résumé downloads', chat_logs: 'AI chats', events: 'Clicks & actions' };

export default function System({ client, now }: { client: Client; now: number }) {
  const { data: s, error, isLoading } = useQuery({ queryKey: ['system'], queryFn: () => client.call<SystemInfo>('/system'), refetchInterval: 30_000, retry });
  if (isLoading) return <p className="py-10 text-center text-xs text-zinc-500">Checking the backend…</p>;
  if (error || !s) return <p className="rounded-lg border border-red-400/20 bg-red-500/10 p-4 text-xs text-red-300">Couldn’t reach the backend: {(error as Error)?.message}</p>;
  const cols = s.database.collections || {};
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title={<span className="flex items-center gap-2"><Server className="h-4 w-4 text-blue-300" />Backend (Render)</span>}>
        <KV rows={[
          ['Status', <Badge key="s" tone="good">● Online</Badge>],
          ['Running for', `${duration(s.uptime_seconds)} (since ${fmtDate(s.started_at)})`],
          ['Deployed commit', s.commit ? <a key="c" className="font-mono text-blue-300 hover:underline" href={`https://github.com/vishwajitvm/vishwajit-labs/commit/${s.commit}`} target="_blank" rel="noopener noreferrer">{s.commit}</a> : 'unknown (local)'],
          ['Branch', s.branch], ['Service', s.service], ['Python', s.python], ['Server clock', fmtDate(s.server_time)],
        ]} />
        <p className="mt-3 text-[11px] text-zinc-500">Render’s free plan sleeps after 15 idle minutes; the first request after that takes ~50 s.</p>
      </Card>

      <Card title={<span className="flex items-center gap-2"><Database className="h-4 w-4 text-emerald-300" />Database (MongoDB)</span>}>
        <KV rows={[
          ['Status', <Ok key="d" on={s.database.connected} />],
          ['Response time', s.database.ping_ms !== undefined ? `${s.database.ping_ms} ms` : undefined],
          ['Database', s.database.name], ['Error', s.database.error],
          ['Signed-in admin sessions', s.database.active_admin_sessions],
          ['Redis cache', <span key="r">{s.redis.connected ? <Ok on yes={`Connected · ${s.redis.ping_ms} ms`} /> : <Badge tone="gray">Not used{s.redis.error ? ` (${s.redis.error})` : ''}</Badge>}</span>],
        ]} />
      </Card>

      <Card title="What’s stored" className="lg:col-span-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead><tr className="text-[10px] uppercase tracking-wide text-zinc-500"><th className="py-2 pr-4 font-semibold">Data</th><th className="py-2 pr-6 text-right font-semibold">Records</th><th className="py-2 pr-4 font-semibold">First</th><th className="py-2 font-semibold">Latest</th></tr></thead>
            <tbody>
              {Object.entries(cols).map(([k, c]) => (
                <tr key={k} className="border-t border-white/[.05] text-zinc-300">
                  <td className="py-2 pr-4">{LABELS[k] ?? k}</td><td className="py-2 pr-6 text-right tabular-nums text-white">{fmtNum(c.count)}</td>
                  <td className="py-2 pr-4">{fmtDate(c.first)}</td><td className="py-2">{c.last ? `${fmtDate(c.last)} (${ago(c.last, now)})` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={<span className="flex items-center gap-2"><Zap className="h-4 w-4 text-amber-300" />Integrations</span>}>
        <KV rows={[
          ['Gemini AI chat', <span key="g" className="flex flex-wrap items-center gap-2"><Set_ on={s.integrations.gemini_ai} /><span className="text-zinc-500">{s.integrations.gemini_ai ? s.integrations.gemini_model : 'answers come from the offline knowledge base'}</span></span>],
          ['Resend email', <span key="e" className="flex flex-wrap items-center gap-2"><Set_ on={s.integrations.resend_email} /><span className="text-zinc-500">messages go to {s.integrations.contact_email_to}</span></span>],
          ['Sentry errors', <Set_ key="s" on={s.integrations.sentry} />],
          ['GitHub token', <Set_ key="t" on={s.integrations.github_token} />],
          ['Redis', <Set_ key="r" on={s.integrations.redis_configured} />],
        ]} />
      </Card>

      <Card title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-violet-300" />Your session</span>}>
        {s.session ? (
          <KV rows={[['Signed in as', s.session.email], ['Signed in', `${fmtDate(s.session.created_at)} (${ago(s.session.created_at, now)})`], ['Expires', fmtDate(s.session.expires_at)]]} />
        ) : <p className="text-xs text-zinc-500">Signed in with an admin token (no session record).</p>}
        <p className="mt-3 text-[11px] text-zinc-500">The token lives only in this browser tab; closing the tab signs you out.</p>
      </Card>

      <Card title="Quick links" className="lg:col-span-2">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {LINKS.map(([label, href]) => (
            <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-2 rounded-lg border border-white/[.07] bg-white/[.02] px-3 py-2.5 text-xs text-zinc-200 hover:border-blue-400/30 hover:bg-white/[.05]">
              {label}<ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
            </a>
          ))}
        </div>
      </Card>
    </div>
  );
}
