'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Loader2, Search, X } from 'lucide-react';
import type { Counted } from './api';
import { fmtNum } from './api';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** A clock that ticks, so "3m ago" stays true without reloading. */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), everyMs); return () => clearInterval(t); }, [everyMs]);
  return now;
}

export function Card({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-2xl border border-white/[.07] bg-[#0c0c0e] p-5', className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h3 className="text-[13px] font-semibold text-zinc-200">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Btn({ children, onClick, tone = 'default', disabled, title, type = 'button', small }: {
  children: ReactNode; onClick?: () => void; tone?: 'default' | 'primary' | 'danger' | 'ghost'; disabled?: boolean; title?: string; type?: 'button' | 'submit'; small?: boolean;
}) {
  const tones = {
    default: 'border-white/10 bg-white/[.04] text-zinc-200 hover:bg-white/[.08]',
    primary: 'border-blue-400/30 bg-blue-500/15 text-blue-200 hover:bg-blue-500/25',
    danger: 'border-red-400/25 bg-red-500/10 text-red-300 hover:bg-red-500/20',
    ghost: 'border-transparent text-zinc-400 hover:bg-white/[.06] hover:text-zinc-200',
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title}
      className={cx('inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        small ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs', tones[tone])}>
      {children}
    </button>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'blue' | 'good' | 'warning' | 'critical' | 'violet' }) {
  const tones = {
    gray: 'bg-white/[.06] text-zinc-300 border-white/10',
    blue: 'bg-blue-500/10 text-blue-300 border-blue-400/20',
    good: 'bg-[#0aac23]/10 text-[#4ade80] border-[#0aac23]/30',
    warning: 'bg-[#fbb315]/10 text-[#fbb315] border-[#fbb315]/30',
    critical: 'bg-[#dc3c3d]/10 text-[#f87171] border-[#dc3c3d]/30',
    violet: 'bg-violet-500/10 text-violet-300 border-violet-400/20',
  };
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-medium', tones[tone])}>{children}</span>;
}

/** Change against the previous period of the same length. */
function Trend({ now, before }: { now: number; before?: number | null }) {
  if (before === undefined || before === null) return null;
  if (before === 0) return now ? <span className="text-[10px] text-zinc-500">new this period</span> : null;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  // Past +300% a percentage stops meaning much; say how many times bigger instead.
  const text = pct > 300 ? `${(now / before).toFixed(now / before >= 10 ? 0 : 1)}×` : `${Math.abs(pct)}%`;
  return <span className={cx('text-[10px] font-medium', up ? 'text-[#4ade80]' : 'text-[#f87171]')} title={`${fmtNum(before)} in the previous period`}>{up ? '▲' : '▼'} {text} <span className="font-normal text-zinc-500">vs previous</span></span>;
}

export function Kpi({ icon, label, value, sub, before, onClick, accent = 'text-blue-300' }: {
  icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode; before?: number | null; onClick?: () => void; accent?: string;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={cx('flex min-w-0 flex-col gap-2 rounded-2xl border border-white/[.07] bg-[#0c0c0e] p-4 text-left',
      onClick && 'cursor-pointer transition-colors hover:border-blue-400/30 hover:bg-[#101015]')}>
      <span className="flex items-center gap-2 text-[11px] text-zinc-400"><span className={accent}>{icon}</span>{label}</span>
      <span className="text-2xl font-semibold tabular-nums text-white">{value}</span>
      <span className="flex min-h-4 flex-wrap items-center gap-2 text-[11px] text-zinc-500">
        {typeof value === 'number' && <Trend now={value} before={before} />}{sub}
      </span>
    </Tag>
  );
}

/** A ranked list with a bar per row. Rows are buttons when `onPick` is given. */
export function BarList({ rows, onPick, empty = 'No data yet', max = 8 }: { rows?: Counted[]; onPick?: (label: string) => void; empty?: string; max?: number }) {
  const [all, setAll] = useState(false);
  if (!rows?.length) return <p className="py-6 text-center text-xs text-zinc-500">{empty}</p>;
  const shown = all ? rows : rows.slice(0, max);
  const top = rows[0].count || 1;
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <div className="flex flex-col gap-1">
      {shown.map((r) => {
        const inner = (
          <>
            <span className="absolute inset-y-0 left-0 rounded-md bg-[#338ced]/20" style={{ width: `${Math.max(2, (r.count / top) * 100)}%` }} />
            <span className="relative truncate text-zinc-200" title={r.label}>{r.label}</span>
            <span className="relative ml-auto shrink-0 tabular-nums text-zinc-300">{fmtNum(r.count)}<span className="ml-2 inline-block w-9 text-right text-zinc-500">{Math.round((r.count / total) * 100)}%</span></span>
          </>
        );
        return onPick
          ? <button key={r.label} onClick={() => onPick(r.label)} title={`Show ${r.label} in the table`} className="relative flex items-center gap-2 overflow-hidden rounded-md px-2 py-1.5 text-left text-xs hover:ring-1 hover:ring-blue-400/40">{inner}</button>
          : <div key={r.label} className="relative flex items-center gap-2 overflow-hidden rounded-md px-2 py-1.5 text-xs">{inner}</div>;
      })}
      {rows.length > max && <button onClick={() => setAll(!all)} className="mt-1 self-start text-[11px] text-blue-300 hover:underline">{all ? 'Show less' : `Show all ${rows.length}`}</button>}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative flex min-w-[220px] flex-1 items-center">
      <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className="w-full rounded-lg border border-white/10 bg-black/40 py-1.5 pl-8 pr-7 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-blue-400/40 focus:outline-none" />
      {value && <button onClick={() => onChange('')} aria-label="Clear search" className="absolute right-2 text-zinc-500 hover:text-zinc-200"><X className="h-3.5 w-3.5" /></button>}
    </label>
  );
}

export function Select<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <select aria-label={label} title={label} value={String(value)}
      onChange={(e) => { const o = options.find(([v]) => String(v) === e.target.value); if (o) onChange(o[0]); }}
      className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-zinc-200 focus:border-blue-400/40 focus:outline-none">
      {options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
    </select>
  );
}

export function Pager({ page, pages, total, size, onPage, onSize }: { page: number; pages: number; total: number; size: number; onPage: (p: number) => void; onSize: (s: number) => void }) {
  const from = total ? (page - 1) * size + 1 : 0, to = Math.min(total, page * size);
  const nums: number[] = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(pages, page + 2); p++) nums.push(p);
  const nav = 'grid h-7 min-w-7 place-items-center rounded-md border border-white/10 px-1.5 text-[11px] text-zinc-300 hover:bg-white/[.07] disabled:opacity-30 disabled:hover:bg-transparent';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[.06] pt-3 text-[11px] text-zinc-400">
      <span>Showing <b className="text-zinc-200">{fmtNum(from)}–{fmtNum(to)}</b> of <b className="text-zinc-200">{fmtNum(total)}</b></span>
      <div className="flex items-center gap-1">
        <button className={nav} disabled={page <= 1} onClick={() => onPage(1)} aria-label="First page"><ChevronsLeft className="h-3.5 w-3.5" /></button>
        <button className={nav} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /></button>
        {nums[0] > 1 && <span className="px-1">…</span>}
        {nums.map((p) => <button key={p} onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined} className={cx(nav, p === page && 'border-blue-400/40 bg-blue-500/20 text-white')}>{p}</button>)}
        {nums[nums.length - 1] < pages && <span className="px-1">…</span>}
        <button className={nav} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-3.5 w-3.5" /></button>
        <button className={nav} disabled={page >= pages} onClick={() => onPage(pages)} aria-label="Last page"><ChevronsRight className="h-3.5 w-3.5" /></button>
      </div>
      <Select label="Rows per page" value={size} onChange={onSize} options={[[10, '10 / page'], [25, '25 / page'], [50, '50 / page'], [100, '100 / page']]} />
    </div>
  );
}

export interface Column<T> { key: string; header: string; render: (row: T) => ReactNode; className?: string }

export function Table<T extends { id: string }>({ columns, rows, loading, onRow, selected, empty = 'Nothing here yet' }: {
  columns: Column<T>[]; rows?: T[]; loading?: boolean; onRow?: (row: T) => void; selected?: string; empty?: string;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-xs">
        <thead>
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={cx('sticky top-0 border-b border-white/[.08] bg-[#0c0c0e] px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-500', c.className)}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows?.map((r) => (
            <tr key={r.id} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined}
              onKeyDown={onRow ? (e) => { if (e.key === 'Enter') onRow(r); } : undefined}
              className={cx('group', onRow && 'cursor-pointer', selected === r.id ? 'bg-blue-500/10' : 'hover:bg-white/[.03]')}>
              {columns.map((c) => <td key={c.key} className={cx('border-b border-white/[.04] px-3 py-2.5 align-top text-zinc-300', c.className)}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {!loading && !rows?.length && <p className="py-12 text-center text-xs text-zinc-500">{empty}</p>}
      {loading && <div className="absolute inset-0 grid place-items-center bg-black/30"><Loader2 className="h-5 w-5 animate-spin text-blue-300" /></div>}
    </div>
  );
}

export function Drawer({ title, sub, onClose, children, actions }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]" onClick={onClose} role="dialog" aria-modal="true">
      <aside className="flex h-full w-full max-w-2xl flex-col border-l border-white/10 bg-[#0a0a0c] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-4 border-b border-white/[.07] p-5">
          <div className="min-w-0"><h2 className="truncate text-base font-semibold text-white">{title}</h2>{sub && <div className="mt-1 text-xs text-zinc-400">{sub}</div>}</div>
          <button onClick={onClose} aria-label="Close details" className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
        </header>
        {actions && <div className="flex flex-wrap gap-2 border-b border-white/[.07] px-5 py-3">{actions}</div>}
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}

export function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-2 text-xs">
      {rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => (
        <div key={k} className="contents"><dt className="text-zinc-500">{k}</dt><dd className="min-w-0 break-words text-zinc-200">{v}</dd></div>
      ))}
    </dl>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h4 className="mb-2 mt-6 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 first:mt-0">{children}</h4>;
}
