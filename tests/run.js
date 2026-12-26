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
  location: { search: '', hostname: 'localhost', href: 'http://localhost/', protocol: 'http:' },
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
