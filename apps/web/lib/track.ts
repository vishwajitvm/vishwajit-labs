// Privacy-light analytics for the admin console: no cookies and no third parties, only this site's own backend.
// A random id in sessionStorage ties one tab's page views together; a flag in localStorage says "seen before".
const API = () => process.env.NEXT_PUBLIC_API_URL || 'https://vishwajit-labs-backend.onrender.com';

function store(kind: 'session' | 'local') {
  try { return kind === 'session' ? sessionStorage : localStorage; } catch { return null; }
}

export function sessionId(): string {
  const s = store('session');
  let id = s?.getItem('vl-sid') || '';
  if (!id) {
    id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 24);
    s?.setItem('vl-sid', id);
  }
  return id;
}

function post(path: string, body: object) {
  fetch(`${API()}/api/analytics/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify(body),
  }).catch(() => {});
}

/** Record something a visitor did, e.g. track('project_open', 'strutvane'). Never throws, never waits. */
export function track(name: string, label?: string) {
  if (typeof window === 'undefined') return;
  post('log-event', { name, label: label?.slice(0, 200), path: location.pathname.slice(0, 300), session_id: sessionId() });
}

let listening = false;
/** Clicks on links that leave the site (GitHub, npm, docs, live demos) become `link_click` events. */
function listenForOutboundLinks() {
  if (listening) return;
  listening = true;
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.origin === location.origin || !/^https?:/.test(a.protocol)) return;
    const project = a.closest('[data-project]')?.getAttribute('data-project') ?? location.pathname.match(/^\/projects\/([^/]+)/)?.[1];
    const where = `${a.hostname.replace(/^www\./, '')}${a.pathname === '/' ? '' : a.pathname}`;
    track('link_click', project ? `${project} → ${where}` : where);
  }, { capture: true });
}

/** Record a page view with what the admin console shows: time zone, window size, campaign, returning or new. */
export function logVisit() {
  if (typeof window === 'undefined') return;
  const p = new URLSearchParams(location.search);
  const local = store('local');
  const returning = local?.getItem('vl-seen') === '1';
  local?.setItem('vl-seen', '1');
  let timezone: string | undefined;
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* old browser */ }
  post('log-visit', {
    url: location.pathname.slice(0, 500),
    referrer: (document.referrer || 'direct').slice(0, 1000),
    screen_resolution: `${screen.width}x${screen.height}`,
    viewport: `${innerWidth}x${innerHeight}`,
    language: navigator.language,
    timezone,
    title: document.title.slice(0, 200),
    session_id: sessionId(),
    returning,
    utm_source: p.get('utm_source')?.slice(0, 100) || undefined,
    utm_medium: p.get('utm_medium')?.slice(0, 100) || undefined,
    utm_campaign: p.get('utm_campaign')?.slice(0, 100) || undefined,
  });
  listenForOutboundLinks();
}
