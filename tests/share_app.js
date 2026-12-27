'use strict';
/* Share Full Score: native sheet, silent dismiss, and clipboard fallback. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const files = [
  'names.js', 'store.js', 'labels.js', 'ui.js', 'legal.js', 'plan.js', 'forms.js', 'calendar.js',
  'share.js', 'schedule.js', 'ocr.js', 'study.js', 'screens.js'
];

let fails = 0;
let passed = 0;
function check(name, cond) {
  if (cond) { passed += 1; return; }
  fails += 1;
  console.error('FAIL ' + name);
}

function makeStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function makeEl() {
  const el = {
    value: '',
    style: {},
    className: '',
    textContent: '',
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    children: [],
    parentNode: null,
    get firstChild() { return this.children[0] || null; },
    setAttribute() {},
    getAttribute() { return null; },
    appendChild(kid) {
      this.children.push(kid);
      if (kid) kid.parentNode = this;
      if (kid && kid.textContent) this.textContent += kid.textContent;
      return kid;
    },
    removeChild(kid) {
      this.children = this.children.filter(function (c) { return c !== kid; });
      this.textContent = this.children.map(function (c) { return c.textContent || ''; }).join('');
    },
    focus() {},
    select() {},
    remove() { if (this.parentNode && this.parentNode.removeChild) this.parentNode.removeChild(this); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    contains() { return false; }
  };
  return el;
}

function loadApp(nav, extras) {
  const toastEl = makeEl();
  toastEl.id = 'toast';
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
    Node: Object,
    fetch: function () { return Promise.reject(new Error('offline')); },
    location: { search: '', hostname: 'localhost', href: 'http://localhost/', pathname: '/', protocol: 'http:' },
    localStorage: storage,
    navigator: nav,
    isSecureContext: extras && extras.secure === false ? false : true,
    document: {
      documentElement: { lang: 'en' },
      activeElement: null,
      body: makeEl(),
      addEventListener() {},
      getElementById(id) { return id === 'toast' ? toastEl : null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return false; },
      createElement() { return makeEl(); },
      createElementNS() { return makeEl(); },
      createTextNode(text) { return { textContent: String(text), parentNode: null }; },
      execCommand() { return extras && extras.execOk === false ? false : true; }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const source = files.map(function (f) {
    return '\n// ' + f + '\n' + fs.readFileSync(path.join(root, f), 'utf8');
  }).join('\n');
  const context = vm.createContext(sandbox);
  vm.runInContext(source, context, { filename: 'share-app-bundle.js' });
  vm.runInContext('Store.init(function () {});', context);
  sandbox.__ctx = context;
  return { sandbox: sandbox, toastEl: toastEl, context: context };
}

function run(app, code) {
  return vm.runInContext(code, app.context);
}

function toastText(toastEl) {
  return toastEl.textContent || toastEl.children.map(function (c) { return c.textContent || ''; }).join('');
}

(async function () {
  const payload = {
    title: 'Full Score™ Student Planner',
    text: 'Check out Full Score™, a 100% free student planner with no login and full on-device privacy. Export your week straight to Google Calendar or Apple Calendar.',
    url: 'https://app.gusexperience.org'
  };

  let shared = null;
  const native = loadApp({
    userAgent: 'node',
    share: function (data) {
      shared = data;
      return Promise.resolve();
    }
  });
  run(native, 'Share.shareApp()');
  await Promise.resolve();
  check('native share is used when available', !!(shared && shared.title === payload.title && shared.text === payload.text && shared.url === payload.url));
  check('native share does not toast on success', toastText(native.toastEl) === '');

  let abortCopied = false;
  const aborted = loadApp({
    userAgent: 'node',
    clipboard: { writeText: function () { abortCopied = true; return Promise.resolve(); } },
    share: function () {
      const err = new Error('dismissed');
      err.name = 'AbortError';
      return Promise.reject(err);
    }
  });
  run(aborted, 'Share.shareApp()');
  await Promise.resolve();
  await Promise.resolve();
  check('AbortError stays silent', abortCopied === false && toastText(aborted.toastEl) === '');

  let fallbackText = '';
  const failed = loadApp({
    userAgent: 'node',
    clipboard: {
      writeText: function (text) {
        fallbackText = text;
        return Promise.resolve();
      }
    },
    share: function () {
      return Promise.reject(new Error('share failed'));
    }
  });
  run(failed, 'Share.shareApp()');
  await Promise.resolve();
  await Promise.resolve();
  check('non abort share failure copies the message', fallbackText.indexOf(payload.text) >= 0 && fallbackText.indexOf(payload.url) >= 0);
  check('copy fallback toasts the confirmation', toastText(failed.toastEl) === 'Link copied! Share it with friends, parents, or family.');

  let desktopText = '';
  const desktop = loadApp({
    userAgent: 'node',
    clipboard: {
      writeText: function (text) {
        desktopText = text;
        return Promise.resolve();
      }
    }
  });
  run(desktop, 'Share.shareApp()');
  await Promise.resolve();
  check('desktop without navigator.share copies the message', desktopText.indexOf(payload.url) >= 0);
  check('desktop copy toast is accessible confirmation', toastText(desktop.toastEl) === 'Link copied! Share it with friends, parents, or family.');

  const insecure = loadApp({ userAgent: 'node' }, { secure: false, execOk: true });
  run(insecure, 'Share.copyAppShare()');
  check('clipboard fallback uses execCommand when needed', toastText(insecure.toastEl) === 'Link copied! Share it with friends, parents, or family.');

  const hold = loadApp({ userAgent: 'node' }, { secure: false, execOk: false });
  run(hold, 'Share.copyAppShare()');
  check('failed copy still shows the public link', toastText(hold.toastEl) === 'Copy this link: https://app.gusexperience.org');

  const prompt = run(native, 'shareAppPrompt()');
  check('aha prompt is a one tap share button', !!(prompt && prompt.className === 'share-app-prompt'));

  if (fails) {
    console.error(fails + ' failed, ' + passed + ' passed');
    process.exit(1);
  }
  console.log('share app: ' + passed + ' checks passed');
})().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
