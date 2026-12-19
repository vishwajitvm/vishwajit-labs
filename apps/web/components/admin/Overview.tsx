'use client';

import { Activity, Bot, Download, Eye, FileText, Globe2, Mail, MessageSquare, MousePointerClick, Repeat, Timer, UserRound, Users } from 'lucide-react';
import type { Overview as Data } from './api';
import { ago, fmtDay, fmtNum } from './api';
import { ColumnChart } from './charts';
import { BarList, Card, Kpi } from './ui';
import type { Tab } from './Console';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FEED_ICON = { visit: Eye, message: Mail, download: Download, chat: MessageSquare, event: MousePointerClick };
const FEED_TAB: Record<Data['recent'][number]['type'], Tab> = { visit: 'visitors', message: 'messages', download: 'downloads', chat: 'chats', event: 'events' };

export default function Overview({ data, now, go }: { data: Data; now: number; go: (tab: Tab, q?: string) => void }) {
  const t = data.totals, p = data.previous, b = data.breakdowns;
  const many = data.daily.length > 45;
  const daily = data.daily.map((d) => ({
    key: d.date, label: fmtDay(d.date), value: d.humans,
    tip: [['Visits (people)', d.humans], ['Unique visitors', d.unique], ['Bot hits', d.visits - d.humans], ['Résumé downloads', d.downloads], ['Messages', d.messages], ['AI chats', d.chats]] as [string, number][],
  }));
  const hours = data.hours.map((v, h) => ({ key: String(h), label: `${String(h).padStart(2, '0')}h`, value: v, tip: [['Visits', v]] as [string, number][] }));
  const weekdays = data.weekdays.map((v, i) => ({ key: WEEKDAYS[i], label: WEEKDAYS[i], value: v, tip: [['Visits', v]] as [string, number][] }));
  const busiestHour = data.hours.indexOf(Math.max(...data.hours));

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Kpi icon={<Eye className="h-4 w-4" />} label="Visits (people)" value={t.human_visits} before={p?.visits} onClick={() => go('visitors')} sub={`${fmtNum(t.visits_today)} today`} />
        <Kpi icon={<Users className="h-4 w-4" />} label="Unique visitors" value={t.unique_visitors} onClick={() => go('visitors')} sub={`${fmtNum(t.unique_ips)} IP addresses`} />
        <Kpi icon={<Repeat className="h-4 w-4" />} label="Came back" value={t.returning_visitors} sub={`${t.pages_per_visitor} pages / visitor`} />
        <Kpi icon={<Mail className="h-4 w-4" />} label="Messages" value={t.messages} before={p?.messages} onClick={() => go('messages')} accent="text-emerald-300"
          sub={t.unreplied_messages ? <span className="text-[#fbb315]">● {t.unreplied_messages} waiting for a reply</span> : 'all replied'} />
        <Kpi icon={<Download className="h-4 w-4" />} label="Résumé downloads" value={t.downloads} before={p?.downloads} onClick={() => go('downloads')} accent="text-violet-300" />
        <Kpi icon={<MessageSquare className="h-4 w-4" />} label="AI chats" value={t.chats} before={p?.chats} onClick={() => go('chats')} accent="text-amber-300"
          sub={t.avg_chat_ms ? `${(t.avg_chat_ms / 1000).toFixed(1)}s average answer` : undefined} />
        <Kpi icon={<MousePointerClick className="h-4 w-4" />} label="Clicks tracked" value={t.events} onClick={() => go('events')} sub="projects opened, links" />
        <Kpi icon={<Bot className="h-4 w-4" />} label="Bot hits (filtered)" value={t.bot_visits} accent="text-zinc-400" sub="crawlers, link previews" />
        <Kpi icon={<Timer className="h-4 w-4" />} label="Busiest hour" value={t.human_visits ? `${String(busiestHour).padStart(2, '0')}:00` : '—'} sub="your local time" />
        <Kpi icon={<Activity className="h-4 w-4" />} label="All-time visits" value={fmtNum(t.all_time.visitors)}
          sub={`${fmtNum(t.all_time.messages)} msgs · ${fmtNum(t.all_time.downloads)} CVs · ${fmtNum(t.all_time.chat_logs)} chats`} />
      </div>

      <Card title={`Visits per day (people, bots excluded) · ${data.days ? `last ${data.days} days` : 'all time'}`}>
        <ColumnChart data={daily} height={200} labelEvery={many ? Math.ceil(daily.length / 12) : daily.length > 16 ? 3 : 1} unit="Hover a day for unique visitors, downloads, messages and chats." caption="Visits per day" />
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="When people visit · hour of day (your time)"><ColumnChart data={hours} width={420} height={180} labelEvery={3} unit="Visits by hour, in your browser's time zone." caption="Visits by hour" /></Card>
        <Card title="When people visit · day of week"><ColumnChart data={weekdays} width={420} height={180} unit="Visits by weekday, in your browser's time zone." caption="Visits by weekday" /></Card>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Card title={<span className="flex items-center gap-2"><FileText className="h-3.5 w-3.5 text-zinc-500" />Top pages</span>}><BarList rows={b.pages} onPick={(v) => go('visitors', v)} /></Card>
        <Card title={<span className="flex items-center gap-2"><Globe2 className="h-3.5 w-3.5 text-zinc-500" />Where visitors come from</span>}><BarList rows={b.referrers} onPick={(v) => go('visitors', v === 'direct' ? '' : v)} /></Card>
        <Card title="Projects opened"><BarList rows={b.projects_opened} onPick={(v) => go('events', v)} empty="No project opened yet — tracking starts with this release" /></Card>
        <Card title="Links clicked"><BarList rows={b.links_clicked} onPick={(v) => go('events', v)} empty="No link clicks yet — tracking starts with this release" /></Card>
        <Card title="Devices"><BarList rows={b.devices} /></Card>
        <Card title="Browsers"><BarList rows={b.browsers} /></Card>
        <Card title="Operating systems"><BarList rows={b.os} /></Card>
        <Card title="Time zones (≈ where in the world)"><BarList rows={b.timezones} onPick={(v) => go('visitors', v === 'unknown' ? '' : v)} empty="Time zones are recorded from this release on" /></Card>
        <Card title="Languages"><BarList rows={b.languages} onPick={(v) => go('visitors', v === 'unknown' ? '' : v)} /></Card>
        <Card title="Screen sizes"><BarList rows={b.screens} /></Card>
        <Card title="Most active IP addresses"><BarList rows={b.top_ips} onPick={(v) => go('visitors', v)} /></Card>
        <Card title="Campaigns (utm_source)"><BarList rows={b.campaigns} onPick={(v) => go('visitors', v)} empty="Add ?utm_source=linkedin to a link you share to see it here" /></Card>
        <Card title="Résumé downloads by format"><BarList rows={b.downloads_by_type} onPick={() => go('downloads')} /></Card>
        <Card title="Résumé downloads by button"><BarList rows={b.downloads_by_source} onPick={() => go('downloads')} /></Card>
        <Card title="AI chat answers by engine"><BarList rows={b.chat_modes} onPick={() => go('chats')} empty="No AI chats in this period" /></Card>
      </div>

      <Card title="Latest activity" action={<span className="text-[11px] text-zinc-500">click a row to open its table</span>}>
        {!data.recent.length && <p className="py-6 text-center text-xs text-zinc-500">Nothing happened in this period.</p>}
        <ol className="flex flex-col">
          {data.recent.map((r, i) => {
            const Icon = FEED_ICON[r.type] ?? UserRound;
            return (
              <li key={i}>
                <button onClick={() => go(FEED_TAB[r.type])} className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/[.04]">
                  <span className="mt-0.5 rounded-md border border-white/10 bg-white/[.04] p-1.5 text-zinc-300"><Icon className="h-3.5 w-3.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-zinc-200">{r.text}</span>
                    <span className="block truncate text-[11px] text-zinc-500">{r.type} · {r.sub}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-zinc-500" title={new Date(r.at).toLocaleString()}>{ago(r.at, now)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </Card>
    </div>
  );
}
