'use strict';

/* Change CACHE_VERSION on every release, whenever any app file changes, so phones pick up the update. */
const CACHE_VERSION = 'full-score-v13';
/* The photo reader is big (about 7 MB), so it has its own cache. It is only saved the first time a kid
   uses Snap a schedule, and it is kept across app updates. Change OCR_VERSION only when vendor/ocr changes. */
const OCR_VERSION = 'full-score-ocr-v1';

/* The only files this worker will ever cache or serve from the cache. */
const APP_FILES = [
  './',
  './index.html',
  './styles.css',
  './guard.js',
  './names.js',
  './store.js',
  './ui.js',
  './legal.js',
  './forms.js',
  './screens.js',
  './calendar.js',
  './share.js',
  './ocr.js',
  './study.js',
  './app.js',
  './manifest.webmanifest',
  './guides/index.json',
  './guides/chem-gas-laws.json',
  './assets/mascot-160.png',
  './assets/mascot-512.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png'
];

/* Never precached. Saved on first use only. */
const OCR_FILES = [
  './vendor/ocr/tesseract.min.js',
  './vendor/ocr/worker.min.js',
  './vendor/ocr/core/tesseract-core-lstm.wasm.js',
  './vendor/ocr/core/tesseract-core-simd-lstm.wasm.js',
  './vendor/ocr/lang/eng.traineddata.gz',
  './vendor/ocr/lang/spa.traineddata.gz'
];

const OCR_PATHS = OCR_FILES.map(function (f) { return new URL(f, self.registration.scope).pathname; });
const GUIDE_DIR = new URL('./guides/', self.registration.scope).pathname;
const GUIDE_RE = /^[a-z0-9-]{1,60}\.json$/;
const ALLOWED_PATHS = APP_FILES.map(function (f) { return new URL(f, self.registration.scope).pathname; });
const HOME_PATHS = ['./', './index.html'].map(function (f) { return new URL(f, self.registration.scope).pathname; });

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      return cache.addAll(APP_FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE_VERSION && k !== OCR_VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* Photo reader files: from the OCR cache, or the network once, then kept. */
  if (OCR_PATHS.indexOf(url.pathname) >= 0) {
    event.respondWith(
      caches.open(OCR_VERSION).then(function (cache) {
        return cache.match(url.pathname).then(function (hit) {
          if (hit) return hit;
          return fetch(url.pathname).then(function (res) {
            if (res && res.ok && res.type === 'basic') cache.put(url.pathname, res.clone());
            return res;
          });
        });
      })
    );
    return;
  }

  /* Study guides: try the network first so new guides show up, then fall back to the saved copy. */
  if (url.pathname.indexOf(GUIDE_DIR) === 0 && GUIDE_RE.test(url.pathname.slice(GUIDE_DIR.length))) {
    event.respondWith(
      fetch(url.pathname).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then(function (cache) { cache.put(url.pathname, copy); });
          return res;
        }
        return caches.match(url.pathname).then(function (hit) { return hit || res; });
      }).catch(function () {
        return caches.match(url.pathname).then(function (hit) { return hit || Response.error(); });
      })
    );
    return;
  }

  if (ALLOWED_PATHS.indexOf(url.pathname) < 0) return;

  if (req.mode === 'navigate') {
    if (HOME_PATHS.indexOf(url.pathname) < 0) return;
    event.respondWith(
      caches.match(new URL('./index.html', self.registration.scope).pathname, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(req);
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      });
    })
  );
});
