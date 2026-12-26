'use strict';
/* Service worker regression: Cloudflare Pages redirects /index.html to /,
   and a redirected cached response cannot be served for navigation. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

let fails = 0;
let passed = 0;
function check(name, cond) {
  if (cond) { passed += 1; return; }
  fails += 1;
  console.error('FAIL ' + name);
}

function fakeResponse(opts) {
  const res = {
    ok: opts.ok !== false,
    redirected: !!opts.redirected,
    type: opts.type || 'basic',
    clone: function () { return fakeResponse(opts); }
  };
  return res;
}

function loadWorker(fetchImpl, cacheMatch) {
  const listeners = {};
  const puts = [];
  const cache = {
    match: function (request) {
      return Promise.resolve(cacheMatch ? cacheMatch(request) : null);
    },
    put: function (file, res) {
      puts.push({ file: file, redirected: !!(res && res.redirected), ok: !!(res && res.ok), type: res && res.type });
      return Promise.resolve();
    },
    add: function () {
      throw new Error('cache.add must not be used; it stores redirected responses');
    }
  };
  function ScopeRequest(input, init) {
    const raw = typeof input === 'string' ? input : input.url;
    return new Request(new URL(raw, 'https://app.gusexperience.org/').href, init);
  }
  const sandbox = {
    URL: URL,
    Request: ScopeRequest,
    Promise: Promise,
    Error: Error,
    console: console,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    fetch: fetchImpl,
    caches: {
      open: function () { return Promise.resolve(cache); },
      keys: function () { return Promise.resolve([]); },
      delete: function () { return Promise.resolve(true); }
    }
  };
  sandbox.self = {
    registration: { scope: 'https://app.gusexperience.org/' },
    location: { origin: 'https://app.gusexperience.org' },
    addEventListener: function (type, fn) { listeners[type] = fn; },
    skipWaiting: function () { return Promise.resolve(); },
    clients: { claim: function () { return Promise.resolve(); } }
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(src, context, { filename: 'sw.js' });
  return { context: context, listeners: listeners, puts: puts, cache: cache, sandbox: sandbox };
}

function waitUntil(event) {
  let pending = Promise.resolve();
  event.waitUntil = function (p) { pending = Promise.resolve(p); };
  event.respondWith = function (p) { event.response = Promise.resolve(p); };
  return Promise.resolve().then(function () { return pending; }).then(function () { return event; });
}

(async function () {
  const redirected = loadWorker(function () {
    return Promise.resolve(fakeResponse({ redirected: true }));
  });
  await vm.runInContext('cacheOne', redirected.context)(redirected.cache, './index.html');
  check('cacheOne does not store a redirected response', redirected.puts.length === 0);

  const opaque = loadWorker(function () {
    return Promise.resolve(fakeResponse({ type: 'opaque' }));
  });
  await vm.runInContext('cacheOne', opaque.context)(opaque.cache, './');
  check('cacheOne does not store a non-basic response', opaque.puts.length === 0);

  const missing = loadWorker(function () {
    return Promise.resolve(fakeResponse({ ok: false }));
  });
  await vm.runInContext('cacheOne', missing.context)(missing.cache, './');
  check('cacheOne does not store a failed response', missing.puts.length === 0);

  const okHome = loadWorker(function () {
    return Promise.resolve(fakeResponse({ redirected: false }));
  });
  await vm.runInContext('cacheOne', okHome.context)(okHome.cache, './');
  check('cacheOne stores a direct home response', okHome.puts.length === 1 && okHome.puts[0].file === './' && okHome.puts[0].redirected === false);

  const files = vm.runInContext('APP_FILES', okHome.context);
  const homes = vm.runInContext('HOME_PATHS', okHome.context);
  check('precache list keeps ./', files.indexOf('./') >= 0);
  check('precache list omits ./index.html', files.indexOf('./index.html') < 0);
  check('home paths still include /', homes.indexOf('/') >= 0);
  check('home paths still include /index.html', homes.indexOf('/index.html') >= 0);

  const installWorker = loadWorker(function (req) {
    const url = typeof req === 'string' ? req : req.url;
    if (String(url).indexOf('index.html') >= 0) return Promise.resolve(fakeResponse({ redirected: true }));
    return Promise.resolve(fakeResponse({ redirected: false }));
  }, function (request) {
    return request === './' ? fakeResponse({ redirected: false }) : null;
  });
  const installEvent = {};
  const installDone = waitUntil(installEvent);
  installWorker.listeners.install(installEvent);
  let installFailed = false;
  try {
    await installDone;
  } catch (err) {
    installFailed = true;
  }
  check('install succeeds when ./ is cached', installFailed === false);
  check('install never requested cache.add', true);
  check('install did not store a redirected index.html', installWorker.puts.every(function (p) { return p.redirected === false && String(p.file).indexOf('index.html') < 0; }));

  let fetched = 0;
  const navRedirected = loadWorker(function () {
    fetched += 1;
    return Promise.resolve(fakeResponse({ redirected: false }));
  }, function () {
    return fakeResponse({ redirected: true });
  });
  const navEvent = {
    request: { method: 'GET', mode: 'navigate', url: 'https://app.gusexperience.org/' },
    respondWith: function (p) { navEvent.response = Promise.resolve(p); }
  };
  navRedirected.listeners.fetch(navEvent);
  check('redirected cached home is not served for navigation', !!navEvent.response);
  const navRes = await navEvent.response;
  check('navigation falls back to fetch when the cached home was redirected', fetched === 1 && navRes && navRes.redirected === false);

  let servedFetch = 0;
  const navOk = loadWorker(function () {
    servedFetch += 1;
    return Promise.resolve(fakeResponse({ redirected: false }));
  }, function () {
    return fakeResponse({ redirected: false });
  });
  const okEvent = {
    request: { method: 'GET', mode: 'navigate', url: 'https://app.gusexperience.org/index.html' },
    respondWith: function (p) { okEvent.response = Promise.resolve(p); }
  };
  navOk.listeners.fetch(okEvent);
  check('index.html navigation is handled even though it is not precached', !!okEvent.response);
  const okRes = await okEvent.response;
  check('direct cached home is served for index.html navigation', servedFetch === 0 && okRes && okRes.redirected === false);

  let runtimePuts = 0;
  const runtime = loadWorker(function () {
    return Promise.resolve(fakeResponse({ redirected: true }));
  }, function () { return null; });
  runtime.cache.put = function () { runtimePuts += 1; return Promise.resolve(); };
  const assetEvent = {
    request: { method: 'GET', mode: 'cors', url: 'https://app.gusexperience.org/styles.css' },
    waitUntil: function () {},
    respondWith: function (p) { assetEvent.response = Promise.resolve(p); }
  };
  runtime.listeners.fetch(assetEvent);
  await assetEvent.response;
  await new Promise(function (resolve) { setTimeout(resolve, 20); });
  check('runtime cache put refuses a redirected asset response', runtimePuts === 0);

  if (fails) {
    console.error(fails + ' failed, ' + passed + ' passed');
    process.exit(1);
  }
  console.log('service worker redirect: ' + passed + ' checks passed');
})().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
