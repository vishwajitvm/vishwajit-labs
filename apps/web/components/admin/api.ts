// Talking to the admin API on the Render backend. Every call carries the admin's session token.
export const API = process.env.NEXT_PUBLIC_API_URL || 'https://vishwajit-labs-backend.onrender.com';

export class AuthError extends Error {}
/** Retry flaky network calls twice, but never a rejected session. */
export const retry = (n: number, e: Error) => !(e instanceof AuthError) && n < 2;

export type Counted = { label: string; count: number };
export type Paged<T> = { items: T[]; total: number; page: number; size: number; pages: number };

export interface Ua { browser?: string; os?: string; device?: string; is_bot?: boolean; user_agent?: string; ip_address?: string }
export interface Visit extends Ua {
  id: string; url: string; referrer?: string; referrer_host?: string; visited_at: string; language?: string; timezone?: string;
  screen_resolution?: string; viewport?: string; session_id?: string; title?: string; returning?: boolean; ip_chain?: string;
  utm_source?: string; utm_medium?: string; utm_campaign?: string;
}
export interface Message extends Ua {
  id: string; name: string; email: string; message: string; company?: string; job?: string; budget?: string; resume_url?: string;
  created_at: string; replied?: boolean; replied_at?: string; starred?: boolean; note?: string;
}
export interface DownloadRow extends Ua { id: string; file_type: string; source?: string; downloaded_at: string }
export interface ChatRow extends Ua { id: string; question: string; answer: string; mode: string; duration_ms?: number; turns?: number; created_at: string; session_id?: string }
export interface EventRow extends Ua { id: string; name: string; label?: string; path?: string; created_at: string }

export interface Overview {
  days: number; generated_at: string;
  totals: {
    visits: number; human_visits: number; bot_visits: number; unique_visitors: number; unique_ips: number; returning_visitors: number;
    pages_per_visitor: number; visits_today: number; downloads: number; messages: number; unreplied_messages: number; chats: number;
    avg_chat_ms: number; events: number; all_time: Record<string, number>;
  };
  previous: { visits: number; messages: number; downloads: number; chats: number } | null;
  daily: { date: string; visits: number; humans: number; unique: number; downloads: number; messages: number; chats: number }[];
  hours: number[]; weekdays: number[];
  breakdowns: Record<string, Counted[]>;
  recent: { type: 'visit' | 'message' | 'download' | 'chat' | 'event'; at: string; text: string; sub: string }[];
}

export interface VisitorDetail {
  record: Visit; journey: Visit[]; visits_from_ip: number;
  related: { downloads: DownloadRow[]; messages: Message[]; chats: ChatRow[]; events: EventRow[] };
}

export interface SystemInfo {
  server_time: string; started_at: string; uptime_seconds: number; python: string; commit: string | null; branch: string | null;
  service: string | null; region: string | null;
  integrations: { gemini_ai: boolean; gemini_model: string; resend_email: boolean; contact_email_to: string; sentry: boolean; github_token: boolean; redis_configured: boolean };
  database: { connected: boolean; ping_ms?: number; name?: string; error?: string; active_admin_sessions?: number;
    collections?: Record<string, { count: number; first: string | null; last: string | null }> };
  redis: { connected: boolean; ping_ms?: number; error?: string };
  session: { email: string; created_at: string; expires_at: string } | null;
}

/** fetch + JSON with the admin token. A 401/503 means the session is gone: `onSignedOut` runs, then AuthError. */
export function makeClient(token: string, onSignedOut: () => void) {
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${API}/api/admin${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    });
    if (res.status === 401 || (res.status === 503 && path !== '/system')) { onSignedOut(); throw new AuthError('signed out'); }
    if (!res.ok) {
      const detail = await res.json().then((j) => j.detail).catch(() => '');
      throw new Error(typeof detail === 'string' && detail ? detail : `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
  }
  async function download(path: string, fallbackName: string) {
    const res = await fetch(`${API}/api/admin${path}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) { onSignedOut(); throw new AuthError('signed out'); }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName;
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { call, download };
}
export type Client = ReturnType<typeof makeClient>;

export const qs = (params: Record<string, string | number | undefined>) =>
  Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

// ---------------------------------------------------------------- formatting
export const fmtNum = (n: number | undefined) => (n ?? 0).toLocaleString('en-IN');
export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtDay = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export function ago(s: string | undefined | null, now: number) {
  if (!s) return '—';
  const sec = Math.max(0, Math.round((now - new Date(s).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 86400 * 30) return `${Math.floor(sec / 86400)}d ago`;
  return new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function duration(sec: number) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}
