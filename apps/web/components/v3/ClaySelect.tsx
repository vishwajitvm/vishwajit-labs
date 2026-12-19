'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

/**
 * A dropdown in the site's clay style. A native <select> lets the operating system draw its option list
 * (blue highlight, system font), so this draws its own: a listbox with full keyboard support.
 */
export default function ClaySelect({ label, value, onChange, options, placeholder = 'Optional' }: {
  label: string; value: string; onChange: (v: string) => void; options: string[]; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const items = ['', ...options];                     // '' is the "no answer" choice
  const name = (v: string) => v || placeholder;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => { setActive(Math.max(0, items.indexOf(value))); setOpen(true); };
  const pick = (i: number) => { onChange(items[i]); setOpen(false); };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const k = e.key;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') { e.preventDefault(); show(); }
      return;
    }
    if (k === 'Escape' || k === 'Tab') { if (k === 'Escape') e.preventDefault(); setOpen(false); return; }
    if (k === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (k === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (k === 'Home') { e.preventDefault(); setActive(0); }
    else if (k === 'End') { e.preventDefault(); setActive(items.length - 1); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); pick(active); }
  };

  return (
    <div className="csel" ref={root}>
      <span className="csel-label" id={`${id}-l`}>{label}</span>
      <button type="button" role="combobox" className={`csel-btn${open ? ' open' : ''}${value ? '' : ' empty'}`}
        aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-l ${id}-v`} aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-o${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKey}>
        <span id={`${id}-v`}>{name(value)}</span>
        <svg className="csel-chev" viewBox="0 0 12 8" aria-hidden="true"><path d={open ? 'M1 6.5 6 1.5 11 6.5' : 'M1 1.5 6 6.5 11 1.5'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <ul className="csel-menu" role="listbox" id={`${id}-list`} aria-labelledby={`${id}-l`} ref={list}>
          {items.map((v, i) => (
            <li key={v || '_none'} id={`${id}-o${i}`} data-i={i} role="option" aria-selected={v === value}
              className={`${i === active ? 'on' : ''}${v === value ? ' sel' : ''}${v ? '' : ' none'}`}
              onPointerEnter={() => setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(i)}>
              {name(v)}{v === value && <span className="csel-tick" aria-hidden="true">✓</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
