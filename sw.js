// ونس service worker: Web Push + a network-first shell cache.
// Online it always returns the network answer, so a build can never be served stale.
// The cache is only a fallback for when the network is gone (offline or a dead connection).
const SHELL = 'wanas-shell-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.indexOf('wanas-shell-') === 0 && k !== SHELL).map((k) => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url; try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return; // Supabase, the CDN, recitation audio: untouched
  if (req.headers.has('range')) return;            // media range requests: untouched
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') { const c = await caches.open(SHELL); c.put(req, res.clone()).catch(() => {}); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') { const shell = (await caches.match('index.html')) || (await caches.match('./')); if (shell) return shell; }
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch {}
  const call = d.kind === 'call';
  e.waitUntil(self.registration.showNotification(d.title || 'ونس', Object.assign({ body: d.body || '', tag: call ? 'call-' + d.call : 'chat-' + (d.chat || 'x'), renotify: true, dir: 'rtl', lang: 'ar', data: { chat: d.chat || null, call: call ? d.call : null } },
    call ? { requireInteraction: true, vibrate: [300, 150, 300, 150, 300], actions: [{ action: 'accept', title: 'رد' }, { action: 'decline', title: 'رفض' }] } : {})));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const chat = (e.notification.data && e.notification.data.chat) || null, call = (e.notification.data && e.notification.data.call) || null;
  if (call && e.action === 'decline') return; // a closed app cannot sign the decline; the caller's 35s ring ends in a missed-call line
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) { if (c.url.startsWith(self.registration.scope)) { try { await c.focus(); } catch (_) {} c.postMessage({ type: call ? 'open-call' : 'open-chat', chat, call }); return; } }
    await self.clients.openWindow(self.registration.scope + (call ? '?call=' + encodeURIComponent(call) + '&chat=' + encodeURIComponent(chat) : chat ? '?chat=' + encodeURIComponent(chat) : ''));
  })());
});
