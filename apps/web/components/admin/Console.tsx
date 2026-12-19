'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Gauge, LayoutDashboard, LogOut, Mail, MessageSquare, MousePointerClick, RefreshCw, Server, Users } from 'lucide-react';
import { makeClient, type Overview as OverviewData } from './api';
import { ago, fmtNum, retry } from './api';
import Overview from './Overview';
import System from './System';
import { ChatsTable, DownloadsTable, EventsTable, MessagesTable, VisitorsTable } from './Tables';
import { Btn, cx, useNow } from './ui';

export type Tab = 'overview' | 'visitors' | 'messages' | 'downloads' | 'chats' | 'events' | 'system';

const TABS: { id: Tab; label: string; icon: typeof Users }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'visitors', label: 'Visitors', icon: Users },
  { id: 'messages', label: 'Messages', icon: Mail },
  { id: 'downloads', label: 'Résumé downloads', icon: Download },
  { id: 'chats', label: 'AI chats', icon: MessageSquare },
  { id: 'events', label: 'Clicks & actions', icon: MousePointerClick },
  { id: 'system', label: 'System health', icon: Server },
];
const PERIODS: [number, string][] = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year'], [0, 'All time']];

export default function Console({ token, email, onLogout, onSignedOut }: { token: string; email: string; onLogout: () => void; onSignedOut: () => void }) {
  const client = useMemo(() => makeClient(token, onSignedOut), [token, onSignedOut]);
  const qc = useQueryClient();
  const now = useNow(15_000);
  const [tab, setTab] = useState<Tab>('overview');
  const [seed, setSeed] = useState({ q: '', n: 0 });      // search handed to a table from a click elsewhere
  const [days, setDays] = useState(30);
  const [live, setLive] = useState(true);
  const tz = useMemo(() => -new Date().getTimezoneOffset(), []);

  const overview = useQuery({
    queryKey: ['overview', days, tz],
    queryFn: () => client.call<OverviewData>(`/overview?days=${days}&tz_offset=${tz}`),
    refetchInterval: live ? 30_000 : false,
    retry,
  });
  // Signing out leaves no admin data in memory.
  useEffect(() => () => qc.clear(), [qc]);
  const o = overview.data;

  const go = (t: Tab, q = '') => { setTab(t); setSeed((s) => ({ q, n: s.n + 1 })); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const tableProps = { client, days, now, initialQ: seed.q, key: `${tab}-${seed.n}-${days}` };
  const badge: Partial<Record<Tab, number>> = { messages: o?.totals.unreplied_messages, visitors: o?.totals.human_visits, chats: o?.totals.chats, downloads: o?.totals.downloads, events: o?.totals.events };

  return (
    <div className="min-h-screen bg-[#050506] text-zinc-200">
      <div className="mx-auto flex max-w-[1500px] flex-col lg:flex-row">
        {/* sidebar */}
        <nav className="border-b border-white/[.06] p-4 lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r" aria-label="Admin sections">
          <div className="mb-5 hidden items-center gap-2 lg:flex">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-500/15 text-blue-300"><Gauge className="h-4 w-4" /></span>
            <span><span className="block text-sm font-semibold text-white">Admin console</span><span className="block text-[10px] text-zinc-500">vishwajit-labs</span></span>
          </div>
          <ul className="flex gap-1 overflow-x-auto lg:flex-col">
            {TABS.map(({ id, label, icon: Icon }) => (
              <li key={id}>
                <button onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}
                  className={cx('flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs transition-colors',
                    tab === id ? 'bg-blue-500/15 text-white' : 'text-zinc-400 hover:bg-white/[.05] hover:text-zinc-200')}>
                  <Icon className="h-4 w-4 shrink-0" /><span className="flex-1">{label}</span>
                  {!!badge[id] && <span className={cx('rounded-full px-1.5 text-[10px] tabular-nums', id === 'messages' ? 'bg-[#fbb315]/20 text-[#fbb315]' : 'bg-white/[.07] text-zinc-400')}>{fmtNum(badge[id])}</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-6 hidden rounded-xl border border-white/[.07] p-3 text-[11px] text-zinc-500 lg:block">
            Signed in as<span className="block truncate text-zinc-300">{email || 'admin'}</span>
            <button onClick={onLogout} className="mt-2 flex items-center gap-1.5 text-red-300 hover:underline"><LogOut className="h-3 w-3" />Sign out</button>
          </div>
        </nav>

        {/* main */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <header className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-xl font-semibold text-white">{TABS.find((t) => t.id === tab)?.label}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                <span className={cx('inline-block h-1.5 w-1.5 rounded-full', overview.error ? 'bg-[#dc3c3d]' : 'bg-[#0aac23]')} />
                {overview.isLoading ? 'Waking the backend… (up to a minute on Render’s free plan)'
                  : overview.error ? `Backend unreachable: ${(overview.error as Error).message}. Retrying…`
                  : <>Live data · updated {o ? ago(o.generated_at, now) : '—'}</>}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-white/10 bg-black/30 p-0.5" role="group" aria-label="Period">
                {PERIODS.map(([d, l]) => (
                  <button key={d} onClick={() => setDays(d)} aria-pressed={days === d}
                    className={cx('rounded-md px-2.5 py-1 text-[11px] transition-colors', days === d ? 'bg-blue-500/25 text-white' : 'text-zinc-400 hover:text-zinc-200')}>{l}</button>
                ))}
              </div>
              <Btn small tone={live ? 'primary' : 'default'} onClick={() => setLive(!live)} title="Reload the overview every 30 seconds">
                <span className={cx('h-1.5 w-1.5 rounded-full', live ? 'animate-pulse bg-[#0aac23]' : 'bg-zinc-500')} />{live ? 'Auto-refresh on' : 'Auto-refresh off'}
              </Btn>
              <Btn small onClick={() => qc.invalidateQueries()} title="Reload everything now"><RefreshCw className={cx('h-3 w-3', overview.isFetching && 'animate-spin')} />Refresh</Btn>
              <Btn small tone="danger" onClick={onLogout}><LogOut className="h-3 w-3" />Sign out</Btn>
            </div>
          </header>

          {tab === 'overview' && (o ? <Overview data={o} now={now} go={go} />
            : <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/[.03]" />)}</div>)}
          {tab === 'visitors' && <VisitorsTable {...tableProps} setQuery={(q) => go('visitors', q)} />}
          {tab === 'messages' && <MessagesTable {...tableProps} />}
          {tab === 'downloads' && <DownloadsTable {...tableProps} />}
          {tab === 'chats' && <ChatsTable {...tableProps} />}
          {tab === 'events' && <EventsTable {...tableProps} />}
          {tab === 'system' && <System client={client} now={now} />}
          {tab !== 'overview' && tab !== 'system' && <p className="mt-3 text-[11px] text-zinc-500">Showing {days ? `the last ${PERIODS.find(([d]) => d === days)?.[1]}` : 'all time'} — change the period at the top. Click any row for every detail.</p>}
        </main>
      </div>
    </div>
  );
}
