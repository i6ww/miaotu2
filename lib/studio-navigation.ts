const pages = new Set([
  '/image', '/video', '/batch-image', '/history', '/workspace', '/settings', '/recharge',
  '/billing', '/invite', '/square', '/chat', '/video/character-card',
]);

export function studioDestination(value?: string | null): string {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/image';
  const url = new URL(value, 'https://studio.invalid');
  let path = url.pathname;
  const params = url.searchParams;
  params.delete('_rsc');
  if (path === '/create') {
    path = params.get('mode') === 'video' ? '/video' : '/image';
    params.delete('mode');
  }
  if (path === '/gallery') path = '/history';
  if (!pages.has(path) && !/^\/(?:workspace\/[^/]+|square\/user\/[^/]+|admin(?:\/.*)?)$/.test(path)) return '/image';
  const query = params.toString();
  return path + (query ? '?' + query : '') + url.hash;
}

export function authLink(page: '/login' | '/register', target?: string | null, registered = false) {
  const next = studioDestination(target);
  const params = new URLSearchParams();
  if (next !== '/image') params.set('next', next);
  if (registered) params.set('registered', 'true');
  return params.size ? page + '?' + params.toString() : page;
}

export function legacyLink(path: '/create' | '/gallery', query: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) value.forEach(item => params.append(key, item));
    else if (value !== undefined) params.set(key, value);
  }
  return studioDestination(path + '?' + params.toString());
}
