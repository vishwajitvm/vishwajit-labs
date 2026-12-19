'use client';

import { useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Copy, ExternalLink, FileDown, Mail, Monitor, RefreshCw, Smartphone, Star, Tablet, Trash2, Undo2 } from 'lucide-react';
import type { ChatRow, Client, DownloadRow, EventRow, Message, Paged, Ua, Visit, VisitorDetail } from './api';
import { ago, fmtDate, fmtNum, qs, retry } from './api';
import { Badge, Btn, Card, Drawer, KV, Pager, SearchBox, SectionTitle, Select, Table, cx, type Column } from './ui';

// ---------------------------------------------------------------- shared pieces
function DeviceCell({ r }: { r: Ua }) {
  const Icon = r.is_bot ? Bot : r.device === 'Mobile' ? Smartphone : r.device === 'Tablet' ? Tablet : Monitor;
  return (
    <span className="flex items-center gap-2">
      <Icon className={cx('h-3.5 w-3.5 shrink-0', r.is_bot ? 'text-zinc-500' : 'text-zinc-300')} />
      <span className="min-w-0"><span className="block truncate">{r.browser}</span><span className="block truncate text-[10px] text-zinc-500">{r.os} · {r.device}</span></span>
    </span>
  );
}
const When = ({ at, now }: { at: string; now: number }) => <span title={fmtDate(at)} className="whitespace-nowrap">{ago(at, now)}</span>;
const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-[11px] text-zinc-400">{children}</span>;

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Btn small onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ } }}>
      {done ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}{done ? 'Copied' : label}
    </Btn>
  );
}

function UaFacts(r: Ua & { ip_chain?: string; session_id?: string }): [string, ReactNode][] {
  return [
    ['IP address', r.ip_address && <span className="font-mono">{r.ip_address}</span>],
    ['Proxy chain', r.ip_chain && r.ip_chain !== r.ip_address ? <span className="font-mono text-zinc-400">{r.ip_chain}</span> : undefined],
    ['Browser', r.browser], ['Operating system', r.os], ['Device', r.device],
    ['Bot?', r.is_bot ? <Badge tone="warning">⚠ looks like a bot or script</Badge> : 'No, a person'],
    ['Session', r.session_id && <span className="font-mono">{r.session_id}</span>],
    ['User agent', r.user_agent && <span className="font-mono text-[11px] text-zinc-400">{r.user_agent}</span>],
  ];
}

/** Ask, then delete one record. */
function useDelete(client: Client, table: string, onDone: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => client.call(`/${table}/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries(); onDone(); },
  });
}

// ---------------------------------------------------------------- the generic table
export function TablePanel<T extends { id: string }>({ client, path, exportTable, days, initialQ = '', title, columns, filters, filterValues, renderDrawer, searchHint }: {
  client: Client; path: string; exportTable: string; days: number; initialQ?: string; title: string;
  columns: Column<T>[]; filters?: ReactNode; filterValues?: Record<string, string>;
  renderDrawer: (row: T, close: () => void) => ReactNode; searchHint: string;
}) {
  const [input, setInput] = useState(initialQ);
  const [q, setQ] = useState(initialQ);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const [open, setOpen] = useState<T | null>(null);
  const [exporting, setExporting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const params = { page, size, q, days, ...filterValues };
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: [path, params],
    queryFn: () => client.call<Paged<T>>(`/${path}?${qs(params)}`),
    placeholderData: keepPreviousData,
    retry,
  });

  const onSearch = (v: string) => {
    setInput(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setQ(v); setPage(1); }, 350);
  };

  return (
    <Card title={<span>{title} <span className="ml-1 font-normal text-zinc-500">{data ? fmtNum(data.total) : '…'}</span></span>}
      action={
        <div className="flex gap-2">
          <Btn small tone="ghost" onClick={() => refetch()} title="Reload this table"><RefreshCw className={cx('h-3 w-3', isFetching && 'animate-spin')} />Reload</Btn>
          <Btn small disabled={exporting} title="Download every matching row as a CSV file"
            onClick={async () => { setExporting(true); try { await client.download(`/export/${exportTable}?${qs({ q, days })}`, `${exportTable}.csv`); } finally { setExporting(false); } }}>
            <FileDown className="h-3 w-3" />{exporting ? 'Exporting…' : 'Export CSV'}
          </Btn>
        </div>
      }>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={input} onChange={onSearch} placeholder={searchHint} />
        {filters}
      </div>
      {error && <p className="mb-3 rounded-lg border border-red-400/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">Couldn’t load: {(error as Error).message}</p>}
      <Table columns={columns} rows={data?.items} loading={isFetching && !data} onRow={setOpen} selected={open?.id}
        empty={q ? `Nothing matches “${q}”.` : 'Nothing recorded in this period.'} />
      {data && <div className="mt-3"><Pager page={data.page} pages={data.pages} total={data.total} size={size} onPage={setPage} onSize={(s) => { setSize(s); setPage(1); }} /></div>}
      {open && renderDrawer(open, () => setOpen(null))}
    </Card>
  );
}

// ---------------------------------------------------------------- visitors
function VisitorDrawer({ client, row, close, now, filterBy }: { client: Client; row: Visit; close: () => void; now: number; filterBy: (q: string) => void }) {
  const { data } = useQuery({ queryKey: ['visitor', row.id], queryFn: () => client.call<VisitorDetail>(`/visitors/${row.id}`), retry });
  const del = useDelete(client, 'visitors', close);
  const r = data?.record ?? row;
  return (
    <Drawer onClose={close} title={r.url || '/'} sub={<>{fmtDate(r.visited_at)} · {ago(r.visited_at, now)}</>}
      actions={<>
        <Btn small tone="primary" onClick={() => { filterBy(r.ip_address || ''); close(); }}>Show every visit from this IP</Btn>
        {r.ip_address && <CopyBtn text={r.ip_address} label="Copy IP" />}
        <a href={`https://ipinfo.io/${encodeURIComponent(r.ip_address || '')}`} target="_blank" rel="noopener noreferrer"><Btn small><ExternalLink className="h-3 w-3" />Look up IP</Btn></a>
        <Btn small tone="danger" disabled={del.isPending} onClick={() => { if (confirm('Delete this visit record? This cannot be undone.')) del.mutate(row.id); }}><Trash2 className="h-3 w-3" />Delete</Btn>
      </>}>
      <SectionTitle>This visit</SectionTitle>
      <KV rows={[
        ['Page', r.url], ['Page title', r.title], ['Came from', r.referrer], ['Language', r.language], ['Time zone', r.timezone],
        ['Screen', r.screen_resolution], ['Window', r.viewport], ['Returning?', r.returning === undefined ? undefined : r.returning ? 'Yes, seen before on this browser' : 'First visit'],
        ['Campaign', [r.utm_source, r.utm_medium, r.utm_campaign].filter(Boolean).join(' / ')],
      ]} />
      <SectionTitle>Who</SectionTitle>
      <KV rows={UaFacts(r)} />
      {data && <>
        <SectionTitle>{r.session_id ? 'Pages in this session' : 'Visits from this IP'} ({data.journey.length}) · {fmtNum(data.visits_from_ip)} {data.visits_from_ip === 1 ? 'visit' : 'visits'} from this IP in total</SectionTitle>
        <ol className="flex flex-col gap-1">
          {data.journey.map((j) => <li key={j.id} className={cx('flex justify-between gap-3 rounded-md px-2 py-1.5 text-xs', j.id === row.id ? 'bg-blue-500/10 text-white' : 'text-zinc-300')}><span className="truncate">{j.url}</span><span className="shrink-0 text-zinc-500">{fmtDate(j.visited_at)}</span></li>)}
        </ol>
        <SectionTitle>What else they did (same IP)</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([['Messages', data.related.messages.length], ['Downloads', data.related.downloads.length], ['AI chats', data.related.chats.length], ['Clicks', data.related.events.length]] as const).map(([k, v]) => (
            <div key={k} className="rounded-lg border border-white/[.07] bg-white/[.02] p-3"><div className="text-lg font-semibold text-white">{v}</div><div className="text-[11px] text-zinc-500">{k}</div></div>
          ))}
        </div>
        {data.related.messages.map((m) => <p key={m.id} className="mt-2 rounded-lg border border-white/[.07] p-3 text-xs text-zinc-300"><b className="text-white">{m.name}</b> &lt;{m.email}&gt; — {m.message.slice(0, 200)}</p>)}
        {data.related.chats.map((c) => <p key={c.id} className="mt-2 rounded-lg border border-white/[.07] p-3 text-xs text-zinc-300">💬 {c.question}</p>)}
        {data.related.events.slice(0, 15).map((e) => <p key={e.id} className="mt-1 text-[11px] text-zinc-400">• {e.name}: {e.label} <span className="text-zinc-600">({fmtDate(e.created_at)})</span></p>)}
        {data.related.downloads.map((d) => <p key={d.id} className="mt-1 text-[11px] text-zinc-400">⬇ {d.file_type} from {d.source} <span className="text-zinc-600">({fmtDate(d.downloaded_at)})</span></p>)}
      </>}
    </Drawer>
  );
}

export function VisitorsTable({ client, days, initialQ, now, setQuery }: { client: Client; days: number; initialQ?: string; now: number; setQuery: (q: string) => void }) {
  const [device, setDevice] = useState('all');
  const [bots, setBots] = useState('human');
  const columns: Column<Visit>[] = [
    { key: 'time', header: 'When', render: (r) => <When at={r.visited_at} now={now} /> },
    { key: 'page', header: 'Page', render: (r) => <span className="block max-w-[220px] truncate text-zinc-100" title={r.url}>{r.url}</span> },
    { key: 'from', header: 'Came from', render: (r) => <span className="block max-w-[160px] truncate" title={r.referrer}>{r.referrer_host}</span> },
    { key: 'device', header: 'Device', render: (r) => <DeviceCell r={r} /> },
    { key: 'where', header: 'Time zone · language', render: (r) => <span className="block max-w-[170px] truncate">{r.timezone || '—'}<span className="block text-[10px] text-zinc-500">{r.language || '—'} · {r.screen_resolution || '—'}</span></span> },
    { key: 'ip', header: 'IP', render: (r) => <Mono>{r.ip_address}</Mono> },
    { key: 'flags', header: '', render: (r) => r.is_bot ? <Badge tone="warning">bot</Badge> : r.utm_source ? <Badge tone="violet">{r.utm_source}</Badge> : null },
  ];
  return (
    <TablePanel<Visit> client={client} path="visitors" exportTable="visitors" days={days} initialQ={initialQ} title="Visitors" columns={columns}
      searchHint="Search page, referrer, IP, browser, language, time zone…" filterValues={{ device, bots }}
      filters={<>
        <Select label="Who" value={bots} onChange={setBots} options={[['human', 'People only'], ['bot', 'Bots only'], ['all', 'People + bots']]} />
        <Select label="Device" value={device} onChange={setDevice} options={[['all', 'All devices'], ['desktop', 'Desktop'], ['mobile', 'Mobile'], ['tablet', 'Tablet']]} />
      </>}
      renderDrawer={(row, close) => <VisitorDrawer client={client} row={row} close={close} now={now} filterBy={setQuery} />} />
  );
}

// ---------------------------------------------------------------- messages
function MessageDrawer({ client, row, close, now }: { client: Client; row: Message; close: () => void; now: number }) {
  const qc = useQueryClient();
  const [m, setM] = useState(row);
  const [note, setNote] = useState(row.note || '');
  const update = useMutation({
    mutationFn: (body: Partial<Pick<Message, 'replied' | 'starred' | 'note'>>) => client.call<Message>(`/messages/${row.id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (fresh) => { setM(fresh); qc.invalidateQueries(); },
  });
  const del = useDelete(client, 'messages', close);
  const mailto = `mailto:${m.email}?subject=${encodeURIComponent('Re: your message on my portfolio')}&body=${encodeURIComponent(`Hi ${m.name.split(' ')[0]},\n\nThanks for reaching out!\n\n\n---\nYou wrote:\n${m.message}`)}`;
  return (
    <Drawer onClose={close} title={m.name} sub={<>{m.email} · {fmtDate(m.created_at)} ({ago(m.created_at, now)})</>}
      actions={<>
        <a href={mailto}><Btn small tone="primary"><Mail className="h-3 w-3" />Reply by email</Btn></a>
        <CopyBtn text={m.email} label="Copy email" />
        <Btn small disabled={update.isPending} onClick={() => update.mutate({ replied: !m.replied })}>{m.replied ? <><Undo2 className="h-3 w-3" />Mark as not replied</> : <><Check className="h-3 w-3" />Mark as replied</>}</Btn>
        <Btn small disabled={update.isPending} onClick={() => update.mutate({ starred: !m.starred })}><Star className={cx('h-3 w-3', m.starred && 'fill-amber-300 text-amber-300')} />{m.starred ? 'Unstar' : 'Star'}</Btn>
        <Btn small tone="danger" disabled={del.isPending} onClick={() => { if (confirm(`Delete the message from ${m.name}? This cannot be undone.`)) del.mutate(row.id); }}><Trash2 className="h-3 w-3" />Delete</Btn>
      </>}>
      <div className="mb-4 flex flex-wrap gap-2">
        {m.replied ? <Badge tone="good">✓ Replied {m.replied_at ? ago(m.replied_at, now) : ''}</Badge> : <Badge tone="warning">● Waiting for a reply</Badge>}
        {m.starred && <Badge tone="violet">★ Starred</Badge>}
      </div>
      <SectionTitle>Message</SectionTitle>
      <p className="whitespace-pre-wrap rounded-xl border border-white/[.07] bg-white/[.02] p-4 text-sm leading-relaxed text-zinc-100">{m.message}</p>
      <SectionTitle>Details they gave</SectionTitle>
      <KV rows={[['Company', m.company], ['Role / job', m.job], ['Budget', m.budget],
        ['Résumé / link', m.resume_url && <a className="text-blue-300 hover:underline" href={m.resume_url} target="_blank" rel="noopener noreferrer">{m.resume_url}</a>]]} />
      <SectionTitle>Private note</SectionTitle>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Only you see this, e.g. “Called on Monday, sending a quote.”"
        className="w-full rounded-lg border border-white/10 bg-black/40 p-3 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-blue-400/40 focus:outline-none" />
      <div className="mt-2"><Btn small tone="primary" disabled={update.isPending || note === (m.note || '')} onClick={() => update.mutate({ note })}>Save note</Btn></div>
      <SectionTitle>Sent from</SectionTitle>
      <KV rows={UaFacts(m)} />
    </Drawer>
  );
}

export function MessagesTable({ client, days, initialQ, now }: { client: Client; days: number; initialQ?: string; now: number }) {
  const [status, setStatus] = useState('all');
  const columns: Column<Message>[] = [
    { key: 'status', header: 'Status', render: (r) => <span className="flex items-center gap-1.5">{r.replied ? <Badge tone="good">✓ Replied</Badge> : <Badge tone="warning">● New</Badge>}{r.starred && <Star className="h-3 w-3 fill-amber-300 text-amber-300" />}</span> },
    { key: 'from', header: 'From', render: (r) => <span><span className="block font-medium text-zinc-100">{r.name}</span><span className="block text-[11px] text-zinc-500">{r.email}</span></span> },
    { key: 'company', header: 'Company · budget', render: (r) => <span>{r.company || '—'}<span className="block text-[11px] text-zinc-500">{r.budget || ''}</span></span> },
    { key: 'msg', header: 'Message', className: 'w-[40%]', render: (r) => <span className="line-clamp-2 text-zinc-300">{r.message}</span> },
    { key: 'time', header: 'Received', render: (r) => <When at={r.created_at} now={now} /> },
  ];
  return (
    <TablePanel<Message> client={client} path="messages" exportTable="messages" days={days} initialQ={initialQ} title="Contact messages" columns={columns}
      searchHint="Search name, email, company, message…" filterValues={{ status }}
      filters={<Select label="Status" value={status} onChange={setStatus} options={[['all', 'All messages'], ['new', 'Waiting for a reply'], ['replied', 'Replied'], ['starred', 'Starred']]} />}
      renderDrawer={(row, close) => <MessageDrawer client={client} row={row} close={close} now={now} />} />
  );
}

// ---------------------------------------------------------------- downloads, chats, events
export function DownloadsTable({ client, days, initialQ, now }: { client: Client; days: number; initialQ?: string; now: number }) {
  const columns: Column<DownloadRow>[] = [
    { key: 'time', header: 'When', render: (r) => <When at={r.downloaded_at} now={now} /> },
    { key: 'file', header: 'File', render: (r) => <Badge tone="violet">{r.file_type}</Badge> },
    { key: 'src', header: 'Button', render: (r) => r.source || '—' },
    { key: 'device', header: 'Device', render: (r) => <DeviceCell r={r} /> },
    { key: 'ip', header: 'IP', render: (r) => <Mono>{r.ip_address}</Mono> },
  ];
  return (
    <TablePanel<DownloadRow> client={client} path="downloads" exportTable="downloads" days={days} initialQ={initialQ} title="Résumé downloads" columns={columns}
      searchHint="Search file, button, IP…"
      renderDrawer={(r, close) => (
        <Drawer onClose={close} title={`Downloaded ${r.file_type}`} sub={fmtDate(r.downloaded_at)}>
          <KV rows={[['File', r.file_type], ['Button', r.source], ...UaFacts(r)]} />
        </Drawer>
      )} />
  );
}

export function ChatsTable({ client, days, initialQ, now }: { client: Client; days: number; initialQ?: string; now: number }) {
  const [mode, setMode] = useState('all');
  const columns: Column<ChatRow>[] = [
    { key: 'time', header: 'When', render: (r) => <When at={r.created_at} now={now} /> },
    { key: 'q', header: 'Question', className: 'w-[32%]', render: (r) => <span className="line-clamp-2 text-zinc-100">{r.question}</span> },
    { key: 'a', header: 'Answer', className: 'w-[32%]', render: (r) => <span className="line-clamp-2 text-zinc-400">{r.answer || '—'}</span> },
    { key: 'mode', header: 'Engine', render: (r) => <Badge tone={r.mode === 'gemini' ? 'blue' : 'gray'}>{r.mode}</Badge> },
    { key: 'ms', header: 'Took', render: (r) => r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)}s` : '—' },
    { key: 'ip', header: 'IP', render: (r) => <Mono>{r.ip_address}</Mono> },
  ];
  return (
    <TablePanel<ChatRow> client={client} path="chats" exportTable="chat_logs" days={days} initialQ={initialQ} title="AI chat conversations" columns={columns}
      searchHint="Search questions and answers…" filterValues={{ mode }}
      filters={<Select label="Engine" value={mode} onChange={setMode} options={[['all', 'All engines'], ['gemini', 'Gemini AI'], ['offline', 'Offline answers']]} />}
      renderDrawer={(r, close) => (
        <Drawer onClose={close} title="AI chat" sub={`${fmtDate(r.created_at)} · ${r.mode} · ${r.duration_ms ? (r.duration_ms / 1000).toFixed(1) + 's' : ''}`}>
          <SectionTitle>Visitor asked</SectionTitle>
          <p className="whitespace-pre-wrap rounded-xl border border-blue-400/20 bg-blue-500/5 p-4 text-sm text-zinc-100">{r.question}</p>
          <SectionTitle>Assistant answered</SectionTitle>
          <p className="whitespace-pre-wrap rounded-xl border border-white/[.07] bg-white/[.02] p-4 text-sm text-zinc-200">{r.answer || '(no answer recorded)'}</p>
          <SectionTitle>Conversation</SectionTitle>
          <KV rows={[['Turn in conversation', r.turns], ['Engine', r.mode], ...UaFacts(r)]} />
        </Drawer>
      )} />
  );
}

export function EventsTable({ client, days, initialQ, now }: { client: Client; days: number; initialQ?: string; now: number }) {
  const [name, setName] = useState('all');
  const columns: Column<EventRow>[] = [
    { key: 'time', header: 'When', render: (r) => <When at={r.created_at} now={now} /> },
    { key: 'name', header: 'What', render: (r) => <Badge tone={r.name === 'project_open' ? 'blue' : r.name === 'link_click' ? 'violet' : 'gray'}>{r.name.replace(/_/g, ' ')}</Badge> },
    { key: 'label', header: 'Which', render: (r) => <span className="text-zinc-100">{r.label || '—'}</span> },
    { key: 'path', header: 'On page', render: (r) => r.path || '—' },
    { key: 'device', header: 'Device', render: (r) => <DeviceCell r={r} /> },
    { key: 'ip', header: 'IP', render: (r) => <Mono>{r.ip_address}</Mono> },
  ];
  return (
    <TablePanel<EventRow> client={client} path="events" exportTable="events" days={days} initialQ={initialQ} title="Clicks & actions" columns={columns}
      searchHint="Search project, link, page…" filterValues={{ name }}
      filters={<Select label="Kind" value={name} onChange={setName} options={[['all', 'Everything'], ['project_open', 'Projects opened'], ['link_click', 'Links clicked'], ['chat_open', 'Chat opened'], ['pets_on', 'Pets let out']]} />}
      renderDrawer={(r, close) => (
        <Drawer onClose={close} title={`${r.name.replace(/_/g, ' ')}: ${r.label || ''}`} sub={fmtDate(r.created_at)}>
          <KV rows={[['Event', r.name], ['Label', r.label], ['Page', r.path], ...UaFacts(r)]} />
        </Drawer>
      )} />
  );
}
