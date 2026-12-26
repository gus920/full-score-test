'use strict';
/* Regression checks for the Dec 2026 review. Runs the app scripts in one
   classic-script scope, the same way the browser loads them. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const files = [
  'names.js', 'store.js', 'labels.js', 'ui.js', 'legal.js', 'plan.js', 'forms.js', 'calendar.js',
  'share.js', 'schedule.js', 'ocr.js', 'study.js', 'screens.js', 'sw.js', 'tests/regression.js'
];

function makeStorage() {
  const map = new Map();
  return {
    blocked: false,
    blockRemove: false,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) {
      if (this.blocked) throw new Error('blocked');
      map.set(k, String(v));
    },
    removeItem(k) {
      if (this.blocked || this.blockRemove) throw new Error('blocked');
      map.delete(k);
    }
  };
}

const storage = makeStorage();
const sandbox = {
  console: console,
  URL: URL,
  URLSearchParams: URLSearchParams,
  TextEncoder: TextEncoder,
  TextDecoder: TextDecoder,
  Promise: Promise,
  Date: Date,
  Math: Math,
  JSON: JSON,
  Object: Object,
  Array: Array,
  String: String,
  Number: Number,
  RegExp: RegExp,
  Error: Error,
  TypeError: TypeError,
  parseInt: parseInt,
  parseFloat: parseFloat,
  isNaN: isNaN,
  isFinite: isFinite,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  AbortController: AbortController,
  fetch: function () { return Promise.reject(new Error('offline')); },
  caches: {
    keys() { return Promise.resolve([]); },
    delete() { return Promise.resolve(true); },
    open() { return Promise.resolve({ match() { return Promise.resolve(null); }, put() { return Promise.resolve(); } }); }
  },
  location: { search: '', hostname: 'localhost', href: 'http://localhost/', pathname: '/', protocol: 'http:' },
  localStorage: storage,
  navigator: { userAgent: 'node', platform: 'Linux', maxTouchPoints: 0, onLine: true },
  isSecureContext: false,
  document: {
    documentElement: { lang: 'en' },
    activeElement: null,
    body: { appendChild() {}, classList: { toggle() {}, add() {}, remove() {} } },
    addEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return false; },
    createElement() {
      return { setAttribute() {}, appendChild() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} } };
    },
    createElementNS() {
      return { setAttribute() {}, appendChild() {} };
    },
    execCommand() { return true; }
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.self = {
  registration: { scope: 'https://gus920.github.io/full-score-test/' },
  location: { origin: 'https://gus920.github.io' },
  addEventListener() {},
  skipWaiting() { return Promise.resolve(); },
  clients: { claim() { return Promise.resolve(); } }
};

const source = files.map(function (f) {
  return '\n// ' + f + '\n' + fs.readFileSync(path.join(root, f), 'utf8');
}).join('\n');

try {
  vm.runInContext(source, vm.createContext(sandbox), { filename: 'app-bundle.js' });
} catch (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
}
if (sandbox.__regressionFails) process.exit(1);
console.log('regression: ' + sandbox.__regressionPassed + ' checks passed');

const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
const notices = fs.readFileSync(path.join(root, 'THIRD-PARTY-NOTICES.txt'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
let extraFails = 0;
function extra(name, cond) {
  if (cond) return;
  extraFails += 1;
  console.error('FAIL ' + name);
}
extra('LICENSE reserves first-party rights', license.indexOf('Copyright (c) 2026 What-A-Rush Media LLC. All rights reserved.') >= 0);
extra('LICENSE points at third-party notices', license.indexOf('THIRD-PARTY-NOTICES.txt') >= 0);
extra('notices include Apache-2.0', notices.indexOf('Apache License') >= 0);
extra('notices include MIT', notices.indexOf('MIT License') >= 0);
extra('notices include Tesseract.js 5.1.1', notices.indexOf('Tesseract.js 5.1.1') >= 0);
extra('notices include Leptonica', notices.indexOf('Leptonica') >= 0);
extra('notices include traineddata', notices.indexOf('traineddata') >= 0);
extra('notices mention first-party SVG icons', notices.indexOf('original first-party drawings') >= 0);
extra('robots noindex is set', indexHtml.indexOf('noindex, nofollow') >= 0);
extra('service worker cache is v17', swSrc.indexOf('full-score-v17::') >= 0);
extra('service worker avoids global caches.match', swSrc.indexOf('caches.match(') < 0);
if (extraFails) process.exit(1);
console.log('file checks passed');
