const key = 'miaotu.invite';
let pending: Promise<{ code: string; invalid: boolean }> | undefined;

async function resolve(ref: string | null) {
  let stored = '';
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved?.until > Date.now() && typeof saved.code === 'string') stored = saved.code;
  } catch {}
  const incoming = ref?.trim().toUpperCase() || '';
  if (!incoming && !stored) return { code: '', invalid: false };
  try {
    const params = new URLSearchParams({ stored, incoming });
    const res = await fetch('/api/invite/check?' + params, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('Validation unavailable');
    const { code, days } = await res.json();
    try {
      if (!code) localStorage.removeItem(key);
      else if (code !== stored) localStorage.setItem(key, JSON.stringify({ code, until: Date.now() + days * 86400000 }));
    } catch {}
    return { code: String(code || ''), invalid: !code };
  } catch {
    return { code: stored || incoming.slice(0, 8), invalid: false };
  }
}

// A client-side navigation to registration can precede the landing request's response.
export function rememberInvite(ref: string | null) {
  if (pending && !ref) return pending;
  const result = pending ? pending.then(() => resolve(ref)) : resolve(ref);
  pending = result;
  void result.finally(() => { if (pending === result) pending = undefined; });
  return result;
}
