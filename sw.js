// Lets the app open offline. Only ever stores the app's own files, never conversations.
const SHELL = 'shell', ENGINE = 'engine-3'; // bump ENGINE when engine files change
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'vault.js', 'audio.js', 'capture-worklet.js', 'transcriber.js', 'format.js', 'voices.js', 'manifest.webmanifest', 'icons/icon-192.png'];
// The page's security policy does not reach background workers, so they get their own: no address but this one.
const WORKER_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";
// The two Cross-Origin headers let the speech engine use several processor cores; browsers allow that only on a page sealed off from other sites.
const guard = (res, worker) => { const headers = new Headers(res.headers); headers.set('Cross-Origin-Opener-Policy', 'same-origin'); headers.set('Cross-Origin-Embedder-Policy', 'require-corp'); if (worker) headers.set('Content-Security-Policy', WORKER_POLICY); return new Response(res.body, { status: res.status, statusText: res.statusText, headers }); };
addEventListener('install', (e) => { skipWaiting(); e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES))); });
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^(shell|engine)/.test(k) && ![SHELL, ENGINE].includes(k)).map((k) => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const engine = url.pathname.includes('/engine/');
  const answer = (async () => {
    const cache = await caches.open(engine ? ENGINE : SHELL);
    const saved = () => cache.match(e.request, { ignoreSearch: true });
    if (engine) { const hit = await saved(); if (hit) return hit; }
    try {
      const res = await fetch(e.request);
      if (res.status === 200) e.waitUntil(cache.put(e.request, res.clone()).catch(() => {}));
      return res;
    } catch (err) { const hit = await saved(); if (hit) return hit; throw err; }
  })();
  const kind = e.request.destination;
  e.respondWith(['document', 'iframe', 'worker'].includes(kind) ? answer.then((res) => guard(res, kind === 'worker')) : answer);
});
