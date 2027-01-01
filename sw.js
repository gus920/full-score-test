'use strict';

/* Cache Storage is shared by every project on this GitHub Pages site.
   The name includes this install's path so we never delete another project's cache.
   Change the v22 part on every release, whenever any app file changes. */
function scopePath() {
  return new URL(self.registration.scope).pathname;
}
const CACHE_VERSION = 'full-score-v23::' + scopePath();
/* The photo reader is big, so it has its own cache. It is only saved the first time a kid
   uses Snap a schedule, and it is kept across app updates. Change the ocr version only when vendor/ocr changes. */
const OCR_VERSION = 'full-score-ocr-v1::' + scopePath();

/* True for this app's caches only: scoped names for this path, or old unscoped full-score-vN names. */
function fullScoreOwnsCache(name, path) {
  if (typeof name !== 'string' || name.indexOf('full-score-') !== 0) return false;
  const split = name.indexOf('::');
  if (split < 0) return /^full-score-(ocr-)?v\d+$/.test(name);
  return name.slice(split + 2) === path;
}

/* The only files this worker will ever cache or serve from the cache.
   Precache './' rather than './index.html'. Cloudflare Pages answers /index.html
   with HTTP 308 to /, and a redirected cached response cannot be served for navigation. */
const APP_FILES = [
  './',
  './styles.css',
  './guard.js',
  './names.js',
  './store.js',
  './labels.js',
  './ui.js',
  './legal.js',
  './plan.js',
  './forms.js',
  './screens.js',
  './calendar.js',
  './schedule.js',
  './share.js',
  './ocr.js',
  './study.js',
  './app.js',
  './manifest.webmanifest',
  './LICENSE',
  './THIRD-PARTY-NOTICES.txt',
  './vendor/ocr/LICENSE-tesseract.js.txt',
  './vendor/ocr/LICENSE-tesseract.js-core.txt',
  './vendor/ocr/tesseract.min.js.LICENSE.txt',
  './vendor/ocr/worker.min.js.LICENSE.txt',
  './vendor/ocr/README.txt',
  './guides/index.json',
  './guides/chem-gas-laws.json',
  './guides/chem-balancing.json',
  './guides/bio-cells.json',
  './guides/math-linear.json',
  './guides/math-fractions.json',
  './guides/english-essay.json',
  './guides/history-sources.json',
  './guides/study-spaced.json',
  './guides/skills-planning.json',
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

function matchOwn(request) {
  return caches.open(CACHE_VERSION).then(function (cache) {
    return cache.match(request, { ignoreSearch: true });
  });
}

function cacheOne(cache, file) {
  return fetch(new Request(file, { cache: 'reload' })).then(function (res) {
    if (!res || !res.ok || res.redirected || res.type !== 'basic') return null;
    return cache.put(file, res);
  }).catch(function () {
    /* One missing file must not block the rest of the install. */
    return null;
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      return Promise.all(APP_FILES.map(function (file) { return cacheOne(cache, file); })).then(function () {
        return cache.match('./');
      });
    }).then(function (home) {
      if (!home) throw new Error('install-cache');
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  const path = scopePath();
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return fullScoreOwnsCache(k, path) && k !== CACHE_VERSION && k !== OCR_VERSION;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function keepInCache(cacheName, request, response) {
  const copy = response.clone();
  return caches.open(cacheName).then(function (cache) { return cache.put(request, copy); });
}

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
            if (res && res.ok && res.type === 'basic') event.waitUntil(keepInCache(OCR_VERSION, url.pathname, res));
            return res;
          });
        });
      })
    );
    return;
  }

  /* Study guides: try the network first, but do not wait forever. Then use the saved copy. */
  if (url.pathname.indexOf(GUIDE_DIR) === 0 && GUIDE_RE.test(url.pathname.slice(GUIDE_DIR.length))) {
    event.respondWith(new Promise(function (resolve) {
      let settled = false;
      const timer = setTimeout(function () {
        if (settled) return;
        matchOwn(url.pathname).then(function (hit) {
          if (settled) return;
          settled = true;
          resolve(hit || Response.error());
        });
      }, 8000);
      fetch(url.pathname).then(function (res) {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        if (res && res.ok && res.type === 'basic') event.waitUntil(keepInCache(CACHE_VERSION, url.pathname, res));
        if (res && res.ok) resolve(res);
        else matchOwn(url.pathname).then(function (hit) { resolve(hit || res); });
      }).catch(function () {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        matchOwn(url.pathname).then(function (hit) { resolve(hit || Response.error()); });
      });
    }));
    return;
  }

  /* Home navigations run before ALLOWED_PATHS so ./index.html still opens the app
     even though that file is no longer precached. Serve './' only when it is not redirected. */
  if (req.mode === 'navigate') {
    if (HOME_PATHS.indexOf(url.pathname) < 0) return;
    event.respondWith(
      matchOwn(new URL('./', self.registration.scope).pathname).then(function (hit) {
        return (hit && !hit.redirected) ? hit : fetch(req);
      })
    );
    return;
  }

  if (ALLOWED_PATHS.indexOf(url.pathname) < 0) return;

  event.respondWith(
    matchOwn(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && !res.redirected && res.type === 'basic') event.waitUntil(keepInCache(CACHE_VERSION, req, res));
        return res;
      });
    })
  );
});
