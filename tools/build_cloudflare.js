'use strict';
/* Build a ready to serve production folder for Cloudflare Pages.
   Zero npm dependencies. Plain Node.js. Does not change the GitHub Pages test files. */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'site-prod');

const ROOT_FILES = [
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'sw.js',
  '_headers',
  'LICENSE',
  'THIRD-PARTY-NOTICES.txt',
  '.nojekyll',
  'guard.js',
  'names.js',
  'store.js',
  'labels.js',
  'ui.js',
  'legal.js',
  'plan.js',
  'forms.js',
  'calendar.js',
  'schedule.js',
  'share.js',
  'ocr.js',
  'study.js',
  'screens.js',
  'app.js'
];

const REQUIRED_HEADERS = [
  'Content-Security-Policy',
  'X-Frame-Options',
  'X-Content-Type-Options',
  'Referrer-Policy',
  'Permissions-Policy'
];

const REQUIRED_CSP_PARTS = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'"
];

const DECODED_ASSETS = [
  'assets/apple-touch-icon.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/mascot-160.png',
  'assets/mascot-512.png'
];

const DECODED_LANG = [
  'vendor/ocr/lang/eng.traineddata.gz',
  'vendor/ocr/lang/spa.traineddata.gz'
];

function fail(message) {
  console.error('FAIL ' + message);
  process.exit(1);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(rel) {
  const src = path.join(root, rel);
  const dest = path.join(outDir, rel);
  if (!fs.existsSync(src)) fail('missing source file ' + rel);
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyTree(relDir) {
  const srcDir = path.join(root, relDir);
  if (!fs.existsSync(srcDir)) fail('missing source folder ' + relDir);
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  entries.forEach(function (entry) {
    const rel = path.join(relDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(rel);
      return;
    }
    if (!entry.isFile()) return;
    if (entry.name.endsWith('.b64')) return;
    copyFile(rel);
  });
}

function decodeB64(relB64) {
  const src = path.join(root, relB64);
  if (!fs.existsSync(src)) fail('missing base64 file ' + relB64);
  const destRel = relB64.slice(0, -4);
  const dest = path.join(outDir, destRel);
  const raw = fs.readFileSync(src, 'utf8');
  const buf = Buffer.from(raw, 'base64');
  if (!buf.length) fail('decoded empty file ' + destRel);
  ensureDir(path.dirname(dest));
  fs.writeFileSync(dest, buf);
  return destRel;
}

function walkB64(relDir, found) {
  const abs = path.join(root, relDir);
  if (!fs.existsSync(abs)) return;
  fs.readdirSync(abs, { withFileTypes: true }).forEach(function (entry) {
    const rel = path.join(relDir, entry.name);
    if (entry.isDirectory()) walkB64(rel, found);
    else if (entry.isFile() && entry.name.endsWith('.b64')) found.push(rel);
  });
}

function stripProductionHtml(html) {
  let next = html.replace(/[ \t]*<meta name="robots" content="noindex, nofollow">\r?\n/, '');
  next = next.replace(/[ \t]*<p class="test-banner" id="test-banner">This is a test build of Full Score\. It is not the official site\.<\/p>\r?\n/, '');
  if (next.indexOf('noindex') >= 0) fail('site-prod/index.html still has a robots noindex tag');
  if (next.indexOf('test-banner') >= 0) fail('site-prod/index.html still has the test build banner');
  if (next.indexOf('This is a test build of Full Score') >= 0) fail('site-prod/index.html still has the test build banner text');
  return next;
}

function stripProductionApp(src) {
  const note = "    if (!isOfficialAppHost()) {\n      box.appendChild(h('p', { class: 'test-note' }, 'This is a test build. It is not the official site. Tell Coach Gus what you think.'));\n    }\n";
  if (src.indexOf(note) < 0) fail('app.js is missing the test build note block');
  const next = src.replace(note, '');
  if (next.indexOf('This is a test build. It is not the official site.') >= 0) {
    fail('site-prod/app.js still has the test build note');
  }
  return next;
}

function headerValue(text, name) {
  const re = new RegExp('^[ \\t]*' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':[ \\t]*(.+)$', 'mi');
  const match = re.exec(text);
  return match ? match[1].trim() : '';
}

function verifyHeaders(filePath) {
  if (!fs.existsSync(filePath)) fail('site-prod/_headers is missing');
  const text = fs.readFileSync(filePath, 'utf8');
  REQUIRED_HEADERS.forEach(function (name) {
    if (!headerValue(text, name)) fail('site-prod/_headers is missing ' + name);
  });
  const csp = headerValue(text, 'Content-Security-Policy');
  REQUIRED_CSP_PARTS.forEach(function (part) {
    if (csp.indexOf(part) < 0) fail('site-prod/_headers CSP is missing ' + part);
  });
  if (headerValue(text, 'X-Frame-Options') !== 'DENY') fail('site-prod/_headers X-Frame-Options must be DENY');
  if (headerValue(text, 'X-Content-Type-Options') !== 'nosniff') fail('site-prod/_headers X-Content-Type-Options must be nosniff');
  if (headerValue(text, 'Referrer-Policy') !== 'no-referrer') fail('site-prod/_headers Referrer-Policy must be no-referrer');
}

function verifyOutput() {
  const needed = ROOT_FILES.concat(DECODED_ASSETS, DECODED_LANG, [
    'guides/index.json',
    'vendor/ocr/tesseract.min.js',
    'vendor/ocr/worker.min.js',
    'vendor/ocr/core/tesseract-core-lstm.wasm.js',
    'vendor/ocr/core/tesseract-core-simd-lstm.wasm.js'
  ]);
  needed.forEach(function (rel) {
    const abs = path.join(outDir, rel);
    if (!fs.existsSync(abs)) fail('site-prod is missing ' + rel);
    if (fs.statSync(abs).size < 1) fail('site-prod/' + rel + ' is empty');
  });
  const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  if (html.indexOf('noindex') >= 0) fail('site-prod/index.html still has noindex');
  if (html.indexOf('test-banner') >= 0) fail('site-prod/index.html still has the test build banner');
  const app = fs.readFileSync(path.join(outDir, 'app.js'), 'utf8');
  if (app.indexOf('This is a test build. It is not the official site.') >= 0) {
    fail('site-prod/app.js still has the test build note');
  }
  if (app.indexOf('app.gusexperience.org') < 0) fail('site-prod/app.js must still hide test copy on app.gusexperience.org');
  verifyHeaders(path.join(outDir, '_headers'));
}

function main() {
  fs.rmSync(outDir, { recursive: true, force: true });
  ensureDir(outDir);

  ROOT_FILES.forEach(copyFile);
  copyTree('guides');
  copyTree('vendor/ocr');

  const b64 = [];
  walkB64('assets', b64);
  walkB64('vendor/ocr', b64);
  if (b64.length < 1) fail('no .b64 files found');
  b64.forEach(decodeB64);

  const htmlPath = path.join(outDir, 'index.html');
  fs.writeFileSync(htmlPath, stripProductionHtml(fs.readFileSync(htmlPath, 'utf8')));

  const appPath = path.join(outDir, 'app.js');
  fs.writeFileSync(appPath, stripProductionApp(fs.readFileSync(appPath, 'utf8')));

  verifyOutput();
  console.log('cloudflare production build: ' + outDir);
}

main();
