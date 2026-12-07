import { read } from './storage.js';
// Cambia VERSION y la versión visible en index.html en cada publicación.
const VERSION = 'bendito-v1.1.0';
const prefix = 'bendito:' + self.registration.scope + ':';
const cacheName = prefix + VERSION;
const assets = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './importer.js',
  './private-library.js',
  './storage.js',
  './archive.js',
  './lib/zip.min.js',
  './media-worker.js',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/cover.png',
  './lib/mp4box.js',
  './lib/lame.min.js',
  './lib/jsmediatags.min.js',
  './lib/ffmpeg-core.js',
  './lib/ffmpeg-core.wasm',
];
const addresses = new Set(assets.map((path) => new URL(path, self.registration.scope).href));
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(assets.map((path) => new Request(path, { cache: 'reload' }))))
  );
});
// Las pestañas abiertas terminan con su versión; al cerrarlas todas se activa la nueva.
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
      await self.clients.claim();
    })()
  )
);
async function localAudio(request, id) {
  const blob = await read('audio', id);
  if (!blob) return new Response(null, { status: 404 });
  const headers = {
    'Content-Type': blob.type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  let start = 0,
    end = blob.size - 1,
    status = 200;
  const range = request.headers.get('Range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    } else start = blob.size;
    if (start > end || start >= blob.size)
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': 'bytes */' + blob.size },
      });
    status = 206;
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + blob.size;
  }
  headers['Content-Length'] = String(end - start + 1);
  return new Response(request.method === 'HEAD' ? null : blob.slice(start, end + 1), {
    status,
    headers,
  });
}
self.addEventListener('fetch', (event) => {
  const { request } = event,
    url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method) || url.origin !== location.origin) return;
  const mediaPrefix = new URL('./__audio/', self.registration.scope).href;
  if (url.href.startsWith(mediaPrefix)) {
    event.respondWith(localAudio(request, url.href.slice(mediaPrefix.length)));
    return;
  }
  if (request.method !== 'GET') return;
  if (
    addresses.has(url.href) ||
    (request.mode === 'navigate' && url.href.startsWith(self.registration.scope))
  ) {
    event.respondWith(
      caches
        .open(cacheName)
        .then(
          async (cache) =>
            (await cache.match(request)) ||
            (request.mode === 'navigate' ? await cache.match('./index.html') : null) ||
            fetch(request)
        )
    );
  }
});
