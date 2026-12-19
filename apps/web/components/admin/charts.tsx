'use client';

import { useState } from 'react';
import { fmtNum } from './api';
import { cx } from './ui';

// One series per chart, one hue (validated on the #0c0c0e surface), recessive grid, hover tooltip on every column.
const BAR = '#338ced';

export interface ColumnDatum { key: string; label: string; value: number; tip: [string, string | number][] }

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? v;
}

/** A column chart: magnitude over an ordered axis (days, hours, weekdays). */
export function ColumnChart({ data, height = 180, width = 720, labelEvery = 1, unit, caption }: {
  data: ColumnDatum[]; height?: number; width?: number; labelEvery?: number; unit: string; caption: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const W = width, H = height, padL = 34, padB = 22, padT = 8;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const plotW = W - padL, plotH = H - padB - padT;
  const step = plotW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(28, step - 2));       // 2px surface gap between neighbours
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];

  return (
    <figure className="relative">
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="mb-2 flex justify-end">
        <button onClick={() => setAsTable(!asTable)} className="text-[11px] text-zinc-400 hover:text-zinc-200 hover:underline">{asTable ? 'Show chart' : 'Show as table'}</button>
      </div>
      {asTable ? (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="text-zinc-500"><th className="py-1 font-medium">{caption}</th>{data[0]?.tip.map(([k]) => <th key={k} className="py-1 text-right font-medium">{k}</th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={d.key} className="border-t border-white/[.05] text-zinc-300"><td className="py-1">{d.label}</td>{d.tip.map(([k, v]) => <td key={k} className="py-1 text-right tabular-nums">{typeof v === 'number' ? fmtNum(v) : v}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={caption} onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.07)" />
                <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#71717a">{fmtNum(Math.round(t))}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = padL + i * step + (step - barW) / 2;
              const h = Math.max(0, y(0) - y(d.value));
              const r = Math.min(4, barW / 2, h);
              return (
                <g key={d.key}>
                  {h > 0 && (
                    <path fill={BAR} opacity={hover === null || hover === i ? 1 : 0.45}
                      d={`M${x},${y(0)} V${y(d.value) + r} Q${x},${y(d.value)} ${x + r},${y(d.value)} H${x + barW - r} Q${x + barW},${y(d.value)} ${x + barW},${y(d.value) + r} V${y(0)} Z`} />
                  )}
                  {i % labelEvery === 0 && <text x={x + barW / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#71717a">{d.label}</text>}
                  {/* hit target: the whole column, bigger than the mark */}
                  <rect x={padL + i * step} y={padT} width={step} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
                </g>
              );
            })}
            <line x1={padL} x2={W} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,.18)" />
          </svg>
          {hover !== null && data[hover] && (
            <div className={cx('pointer-events-none absolute top-0 z-10 min-w-40 rounded-lg border border-white/10 bg-[#16161a] px-3 py-2 text-[11px] shadow-xl')}
              style={{ left: `clamp(0px, calc(${((padL + (hover + 0.5) * step) / W) * 100}% - 80px), calc(100% - 170px))` }}>
              <div className="mb-1 font-semibold text-white">{data[hover].label}</div>
              {data[hover].tip.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 text-zinc-300"><span className="text-zinc-400">{k}</span><span className="tabular-nums">{typeof v === 'number' ? fmtNum(v) : v}</span></div>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="mt-1 text-[10px] text-zinc-500">{unit}</p>
    </figure>
  );
}
