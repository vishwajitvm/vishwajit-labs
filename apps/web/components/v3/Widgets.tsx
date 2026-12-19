'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { bus, getLines, metrics, send, setChaos, setMonkeyVisible, subscribe, type LogLine } from '@/lib/chaos';
import { sessionId, track } from '@/lib/track';


/* ---------- Ask my AI: streams from the existing backend /api/chat/stream ---------- */
type Msg = { role: 'user' | 'model'; content: string };
const SUGGESTIONS = ['What does Vishwajit build?', 'Tell me about DevFlow-AI', 'Is he available for freelance?', 'What’s his tech stack?'];

export function AskAI() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([{ role: 'model', content: 'Hi! I’m Vishwajit’s AI assistant. Ask me about his projects, experience or availability ✨' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { const o = () => setOpen(true); bus.addEventListener('open-chat', o); return () => bus.removeEventListener('open-chat', o); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, open]);

  const ask = async (text: string) => {
    if (!text.trim() || busy) return;
    const next = [...msgs, { role: 'user' as const, content: text }];
    setMsgs(next); setInput(''); setBusy(true);
    try {
      const api = process.env.NEXT_PUBLIC_API_URL || 'https://vishwajit-labs-backend.onrender.com';
      const res = await fetch(`${api}/api/chat/stream`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, history: next.slice(0, -1), session_id: sessionId() }) });
      if (!res.ok || !res.body) throw new Error('down');
      const reader = res.body.getReader(); const dec = new TextDecoder();
      let acc = '', buf = '', finished = false;
      setMsgs((m) => [...m, { role: 'model', content: '' }]);
      // Server-Sent Events: events end with a blank line; each payload is a JSON string,
      // so spaces and line breaks inside the answer survive. Events can span network chunks.
      while (!finished) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const events = buf.split('\n\n'); buf = events.pop() ?? '';
        for (const ev of events) {
          const data = ev.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          if (!data) continue;
          if (data === '[DONE]') { finished = true; break; }
          let piece: string;
          try { piece = JSON.parse(data); } catch { piece = data; }
          acc += piece;
          const content = acc;   // the updater runs later, so it gets a snapshot, not the changing variable
          setMsgs((m) => { const u = [...m]; u[u.length - 1] = { role: 'model', content }; return u; });
        }
      }
    } catch {
      setMsgs((m) => [...m, { role: 'model', content: 'My AI backend is napping right now 😴 — email Vishwajit at vishwajitmall50@gmail.com and he’ll answer personally.' }]);
    } finally { setBusy(false); }
  };

  return (
    <>
      <button className={`ai-fab pop ${open ? 'hide' : ''}`} onClick={() => { setOpen(true); track('chat_open', 'button'); }} aria-label="Ask my AI">✨ <span className="fab-long">Ask my&nbsp;</span>AI</button>
      {open && (
        <div className="ai-panel">
          <div className="ai-head"><span className="ai-dot" /><b>Vishwajit’s AI</b><small>usually answers in seconds</small><button onClick={() => setOpen(false)} aria-label="Close chat">✕</button></div>
          <div className="ai-msgs">
            {msgs.map((m, i) => <div key={i} className={`ai-msg ${m.role}`}>{m.content || '…'}</div>)}
            {busy && msgs[msgs.length - 1].role === 'user' && <div className="ai-msg model typing"><i /><i /><i /></div>}
            <div ref={end} />
          </div>
          {msgs.length < 3 && <div className="ai-sugg">{SUGGESTIONS.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>}
          <form className="ai-input" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask anything…" />
            <button disabled={busy}>↑</button>
          </form>
        </div>
      )}
    </>
  );
}

/* ---------- Monkey panel: event toasts + controls ---------- */
const empty: LogLine[] = [];
const ICON: Record<string, string> = { ERROR: '💥', WARN: '⚠️', OK: '✅', CHAOS: '🐒', INFO: '•' };
type PanelPrefs = { mute?: boolean; collapsed?: boolean; hidden?: boolean };
const PREFS_KEY = 'chaos-panel';
const loadPrefs = (): PanelPrefs => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; } };
// The saved prefs are an external store (localStorage), read with useSyncExternalStore so the
// server render and hydration use the defaults and the browser then switches to what was saved.
const prefsListeners = new Set<() => void>();
const savePrefs = (p: PanelPrefs) => {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
  prefsCache = null; prefsListeners.forEach((l) => l());
};
const subscribePrefs = (l: () => void) => { prefsListeners.add(l); return () => { prefsListeners.delete(l); }; };
type ShownPrefs = { mute: boolean; collapsed: boolean };
const SERVER_PREFS: ShownPrefs = { mute: false, collapsed: false };
let prefsCache: ShownPrefs | null = null;
const getPrefs = (): ShownPrefs => {
  if (!prefsCache) {
    const p = loadPrefs();
    // Phones start muted, since the notes cover a lot of a small screen.
    prefsCache = { mute: p.mute ?? window.innerWidth < 640, collapsed: p.collapsed ?? false };
  }
  return prefsCache;
};

export function MonkeyPanel() {
  const lines = useSyncExternalStore(subscribe, getLines, () => empty);
  const [, force] = useState(0);
  const [toasts, setToasts] = useState<LogLine[]>([]);
  // Pop-up notes can be muted and the whole bar collapsed; both are remembered per visitor.
  const { mute, collapsed } = useSyncExternalStore(subscribePrefs, getPrefs, () => SERVER_PREFS);
  const seen = useRef(0);
  useEffect(() => {
    if (loadPrefs().hidden === false) setMonkeyVisible(true);   // pets stay off unless this visitor turned them on before
  }, []);
  const petsOn = useSyncExternalStore(subscribe, () => metrics.monkeyVisible, () => false);
  const setPets = (on: boolean) => {
    setMonkeyVisible(on);
    savePrefs({ ...loadPrefs(), hidden: !on, collapsed: false });
    setToasts([]);
  };
  const update = (p: PanelPrefs) => {
    const next = { ...loadPrefs(), mute, collapsed, ...p };
    savePrefs(next);
    if (next.mute || next.collapsed) setToasts([]);
  };
  useEffect(() => {
    const fresh = lines.filter((l) => l.id > seen.current && l.level !== 'INFO' && !/^(GET|POST|PUT|DELETE) \//.test(l.msg));
    if (lines.length) seen.current = lines[lines.length - 1].id;
    if (!fresh.length || mute || collapsed) return;
    setToasts((t) => [...t, ...fresh].slice(-3));
    const ids = fresh.map((f) => f.id);
    const timer = setTimeout(() => setToasts((t) => t.filter((x) => !ids.includes(x.id))), 4200);
    return () => clearTimeout(timer);
  }, [lines, mute, collapsed]);

  if (!petsOn) {
    return (
      <div className="mk">
        <button className="mk-wake pop" onClick={() => { setPets(true); track('pets_on'); }}
          title="A chaos monkey and a pink snake live here. They break things (on purpose)." aria-label="Let the pets out">
          <span className="em">🐒🐍</span>Let the pets out
        </button>
      </div>
    );
  }
  if (collapsed) {
    return (
      <div className="mk">
        <button className="mk-mini pop" onClick={() => update({ collapsed: false })} title="Show the pet controls" aria-label="Show the pet controls">🐒🐍</button>
      </div>
    );
  }
  return (
    <div className="mk">
      <div className="toasts">
        {toasts.map((t) => (
          <button key={t.id} className={`toast ${t.level}`} title="Tap to dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
            <span>{ICON[t.level]}</span>{t.msg}
          </button>
        ))}
      </div>
      <div className="mk-bar">
        <span className="mk-title">🐒 Chaos crew 🐍</span>
        <button className="mk-desk" onClick={() => send('feed')} title="Drop a banana">🍌</button>
        <button className="mk-desk" onClick={() => send('chaos-now')} title="Let the monkey break something now">💥</button>
        <button onClick={() => send('pet:fight-now')} title="Make the snake and the monkey fight">🥊</button>
        <button className={metrics.chaos ? 'on' : ''} onClick={() => { setChaos(!metrics.chaos); force((n) => n + 1); }} title="Chaos on / off">
          <span className="lbl-long">{metrics.chaos ? 'chaos on' : 'chill'}</span><span className="lbl-short">{metrics.chaos ? '⚡' : '😴'}</span>
        </button>
        <button onClick={() => update({ mute: !mute })} title={mute ? 'Show pop-up notes' : 'Hide pop-up notes'} aria-label={mute ? 'Show pop-up notes' : 'Hide pop-up notes'}>{mute ? '🔕' : '🔔'}</button>
        <button onClick={() => setPets(false)} title="Put the pets away" aria-label="Hide both pets">🙈</button>
        <button className="mk-collapse" onClick={() => update({ collapsed: true })} title="Collapse this bar" aria-label="Collapse the pet controls">✕</button>
      </div>
    </div>
  );
}
