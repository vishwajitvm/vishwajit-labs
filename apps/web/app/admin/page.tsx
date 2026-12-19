'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Key } from 'lucide-react';
import Console from '@/components/admin/Console';
import { API } from '@/components/admin/api';

const TOKEN_KEY = 'admin-token';
const EMAIL_KEY = 'admin-email';
// The token lives only in this tab (sessionStorage) and is checked by the backend on every request.
const readToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } };
const writeToken = (t: string) => { try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } };

async function verify(token: string): Promise<boolean> {
  try {
    const res = await fetch(`${API}/api/auth/verify`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    return res.ok;
  } catch { return false; }
}

/** Email + password → a session token (12 hours), or an error message to show. */
async function signIn(email: string, password: string): Promise<{ token?: string; error?: string }> {
  let res: Response;
  try {
    res = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  } catch {
    return { error: 'Can’t reach the backend. It may be waking up (free hosting), so try again in a minute.' };
  }
  if (res.ok) return { token: (await res.json()).token };
  if (res.status === 401) return { error: 'Wrong email or password.' };
  if (res.status === 429) return { error: 'Too many attempts. Wait 15 minutes and try again.' };
  if (res.status === 503) {
    const detail = await res.json().then((j) => j.detail as string).catch(() => '');
    return { error: detail.includes('ADMIN_PASSWORD') ? 'No admin account yet: add ADMIN_PASSWORD on Render (Environment), wait for the redeploy, then sign in.' : 'The database isn’t connected right now.' };
  }
  return { error: `Sign-in failed (HTTP ${res.status}). Try again in a minute.` };
}

export default function AdminPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [checking, setChecking] = useState(false);
  const [loginError, setLoginError] = useState('');
  const isLoggedIn = !!token;

  // Restore a token from this tab's session, if it's still valid.
  useEffect(() => {
    const saved = readToken();
    if (!saved) return;
    verify(saved).then((ok) => {
      if (!ok) { writeToken(''); return; }
      try { setEmail(sessionStorage.getItem(EMAIL_KEY) || ''); } catch { /* storage blocked */ }
      setToken(saved);
    });
  }, []);

  // Stable, so the console's API client isn't rebuilt on every render. A rejected session (401) also lands here.
  const logout = useCallback(() => {
    const t = readToken();
    if (t) fetch(`${API}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${t}` } }).catch(() => {});
    writeToken(''); setToken(''); setPassword('');
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true); setLoginError('');
    const r = await signIn(email.trim(), password);
    setChecking(false);
    if (r.token) {
      writeToken(r.token); setToken(r.token); setPassword('');
      try { sessionStorage.setItem(EMAIL_KEY, email.trim()); } catch { /* storage blocked */ }
    }
    else setLoginError(r.error || 'Sign-in failed.');
  };

  // 1. Render Login Screen if not authenticated
  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-[#030303] flex items-center justify-center font-mono p-6">
        <form 
          onSubmit={handleLogin}
          className="w-full max-w-sm border border-white/5 bg-white/2 p-8 rounded-2xl flex flex-col gap-5"
        >
          <div className="flex flex-col items-center gap-2 mb-4">
            <div className="p-3 rounded-lg border border-blue-500/20 bg-blue-500/5 text-blue-400">
              <Key className="w-5 h-5 animate-pulse" />
            </div>
            <h1 className="text-white text-sm font-bold uppercase tracking-wider">Kernel Authentication</h1>
            <span className="text-[9px] text-zinc-500">ADMINISTRATIVE ACCESS ONLY</span>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="admin-email-input" className="text-[9px] text-zinc-400 uppercase">Email</label>
            <input
              id="admin-email-input"
              type="email"
              required
              autoComplete="username"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-2 bg-zinc-950 border border-white/10 rounded-lg text-zinc-200 text-xs focus:outline-none focus:border-blue-500/30 font-mono"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="admin-password-input" className="text-[9px] text-zinc-400 uppercase">Password</label>
            <input
              id="admin-password-input"
              type="password"
              required
              autoComplete="current-password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 bg-zinc-950 border border-white/10 rounded-lg text-zinc-200 text-xs focus:outline-none focus:border-blue-500/30 font-mono"
            />
          </div>

          {loginError && (
            <span className="text-red-500 text-[9px] block text-center font-bold">{loginError}</span>
          )}

          <button
            type="submit"
            disabled={checking}
            className="flex items-center justify-center gap-2 py-2.5 rounded-lg bg-white text-[#030303] text-xs font-bold hover:bg-zinc-200 transition-all cursor-pointer disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{checking ? 'CHECKING…' : 'SIGN_IN'}</span>
          </button>
        </form>
      </div>
    );
  }

  return <Console token={token} email={email} onLogout={logout} onSignedOut={logout} />;
}
