import { createHash } from 'node:crypto';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
await copyFile(new URL('../assets/icon.png', import.meta.url), join(dist, 'spotr-icon.png'));
const assets = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name !== 'service-worker.js' && entry.name !== 'index.html')
  .map(entry => relative(dist, join(entry.parentPath, entry.name))).sort();
const hash = createHash('sha256');
for (const path of ['index.html', ...assets]) hash.update(await readFile(join(dist, path)));
hash.update(await readFile(fileURLToPath(import.meta.url)));
const cacheName = `spotr-${hash.digest('hex').slice(0, 16)}`;
await writeFile(join(dist, 'service-worker.js'), `
const cacheName = ${JSON.stringify(cacheName)};
const assets = ${JSON.stringify(['/', ...assets.map(path => `/${path}`)])};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('spotr-') && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate' && ['/', '/index.html', '/onboarding', '/activity', '/settings', '/voice',
      '/routines', '/workout', '/profile', '/workout-detail', '/ranking-info'].includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match('/')) ?? fetch(event.request)));
  } else if (assets.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(event.request, { ignoreSearch: true })) ?? fetch(event.request)));
  }
});
`);
