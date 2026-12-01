// GREYSON SHILOH offline support.
// Keeps the page, code and data so the map opens without a signal, and keeps
// each photo and aerial once it has been viewed or saved from the Offline panel.
// Raise VERSION with the build number so phones pick up the new files.
const VERSION = '166';
const SHELL_CACHE = 'shell-' + VERSION;
const MEDIA_CACHE = 'media-v1'; // photos and aerials; give a replaced image a new file name
const NETWORK_WAIT_MS = 4000;    // how long to wait on a weak signal before using the saved copy
const SHELL_FILES = [
  './',
  'index.html',
  'css/site.css?v=' + VERSION,
  'js/polygon-clipping.min.js?v=' + VERSION,
  'js/data.js?v=' + VERSION,
  'js/app.js?v=' + VERSION,
  'manifest.webmanifest',
  'images/icon.svg',
  'images/icon-180.png',
  'images/icon-192.png',
  'images/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('shell-') && k !== SHELL_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Photos and aerials rarely change: use the saved copy, else fetch and keep it.
  if (url.pathname.includes('/images/')) {
    event.respondWith(caches.open(MEDIA_CACHE).then(async cache => {
      const saved = await cache.match(request);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }));
    return;
  }

  // Page, code and data: try the network so updates arrive. Use the saved copy when the
  // network fails, or when a weak signal leaves it hanging longer than NETWORK_WAIT_MS.
  const network = fetch(request).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(SHELL_CACHE).then(cache => cache.put(request, copy)); }
    return response;
  });
  network.catch(() => {});
  const slow = new Promise(resolve => setTimeout(resolve, NETWORK_WAIT_MS))
    .then(() => savedCopy(request))
    .then(saved => saved || network);
  event.respondWith(Promise.race([network, slow]).catch(() => savedCopy(request).then(saved => saved || Response.error())));
});

function savedCopy(request) {
  return caches.match(request, { ignoreSearch: request.mode === 'navigate' })
    .then(saved => saved || (request.mode === 'navigate' ? caches.match('index.html') : undefined));
}
