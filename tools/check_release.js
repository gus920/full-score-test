'use strict';
/* Fail CI if the app version, README, or service worker cache version drifted. */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

const names = read('names.js');
const sw = read('sw.js');
const readme = read('README.md');
const workflow = read('.github/workflows/pages.yml');
const index = read('index.html');

const verMatch = /APP_VERSION = '([^']+)'/.exec(names);
if (!verMatch) {
  console.error('APP_VERSION missing from names.js');
  process.exit(1);
}
const version = verMatch[1];
const expectedCache = 'full-score-v23::';

const fails = [];
if (version !== '1.4.8') fails.push('APP_VERSION is ' + version + ', expected 1.4.8');
if (readme.indexOf('Version ' + version + '.') < 0) fails.push('README version does not match APP_VERSION');
if (sw.indexOf("const CACHE_VERSION = '" + expectedCache + "'") < 0) fails.push('sw.js cache version is stale or unscoped');
if (sw.indexOf('caches.match(') >= 0) fails.push('sw.js still uses global caches.match()');
const appFiles = /const APP_FILES = \[[\s\S]*?\];/.exec(sw);
if (!appFiles || appFiles[0].indexOf("'./'") < 0) fails.push('sw.js no longer precaches ./');
if (!appFiles || appFiles[0].indexOf("'./index.html'") >= 0) fails.push('sw.js still precaches ./index.html');
if (sw.indexOf('res.redirected') < 0 || sw.indexOf('hit.redirected') < 0) {
  fails.push('sw.js does not refuse redirected cache responses');
}
if (index.indexOf('noindex, nofollow') < 0) fails.push('index.html is missing the test-build robots tag');
if (index.indexOf('This is a test build of Full Score. It is not the official site.') < 0) {
  fails.push('index.html is missing the test-build banner');
}
if (!fs.existsSync(path.join(root, 'LICENSE'))) fails.push('LICENSE is missing');
if (!fs.existsSync(path.join(root, 'THIRD-PARTY-NOTICES.txt'))) fails.push('THIRD-PARTY-NOTICES.txt is missing');
if (!fs.existsSync(path.join(root, 'tools', 'build_cloudflare.js'))) fails.push('tools/build_cloudflare.js is missing');
if (!fs.existsSync(path.join(root, '_headers'))) fails.push('_headers is missing');
if (workflow.indexOf('node tests/run.js') < 0) fails.push('pages workflow does not run tests');
if (workflow.indexOf('sha256sum -c vendor/ocr/SHA256SUMS.txt') < 0) fails.push('pages workflow dropped SHA256SUMS verification');
if (/uses: actions\/[a-z0-9-]+@v\d/.test(workflow)) fails.push('pages workflow still uses a floating action tag');

if (fails.length) {
  fails.forEach(function (f) { console.error('FAIL ' + f); });
  process.exit(1);
}
console.log('release check: version ' + version + ', cache ' + expectedCache);
