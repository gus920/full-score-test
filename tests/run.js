'use strict';
/* Regression checks for the Dec 2026 review. Runs the app scripts in one
   classic-script scope, the same way the browser loads them. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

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
      return {
        value: '',
        style: {},
        classList: { add() {}, remove() {}, toggle() {} },
        setAttribute() {},
        appendChild() {},
        focus() {},
        select() {},
        remove() {},
        parentNode: null
      };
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

const context = vm.createContext(sandbox);
try {
  vm.runInContext(source, context, { filename: 'app-bundle.js' });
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
extra('test build banner stays on the test site', indexHtml.indexOf('This is a test build of Full Score. It is not the official site.') >= 0);
extra('service worker cache is v23', swSrc.indexOf('full-score-v23::') >= 0);
extra('header has a one tap share button', indexHtml.indexOf('id="share-app-btn"') >= 0 && indexHtml.indexOf('aria-label="Share Full Score"') >= 0);
extra('share helper uses the public app url', fs.readFileSync(path.join(root, 'share.js'), 'utf8').indexOf('https://app.gusexperience.org') >= 0);
extra('share copy says 100% free and never forever', (function () {
  const src = fs.readFileSync(path.join(root, 'share.js'), 'utf8');
  return src.indexOf('100% free student planner') >= 0 && src.indexOf('100% free forever') < 0;
})());
extra('share copy names Google Calendar or Apple Calendar', fs.readFileSync(path.join(root, 'share.js'), 'utf8').indexOf('Google Calendar or Apple Calendar') >= 0);
extra('app share stays one tap with no extra sheet', (function () {
  const src = fs.readFileSync(path.join(root, 'share.js'), 'utf8');
  const start = src.indexOf('function shareApp()');
  const end = src.indexOf('return {', start);
  const fn = start >= 0 && end > start ? src.slice(start, end) : '';
  return fn.indexOf('navigator.share') >= 0 && fn.indexOf('openSheet') < 0 && src.indexOf('Share Full Score™ with friends, parents, and family') >= 0;
})());
extra('service worker avoids global caches.match', swSrc.indexOf('caches.match(') < 0);
extra('service worker precache list omits index.html', (function () {
  const block = /const APP_FILES = \[[\s\S]*?\];/.exec(swSrc);
  return !!(block && block[0].indexOf("'./'") >= 0 && block[0].indexOf("'./index.html'") < 0);
})());
extra('service worker still navigates ./ and ./index.html', swSrc.indexOf("HOME_PATHS = ['./', './index.html']") >= 0);
extra('service worker refuses redirected cache writes', swSrc.indexOf('res.redirected') >= 0 && swSrc.indexOf('!res.redirected') >= 0);
extra('service worker serves home only when the cached copy is not redirected', swSrc.indexOf('hit && !hit.redirected') >= 0);
extra('service worker install verifies the directory home path', swSrc.indexOf("cache.match('./')") >= 0 && swSrc.indexOf("cache.match('./index.html')") < 0);
extra('service worker handles home navigation before the allow list', swSrc.indexOf("if (req.mode === 'navigate')") < swSrc.indexOf('if (ALLOWED_PATHS.indexOf(url.pathname) < 0) return;'));

const calSrc = fs.readFileSync(path.join(root, 'calendar.js'), 'utf8');
extra('calendar.js builds a whole week file', calSrc.indexOf('function buildWeek') >= 0);
extra('google import url is the fixed export page', calSrc.indexOf('https://calendar.google.com/calendar/u/0/r/settings/export') >= 0);

const weekTests = `
(function () {
  check('week calendar helpers exist', !!(Cal && Cal.buildWeek && Cal.weekItems && Cal.GOOGLE_IMPORT));
  check('google import url is the fixed export page', Cal.GOOGLE_IMPORT === 'https://calendar.google.com/calendar/u/0/r/settings/export');
  check('import href passes the safe check', isGoogleCalendarImportHref(Cal.GOOGLE_IMPORT) === true);
  check('import href rejects a lookalike host', isGoogleCalendarImportHref('https://calendar.google.com.evil.com/calendar/u/0/r/settings/export') === false);
  check('import href rejects a template path', isGoogleCalendarImportHref('https://calendar.google.com/calendar/render?action=TEMPLATE') === false);

  Store.eraseAll();
  Store.setLevel('high');
  check('empty week has no items', Cal.weekItems('2026-12-21').length === 0);
  check('empty week does not build a file', Cal.buildWeek('2026-12-21', new Date('2026-12-22T12:00:00Z')) === '');

  Store.saveEvent({
    id: 'class1', type: 'other', title: 'Chemistry lecture', sport: '', date: '2026-12-21',
    start: '09:30', end: '10:45', repeat: true, days: [0, 2, 4], skips: [], home: 'home', location: 'Science hall'
  });
  Store.saveEvent({
    id: 'prac1', type: 'practice', title: 'Practice, gym; A', sport: 'Basketball', date: '2026-12-22',
    start: '16:00', end: '17:30', repeat: false, days: [], skips: [], home: 'home', location: 'Main gym'
  });
  Store.saveEvent({
    id: 'game1', type: 'game', title: "Game vs O'Brien", sport: 'Basketball', date: '2026-12-26',
    start: '15:00', end: '17:00', repeat: false, days: [], skips: [], home: 'away', location: "St. Mary's"
  });
  Store.saveTask({ id: 'hw1', title: 'Lab, notes; page 2', subject: 'Science', due: '2026-12-23', est: 20, notes: '', done: false, doneOn: '' });
  Store.saveTest({ id: 'exam1', title: 'Biology quiz', subject: 'Science', date: '2026-12-24', start: '', notes: '', done: false, doneOn: '' });
  const weekIcs = Cal.buildWeek('2026-12-21', new Date('2026-12-22T12:00:00Z'));
  check('week file is a calendar', weekIcs.indexOf('BEGIN:VCALENDAR') === 0 && weekIcs.indexOf('END:VCALENDAR') >= 0);
  check('week file has class practice and game', weekIcs.indexOf('SUMMARY:Chemistry lecture') >= 0 && weekIcs.indexOf('SUMMARY:Practice\\\\, gym\\\\; A') >= 0 && weekIcs.indexOf("SUMMARY:Game vs O'Brien") >= 0);
  check('week file has assignment and test', weekIcs.indexOf('SUMMARY:Due: Lab\\\\, notes\\\\; page 2') >= 0 && weekIcs.indexOf('SUMMARY:Test: Biology quiz') >= 0);
  Store.saveTest({ id: 'exam-soon', title: 'Biology quiz soon', subject: 'Science', date: Dates.add(Dates.today(), 6), start: '', notes: '', done: false, doneOn: '' });
  const studyMonday = Dates.monday(Dates.today());
  const studyWeekIcs = Cal.buildWeek(studyMonday, new Date()) + Cal.buildWeek(Dates.add(studyMonday, 7), new Date());
  check('week file has a study session', studyWeekIcs.indexOf('SUMMARY:Study:') >= 0);
  check('timed events get a 30 min alarm', weekIcs.indexOf('TRIGGER:-PT30M') >= 0);
  check('tests get a night before alarm', weekIcs.indexOf('BEGIN:VALARM') >= 0 && weekIcs.indexOf('TRIGGER:-PT360M') >= 0);
  check('week uids use the full score host', weekIcs.indexOf('@fullscore.gusexperience.org') >= 0 && weekIcs.indexOf('@full-score') < 0);
  check('week uids stay the same on a second build', (function () {
    const again = Cal.buildWeek('2026-12-21', new Date('2026-12-23T08:00:00Z'));
    const uids = weekIcs.match(/UID:[^\\r\\n]+/g) || [];
    const uids2 = again.match(/UID:[^\\r\\n]+/g) || [];
    return uids.length > 3 && uids.join('|') === uids2.join('|');
  })());
  check('control characters are stripped from week text', (function () {
    Store.saveTask({ id: 'hw2', title: 'Safe\\u0007title', subject: '', due: '2026-12-25', est: 0, notes: '', done: false, doneOn: '' });
    const dirty = Cal.buildWeek('2026-12-21', new Date('2026-12-22T12:00:00Z'));
    return dirty.indexOf('\\u0007') < 0 && dirty.indexOf('SUMMARY:Due: Safetitle') >= 0;
  })());
  check('week file name uses the monday', Cal.weekFileName('2026-12-23') === 'full-score-week-2026-12-21.ics');

  const practiceLink = Cal.googleLink({
    kind: 'event', day: '2026-12-22', every: false,
    event: { id: 'prac1', type: 'practice', title: 'Practice, gym; A', sport: 'Basketball', date: '2026-12-22', start: '16:00', end: '17:30', repeat: false, days: [], skips: [], home: 'home', location: 'Main gym' }
  });
  check('practice google link is a template', isGoogleCalendarHref(practiceLink) === true);
  check('practice google link encodes the title', new URL(practiceLink).searchParams.get('text') === 'Practice, gym; A');
  check('practice google link has dates and location', new URL(practiceLink).searchParams.get('dates') === '20261222T160000/20261222T173000' && new URL(practiceLink).searchParams.get('location') === 'Main gym');

  const gameLink = Cal.googleLink({
    kind: 'event', day: '2026-12-26', every: false,
    event: { id: 'game1', type: 'game', title: "Game vs O'Brien", sport: 'Basketball', date: '2026-12-26', start: '15:00', end: '17:00', repeat: false, days: [], skips: [], home: 'away', location: "St. Mary's" }
  });
  check('game google link is a template', isGoogleCalendarHref(gameLink) === true && gameLink.indexOf("'") < 0);

  const testLink = Cal.googleLink({ kind: 'test', test: { id: 'exam1', title: 'Biology quiz', subject: 'Science', date: '2026-12-24', start: '' } });
  check('test google link is a template', isGoogleCalendarHref(testLink) === true && new URL(testLink).searchParams.get('text') === 'Test: Biology quiz');

  const session = Store.test('exam1') && Store.test('exam1').sessions[0];
  check('study session was created', !!(session && session.id));
  if (session) {
    const sessionLink = Cal.googleLink({ kind: 'session', test: Store.test('exam1'), session: session });
    check('study session google link is a template', isGoogleCalendarHref(sessionLink) === true);
    check('study session google link names the session', (new URL(sessionLink).searchParams.get('text') || '').indexOf(session.title) >= 0);
  }
  check('week items include the saved class', Cal.weekItems('2026-12-21').some(function (it) { return it.kind === 'event' && it.event.id === 'class1'; }));
  check('dates helper still works', Dates.monday('2026-12-23') === '2026-12-21');
  if (__fails) {
    console.error(__fails + ' failed after week calendar checks');
    globalThis.__regressionFails = __fails;
  } else {
    globalThis.__regressionPassed = __passed;
  }
})();
`;

try {
  vm.runInContext(weekTests, context, { filename: 'week-calendar-tests.js' });
} catch (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
}
if (sandbox.__regressionFails) process.exit(1);
console.log('week calendar: checks passed');

if (extraFails) process.exit(1);
console.log('file checks passed');

const build = spawnSync(process.execPath, [path.join(root, 'tools', 'build_cloudflare.js')], {
  cwd: root,
  encoding: 'utf8'
});
if (build.status !== 0) {
  console.error(build.stdout || '');
  console.error(build.stderr || '');
  console.error('FAIL cloudflare production build');
  process.exit(1);
}

const prodRoot = path.join(root, 'site-prod');
const prodIndex = fs.readFileSync(path.join(prodRoot, 'index.html'), 'utf8');
const prodHeaders = fs.readFileSync(path.join(prodRoot, '_headers'), 'utf8');
const rootIndex = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
extra('production index has no noindex', prodIndex.indexOf('noindex') < 0);
extra('production index has no test build banner', prodIndex.indexOf('test-banner') < 0 && prodIndex.indexOf('This is a test build of Full Score') < 0);
extra('production _headers exists', fs.existsSync(path.join(prodRoot, '_headers')));
extra('production LICENSE exists', fs.existsSync(path.join(prodRoot, 'LICENSE')));
extra('production THIRD-PARTY-NOTICES exists', fs.existsSync(path.join(prodRoot, 'THIRD-PARTY-NOTICES.txt')));
extra('production headers include CSP', prodHeaders.indexOf('Content-Security-Policy:') >= 0);
extra('production headers include frame options', prodHeaders.indexOf('X-Frame-Options:') >= 0);
extra('production headers include content type options', prodHeaders.indexOf('X-Content-Type-Options:') >= 0);
extra('production headers include referrer policy', prodHeaders.indexOf('Referrer-Policy:') >= 0);
extra('production headers include permissions policy', prodHeaders.indexOf('Permissions-Policy:') >= 0);
extra('root index still keeps noindex for the test site', rootIndex.indexOf('noindex, nofollow') >= 0);
extra('root index still keeps the test build banner', rootIndex.indexOf('This is a test build of Full Score. It is not the official site.') >= 0);
extra('production mascot image exists', fs.existsSync(path.join(prodRoot, 'assets', 'mascot-160.png')));
extra('production icon exists', fs.existsSync(path.join(prodRoot, 'assets', 'icon-192.png')));

if (extraFails) process.exit(1);
console.log('cloudflare production checks passed');

const swRedirect = spawnSync(process.execPath, [path.join(root, 'tests', 'sw_redirect.js')], {
  cwd: root,
  encoding: 'utf8'
});
if (swRedirect.status !== 0) {
  console.error(swRedirect.stdout || '');
  console.error(swRedirect.stderr || '');
  console.error('FAIL service worker redirect checks');
  process.exit(1);
}
process.stdout.write(swRedirect.stdout || '');

const shareApp = spawnSync(process.execPath, [path.join(root, 'tests', 'share_app.js')], {
  cwd: root,
  encoding: 'utf8'
});
if (shareApp.status !== 0) {
  console.error(shareApp.stdout || '');
  console.error(shareApp.stderr || '');
  console.error('FAIL share app checks');
  process.exit(1);
}
process.stdout.write(shareApp.stdout || '');
